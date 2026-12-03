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
import { prepareSpeechText } from "./speechTags";
import {
  loadClipHistory,
  loadDraft,
  loadProfiles,
  loadTextHistory,
  loadVoicePreferences,
  saveClipHistory,
  saveDraft,
  saveProfiles,
  saveTextHistory,
  saveVoicePreferences,
  storageWarnings,
} from "./storage";
import {
  Volume2,
  Sparkles,
  Loader2,
  AlertCircle,
  Cpu,
  Laptop,
  Upload,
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

function useAudioStorage<T>(
  key: "profiles" | "clips",
  load: () => Promise<T[]>,
  save: (items: T[]) => Promise<void>
) {
  const [items, setItems] = useState<T[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [hasError, setHasError] = useState(false);
  const loadedItems = useRef<T[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    load().then((saved) => {
      if (cancelled) return;
      loadedItems.current = saved;
      setItems(saved);
      setHasError(Boolean(storageWarnings[key]));
      setStatus("ready");
    }).catch(() => {
      if (cancelled) return;
      setHasError(true);
      setStatus("unavailable");
    });
    return () => { cancelled = true; };
  }, [key, load]);

  useEffect(() => {
    // Loading a list must not trigger a write, including when effects replay.
    if (status !== "ready" || items === loadedItems.current) return;
    let cancelled = false;
    save(items).then(
      () => { if (!cancelled) setHasError(false); },
      () => { if (!cancelled) setHasError(true); },
    );
    return () => { cancelled = true; };
  }, [items, save, status]);

  return [items, setItems, status === "loading", hasError] as const;
}

function useSaveLocalValue<T>(value: T, save: (value: T) => void) {
  const [hasError, setHasError] = useState(false);
  const previous = useRef(value);
  useEffect(() => {
    if (Object.is(previous.current, value)) return;
    previous.current = value;
    try {
      save(value);
      setHasError(false);
    } catch {
      setHasError(true);
    }
  }, [save, value]);
  return hasError;
}

export default function App() {
  const [initialPrefs] = useState(() => loadVoicePreferences(DEFAULT_PREFERENCES));

  // Saved Text History & Library
  const [textHistory, setTextHistory] = useState(() => loadTextHistory() ?? DEFAULT_TEXT_HISTORY);

  // TTS State: initialized from persistent storage or default text
  const [text, setText] = useState(() => loadDraft() ?? DEFAULT_TEXT_HISTORY[0]?.text ?? "");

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

  const [preferencesError, setPreferencesError] = useState(false);
  const lastSavedPreferences = useRef(initialPrefs);
  useEffect(() => {
    const prefs: VoicePreferences = {
      voice: selectedVoice,
      style: selectedStyle,
      pitch: selectedPitch,
      pitchLock,
      customInstruction,
      playbackRate,
      engine,
    };
    const previous = lastSavedPreferences.current;
    if (JSON.stringify(previous) === JSON.stringify(prefs)) return;
    try {
      saveVoicePreferences(prefs);
      lastSavedPreferences.current = prefs;
      setPreferencesError(false);
    } catch {
      setPreferencesError(true);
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

  const draftError = useSaveLocalValue(text, saveDraft);
  const textsError = useSaveLocalValue(textHistory, saveTextHistory);

  // Custom User Voice Profiles (e.g. boss voice from uploaded file, recorded voice, etc.)
  const [userVoiceProfiles, setUserVoiceProfiles, profilesLoading, profilesError] =
    useAudioStorage("profiles", loadProfiles, saveProfiles);

  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState<boolean>(false);
  const [editingVoiceProfile, setEditingVoiceProfile] = useState<UserVoiceProfile | null>(null);
  const [hasServerKey, setHasServerKey] = useState<boolean | null>(null);

  // Audio & Playback State
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRateLimited, setIsRateLimited] = useState<boolean>(false);
  const [rateLimitCountdown, setRateLimitCountdown] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playerPlayNonce, setPlayerPlayNonce] = useState<number>(0);
  const [playerStopNonce, setPlayerStopNonce] = useState<number>(0);
  const [sampleStopNonce, setSampleStopNonce] = useState<number>(0);
  const [history, setHistory, clipsLoading, clipsError] =
    useAudioStorage("clips", loadClipHistory, saveClipHistory);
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

  // Web Speech synthesis & pending TTS request coordination refs
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const ttsRequestIdRef = useRef<number>(0);
  const ttsAbortControllerRef = useRef<AbortController | null>(null);

  const getSpeechSynthesis = (): SpeechSynthesis | null => {
    if (typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis) {
      return window.speechSynthesis;
    }
    return null;
  };

  const stopSpeechSynthesis = () => {
    utteranceRef.current = null;
    getSpeechSynthesis()?.cancel();
  };

  const invalidatePendingTts = () => {
    ttsRequestIdRef.current += 1;
    if (ttsAbortControllerRef.current) {
      ttsAbortControllerRef.current.abort();
      ttsAbortControllerRef.current = null;
    }
    setIsLoading(false);
  };

  const stopAllAudioSources = () => {
    invalidatePendingTts();
    stopSpeechSynthesis();
    setSampleStopNonce((n) => n + 1);
    setPlayerStopNonce((n) => n + 1);
    setIsPlaying(false);
  };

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

    return () => {
      ttsRequestIdRef.current += 1;
      ttsAbortControllerRef.current?.abort();
      ttsAbortControllerRef.current = null;
      stopSpeechSynthesis();
    };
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
      return updated;
    });

    setSelectedVoice(profile.id);
    setErrorMessage(null);
  };

  const handleDeleteVoiceProfile = (id: string) => {
    setUserVoiceProfiles((prev) => prev.filter((p) => p.id !== id));

    if (selectedVoice === id) {
      setSelectedVoice("Kore");
    }
  };

  const handleOpenVoiceModal = (profile?: UserVoiceProfile) => {
    stopAllAudioSources();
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
    handleSpeakWithText(selectedScript);
  };

  const handleDeleteHistoryItem = (id: string) => {
    setTextHistory((prev) => prev.filter((item) => item.id !== id));
    showToast("Текст удален из истории");
  };

  const handleToggleFavoriteText = (id: string) => {
    setTextHistory((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, isFavorite: !item.isFavorite } : item
      )
    );
  };

  const handleUpdateTextTitle = (id: string, newTitle: string) => {
    setTextHistory((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, title: newTitle } : item
      )
    );
    showToast("Название обновлено");
  };

  const handleClearTextHistory = () => {
    if (window.confirm("Вы уверены, что хотите очистить всю историю текстов?")) {
      setTextHistory([]);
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

  const speakBrowserText = (rawText: string) => {
    const synth = getSpeechSynthesis();
    if (!synth) {
      throw new Error("Синтез речи не поддерживается в этом браузере.");
    }

    const cleanText = prepareSpeechText(rawText, "speech").text;
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.rate = playbackRate;
    utteranceRef.current = utterance;

    utterance.onend = () => {
      if (utteranceRef.current === utterance) {
        utteranceRef.current = null;
      }
    };
    utterance.onerror = () => {
      if (utteranceRef.current === utterance) {
        utteranceRef.current = null;
      }
    };

    synth.speak(utterance);
  };

  // Synthesize and Speak
  const handleSpeakWithText = async (overrideText?: string, overrideEngine?: "gemini" | "browser") => {
    const textToSpeak = (overrideText ?? text).trim();
    if (!textToSpeak) {
      setErrorMessage("Пожалуйста, введите или выберите текст для озвучки.");
      return;
    }

    // Auto-save to text history
    saveTextToHistory(textToSpeak);

    // Stop any ongoing playback or pending synthesis before starting a new source
    stopAllAudioSources();
    setErrorMessage(null);
    setIsRateLimited(false);
    setRateLimitCountdown(null);

    const activeEngine = overrideEngine || engine;

    if (activeEngine === "browser") {
      try {
        speakBrowserText(textToSpeak);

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
      }
      return;
    }

    // Gemini Server-Side TTS Engine producing MP3
    const requestId = ++ttsRequestIdRef.current;
    const controller = new AbortController();
    ttsAbortControllerRef.current = controller;
    setIsLoading(true);

    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          text: textToSpeak,
          voice: activeCustomProfile ? activeCustomProfile.analysis?.closestVoice || "Charon" : selectedVoice,
          style: selectedStyle,
          pitch: selectedPitch,
          pitchLock,
          customPrompt: customInstruction.trim() || undefined,
          userProfile: activeCustomProfile
            ? {
                name: activeCustomProfile.name,
                analysis: activeCustomProfile.analysis
                  ? {
                      closestVoice: activeCustomProfile.analysis.closestVoice,
                      mimicPrompt: activeCustomProfile.analysis.mimicPrompt,
                      gender: activeCustomProfile.analysis.gender,
                      timbre: activeCustomProfile.analysis.timbre,
                    }
                  : undefined,
              }
            : undefined,
        }),
      });

      if (requestId !== ttsRequestIdRef.current) return;

      const data = await response.json().catch(() => ({}));
      if (requestId !== ttsRequestIdRef.current) return;

      if (!response.ok || !data.audioBase64) {
        if (response.status === 429 || data.isRateLimit) {
          setIsRateLimited(true);
          setRateLimitCountdown(20);
        }
        if (response.ok && !data.audioBase64) {
          throw new Error("Gemini не вернул аудиофайл. Повторите попытку.");
        }
        throw new Error(data.error || "Не удалось сгенерировать речь.");
      }

      if (ttsAbortControllerRef.current === controller) {
        ttsAbortControllerRef.current = null;
      }

      setIsRateLimited(false);
      setRateLimitCountdown(null);

      const mimeType = data.mimeType === "audio/mpeg" ? "audio/mpeg" : "audio/mp3";
      const audioUrl = `data:${mimeType};base64,${data.audioBase64}`;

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
        duration: data.duration || 3,
        format: "mp3",
        engine: "gemini",
      };

      setHistory((prev) => [newHistoryItem, ...prev.slice(0, 9)]);
      setActiveClipId(newClipId);
      setPlayerPlayNonce((n) => n + 1);
      setIsLoading(false);
    } catch (err: any) {
      if (requestId !== ttsRequestIdRef.current) return;
      if (err instanceof DOMException && err.name === "AbortError") {
        setIsLoading(false);
        return;
      }
      if (ttsAbortControllerRef.current === controller) {
        ttsAbortControllerRef.current = null;
      }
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
    invalidatePendingTts();
    stopSpeechSynthesis();
    setSampleStopNonce((n) => n + 1);
    setErrorMessage(null);
    setActiveClipId(item.id);
    setSelectedStyle(item.style);

    if (item.audioUrl) {
      setPlayerPlayNonce((n) => n + 1);
    } else if (item.engine === "browser") {
      setPlayerStopNonce((n) => n + 1);
      setIsPlaying(false);
      try {
        speakBrowserText(item.text);
      } catch (err: any) {
        setErrorMessage(err.message || "Ошибка локального синтеза речи.");
      }
    } else {
      setPlayerStopNonce((n) => n + 1);
      setIsPlaying(false);
    }
  };

  const handleDeleteClip = (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
    if (activeClipId === id) {
      stopSpeechSynthesis();
      setPlayerStopNonce((n) => n + 1);
      setIsPlaying(false);
      setActiveClipId(null);
    }
  };

  const handleClearHistory = () => {
    stopSpeechSynthesis();
    setPlayerStopNonce((n) => n + 1);
    setIsPlaying(false);
    setHistory([]);
    setActiveClipId(null);
  };

  const currentVoiceObj = activeCustomProfile
    ? {
        name: activeCustomProfile.name,
        trait: activeCustomProfile.analysis?.timbre || "Пользовательский тембр",
      }
    : VOICES.find((v) => v.id === selectedVoice) || VOICES[0];

  const currentStyleObj = VOICE_STYLES.find((s) => s.id === selectedStyle) || VOICE_STYLES[0];
  const activeClip = history.find((item) => item.id === activeClipId) ?? null;
  const activeAudioUrl = activeClip?.audioUrl ?? null;
  const activePlayerVoiceName = activeClip?.voice || currentVoiceObj?.name;
  const activePlayerStyleName = activeClip
    ? VOICE_STYLES.find((s) => s.id === activeClip.style)?.label || activeClip.style
    : currentStyleObj?.label;
  const activePlayerFormat = activeClip?.format || "mp3";

  const storageErrors = [
    profilesError && "профили голосов",
    clipsError && "история озвучек",
    textsError && "история текстов",
    draftError && "черновик",
    preferencesError && "настройки озвучки",
  ].filter(Boolean).join(", ");

  if (profilesLoading || clipsLoading) {
    return <main className="p-6 text-sm text-slate-600" role="status">Загрузка данных…</main>;
  }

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
                  stopAllAudioSources();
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
                  stopAllAudioSources();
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
        {storageErrors && (
          <div id="storage-warning" role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            Сбой хранилища ({storageErrors}). Изменения текущего сеанса могут потеряться после перезагрузки.
          </div>
        )}
        {/* Error Alert */}
        {errorMessage && (
          <div
            id="error-banner"
            role="alert"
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
            stopNonce={sampleStopNonce}
            onSamplePlayStart={() => {
              invalidatePendingTts();
              stopSpeechSynthesis();
              setPlayerStopNonce((n) => n + 1);
              setIsPlaying(false);
            }}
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
            audioUrl={activeAudioUrl}
            isPlaying={isPlaying}
            playNonce={playerPlayNonce}
            stopNonce={playerStopNonce}
            onBeforePlay={() => {
              invalidatePendingTts();
              stopSpeechSynthesis();
              setSampleStopNonce((n) => n + 1);
            }}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onReplay={() => setIsPlaying(true)}
            voiceName={activePlayerVoiceName}
            styleName={activePlayerStyleName}
            playbackRate={playbackRate}
            format={activePlayerFormat}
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
