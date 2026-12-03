import { useState, useEffect, useRef } from "react";
import { VoiceSelector } from "./components/VoiceSelector";
import { StyleSelector } from "./components/StyleSelector";
import { TextInputArea } from "./components/TextInputArea";
import { AudioPlayerBar } from "./components/AudioPlayerBar";
import { ClipHistory } from "./components/ClipHistory";
import { AddVoiceModal } from "./components/AddVoiceModal";
import { TextHistory } from "./components/TextHistory";
import { SAMPLE_PRESETS, VOICES, VOICE_STYLES, DEFAULT_TEXT_HISTORY } from "./constants";
import { TTSHistoryItem, SamplePreset, UserVoiceProfile, TextHistoryItem, VoicePreferences } from "./types";
import {
  Volume2,
  Sparkles,
  Loader2,
  AlertCircle,
  Cpu,
  Laptop,
  Upload,
  Plus,
  Briefcase,
  CheckCircle2,
} from "lucide-react";

const DEFAULT_PREFERENCES: VoicePreferences = {
  voice: "Zephyr",
  style: "tutorial",
  pitch: "stable",
  pitchLock: true,
  customInstruction: "",
  playbackRate: 1.0,
  engine: "gemini",
};

const getSavedVoicePreferences = (): VoicePreferences => {
  try {
    const raw = localStorage.getItem("tts_voice_preferences");
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        voice: typeof parsed.voice === "string" ? parsed.voice : DEFAULT_PREFERENCES.voice,
        style: typeof parsed.style === "string" ? parsed.style : DEFAULT_PREFERENCES.style,
        pitch: typeof parsed.pitch === "string" ? parsed.pitch : DEFAULT_PREFERENCES.pitch,
        pitchLock: typeof parsed.pitchLock === "boolean" ? parsed.pitchLock : DEFAULT_PREFERENCES.pitchLock,
        customInstruction:
          typeof parsed.customInstruction === "string"
            ? parsed.customInstruction
            : DEFAULT_PREFERENCES.customInstruction,
        playbackRate:
          typeof parsed.playbackRate === "number"
            ? parsed.playbackRate
            : DEFAULT_PREFERENCES.playbackRate,
        engine:
          parsed.engine === "browser" || parsed.engine === "gemini"
            ? parsed.engine
            : DEFAULT_PREFERENCES.engine,
      };
    }
  } catch (e) {
    console.error("Failed to load voice preferences:", e);
  }
  return DEFAULT_PREFERENCES;
};

