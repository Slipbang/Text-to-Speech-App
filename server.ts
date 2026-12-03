import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import path from "path";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import { ApiError, GoogleGenAI, Modality } from "@google/genai";
import "dotenv/config";
import {
  isVoiceAnalysis,
  MAX_VOICE_SAMPLE_BYTES,
  normalizeVoiceSampleMime,
  readVoiceSample,
  voiceAnalysisSchema,
  VOICE_SAMPLE_TOO_LARGE,
  VOICE_SAMPLE_UNSUPPORTED,
} from "./src/voiceAnalysis.ts";

const app = express();
const PORT = 3000;

// In-memory cache for synthesized audio to eliminate redundant Gemini API requests and avoid rate limits
interface CachedAudio {
  audioBase64: string;
  duration: number;
  timestamp: number;
}
const audioCache = new Map<string, CachedAudio>();
const MAX_CACHE_ENTRIES = 60;

function getAudioCacheKey(request: {
  models: string[];
  contents: Array<{ role: "user"; parts: SpeechPart[] }>;
  config: {
    responseModalities: Modality[];
    speechConfig: {
      voiceConfig: { prebuiltVoiceConfig: { voiceName: string } };
    };
  };
}): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(request))
    .digest("hex");
}

let cachedMp3Encoder: (typeof import("@breezystack/lamejs"))["Mp3Encoder"] | null = null;

async function getMp3Encoder() {
  if (cachedMp3Encoder) return cachedMp3Encoder;
  const lamejsModule = await import("@breezystack/lamejs");
  const Encoder = lamejsModule.Mp3Encoder || (lamejsModule as { default?: { Mp3Encoder?: typeof lamejsModule.Mp3Encoder } }).default?.Mp3Encoder;
  if (!Encoder) {
    throw new Error("Failed to load Mp3Encoder from @breezystack/lamejs");
  }
  cachedMp3Encoder = Encoder;
  return Encoder;
}

interface PcmAudio {
  data: Buffer;
  sampleRate: number;
  channels: number;
}

function getWavPcm(audioBuffer: Buffer): PcmAudio {
  if (audioBuffer.toString("ascii", 0, 4) !== "RIFF" || audioBuffer.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Gemini returned an invalid WAV audio response.");
  }

  let format: number | undefined;
  let channels: number | undefined;
  let sampleRate: number | undefined;
  let bitsPerSample: number | undefined;
  let pcmData: Buffer | undefined;

  for (let offset = 12; offset + 8 <= audioBuffer.length;) {
    const chunkName = audioBuffer.toString("ascii", offset, offset + 4);
    const chunkSize = audioBuffer.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkSize;
    if (chunkEnd > audioBuffer.length) {
      throw new Error("Gemini returned a truncated WAV audio response.");
    }

    if (chunkName === "fmt " && chunkSize >= 16) {
      format = audioBuffer.readUInt16LE(chunkStart);
      channels = audioBuffer.readUInt16LE(chunkStart + 2);
      sampleRate = audioBuffer.readUInt32LE(chunkStart + 4);
      bitsPerSample = audioBuffer.readUInt16LE(chunkStart + 14);
    } else if (chunkName === "data") {
      pcmData = audioBuffer.subarray(chunkStart, chunkEnd);
    }

    offset = chunkEnd + (chunkSize % 2);
  }

  if (format !== 1 || bitsPerSample !== 16 || channels !== 1 || !sampleRate || !pcmData?.length) {
    throw new Error("Gemini returned WAV audio in an unsupported format. Expected 16-bit PCM.");
  }

  return { data: pcmData, sampleRate, channels };
}

function getPcmAudio(audioBuffer: Buffer, mimeType: string | undefined): PcmAudio {
  const parameters = Object.fromEntries(
    (mimeType ?? "").split(";").slice(1).map((part) => {
      const [key, value] = part.split("=", 2);
      return [key.trim().toLowerCase(), value?.trim()];
    }).filter(([key, value]) => key && value)
  );
  const sampleRate = Number(parameters.rate ?? parameters.samplerate ?? 24000);
  const channels = Number(parameters.channels ?? 1);

  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || channels !== 1) {
    throw new Error("Gemini returned PCM audio with invalid audio parameters.");
  }

  return { data: audioBuffer, sampleRate, channels };
}

