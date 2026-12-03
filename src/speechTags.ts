// Shared vocal burst, pause, and emotion tag handling across editor preview,
// server-side Gemini synthesis, and browser Web Speech ("Устройство") playback.

export const PAUSE_TAGS_MAP: Record<string, string> = {
  "пауза": "... ",
  "короткая пауза": ", ",
  "длинная пауза": "... ... ",
};

export const SOUND_EFFECT_TAGS_MAP: Record<string, { gemini: string; preview: string }> = {
  "смех": { gemini: "<laugh>", preview: " 😆 " },
  "смешок": { gemini: "<laugh>", preview: " 😆 " },
  "вздох": { gemini: "<sigh>", preview: " 💨 " },
  "вдох": { gemini: "<breath>", preview: " 💨 " },
  "кашель": { gemini: "<cough>", preview: " 🗣️ " },
  "покашливание": { gemini: "<cough>", preview: " 🗣️ " },
};

export const VOCAL_BURSTS_MAP: Record<string, string> = {
  ...PAUSE_TAGS_MAP,
  ...Object.fromEntries(
    Object.entries(SOUND_EFFECT_TAGS_MAP).map(([key, value]) => [key, value.gemini])
  ),
};

export const EMOTIONS_STYLE_MAP: Record<string, string> = {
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

export type SpeechTextMode = "gemini" | "speech" | "preview";

export interface PreparedSpeechText {
  text: string;
  emotionNotes: string[];
}

const BRACKET_TAG_REGEX = /[\[\{]([^\]\}]+)[\]\}]/g;

export function prepareSpeechText(rawText: string, mode: SpeechTextMode): PreparedSpeechText {
  const emotionNotes: string[] = [];

  const replaced = rawText.replace(BRACKET_TAG_REGEX, (_match, inner: string) => {
    const key = inner.trim().toLowerCase();

    // 1. Pauses (shared across preview, Gemini, and browser speech)
    if (Object.prototype.hasOwnProperty.call(PAUSE_TAGS_MAP, key)) {
      return ` ${PAUSE_TAGS_MAP[key]} `;
    }

    // 2. Sound effects (Gemini uses acoustic tags, preview shows visual cues, Web Speech skips silently)
    if (Object.prototype.hasOwnProperty.call(SOUND_EFFECT_TAGS_MAP, key)) {
      if (mode === "gemini") return SOUND_EFFECT_TAGS_MAP[key].gemini;
      if (mode === "preview") return SOUND_EFFECT_TAGS_MAP[key].preview;
      return " ";
    }

    // 3. Emotion and delivery nuances (captured for Gemini metadata, omitted from spoken text)
    if (Object.prototype.hasOwnProperty.call(EMOTIONS_STYLE_MAP, key)) {
      emotionNotes.push(EMOTIONS_STYLE_MAP[key]);
      return " ";
    }

    // 4. Unknown bracketed or curly content (e.g. [Регистрация], {токен}) stays spoken word-for-word.
    return ` ${inner} `;
  });

  const text = replaced.replace(/\s+/g, " ").trim();
  return { text, emotionNotes };
}
