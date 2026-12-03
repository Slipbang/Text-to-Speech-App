import { VOICES } from "./constants.ts";
import type { UserVoiceProfile } from "./types";

// 14 MiB becomes 19,573,420 Base64 bytes, leaving room for JSON and the prompt
// under Gemini's 20 MB inline audio request limit.
export const MAX_VOICE_SAMPLE_BYTES = 14 * 1024 * 1024;
export const VOICE_SAMPLE_TOO_LARGE = `Образец превышает лимит ${MAX_VOICE_SAMPLE_BYTES / (1024 * 1024)} МБ. Выберите файл меньшего размера или запишите более короткий фрагмент.`;

const voiceFormats = [
  { name: "WAV", mime: "audio/wav", aliases: ["audio/x-wav", "audio/wave", "audio/vnd.wave"], extensions: ["wav"] },
  { name: "MP3", mime: "audio/mpeg", aliases: ["audio/mp3", "audio/x-mp3"], extensions: ["mp3", "mpeg", "mpga"] },
  { name: "AAC", mime: "audio/aac", aliases: ["audio/x-aac"], extensions: ["aac"] },
  { name: "M4A", mime: "audio/m4a", aliases: ["audio/mp4", "audio/x-m4a"], extensions: ["m4a"] },
  { name: "FLAC", mime: "audio/flac", aliases: ["audio/x-flac"], extensions: ["flac"] },
  { name: "OGG", mime: "audio/ogg", aliases: [], extensions: ["ogg", "oga"] },
  { name: "AIFF", mime: "audio/aiff", aliases: ["audio/x-aiff"], extensions: ["aiff", "aif", "aifc"] },
  { name: "WebM", mime: "audio/webm", aliases: [], extensions: ["webm"] },
  { name: "Opus", mime: "audio/opus", aliases: [], extensions: ["opus"] },
];

export const VOICE_SAMPLE_FORMATS = voiceFormats.map(({ name }) => name).join(", ");
export const VOICE_SAMPLE_ACCEPT = voiceFormats
  .flatMap(({ mime, aliases, extensions }) => [mime, ...aliases, ...extensions.map((extension) => `.${extension}`)])
  .join(",");
export const VOICE_SAMPLE_UNSUPPORTED = `Этот формат аудио не поддерживается. Доступные форматы: ${VOICE_SAMPLE_FORMATS}.`;

export function normalizeVoiceSampleMime(mime: unknown): string | null {
  if (typeof mime !== "string") return null;
  const baseMime = mime.split(";", 1)[0].trim().toLowerCase();
  return voiceFormats.find((format) => format.mime === baseMime || format.aliases.includes(baseMime))?.mime ?? null;
}

export function getVoiceSampleMime(mime: string, filename: string): string | null {
  const baseMime = mime.split(";", 1)[0].trim().toLowerCase();
  if (baseMime && baseMime !== "application/octet-stream") return normalizeVoiceSampleMime(mime);

  const extension = filename.toLowerCase().match(/\.([^.]+)$/)?.[1];
  return voiceFormats.find((format) => extension && format.extensions.includes(extension))?.mime ?? null;
}

export function readVoiceSample(value: unknown): { base64: string; mimeType?: string; byteLength: number } | null {
  if (typeof value !== "string") return null;
  const dataUrl = /^data:([^,]+);base64,/i.exec(value);
  const base64 = dataUrl ? value.slice(dataUrl[0].length) : value;
  if (!base64.length || base64.length % 4 !== 0) return null;

  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  if (/[^A-Za-z0-9+/]/.test(base64.slice(0, base64.length - padding))) return null;

  return { base64, mimeType: dataUrl?.[1], byteLength: base64.length / 4 * 3 - padding };
}

const analysisFields = ["gender", "timbre", "pitch", "accent", "closestVoice", "mimicPrompt"] as const;
const voiceIds = VOICES.map(({ id }) => id);

export const voiceAnalysisSchema = {
  type: "object",
  properties: {
    ...Object.fromEntries(analysisFields.map((field) => [field, { type: "string" }])),
    closestVoice: { type: "string", enum: voiceIds },
  },
  required: analysisFields,
  additionalProperties: false,
};

export function isVoiceAnalysis(value: unknown): value is NonNullable<UserVoiceProfile["analysis"]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const analysis = value as Record<string, unknown>;
  return Object.keys(analysis).length === analysisFields.length &&
    analysisFields.every((field) => typeof analysis[field] === "string" && analysis[field].trim().length > 0) &&
    voiceIds.includes(analysis.closestVoice as string);
}