function getPcmSamples(pcm: PcmAudio): Int16Array {
  if (!pcm.data.length || pcm.data.length % 2 !== 0) {
    throw new Error("Gemini returned empty or incomplete 16-bit PCM audio.");
  }
  return new Int16Array(pcm.data.buffer, pcm.data.byteOffset, pcm.data.length / 2);
}

async function pcmToMp3Buffer(pcm: PcmAudio, kbps = 128): Promise<Buffer> {
  const samples = getPcmSamples(pcm);

  const Mp3Encoder = await getMp3Encoder();
  const encoder = new Mp3Encoder(pcm.channels, pcm.sampleRate, kbps);
  const maxBlockSize = 1152;
  const mp3Data: Buffer[] = [];

  for (let i = 0; i < samples.length; i += maxBlockSize) {
    const chunk = samples.subarray(i, i + maxBlockSize);
    const mp3buf = encoder.encodeBuffer(chunk);
    if (mp3buf.length > 0) {
      mp3Data.push(Buffer.from(mp3buf));
    }
  }

  const end = encoder.flush();
  if (end.length > 0) {
    mp3Data.push(Buffer.from(end));
  }

  return Buffer.concat(mp3Data);
}

async function geminiAudioToMp3(audioBuffer: Buffer, mimeType: string | undefined): Promise<{ mp3: Buffer; duration: number }> {
  const normalizedMime = mimeType?.toLowerCase().split(";")[0].trim() ?? "";
  if (normalizedMime && !["audio/wav", "audio/l16", "audio/pcm"].includes(normalizedMime)) {
    throw new Error(`Gemini returned unsupported audio format: ${mimeType || "unknown"}.`);
  }
  const isWav = normalizedMime === "audio/wav" || (!normalizedMime && audioBuffer.toString("ascii", 0, 4) === "RIFF");
  const pcm = isWav ? getWavPcm(audioBuffer) : getPcmAudio(audioBuffer, mimeType);
  const mp3 = await pcmToMp3Buffer(pcm);
  const duration = pcm.data.length / (pcm.sampleRate * pcm.channels * 2);
  return { mp3, duration };
}

function isGeminiQuotaError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 429;
}

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    hasApiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
  });
});

// IT-tailored product voiceover styles (crisp delivery without trailing colons)
const STYLE_PROMPTS: Record<string, string> = {
  demo: "Friendly, engaging, and articulate IT Product Manager delivery with natural, warm, clear, and inviting cadence.",
  tutorial: "Patient, clear, and informative technical instructor delivery guiding the user step-by-step through software features with crisp enunciation.",
  release: "Modern, enthusiastic, positive, and friendly energy announcing new software features and enhancements.",
  onboarding: "Warm, gentle, and supportive delivery welcoming new users to the digital platform with an inviting and helpful atmosphere.",
  tech_explainer: "Structured, precise, and articulate technical voice explaining architecture, APIs, and documentation cleanly and informatively.",
  support: "Calm, empathetic, friendly, and reassuring customer care tone addressing questions and assisting users.",
  natural: "Natural, friendly, clear, and informative conversational tone.",
  friendly: "Warm, welcoming, and friendly informative tone.",
};

const VOICES_CONFIG = [
  {
    id: "Kore",
    name: "Анна — Product Manager",
    gender: "Женский",
    trait: "Дружелюбный и ясный",
    description: "Теплый, открытый и приятный тембр для продуктовых демо и SaaS-инструкций.",
  },
  {
    id: "Zephyr",
    name: "Мария — Tech Explainer",
    gender: "Женский",
    trait: "Информативный и точный",
    description: "Четкая, современная подача для архитектурных обзоров, API и документации.",
  },
  {
    id: "Aoede",
    name: "Елена — Customer Success",
    gender: "Женский",
    trait: "Заботливый и мягкий",
    description: "Приветливый, поддерживающий голос для онбординга и обучающих скринкастов.",
  },
  {
    id: "Puck",
    name: "Алексей — Developer Advocate",
    gender: "Мужской",
    trait: "Динамичный и живой",
    description: "Энергичный, дружелюбный тембр для видео разработчикам и обзоров релизов.",
  },
  {
    id: "Charon",
    name: "Дмитрий — Solutions Architect",
    gender: "Мужской",
    trait: "Уверенный и солидный",
    description: "Глубокий, структурированный тон для B2B-продуктов и enterprise-решений.",
  },
  {
    id: "Fenrir",
    name: "Максим — Tech Lead / Demo",
    gender: "Мужской",
    trait: "Практичный и четкий",
    description: "Инженерный, деловой и доброжелательный голос для скринкастов ПО.",
  },
];