export default function App() {
  const initialPrefs = useRef<VoicePreferences>(getSavedVoicePreferences()).current;

  // Saved Text History & Library
  const [textHistory, setTextHistory] = useState<TextHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem("tts_saved_text_history");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error(e);
    }
    return DEFAULT_TEXT_HISTORY;
  });

  // TTS State: initialized from persistent storage or default text
  const [text, setText] = useState<string>(() => {
    try {
      const savedDraft = localStorage.getItem("tts_current_draft_text");
      if (savedDraft && savedDraft.trim().length > 0) return savedDraft;
    } catch (e) {
      console.error(e);
    }
    return DEFAULT_TEXT_HISTORY[0]?.text || "";
  });

  // Voice, Style, Pitch, and Prosody settings (persisted across app restarts)
  const [selectedVoice, setSelectedVoice] = useState<string>(initialPrefs.voice);
  const [selectedStyle, setSelectedStyle] = useState<string>(initialPrefs.style);
  const [selectedPitch, setSelectedPitch] = useState<string>(initialPrefs.pitch);
  const [pitchLock, setPitchLock] = useState<boolean>(initialPrefs.pitchLock);
  const [customInstruction, setCustomInstruction] = useState<string>(initialPrefs.customInstruction);
  const [playbackRate, setPlaybackRate] = useState<number>(initialPrefs.playbackRate);
  const [engine, setEngine] = useState<"gemini" | "browser">(initialPrefs.engine);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Automatically save voice preferences whenever any voice/style/pitch parameter changes
  useEffect(() => {
    try {
      const prefs: VoicePreferences = {
        voice: selectedVoice,
        style: selectedStyle,
        pitch: selectedPitch,
        pitchLock,
        customInstruction,
        playbackRate,
        engine,
      };
      localStorage.setItem("tts_voice_preferences", JSON.stringify(prefs));
    } catch (e) {
      console.error("Failed to save voice preferences to localStorage:", e);
    }
  }, [
    selectedVoice,
    selectedStyle,
    selectedPitch,
    pitchLock,
    customInstruction,
    playbackRate,
    engine,
  ]);

  // Automatically persist draft text
  useEffect(() => {
    try {
      localStorage.setItem("tts_current_draft_text", text);
    } catch (e) {
      console.error(e);
    }
  }, [text]);

  // Custom User Voice Profiles (e.g. boss voice from uploaded file, recorded voice, etc.)
  const [userVoiceProfiles, setUserVoiceProfiles] = useState<UserVoiceProfile[]>(() => {
    try {
      const savedList = localStorage.getItem("tts_user_voice_profiles");
      if (savedList) return JSON.parse(savedList);
      const oldSingle = localStorage.getItem("tts_user_voice_profile");
      if (oldSingle) return [JSON.parse(oldSingle)];
      return [];
    } catch {
      return [];
    }
  });

  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState<boolean>(false);
  const [editingVoiceProfile, setEditingVoiceProfile] = useState<UserVoiceProfile | null>(null);
  const [hasServerKey, setHasServerKey] = useState<boolean | null>(null);

  // Audio & Playback State
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRateLimited, setIsRateLimited] = useState<boolean>(false);
  const [rateLimitCountdown, setRateLimitCountdown] = useState<number | null>(null);
  const [currentAudioUrl, setCurrentAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [history, setHistory] = useState<TTSHistoryItem[]>(() => {
    try {
      const savedHistory = localStorage.getItem("tts_audio_clip_history");
      if (savedHistory) return JSON.parse(savedHistory);
    } catch {}
    return [];
  });
  const [activeClipId, setActiveClipId] = useState<string | null>(null);

  // Rate limit countdown timer
  useEffect(() => {
    if (rateLimitCountdown === null || rateLimitCountdown <= 0) return;
    const timer = setInterval(() => {
      setRateLimitCountdown((prev) => {
        if (prev === null || prev <= 1) return null;
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [rateLimitCountdown]);

  // Persist history clips
  useEffect(() => {
    try {
      localStorage.setItem("tts_audio_clip_history", JSON.stringify(history.slice(0, 10)));
    } catch (e) {
      try {
        const lightweight = history.slice(0, 10).map((h) => ({ ...h, audioBase64: undefined }));
        localStorage.setItem("tts_audio_clip_history", JSON.stringify(lightweight));
      } catch {}
    }
  }, [history]);

  // Web Speech synthesis ref
  const synthRef = useRef<SpeechSynthesis | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  // Check server health and API key presence on mount
  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((data) => {
        setHasServerKey(data.hasApiKey);
      })
      .catch(() => {
        setHasServerKey(false);
      });

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      synthRef.current = window.speechSynthesis;
    }
  }, []);

  const handleSaveVoiceProfile = (profile: UserVoiceProfile) => {
    setUserVoiceProfiles((prev) => {
      const existingIdx = prev.findIndex((p) => p.id === profile.id);
      let updated: UserVoiceProfile[];
      if (existingIdx >= 0) {
        updated = [...prev];
        updated[existingIdx] = profile;
      } else {
        updated = [profile, ...prev];
      }
      try {
        localStorage.setItem("tts_user_voice_profiles", JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });

    setSelectedVoice(profile.id);
    setErrorMessage(null);
  };

  const handleDeleteVoiceProfile = (id: string) => {
    setUserVoiceProfiles((prev) => {
      const updated = prev.filter((p) => p.id !== id);
      try {
        localStorage.setItem("tts_user_voice_profiles", JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });

    if (selectedVoice === id) {
      setSelectedVoice("Kore");
    }
  };

  const handleOpenVoiceModal = (profile?: UserVoiceProfile) => {
    setEditingVoiceProfile(profile || null);
    setIsVoiceModalOpen(true);
  };

  // Handle Preset application
  const handleApplyPreset = (preset: SamplePreset) => {
    setText(preset.text);
    if (preset.recommendedVoice) {
      setSelectedVoice(preset.recommendedVoice);
    }
    if (preset.recommendedStyle) {
      setSelectedStyle(preset.recommendedStyle);
    }
    setErrorMessage(null);
  };

  // Save text to persistent history
  const saveTextToHistory = (
    scriptText: string,
    customTitle?: string,
    source: "manual" | "file" | "preset" = "manual"
  ) => {
    const trimmed = scriptText.trim();
    if (!trimmed) return;

    setTextHistory((prev) => {
      const existingIdx = prev.findIndex((item) => item.text.trim() === trimmed);
      const charCount = trimmed.length;
      const wordCount = trimmed.split(/\s+/).length;
      const tagsCount = (trimmed.match(/[\[\{][^\]\}]+[\]\}]/g) || []).length;

      let derivedTitle = customTitle;
      if (!derivedTitle) {
        const firstLine = trimmed.split("\n")[0].replace(/[\[\{][^\]\}]*[\]\}]/g, "").trim();
        derivedTitle = firstLine.slice(0, 50) || "Сценарий озвучки";
        if (firstLine.length > 50) derivedTitle += "...";
      }

      let updated: TextHistoryItem[];
      if (existingIdx >= 0) {
        const existing = prev[existingIdx];
        const updatedItem: TextHistoryItem = {
          ...existing,
          title: customTitle || existing.title,
          createdAt: Date.now(),
          source: source || existing.source,
          tagsCount,
        };
        updated = [updatedItem, ...prev.filter((_, idx) => idx !== existingIdx)];
      } else {
        const newItem: TextHistoryItem = {
          id: `text-${Date.now()}`,
          title: derivedTitle,
          text: trimmed,
          charCount,
          wordCount,
          tagsCount,
          createdAt: Date.now(),
          isFavorite: false,
          source,
        };
        updated = [newItem, ...prev.slice(0, 49)];
      }

      try {
        localStorage.setItem("tts_saved_text_history", JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
  };

  const handleSelectHistoryText = (selectedScript: string) => {
    setText(selectedScript);
    setErrorMessage(null);
    showToast("Текст загружен в редактор!");
    const textInputEl = document.getElementById("text-input-section");
    if (textInputEl) {
      textInputEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleSelectAndSpeakHistoryText = (selectedScript: string) => {
    setText(selectedScript);
    setErrorMessage(null);
    setTimeout(() => {
      handleSpeakWithText(selectedScript);
    }, 50);
  };

  const handleDeleteHistoryItem = (id: string) => {
    setTextHistory((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      try {
        localStorage.setItem("tts_saved_text_history", JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
    showToast("Текст удален из истории");
  };

  const handleToggleFavoriteText = (id: string) => {
    setTextHistory((prev) => {
      const updated = prev.map((item) =>
        item.id === id ? { ...item, isFavorite: !item.isFavorite } : item
      );
      try {
        localStorage.setItem("tts_saved_text_history", JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
  };

  const handleUpdateTextTitle = (id: string, newTitle: string) => {
    setTextHistory((prev) => {
      const updated = prev.map((item) =>
        item.id === id ? { ...item, title: newTitle } : item
      );
      try {
        localStorage.setItem("tts_saved_text_history", JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
    showToast("Название обновлено");
  };

  const handleClearTextHistory = () => {
    if (window.confirm("Вы уверены, что хотите очистить всю историю текстов?")) {
      setTextHistory([]);
      try {
        localStorage.removeItem("tts_saved_text_history");
      } catch (e) {
        console.error(e);
      }
      showToast("История текстов очищена");
    }
  };

  const handleUploadTextFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content && content.trim()) {
        const titleWithoutExt = file.name.replace(/\.[^/.]+$/, "");
        setText(content);
        saveTextToHistory(content, titleWithoutExt, "file");
        showToast(`Файл «${file.name}» успешно загружен в редактор!`);
        const textInputEl = document.getElementById("text-input-section");
        if (textInputEl) {
          textInputEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleSaveCurrentText = () => {
    if (!text.trim()) return;
    saveTextToHistory(text, undefined, "manual");
    showToast("Текущий текст сохранен в историю!");
  };

  const handleScrollToTextHistory = () => {
    const el = document.getElementById("text-history-container");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Find active profile if custom voice is selected
  const activeCustomProfile = userVoiceProfiles.find((p) => p.id === selectedVoice);

  // Synthesize and Speak
  const handleSpeakWithText = async (overrideText?: string, overrideEngine?: "gemini" | "browser") => {
    const textToSpeak = (overrideText ?? text).trim();
    if (!textToSpeak) {
      setErrorMessage("Пожалуйста, введите или выберите текст для озвучки.");
      return;
    }

    // Auto-save to text history
    saveTextToHistory(textToSpeak);

    setErrorMessage(null);
    setIsLoading(true);

    // Stop any ongoing playback
    if (synthRef.current) {
      synthRef.current.cancel();
    }
    setIsPlaying(false);

    const activeEngine = overrideEngine || engine;

    if (activeEngine === "browser") {
      // Browser Web Speech API
      try {
        if (!synthRef.current) {
          throw new Error("Синтез речи не поддерживается в этом браузере.");
        }

        // Convert only recognized voice tags, preserving all user words (e.g. [Регистрация] -> Регистрация)
        const cleanText = textToSpeak
          .replace(/[\[\{]([^\]\}]+)[\]\}]/g, (_match, inner) => {
            const key = inner.trim().toLowerCase();
            if (key === "пауза" || key === "длинная пауза") return " ... ";
            if (key === "короткая пауза") return " , ";
            if (
              [
                "радостно", "радость", "весело", "грустно", "печально", "злость",
                "удивление", "нежно", "иронично", "разговорный тон", "профессиональный тон",
                "шёпот", "шепот", "громче", "тише", "быстрее", "медленнее",
                "спокойно", "уверенно", "бодро", "энергично", "смех", "вздох", "вдох", "кашель"
              ].includes(key)
            ) {
              return " ";
            }
            // Keep user text (e.g. [Регистрация], [ИНН], {клиент})
            return ` ${inner} `;
          })
          .replace(/\s+/g, " ")
          .trim();

        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.rate = playbackRate;

        utterance.onstart = () => {
          setIsPlaying(true);
          setIsLoading(false);
        };
        utterance.onend = () => {
          setIsPlaying(false);
        };
        utterance.onerror = (e) => {
          console.error("SpeechSynthesis error:", e);
          setIsPlaying(false);
          setIsLoading(false);
        };

        utteranceRef.current = utterance;
        synthRef.current.speak(utterance);

        const newClipId = `clip-${Date.now()}`;
        const newHistoryItem: TTSHistoryItem = {
          id: newClipId,
          text: textToSpeak,
          voice: activeCustomProfile ? activeCustomProfile.name : selectedVoice,
          style: selectedStyle,
          timestamp: Date.now(),
          duration: Math.max(1, Math.round(textToSpeak.split(" ").length / 2.5)),
          format: "mp3",
          engine: "browser",
        };

        setHistory((prev) => [newHistoryItem, ...prev.slice(0, 9)]);
        setActiveClipId(newClipId);
      } catch (err: any) {
        setErrorMessage(err.message || "Ошибка локального синтеза речи.");
        setIsLoading(false);
      }
      return;
    }

    // Gemini Server-Side TTS Engine producing MP3
    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: textToSpeak,
          voice: activeCustomProfile ? activeCustomProfile.analysis?.closestVoice || "Charon" : selectedVoice,
          style: selectedStyle,
          pitch: selectedPitch,
          pitchLock,
          customPrompt: customInstruction.trim() || undefined,
          userProfile: activeCustomProfile || undefined,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.audioBase64) {
        if (response.status === 429 || data.isRateLimit) {
          setIsRateLimited(true);
          setRateLimitCountdown(20);
        }
        throw new Error(data.error || "Не удалось сгенерировать речь.");
      }

      setIsRateLimited(false);
      setRateLimitCountdown(null);

      const audioUrl = `data:audio/mp3;base64,${data.audioBase64}`;
      setCurrentAudioUrl(audioUrl);

      const voiceLabel = activeCustomProfile
        ? activeCustomProfile.name
        : VOICES.find((v) => v.id === selectedVoice)?.name || selectedVoice;

      const newClipId = `clip-${Date.now()}`;
      const newHistoryItem: TTSHistoryItem = {
        id: newClipId,
        text: textToSpeak,
        voice: voiceLabel,
        style: selectedStyle,
        timestamp: Date.now(),
        audioUrl,
        audioBase64: data.audioBase64,
        duration: data.duration || 3,
        format: "mp3",
        engine: "gemini",
      };

      setHistory((prev) => [newHistoryItem, ...prev.slice(0, 9)]);
      setActiveClipId(newClipId);
      setIsLoading(false);

      // Auto-play generated audio
      setTimeout(() => {
        const audioEl = document.querySelector("#active-audio-player audio") as HTMLAudioElement;
        if (audioEl) {
          audioEl.currentTime = 0;
          audioEl.playbackRate = playbackRate;
          audioEl.play().catch(console.error);
          setIsPlaying(true);
        }
      }, 50);
    } catch (err: any) {
      console.error("Speech synthesis request failed:", err);
      const isLimit =
        err?.message?.includes("429") ||
        err?.message?.includes("лимит") ||
        err?.message?.includes("quota") ||
        err?.message?.includes("RESOURCE_EXHAUSTED");
      if (isLimit) {
        setIsRateLimited(true);
        setRateLimitCountdown((prev) => (prev !== null && prev > 0 ? prev : 20));
      }
      setErrorMessage(
        err.message ||
          "Не удалось сгенерировать речь через Gemini TTS. Пожалуйста, повторите попытку через несколько секунд."
      );
      setIsLoading(false);
    }
  };

  const handleSpeak = () => handleSpeakWithText();

  // Play clip from history
  const handlePlayClip = (item: TTSHistoryItem) => {
    setActiveClipId(item.id);
    setSelectedStyle(item.style);

    if (item.audioUrl) {
      setCurrentAudioUrl(item.audioUrl);
      setTimeout(() => {
        const audioEl = document.querySelector("#active-audio-player audio") as HTMLAudioElement;
        if (audioEl) {
          audioEl.currentTime = 0;
          audioEl.playbackRate = playbackRate;
          audioEl.play().catch(console.error);
          setIsPlaying(true);
        }
      }, 50);
    } else if (item.engine === "browser") {
      setText(item.text);
      if (synthRef.current) {
        synthRef.current.cancel();
        const cleanText = item.text.replace(/\[[^\]]+\]/g, "");
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.rate = playbackRate;
        utterance.onstart = () => setIsPlaying(true);
        utterance.onend = () => setIsPlaying(false);
        synthRef.current.speak(utterance);
      }
    }
  };

  const handleDeleteClip = (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
    if (activeClipId === id) {
      setActiveClipId(null);
    }
  };

  const handleClearHistory = () => {
    setHistory([]);
    setActiveClipId(null);
    try {
      localStorage.removeItem("tts_audio_clip_history");
    } catch {}
  };

  const currentVoiceObj = activeCustomProfile
    ? {
        name: activeCustomProfile.name,
        trait: activeCustomProfile.analysis?.timbre || "Пользовательский тембр",
      }
    : VOICES.find((v) => v.id === selectedVoice) || VOICES[0];

  const currentStyleObj = VOICE_STYLES.find((s) => s.id === selectedStyle) || VOICE_STYLES[0];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between text-slate-900 selection:bg-indigo-500 selection:text-white">
      {/* App Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-xs">
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight leading-tight">
                  Озвучка для ИТ-продуктов
                </h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800">
                  MP3
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium">
                Дружелюбный информативный синтез, голос начальника и теги интонаций
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              id="header-btn-record-voice"
              onClick={() => handleOpenVoiceModal()}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
            >
              <Upload className="w-3.5 h-3.5 text-indigo-600" />
              <span>Залить голос начальника</span>
            </button>

            {/* Engine Selector */}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                id="engine-btn-gemini"
                onClick={() => {
                  setEngine("gemini");
                  setErrorMessage(null);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  engine === "gemini"
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Cpu className="w-3.5 h-3.5 text-indigo-600" />
                <span>Gemini MP3</span>
              </button>

              <button
                type="button"
                id="engine-btn-browser"
                onClick={() => {
                  setEngine("browser");
                  setErrorMessage(null);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  engine === "browser"
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Laptop className="w-3.5 h-3.5 text-slate-500" />
                <span>Устройство</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-6 space-y-6 flex-1">
        {/* Error Alert */}
        {errorMessage && (
          <div
            id="error-banner"
            className={`p-4 rounded-xl border text-xs flex items-start gap-3 shadow-xs ${
              isRateLimited
                ? "bg-amber-50/95 border-amber-300 text-amber-950"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            <AlertCircle
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                isRateLimited ? "text-amber-600" : "text-rose-600"
              }`}
            />
            <div className="flex-1 space-y-2">
              <span className="font-semibold block text-sm">
                {isRateLimited ? "Временный лимит запросов Gemini API" : "Внимание"}
              </span>
              <p className="leading-relaxed opacity-95">{errorMessage}</p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={Boolean(rateLimitCountdown && rateLimitCountdown > 0) || isLoading}
                  onClick={() => {
                    setErrorMessage(null);
                    handleSpeakWithText(text, "gemini");
                  }}
                  className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-medium text-xs flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-white" />
                  <span>
                    {rateLimitCountdown && rateLimitCountdown > 0
                      ? `Повторить озвучку (${rateLimitCountdown} сек)`
                      : "Повторить озвучку"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Text Input Module with Tags */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <TextInputArea
            text={text}
            onChangeText={setText}
            onApplyPreset={handleApplyPreset}
            playbackRate={playbackRate}
            onChangePlaybackRate={setPlaybackRate}
            textHistoryCount={textHistory.length}
            onOpenTextHistory={handleScrollToTextHistory}
            onUploadFile={handleUploadTextFile}
            onSaveCurrentText={handleSaveCurrentText}
          />
        </div>

        {/* Saved Text History & Library Module */}
        <div id="text-history-container" className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <TextHistory
            items={textHistory}
            onSelectText={handleSelectHistoryText}
            onSelectAndSpeak={handleSelectAndSpeakHistoryText}
            onDeleteItem={handleDeleteHistoryItem}
            onToggleFavorite={handleToggleFavoriteText}
            onUpdateTitle={handleUpdateTextTitle}
            onClearHistory={handleClearTextHistory}
            onUploadFile={handleUploadTextFile}
            onSaveCurrentText={handleSaveCurrentText}
            currentTextLength={text.trim().length}
          />
        </div>

        {/* Voice Selection Module with Upload/Custom Voices and IT Voices */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <VoiceSelector
            selectedVoice={selectedVoice}
            onSelectVoice={(v) => {
              setSelectedVoice(v);
              setErrorMessage(null);
            }}
            userVoiceProfiles={userVoiceProfiles}
            onOpenVoiceModal={handleOpenVoiceModal}
            onDeleteProfile={handleDeleteVoiceProfile}
          />
        </div>

        {/* Voice Style Module (IT Demos, Tutorials, Releases) */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <StyleSelector
            selectedStyle={selectedStyle}
            onSelectStyle={(s) => {
              setSelectedStyle(s);
              setErrorMessage(null);
            }}
            customInstruction={customInstruction}
            onChangeCustomInstruction={setCustomInstruction}
            selectedPitch={selectedPitch}
            onChangePitch={setSelectedPitch}
            pitchLock={pitchLock}
            onTogglePitchLock={setPitchLock}
          />
        </div>

        {/* Action Button */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
            <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" />
            <span>
              Голос: <strong className="text-slate-800">{currentVoiceObj?.name}</strong> • Стиль:{" "}
              <strong className="text-indigo-600">{currentStyleObj?.label}</strong> • Высота:{" "}
              <strong className="text-slate-800">
                {selectedPitch === "stable"
                  ? "Стабильная"
                  : selectedPitch === "low"
                  ? "Баритон (низкий)"
                  : selectedPitch === "high"
                  ? "Звонкая"
                  : "Естественная"}
              </strong> • Формат: <strong className="text-emerald-700">MP3 128 kbps</strong>
            </span>
            <span className="text-[10px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
              Сохраняются
            </span>
          </div>

          <button
            type="button"
            id="btn-hear-spoken-aloud"
            onClick={handleSpeak}
            disabled={isLoading || !text.trim()}
            className="w-full sm:w-auto px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer min-w-[220px]"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Генерация MP3 речи...</span>
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4" />
                <span>Озвучить в MP3</span>
              </>
            )}
          </button>
        </div>

        {/* Live Audio Player & Visualizer */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-800 mb-3 tracking-tight flex items-center gap-1.5">
            <Volume2 className="w-4 h-4 text-indigo-600" />
            <span>Аудиоплеер и форма волны</span>
          </h3>
          <AudioPlayerBar
            audioUrl={currentAudioUrl}
            isPlaying={isPlaying}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onReplay={() => setIsPlaying(true)}
            voiceName={currentVoiceObj?.name}
            styleName={currentStyleObj?.label}
            playbackRate={playbackRate}
            format="mp3"
          />
        </div>

        {/* History of Spoken Clips */}
        <ClipHistory
          history={history}
          onPlayClip={handlePlayClip}
          onDeleteClip={handleDeleteClip}
          onClearHistory={handleClearHistory}
          activeClipId={activeClipId}
        />
      </main>

      {/* Add Voice Modal (Upload File or Record Mic) */}
      <AddVoiceModal
        isOpen={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        onSaveProfile={handleSaveVoiceProfile}
        editingProfile={editingVoiceProfile}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div
          id="app-toast-notification"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-slate-900/95 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold backdrop-blur-sm border border-slate-800 transition-all animate-bounce"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        <p>Озвучка для ИТ-продуктов: создание дружелюбных и информативных MP3-аудиодорожек с голосом руководства или команды.</p>
      </footer>
    </div>
  );
}
