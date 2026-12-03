import type { TextHistoryItem, TTSHistoryItem, UserVoiceProfile, VoicePreferences } from "./types";
import { getVoiceSampleMime } from "./voiceAnalysis";

const keys = {
  profiles: "tts_user_voice_profiles",
  singleProfile: "tts_user_voice_profile",
  clips: "tts_audio_clip_history",
  texts: "tts_saved_text_history",
  draft: "tts_current_draft_text",
  preferences: "tts_voice_preferences",
};

const databaseName = "tts-app-storage";
const snapshotKey = "snapshot";

type AudioStore = "profiles" | "clips";
type StoredAudio<T> = Omit<T, "audioBase64" | "audioUrl"> & { audio?: Blob };
type LegacyAudio<T> = { records: T[]; migratedKey?: string };

export const storageWarnings = { profiles: false, clips: false };

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore("profiles");
      request.result.createObjectStore("clips");
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error("The audio database is blocked"));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) {
        db.close();
      } else {
        db.onversionchange = () => db.close();
        resolve(db);
      }
    };
    request.onerror = () => reject(request.error);
  });
}

async function readSnapshot<T>(name: AudioStore): Promise<StoredAudio<T>[] | undefined> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(name);
      const request = tx.objectStore(name).get(snapshotKey);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function writeSnapshot<T>(
  name: AudioStore,
  records: StoredAudio<T>[],
  migrate = false,
): Promise<StoredAudio<T>[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(name, "readwrite");
      const store = tx.objectStore(name);
      let committed = records;
      tx.oncomplete = () => resolve(committed);
      tx.onabort = () => reject(tx.error);
      if (migrate) {
        // The check and the write share a transaction so another tab's data wins.
        const request = store.get(snapshotKey);
        request.onsuccess = () => {
          if (request.result === undefined) {
            store.put(records, snapshotKey);
          } else {
            committed = request.result;
          }
        };
      } else {
        store.put(records, snapshotKey);
      }
    });
  } finally {
    db.close();
  }
}

function parseLocal(key: string): unknown {
  try {
    const value = localStorage.getItem(key);
    return value === null ? null : JSON.parse(value);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasStrings<T extends string>(
  value: Record<string, unknown>,
  fields: readonly T[],
): value is Record<string, unknown> & Record<T, string> {
  return fields.every((field) => typeof value[field] === "string");
}

function hasNumbers(value: Record<string, unknown>, fields: string[]) {
  return fields.every((field) => typeof value[field] === "number" && Number.isFinite(value[field]));
}

function validProfile(value: unknown): value is UserVoiceProfile {
  return isRecord(value) && hasStrings(value, ["id", "name"]) &&
    hasNumbers(value, ["duration", "createdAt"]) &&
    (value.source === "upload" || value.source === "microphone");
}

function validClip(value: unknown): value is TTSHistoryItem {
  return isRecord(value) && hasStrings(value, ["id", "text", "voice", "style"]) &&
    hasNumbers(value, ["duration", "timestamp"]) &&
    (value.engine === undefined || value.engine === "gemini" || value.engine === "browser");
}

function validText(value: unknown): value is TextHistoryItem {
  return isRecord(value) && hasStrings(value, ["id", "text", "title"]) &&
    hasNumbers(value, ["createdAt", "charCount", "wordCount", "tagsCount"]) &&
    (value.category === undefined || typeof value.category === "string");
}

function uniqueRecords<T extends { id: string }>(items: T[]): T[] {
  const ids = new Set<string>();
  return items.filter(({ id }) => {
    if (ids.has(id)) return false;
    ids.add(id);
    return true;
  });
}

function decodeAudio(value: unknown, fallbackMime: string, rawAllowed: boolean): Blob | undefined {
  if (typeof value !== "string" || !value) return;
  const dataUrl = /^data:(audio\/[^,]+);base64,/i.exec(value);
  if (!dataUrl && !rawAllowed) return;
  try {
    const binary = atob(dataUrl ? value.slice(dataUrl[0].length) : value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) {
      bytes[index] = binary.charCodeAt(index);
    }
    if (!bytes.length) return;
    const isWav = String.fromCharCode(...bytes.subarray(8, 12)) === "WAVE";
    const mime = dataUrl?.[1] ?? (isWav ? "audio/wav" : fallbackMime);
    return new Blob([bytes], { type: mime });
  } catch {
    return;
  }
}

function toDataUrl(audio?: Blob): Promise<string | undefined> {
  if (!(audio instanceof Blob)) return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(audio);
  });
}

function storeProfile(profile: UserVoiceProfile): StoredAudio<UserVoiceProfile> {
  const { audioBase64, audioUrl, analysis, fileName, role, ...metadata } = profile;
  const name = typeof fileName === "string" ? fileName : undefined;
  const fallback = getVoiceSampleMime("", name ?? "") ?? "audio/webm";
  const audio = decodeAudio(audioBase64, fallback, false) ??
    decodeAudio(audioUrl, fallback, false) ??
    decodeAudio(audioBase64, fallback, true);
  const analysisFields = ["gender", "timbre", "pitch", "accent", "closestVoice", "mimicPrompt"] as const;
  return {
    ...metadata,
    fileName: name,
    role: typeof role === "string" ? role : undefined,
    analysis: isRecord(analysis) && hasStrings(analysis, analysisFields) ? analysis : undefined,
    audio,
  };
}