app.get("/api/config", (req, res) => {
  res.json({
    voices: VOICES_CONFIG,
    styles: Object.keys(STYLE_PROMPTS).map((key) => ({
      id: key,
      label: key.charAt(0).toUpperCase() + key.slice(1),
      promptPrefix: STYLE_PROMPTS[key],
    })),
  });
});

const analysisJson = express.json({
  // Allow the encoded sample plus room for the Data URL prefix and JSON envelope.
  limit: 4 * Math.ceil(MAX_VOICE_SAMPLE_BYTES / 3) + 4096,
});

const handleAnalysisBodyError: ErrorRequestHandler = (error, _req, res, next) => {
  if (error.status === 413) {
    res.status(413).json({ error: VOICE_SAMPLE_TOO_LARGE });
  } else if (error.status >= 400 && error.status < 500 && !res.headersSent) {
    res.status(error.status).json({ error: "Не удалось прочитать запрос с образцом. Загрузите аудио ещё раз." });
  } else {
    next(error);
  }
};

const analyzeVoice: RequestHandler = async (req, res) => {
  const { audioBase64, mimeType } = req.body ?? {};
  const sample = readVoiceSample(audioBase64);
  if (!sample) {
    return res.status(400).json({ error: "Не удалось прочитать аудиообразец. Загрузите файл ещё раз." });
  }
  if (sample.byteLength > MAX_VOICE_SAMPLE_BYTES) {
    return res.status(413).json({ error: VOICE_SAMPLE_TOO_LARGE });
  }

  const cleanMime = normalizeVoiceSampleMime(mimeType === undefined ? (sample.mimeType ?? "audio/webm") : mimeType);
  if (!cleanMime || (sample.mimeType && normalizeVoiceSampleMime(sample.mimeType) !== cleanMime)) {
    return res.status(415).json({ error: VOICE_SAMPLE_UNSUPPORTED });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return res.status(503).json({ error: "Анализ голоса недоступен. На сервере не настроен ключ Gemini.", missingKey: true });
  }

  const prompt = `Listen attentively to this voice sample intended for voiceovers of IT company products, software tutorials, and feature demos.
Analyze this person's voice characteristics so that a speech synthesis model can emulate their voice in a friendly, clear, informative product presentation tone.
Determine:
1. Gender (Female, Male, or Neutral)
2. Timbre (e.g. warm, resonant, authoritative, friendly, calm, velvety, crisp)
3. Pitch (e.g. alto, mezzo-soprano, soprano, baritone, bass, tenor)
4. Accent & Pace (e.g. Russian native, calm measured, business friendly)
5. Closest Gemini voice model to use as acoustic base (choose strictly from: ${voiceAnalysisSchema.properties.closestVoice.enum.join(", ")})
6. A concise directorial prompt for the TTS engine to sound just like this speaker in an informative, friendly IT product context (e.g. "Speak with the friendly, authoritative Russian male voice of a tech leader, warm baritone timbre, clear articulate pacing, and approachable executive delivery.").

Return valid JSON matching the response schema with all fields filled in.`;

  let result: string | undefined;
  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
    const response = await ai.models.generateContent({
      model: "gemini-3.8-flash",
      contents: [{ role: "user", parts: [
        { inlineData: { mimeType: cleanMime, data: sample.base64 } },
        { text: prompt },
      ] }],
      config: { responseMimeType: "application/json", responseJsonSchema: voiceAnalysisSchema },
    });
    result = response.text;
  } catch (error) {
    const status = error instanceof ApiError ? error.status : undefined;
    console.warn("Gemini voice analysis request failed", status ?? "without an HTTP status");
    if (status === 400) {
      return res.status(400).json({ error: "Gemini отклонил аудиообразец. Попробуйте другой файл или запись." });
    }
    if (status === 429) {
      return res.status(429).json({ error: "Лимит запросов Gemini исчерпан. Попробуйте позже." });
    }
    if (status === 413) {
      return res.status(413).json({ error: VOICE_SAMPLE_TOO_LARGE });
    }
    return res.status(502).json({ error: "Gemini сейчас не может проанализировать голос. Попробуйте позже." });
  }

  let analysis: unknown;
  try {
    analysis = result ? JSON.parse(result) : null;
  } catch {
    return res.status(502).json({ error: "Gemini вернул ответ в неверном формате. Повторите анализ." });
  }
  if (!isVoiceAnalysis(analysis)) {
    return res.status(502).json({ error: "Gemini вернул пустой или неполный анализ. Повторите попытку." });
  }
  return res.json({ success: true, analysis });
};

