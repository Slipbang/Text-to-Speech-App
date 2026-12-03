export interface VoiceOption {
  id: string;
  name: string;
  gender: string;
  trait: string;
  description: string;
  accent?: string;
  color: string;
}

export interface VoiceStyle {
  id: string;
  label: string;
  description: string;
  iconName: string;
  badge: string;
}

export interface TTSHistoryItem {
  id: string;
  text: string;
  voice: string;
  style: string;
  timestamp: number;
  audioUrl?: string;
  audioBase64?: string;
  duration: number;
  format?: "mp3" | "wav";
  engine: "gemini" | "browser";
}

export interface SamplePreset {
  id: string;
  title: string;
  category: string;
  text: string;
  recommendedVoice: string;
  recommendedStyle: string;
}

export interface VoiceTag {
  id: string;
  tag: string;
  label: string;
  category: "emotion" | "delivery" | "sound" | "custom";
}

export interface UserVoiceProfile {
  id: string;
  name: string;
  role?: string;
  source: "upload" | "microphone";
  fileName?: string;
  audioBase64?: string;
  audioUrl?: string;
  createdAt: number;
  duration: number;
  analysis?: {
    gender: string;
    timbre: string;
    pitch: string;
    accent: string;
    closestVoice: string;
    mimicPrompt: string;
  };
}

export interface TextHistoryItem {
  id: string;
  title: string;
  text: string;
  charCount: number;
  wordCount: number;
  tagsCount: number;
  createdAt: number;
  isFavorite?: boolean;
  category?: string;
  source?: "manual" | "file" | "preset";
}

export interface VoicePreferences {
  voice: string;
  style: string;
  pitch: string;
  pitchLock: boolean;
  customInstruction: string;
  playbackRate: number;
  engine: "gemini" | "browser";
}