function storeClip(clip: TTSHistoryItem): StoredAudio<TTSHistoryItem> {
  const { audioBase64, audioUrl, format, ...metadata } = clip;
  const fallback = format === "wav" ? "audio/wav" : "audio/mp3";
  const audio = decodeAudio(audioBase64, fallback, false) ??
    decodeAudio(audioUrl, fallback, false) ??
    decodeAudio(audioBase64, fallback, true);
  return {
    ...metadata,
    engine: metadata.engine ?? "gemini",
    format: format === "wav" || audio?.type.split(";")[0] === "audio/wav" ? "wav" : "mp3",
    audio,
  };
}

function createAudioStorage<T>(
  name: AudioStore,
  readLegacy: () => LegacyAudio<T> | null,
  serialize: (item: T) => StoredAudio<T>,
  restore: (item: StoredAudio<T>) => Promise<T>,
) {
  let pendingLoad: Promise<T[]> | undefined;
  let pendingWrite = Promise.resolve();

  async function load() {
    storageWarnings[name] = false;
    let records = await readSnapshot<T>(name);
    if (records === undefined) {
      const legacy = readLegacy();
      if (legacy) {
        records = legacy.records.map(serialize);
        try {
          records = await writeSnapshot(name, records, true);
          if (legacy.migratedKey) {
            try {
              localStorage.removeItem(legacy.migratedKey);
            } catch {
              // The committed snapshot takes precedence.
            }
          }
        } catch {
          // Keep the migration source so a reload can retry.
          storageWarnings[name] = true;
        }
      } else {
        // Another tab may have committed migration and removed the old keys.
        records = await readSnapshot<T>(name);
      }
    }
    return Promise.all((records ?? []).map(restore));
  }

  return {
    load: () => {
      // Strict Mode reuses the read and migration already in progress.
      pendingLoad ??= load().finally(() => { pendingLoad = undefined; });
      return pendingLoad;
    },
    save: (items: T[]) => {
      const write = pendingWrite.then(async () => {
        await writeSnapshot(name, items.map(serialize));
      });
      pendingWrite = write.catch(() => {});
      return write;
    },
  };
}

const profiles = createAudioStorage(
  "profiles",
  () => {
    const list = parseLocal(keys.profiles);
    if (Array.isArray(list)) {
      const valid = list.filter(validProfile);
      // The list superseded the single profile, even when it was explicitly emptied.
      return {
        records: uniqueRecords(valid),
        migratedKey: valid.length === list.length ? keys.profiles : undefined,
      };
    }
    const single = parseLocal(keys.singleProfile);
    return validProfile(single) ? { records: [single], migratedKey: keys.singleProfile } : null;
  },
  storeProfile,
  async ({ audio, ...profile }) => ({ ...profile, audioBase64: await toDataUrl(audio) }),
);

const clips = createAudioStorage(
  "clips",
  () => {
    const list = parseLocal(keys.clips);
    if (!Array.isArray(list)) return null;
    const valid = list.filter(validClip);
    return {
      records: uniqueRecords(valid).slice(0, 10),
      migratedKey: valid.length === list.length && list.length <= 10 ? keys.clips : undefined,
    };
  },
  storeClip,
  async ({ audio, ...clip }) => ({ ...clip, audioUrl: await toDataUrl(audio) }),
);

export const loadProfiles = profiles.load;
export const saveProfiles = profiles.save;
export const loadClipHistory = clips.load;
export const saveClipHistory = clips.save;

export function loadTextHistory(): TextHistoryItem[] | null {
  const list = parseLocal(keys.texts);
  return Array.isArray(list) ? uniqueRecords(list.filter(validText)) : null;
}

export function saveTextHistory(items: TextHistoryItem[]): void {
  localStorage.setItem(keys.texts, JSON.stringify(items));
}

export function loadDraft(): string | null {
  try { return localStorage.getItem(keys.draft); } catch { return null; }
}

export function saveDraft(text: string): void {
  localStorage.setItem(keys.draft, text);
}

export function loadVoicePreferences(fallback: VoicePreferences): VoicePreferences {
  const value = parseLocal(keys.preferences);
  if (!isRecord(value)) return fallback;

  return {
    voice: typeof value.voice === "string" ? value.voice : fallback.voice,
    style: typeof value.style === "string" ? value.style : fallback.style,
    pitch: typeof value.pitch === "string" ? value.pitch : fallback.pitch,
    pitchLock: typeof value.pitchLock === "boolean" ? value.pitchLock : fallback.pitchLock,
    customInstruction: typeof value.customInstruction === "string" ? value.customInstruction : fallback.customInstruction,
    playbackRate: typeof value.playbackRate === "number" && value.playbackRate > 0 && Number.isFinite(value.playbackRate)
      ? value.playbackRate
      : fallback.playbackRate,
    engine: value.engine === "browser" || value.engine === "gemini" ? value.engine : fallback.engine,
  };
}

export function saveVoicePreferences(prefs: VoicePreferences): void {
  localStorage.setItem(keys.preferences, JSON.stringify(prefs));
}