app.post("/api/analyze-voice", analysisJson, analyzeVoice, handleAnalysisBodyError);

app.use(express.json({ limit: "25mb" }));

// Vocal burst and pause tag replacements for natural speech synthesis
const VOCAL_BURSTS_MAP: Record<string, string> = {
  "смех": "<laugh>",
  "смешок": "<laugh>",
  "вздох": "<sigh>",
  "вдох": "<breath>",
  "кашель": "<cough>",
  "покашливание": "<cough>",
  "пауза": "... ",
  "короткая пауза": ", ",
  "длинная пауза": "... ... ",
};

// Emotion and delivery style directives
const EMOTIONS_STYLE_MAP: Record<string, string> = {
  "радостно": "joyful, cheerful, and bright smiling delivery",
  "радость": "joyful, cheerful delivery",
  "весело": "upbeat, happy, and enthusiastic delivery",
  "грустно": "gentle, melancholic, and solemn tone",
  "печально": "somber and sorrowful delivery",
  "злость": "firm, intense, and sharp tone",
  "сердито": "irritated, sharp, and strict tone",
  "удивление": "surprised, amazed, with an astonished inflection",
  "удивленно": "astonished and wondering tone",
  "нежно": "gentle, tender, with warm soft affection",
  "мягко": "softly and reassuringly",
  "иронично": "ironic, sarcastic tone with a subtle smirk",
  "саркастично": "wry, sarcastic, playful irony",
  "бодро": "energetic, lively, and dynamic pace",
  "энергично": "energetic, spirited, and vibrant delivery",
  "спокойно": "calm, steady, and reassuring tone",
  "уверенно": "confident, authoritative, and assured executive tone",
  "воодушевленно": "inspiring, enthusiastic, and uplifted delivery",
  "задумчиво": "thoughtful, reflective, and contemplative cadence",
  "с гордостью": "proud, dignified, and pleased tone",
  "с улыбкой": "warm smiling delivery with audible good mood",
  "разговорный тон": "casual, relaxed, everyday natural conversational pace",
  "разговорно": "casual and natural conversational cadence",
  "профессиональный тон": "crisp, formal, articulate, and authoritative business clarity",
  "деловой": "formal, concise, and professional tone",
  "официально": "formal, authoritative, and dignified delivery",
  "шёпот": "whispering quietly with an intimate soft breathy voice",
  "шепот": "whispering quietly with an intimate soft breathy voice",
  "шепотом": "whispering quietly with an intimate soft breathy voice",
  "громче": "noticeably louder with confident, projected volume",
  "тише": "noticeably quieter, gentle, and understated volume",
  "быстрее": "brisk and rapid tempo, fast energetic pace",
  "медленнее": "slow, deliberate, measured pacing",
};

interface SpeechPart {
  text: string;
  speechMetadata: {
    style: string;
  };
}

function processScriptForConsistentPitch(
  rawText: string,
  baseStyle: string,
  pitchMode: string = "stable",
  pitchLock: boolean = true
): SpeechPart[] {
  const emotionNotes: string[] = [];

  // Match bracketed or curly content: [tag] or {tag}
  const tagRegex = /[\[\{]([^\]\}]+)[\]\}]/g;

  let text = rawText.replace(tagRegex, (_match, inner) => {
    const key = inner.trim().toLowerCase();

    // 1. Known pause or sound effect: replace with inline acoustic tag
    if (Object.prototype.hasOwnProperty.call(VOCAL_BURSTS_MAP, key)) {
      return VOCAL_BURSTS_MAP[key];
    }

    // 2. Known emotional or delivery nuance: record for speechMetadata.style
    if (Object.prototype.hasOwnProperty.call(EMOTIONS_STYLE_MAP, key)) {
      emotionNotes.push(EMOTIONS_STYLE_MAP[key]);
      return " ";
    }

    // 3. CRITICAL: If it is NOT a known voice tag (e.g. [Регистрация], [ИНН], {токен}, [1], [Спам]),
    // DO NOT DELETE IT! Keep the inner text so user words are 100% preserved!
    return ` ${inner} `;
  });

  // Clean extra spaces, but keep all punctuation and words intact
  text = text.replace(/\s+/g, " ").trim();

  // If text is somehow empty, fall back
  if (!text) {
    text = "Здравствуйте!";
  }

  // 4. Mandatory Verbatim Directive: enforces 100% word-for-word delivery without paraphrasing or auto-correcting
  const VERBATIM_DIRECTIVE =
    "CRITICAL VERBATIM READING MANDATE: You are an exact voiceover narrator. Read the provided script 100% word-for-word, verbatim, exactly as written. DO NOT paraphrase, DO NOT rephrase, DO NOT summarize, DO NOT omit, and DO NOT add ANY words or phrases. DO NOT autocorrect grammar, change word forms, or alter endings (for example: if the text says 'Выбери', speak 'Выбери', never change it to 'Выберите'; if the text contains informal words, technical jargon, or acronyms like 'ИНН', 'ЭДО', pronounce them exactly as spelled). Speak every single word faithfully and accurately.";

  // 5. Construct strict pitch stability and register lock directives
  let pitchDirective =
    "STRICT PITCH STABILITY: Maintain an unwavering, strictly uniform, and rock-solid vocal pitch, fundamental frequency (F0), and register across the entire narration from beginning to end. Keep the voice grounded, natural, and steady. Absolutely do not drift into higher pitch, do not shift to a higher head register, and ensure zero pitch elevation or vocal cracking occurs.";

  if (pitchMode === "low") {
    pitchDirective =
      "PITCH CONTROL: Speak in a resonant, deep low-baritone pitch with warm chest resonance. Strictly maintain this exact low tonal height continuously throughout without rising or pitching up.";
  } else if (pitchMode === "medium") {
    pitchDirective =
      "PITCH CONTROL: Speak in a steady, natural medium pitch with consistent vocal height across all sentences.";
  } else if (pitchMode === "high") {
    pitchDirective =
      "PITCH CONTROL: Speak in a clear, bright higher pitch, maintaining unwavering consistency without sudden cracks or register jumps.";
  }

  if (pitchLock) {
    pitchDirective +=
      " Keep the vocal pitch level completely flat and consistent at all pause transitions, with zero pitch jumps.";
  }

  const styleParts = [VERBATIM_DIRECTIVE, baseStyle, pitchDirective];
  if (emotionNotes.length > 0) {
    styleParts.push(
      `Subtly reflect delivery nuances (${Array.from(new Set(emotionNotes)).slice(0, 4).join(", ")}) while strictly maintaining verbatim accuracy and stable vocal pitch`
    );
  }

  return [
    {
      text,
      speechMetadata: {
        style: styleParts.filter(Boolean).join(". "),
      },
    },
  ];
}

// Text-to-speech generation endpoint using gemini-3.8-flash-tts
app.post("/api/tts", async (req, res) => {
  try {
    const {
      text,
      voice = "Kore",
      style = "demo",
      customPrompt,
      userProfile,
      pitch = "stable",
      pitchLock = true,
    } = req.body;

    if (!text || typeof text !== "string" || text.trim().length === 0) {
      return res.status(400).json({ error: "Text is required." });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        error: "GEMINI_API_KEY is not configured in the environment. Please check the Secrets panel.",
        missingKey: true,
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    // Check if voice is user's custom recorded or uploaded voice (e.g. boss voice)
    const isCustomVoice = voice === "my_voice" || voice.startsWith("custom_") || Boolean(userProfile);
    let effectiveVoice = voice;
    let voiceMimicInstruction = "";

    if (isCustomVoice && userProfile?.analysis) {
      effectiveVoice = userProfile.analysis.closestVoice || "Charon";
      voiceMimicInstruction = `Emulate this speaker: ${userProfile.analysis.mimicPrompt}. Gender: ${userProfile.analysis.gender}, Timbre: ${userProfile.analysis.timbre}. Friendly, clear, and informative product voiceover tone`;
    }

    const validVoices = ["Kore", "Puck", "Charon", "Fenrir", "Aoede", "Zephyr"];
    const selectedVoice = validVoices.includes(effectiveVoice) ? effectiveVoice : "Kore";

    // Base directorial style
    const baseStylePrefix = customPrompt?.trim() || STYLE_PROMPTS[style] || STYLE_PROMPTS.demo;
    const combinedBaseStyle = [baseStylePrefix, voiceMimicInstruction].filter(Boolean).join(". ");

    // Process script into the same payload used for cache identity and generation.
    const speechParts = processScriptForConsistentPitch(
      text.trim(),
      combinedBaseStyle,
      pitch,
      pitchLock
    );
    const modelsToTry = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];
    const generationConfig = {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: selectedVoice },
        },
      },
    };
    const generationRequest = {
      contents: [{ role: "user" as const, parts: speechParts }],
      config: generationConfig,
    };

    // The profile's effective instructions are embedded in speechParts, so profile audio
    // samples and unrelated metadata do not need to be sent to the synthesis API.
    const cacheKey = getAudioCacheKey({
      models: modelsToTry,
      contents: generationRequest.contents,
      config: generationConfig,
    });
    if (audioCache.has(cacheKey)) {
      const cached = audioCache.get(cacheKey)!;
      return res.json({
        success: true,
        audioBase64: cached.audioBase64,
        mimeType: "audio/mp3",
        format: "mp3",
        duration: cached.duration,
        voice: isCustomVoice ? (userProfile?.name || "Голос начальника") : selectedVoice,
        style,
        cached: true,
      });
    }

    // Use lightweight high-throughput TTS first, then fall back to the full TTS model.
    let mp3Buffer: Buffer | null = null;
    let roundedDuration = 0;
    let sawQuotaError = false;
    let sawAudioLessResponse = false;

    for (const modelName of modelsToTry) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const response = await ai.models.generateContent({
            model: modelName,
            ...generationRequest,
          });

          const audioPart = response.candidates
            ?.flatMap((candidate) => candidate.content?.parts ?? [])
            .find((part) => part.inlineData?.data);
          if (!audioPart?.inlineData?.data) {
            sawAudioLessResponse = true;
            break;
          }

          try {
            const audioBuffer = Buffer.from(audioPart.inlineData.data, "base64");
            const convertedAudio = await geminiAudioToMp3(audioBuffer, audioPart.inlineData.mimeType);
            if (!convertedAudio.mp3.length) {
              throw new Error("The audio encoder returned an empty MP3.");
            }
            mp3Buffer = convertedAudio.mp3;
            roundedDuration = Math.round(convertedAudio.duration * 10) / 10;
          } catch {
            // Try the fallback model when the response cannot be converted into usable audio.
          }
          break;
        } catch (error) {
          if (isGeminiQuotaError(error)) {
            sawQuotaError = true;
            if (attempt < 2) {
              // Wait 1.5s before retry
              await new Promise((r) => setTimeout(r, 1500));
              continue;
            }
          }
          break;
        }
      }

      if (mp3Buffer) break;
    }

    if (!mp3Buffer) {
      if (sawQuotaError) {
        return res.status(429).json({
          error: "Превышен лимит запросов Gemini API. Подождите и повторите озвучивание.",
          isRateLimit: true,
        });
      }
      return res.status(502).json({
        error: sawAudioLessResponse
          ? "Gemini завершил синтез без аудиоданных. Повторите попытку."
          : "Gemini не смог подготовить аудиофайл. Повторите попытку.",
        isRateLimit: false,
      });
    }

    const audioBase64 = mp3Buffer.toString("base64");

    // Cache the synthesized audio in memory
    if (audioCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = audioCache.keys().next().value;
      if (oldestKey) audioCache.delete(oldestKey);
    }
    audioCache.set(cacheKey, {
      audioBase64,
      duration: roundedDuration,
      timestamp: Date.now(),
    });

    return res.json({
      success: true,
      audioBase64,
      mimeType: "audio/mp3",
      format: "mp3",
      duration: roundedDuration,
      voice: isCustomVoice ? (userProfile?.name || "Голос начальника") : selectedVoice,
      style,
    });
  } catch (error: unknown) {
    console.error("TTS generation error:", error);
    const isRateLimit = isGeminiQuotaError(error);
    return res.status(isRateLimit ? 429 : 502).json({
      error: isRateLimit
        ? "Превышен лимит запросов Gemini API. Подождите и повторите озвучивание."
        : "Не удалось подготовить аудиофайл через Gemini. Повторите попытку.",
      isRateLimit,
    });
  }
});

// Start server
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
