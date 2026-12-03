import { useState, useRef, useEffect, useCallback } from "react";
import { UserVoiceProfile } from "../types";
import {
  getVoiceSampleMime,
  isVoiceAnalysis,
  MAX_VOICE_SAMPLE_BYTES,
  normalizeVoiceSampleMime,
  readVoiceSample,
  VOICE_SAMPLE_ACCEPT,
  VOICE_SAMPLE_FORMATS,
  VOICE_SAMPLE_TOO_LARGE,
  VOICE_SAMPLE_UNSUPPORTED,
} from "../voiceAnalysis";
import {
  Mic,
  Upload,
  Square,
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Check,
  X,
  Loader2,
  AlertCircle,
  Volume2,
  FileAudio,
  Briefcase,
  UserCheck,
} from "lucide-react";

interface AddVoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveProfile: (profile: UserVoiceProfile) => void;
  editingProfile?: UserVoiceProfile | null;
}

export function AddVoiceModal({
  isOpen,
  onClose,
  onSaveProfile,
  editingProfile,
}: AddVoiceModalProps) {
  const [activeTab, setActiveTab] = useState<"upload" | "microphone">(
    editingProfile?.source === "upload" ? "upload" : "upload"
  );

  // Form State
  const [voiceName, setVoiceName] = useState(editingProfile?.name || "Голос начальника");
  const [voiceRole, setVoiceRole] = useState(
    editingProfile?.role || "Озвучка продуктовых демо и релизов ИТ-компании"
  );
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(editingProfile?.audioUrl || null);
  const [audioBase64, setAudioBase64] = useState<string | null>(editingProfile?.audioBase64 || null);
  const [fileName, setFileName] = useState<string | null>(editingProfile?.fileName || null);
  const [fileSizeStr, setFileSizeStr] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>("audio/mp3");

  // Microphone recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isStartingRecording, setIsStartingRecording] = useState(false);
  const [recordDuration, setRecordDuration] = useState(editingProfile?.duration || 0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const recordingStartRef = useRef(false);
  const shouldRestoreRecordingFocusRef = useRef(false);
  const stopRecordingButtonRef = useRef<HTMLButtonElement | null>(null);
  const sessionIdRef = useRef(0);
  const sampleSourceRef = useRef<UserVoiceProfile["source"] | null>(editingProfile?.source || null);
  const fileReaderRef = useRef<FileReader | null>(null);
  const metadataAudioRef = useRef<HTMLAudioElement | null>(null);
  const analysisControllerRef = useRef<AbortController | null>(null);
  const ownedAudioUrlRef = useRef<string | null>(null);

  // Playback preview state
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const closeModalRef = useRef<() => void>(() => undefined);

  // Analysis state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<UserVoiceProfile["analysis"] | null>(
    editingProfile?.analysis || null
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Suggested calibration text for mic recording
  const SAMPLE_CALIBRATION_TEXT =
    "«Коллеги, добрый день! В этом релизе мы представляем новый интерфейс платформы. Все функции работают быстро, стабильно и интуитивно понятно.»";

  useEffect(() => {
    if (editingProfile) {
      setVoiceName(editingProfile.name);
      setVoiceRole(editingProfile.role || "Озвучка продуктовых демо");
      setActiveTab(editingProfile.source || "upload");
      setAudioBase64(editingProfile.audioBase64 || null);
      setAudioUrl((editingProfile.audioBase64?.startsWith("data:") ? editingProfile.audioBase64 : null) || editingProfile.audioUrl || null);
      const savedMime = editingProfile.audioBase64?.match(/^data:([^,]+);base64,/)?.[1]?.replace(/;base64$/, "");
      setMimeType(savedMime || "audio/mp3");
      setFileName(editingProfile.fileName || null);
      setRecordDuration(editingProfile.duration || 0);
      setAnalysisResult(editingProfile.analysis || null);
      sampleSourceRef.current = editingProfile.source;
    } else {
      setVoiceName("Голос начальника");
      setVoiceRole("Озвучка продуктовых демо и релизов ИТ-компании");
      setActiveTab("upload");
      setAudioBlob(null);
      setAudioUrl(null);
      setAudioBase64(null);
      setFileName(null);
      setFileSizeStr(null);
      setAnalysisResult(null);
      setErrorMsg(null);
    }
  }, [editingProfile, isOpen]);

  const cleanupSession = useCallback(() => {
    sessionIdRef.current += 1;
    analysisControllerRef.current?.abort();
    analysisControllerRef.current = null;
    if (fileReaderRef.current?.readyState === FileReader.LOADING) {
      fileReaderRef.current.abort();
    }
    fileReaderRef.current = null;
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    setIsPlayingPreview(false);
    setIsAnalyzing(false);
    metadataAudioRef.current?.pause();
    if (metadataAudioRef.current) {
      metadataAudioRef.current.removeAttribute("src");
      metadataAudioRef.current.load();
      metadataAudioRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder && recorder.state !== "inactive") {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      try {
        recorder.stop();
      } catch {
        // The recorder may already have stopped while the session was being closed.
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    recordingStartRef.current = false;
    setIsStartingRecording(false);
    setIsRecording(false);
  }, []);

  const revokeOwnedAudioUrl = () => {
    if (ownedAudioUrlRef.current) {
      URL.revokeObjectURL(ownedAudioUrlRef.current);
      ownedAudioUrlRef.current = null;
    }
  };

  const replaceSampleUrl = (url: string) => {
    revokeOwnedAudioUrl();
    ownedAudioUrlRef.current = url;
    setAudioUrl(url);
  };

  const changeActiveTab = (tab: "upload" | "microphone") => {
    if (tab === activeTab) return;
    if (activeTab === "microphone" && (recordingStartRef.current || isRecording)) {
      cleanupSession();
      revokeOwnedAudioUrl();
      setAudioBlob(null);
      setAudioUrl(null);
      setAudioBase64(null);
      setFileName(null);
      setFileSizeStr(null);
      setRecordDuration(0);
      setAnalysisResult(null);
      sampleSourceRef.current = null;
    }
    setActiveTab(tab);
  };

  useEffect(() => {
    if (!isOpen) {
      cleanupSession();
      revokeOwnedAudioUrl();
      setAudioUrl(null);
      setAudioBlob(null);
      setAudioBase64(null);
      returnFocusRef.current?.focus();
      return;
    }

    returnFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const modal = modalRef.current;
    const firstControl = Array.from(modal?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
    ) ?? []).find((element) => element.getClientRects().length > 0);
    firstControl?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeModalRef.current();
        return;
      }
      if (event.key !== "Tab" || !modal) return;
      const controls = Array.from(
        modal.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => element.getClientRects().length > 0);
      if (controls.length === 0) {
        event.preventDefault();
        modal.focus();
        return;
      }
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, cleanupSession]);

  useEffect(() => () => {
    cleanupSession();
    revokeOwnedAudioUrl();
    returnFocusRef.current?.focus();
  }, [cleanupSession]);

  const closeModal = () => {
    cleanupSession();
    revokeOwnedAudioUrl();
    onClose();
    returnFocusRef.current?.focus();
  };
  closeModalRef.current = closeModal;

  // Handle file selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    processAudioFile(file);
  };

  const processAudioFile = (file: File) => {
    if (file.size === 0) {
      setErrorMsg("Выбранный аудиофайл пуст. Выберите файл с записью.");
      return;
    }
    if (file.size > MAX_VOICE_SAMPLE_BYTES) {
      setErrorMsg(VOICE_SAMPLE_TOO_LARGE);
      return;
    }
    const sampleMime = getVoiceSampleMime(file.type, file.name);
    if (!sampleMime) {
      setErrorMsg(VOICE_SAMPLE_UNSUPPORTED);
      return;
    }
    const sampleMimeForPreview = normalizeVoiceSampleMime(file.type) ? file.type : sampleMime;
    const previewBlob = file.type === sampleMimeForPreview ? file : new Blob([file], { type: sampleMimeForPreview });

    cleanupSession();
    const sampleId = sessionIdRef.current;
    setErrorMsg(null);
    setFileName(file.name);
    setFileSizeStr((file.size / (1024 * 1024)).toFixed(2) + " MB");
    setMimeType(sampleMimeForPreview);
    sampleSourceRef.current = "upload";
    setAnalysisResult(null);
    setAudioBase64(null);
    setRecordDuration(0);

    const blobUrl = URL.createObjectURL(previewBlob);
    replaceSampleUrl(blobUrl);
    setAudioBlob(previewBlob);

    const reader = new FileReader();
    fileReaderRef.current = reader;
    reader.onload = () => {
      if (sampleId !== sessionIdRef.current) return;
      setAudioBase64(
        typeof reader.result === "string"
          ? reader.result.replace(/^data:[^,]*;base64,/i, `data:${sampleMimeForPreview};base64,`)
          : null
      );
    };
    reader.onerror = () => {
      if (sampleId === sessionIdRef.current) {
        setErrorMsg("Не удалось прочитать аудиофайл. Выберите его ещё раз.");
      }
    };
    reader.readAsDataURL(file);

    // Calculate approximate duration via Audio element
    const tempAudio = new Audio(blobUrl);
    metadataAudioRef.current = tempAudio;
    tempAudio.onloadedmetadata = () => {
      if (sampleId === sessionIdRef.current) setRecordDuration(Math.round(tempAudio.duration));
      tempAudio.removeAttribute("src");
      tempAudio.load();
      if (metadataAudioRef.current === tempAudio) metadataAudioRef.current = null;
    };
    tempAudio.onerror = () => {
      if (sampleId === sessionIdRef.current) {
        setErrorMsg("Не удалось открыть аудиофайл для предпрослушивания.");
      }
      tempAudio.removeAttribute("src");
      tempAudio.load();
      if (metadataAudioRef.current === tempAudio) metadataAudioRef.current = null;
    };
  };

  // Drag & drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processAudioFile(file);
    }
  };

  // Microphone recording
  const startRecording = async () => {
    if (recordingStartRef.current || isRecording || !isOpen) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setErrorMsg("Запись звука не поддерживается в этом браузере.");
      return;
    }
    shouldRestoreRecordingFocusRef.current = document.activeElement === document.getElementById("add-voice-start-recording");
    cleanupSession();
    recordingStartRef.current = true;
    setIsStartingRecording(true);
    const recordingId = sessionIdRef.current;
    setErrorMsg(null);
    audioChunksRef.current = [];
    setAudioBlob(null);
    revokeOwnedAudioUrl();
    setAudioUrl(null);
    setAudioBase64(null);
    setAnalysisResult(null);
    setFileName(null);
    setFileSizeStr(null);
    setRecordDuration(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 44100,
        },
      });
      if (recordingId !== sessionIdRef.current || !isOpen) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;

      const supportedMimes = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
      const detectedMime = supportedMimes.find((mime) => MediaRecorder.isTypeSupported(mime));
      if (!detectedMime) {
        throw new DOMException("Нет подходящего формата записи аудио.", "NotSupportedError");
      }

      const mediaRecorder = new MediaRecorder(stream, { mimeType: detectedMime });
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (recordingId === sessionIdRef.current && event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        if (recordingId !== sessionIdRef.current) return;
        if (timerIntervalRef.current !== null) {
          clearInterval(timerIntervalRef.current);
          timerIntervalRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        mediaRecorderRef.current = null;
        recordingStartRef.current = false;
        setIsStartingRecording(false);
        setIsRecording(false);
        if (document.activeElement === stopRecordingButtonRef.current) {
          window.requestAnimationFrame(() => document.getElementById("add-voice-start-recording")?.focus());
        }
        const actualMime = audioChunksRef.current.find((chunk) => chunk.type)?.type || mediaRecorder.mimeType || detectedMime;
        const finalBlob = new Blob(audioChunksRef.current, { type: actualMime });
        if (finalBlob.size === 0) {
          setAudioBlob(null);
          setAudioUrl(null);
          setAudioBase64(null);
          setFileName(null);
          setFileSizeStr(null);
          setErrorMsg("Запись не содержит аудио. Попробуйте записать образец ещё раз.");
          return;
        }
        if (finalBlob.size > MAX_VOICE_SAMPLE_BYTES) {
          setAudioBlob(null);
          setAudioUrl(null);
          setAudioBase64(null);
          setFileName(null);
          setFileSizeStr(null);
          setErrorMsg(VOICE_SAMPLE_TOO_LARGE);
          return;
        }
        const canonicalMime = normalizeVoiceSampleMime(actualMime);
        if (!canonicalMime) {
          setAudioBlob(null);
          setAudioUrl(null);
          setAudioBase64(null);
          setFileName(null);
          setFileSizeStr(null);
          setErrorMsg(VOICE_SAMPLE_UNSUPPORTED);
          return;
        }
        setMimeType(canonicalMime);
        sampleSourceRef.current = "microphone";
        setAudioBlob(finalBlob);
        const url = URL.createObjectURL(finalBlob);
        replaceSampleUrl(url);
        setFileName(`recording.${actualMime.includes("ogg") ? "ogg" : "webm"}`);
        setFileSizeStr((finalBlob.size / (1024 * 1024)).toFixed(2) + " MB");

        const reader = new FileReader();
        fileReaderRef.current = reader;
        reader.onload = () => {
          if (recordingId === sessionIdRef.current) {
            setAudioBase64(
              typeof reader.result === "string"
                ? reader.result.replace(/^data:[^,]*;base64,/i, `data:${actualMime};base64,`)
                : null
            );
          }
        };
        reader.onerror = () => {
          if (recordingId === sessionIdRef.current) setErrorMsg("Не удалось подготовить запись для анализа.");
        };
        reader.readAsDataURL(finalBlob);
      };
      mediaRecorder.onerror = () => {
        if (recordingId !== sessionIdRef.current) return;
        setErrorMsg("Во время записи произошла ошибка. Попробуйте записать образец ещё раз.");
        cleanupSession();
      };

      mediaRecorder.start(200);
      if (recordingId !== sessionIdRef.current) {
        mediaRecorder.stop();
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      setIsStartingRecording(false);
      recordingStartRef.current = false;
      setIsRecording(true);
      if (shouldRestoreRecordingFocusRef.current) {
        window.requestAnimationFrame(() => stopRecordingButtonRef.current?.focus());
        shouldRestoreRecordingFocusRef.current = false;
      }

      timerIntervalRef.current = window.setInterval(() => {
        setRecordDuration((prev) => prev + 1);
      }, 1000);
    } catch (err: unknown) {
      if (recordingId !== sessionIdRef.current) return;
      console.error("Recording error:", err);
      const errorName = err instanceof DOMException ? err.name : "";
      if (errorName === "NotAllowedError" || errorName === "PermissionDeniedError") {
        setErrorMsg("Нет доступа к микрофону. Разрешите его использование в настройках браузера.");
      } else if (errorName === "NotFoundError") {
        setErrorMsg("Микрофон не найден. Подключите устройство и попробуйте ещё раз.");
      } else if (errorName === "NotReadableError") {
        setErrorMsg("Не удалось открыть микрофон. Проверьте, не использует ли его другое приложение.");
      } else if (errorName === "NotSupportedError") {
        setErrorMsg("Браузер не поддерживает подходящий формат записи аудио.");
      } else {
        setErrorMsg("Не удалось начать запись. Проверьте микрофон и разрешение в браузере.");
      }
      cleanupSession();
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    if (timerIntervalRef.current !== null) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    recordingStartRef.current = false;
    setIsStartingRecording(false);
    try {
      recorder.stop();
    } catch {
      cleanupSession();
      setErrorMsg("Не удалось завершить запись. Попробуйте ещё раз.");
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    mediaRecorderRef.current = null;
  };

  const togglePreviewPlay = () => {
    if (!previewAudioRef.current) return;
    if (isPlayingPreview) {
      previewAudioRef.current.pause();
      setIsPlayingPreview(false);
    } else {
      previewAudioRef.current.currentTime = 0;
      const previewId = sessionIdRef.current;
      previewAudioRef.current.play().catch(() => {
        if (previewId !== sessionIdRef.current) return;
        setIsPlayingPreview(false);
        setErrorMsg("Не удалось воспроизвести этот аудиофайл в браузере.");
      });
      setIsPlayingPreview(true);
    }
  };

  // Analyze voice with Gemini and save
  const handleAnalyzeAndSave = async () => {
    if (analysisControllerRef.current) return;
    const sample = readVoiceSample(audioBase64);
    if (!audioBase64 || !sample) {
      setErrorMsg(
        activeTab === "upload"
          ? "Пожалуйста, загрузите аудиофайл с голосом."
          : "Сначала запишите образец речи с микрофона."
      );
      return;
    }
    if (sample.byteLength > MAX_VOICE_SAMPLE_BYTES) {
      setErrorMsg(VOICE_SAMPLE_TOO_LARGE);
      return;
    }
    const canonicalMime =
      normalizeVoiceSampleMime(sample.mimeType) ||
      normalizeVoiceSampleMime(mimeType) ||
      normalizeVoiceSampleMime(audioBlob?.type || "");
    if (!canonicalMime) {
      setErrorMsg(VOICE_SAMPLE_UNSUPPORTED);
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);
    const analysisId = sessionIdRef.current;
    const controller = new AbortController();
    analysisControllerRef.current = controller;

    try {
      const response = await fetch("/api/analyze-voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64: sample.base64,
          mimeType: canonicalMime,
        }),
        signal: controller.signal,
      });

      if (response.status === 413) {
        throw new Error(VOICE_SAMPLE_TOO_LARGE);
      }
      let responseText: string;
      try {
        responseText = await response.text();
      } catch (bodyError) {
        if (bodyError instanceof DOMException && bodyError.name === "AbortError") throw bodyError;
        throw new Error("Не удалось прочитать ответ сервиса анализа. Попробуйте ещё раз.");
      }
      let data: unknown = null;
      try {
        data = responseText ? JSON.parse(responseText) : null;
      } catch {
        data = null;
      }
      if (analysisId !== sessionIdRef.current || !isOpen) return;
      const responseData = data && typeof data === "object" ? data as Record<string, unknown> : null;
      if (!response.ok) {
        if (responseData?.missingKey === true) throw new Error("На сервере не настроен ключ Gemini. Обратитесь к администратору приложения.");
        const contentType = response.headers.get("content-type") || "";
        const hasJsonError = /(?:application\/json|\+json)/i.test(contentType) &&
          typeof responseData?.error === "string" && responseData.error.trim().length > 0;
        if (hasJsonError) throw new Error((responseData.error as string).trim());
        if (response.status === 429) throw new Error("Сервис анализа перегружен. Подождите немного и попробуйте ещё раз.");
        if (response.status >= 500) throw new Error("Сервис анализа временно недоступен. Попробуйте позже.");
        throw new Error("Не удалось проанализировать аудио. Проверьте файл и попробуйте ещё раз.");
      }
      if (!responseData || responseData.success !== true || !isVoiceAnalysis(responseData.analysis)) {
        throw new Error("Сервис анализа вернул неполные данные. Попробуйте ещё раз.");
      }

      setAnalysisResult(responseData.analysis);

      const newProfile: UserVoiceProfile = {
        id: editingProfile?.id || `user-voice-${Date.now()}`,
        name: voiceName.trim() || (activeTab === "upload" ? "Голос начальника" : "Мой голос"),
        role: voiceRole.trim() || "Озвучка продуктов ИТ",
        source: sampleSourceRef.current || activeTab,
        fileName: fileName || undefined,
        audioBase64,
        audioUrl: undefined,
        createdAt: Date.now(),
        duration: recordDuration,
        analysis: responseData.analysis,
      };

      onSaveProfile(newProfile);
      setIsAnalyzing(false);
      closeModal();
    } catch (err: unknown) {
      if (analysisId !== sessionIdRef.current || (err instanceof DOMException && err.name === "AbortError")) return;
      console.error("Voice analysis error:", err);
      const message = err instanceof Error && !(err instanceof TypeError) ? err.message : "";
      setErrorMsg(
        message
          ? message
          : "Не удалось связаться с сервисом анализа. Проверьте подключение и попробуйте ещё раз."
      );
      setIsAnalyzing(false);
    } finally {
      if (analysisControllerRef.current === controller) analysisControllerRef.current = null;
    }
  };

  if (!isOpen) return null;

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins < 10 ? "0" : ""}${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
      <div
        ref={modalRef}
        id="add-voice-modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-voice-modal-title"
        tabIndex={-1}
        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Briefcase className="w-4 h-4" />
            </div>
            <div>
              <h3 id="add-voice-modal-title" className="text-base font-bold text-slate-900">
                Добавление голоса для ИТ-продуктов
              </h3>
              <p className="text-[11px] text-slate-500">
                Загрузите голос начальника или запишите свой для дружелюбной озвучки
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Закрыть окно"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-5 pt-3 border-b border-slate-100 flex gap-2">
          <button
            type="button"
            onClick={() => changeActiveTab("upload")}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === "upload"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Залить аудиофайл (Голос начальника)</span>
          </button>
          <button
            type="button"
            onClick={() => changeActiveTab("microphone")}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === "microphone"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Записать с микрофона</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {errorMsg && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Tab 1: Upload Audio File */}
          {activeTab === "upload" && (
            <div className="space-y-3">
              <div
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                role="button"
                tabIndex={0}
                aria-label="Выбрать аудиофайл"
                className="p-6 rounded-2xl border-2 border-dashed border-indigo-200 hover:border-indigo-400 bg-indigo-50/40 hover:bg-indigo-50/70 transition-all text-center cursor-pointer flex flex-col items-center justify-center gap-2"
              >
                <div className="w-12 h-12 rounded-full bg-white shadow-xs text-indigo-600 flex items-center justify-center">
                  <FileAudio className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    Перетащите аудиофайл начальника сюда
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    или нажмите для выбора ({VOICE_SAMPLE_FORMATS} до {MAX_VOICE_SAMPLE_BYTES / (1024 * 1024)} МБ)
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={VOICE_SAMPLE_ACCEPT}
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>

              {fileName && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <Check className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 truncate">{fileName}</p>
                      <p className="text-[11px] text-slate-500">
                        {fileSizeStr ? `${fileSizeStr} • ` : ""}
                        {recordDuration > 0 ? `~${recordDuration} сек • ` : ""}
                        Готов к анализу тембра
                      </p>
                    </div>
                  </div>

                  {audioUrl && (
                    <button
                      type="button"
                      onClick={togglePreviewPlay}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-white text-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      {isPlayingPreview ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>Пауза</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Слушать</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Microphone Recording */}
          {activeTab === "microphone" && (
            <div className="space-y-3">
              {/* Calibration Text */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <span className="font-semibold text-slate-700 block">
                  Текст для калибровки голоса:
                </span>
                <p className="text-slate-600 italic leading-relaxed">
                  {SAMPLE_CALIBRATION_TEXT}
                </p>
                <span className="text-[11px] text-slate-400 block">
                  Прочитайте 1–2 предложения естественным дружелюбным тоном.
                </span>
              </div>

              {/* Recorder Controls */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`w-3 h-3 rounded-full ${
                      isRecording ? "bg-rose-500 animate-ping" : "bg-slate-300"
                    }`}
                  />
                  <span className="font-mono text-base font-bold text-slate-800">
                    {formatTimer(recordDuration)}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  {!isRecording ? (
                    <button
                      type="button"
                      id="add-voice-start-recording"
                      onClick={startRecording}
                      aria-disabled={isStartingRecording}
                      className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                    >
                      <Mic className="w-4 h-4" />
                      <span>{isStartingRecording ? "Подключение к микрофону..." : audioUrl ? "Записать заново" : "Начать запись"}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      ref={stopRecordingButtonRef}
                      onClick={stopRecording}
                      className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs flex items-center gap-2 shadow-xs transition-colors cursor-pointer animate-pulse"
                    >
                      <Square className="w-4 h-4 fill-current" />
                      <span>Завершить запись</span>
                    </button>
                  )}

                  {audioUrl && !isRecording && (
                    <button
                      type="button"
                      onClick={togglePreviewPlay}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {isPlayingPreview ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>Пауза</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Прослушать</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Hidden Audio Player for Preview */}
          {audioUrl && (
            <audio
              ref={previewAudioRef}
              src={audioUrl}
              onEnded={() => setIsPlayingPreview(false)}
              className="hidden"
            />
          )}

          {/* Voice Label & Role Configuration */}
          <div className="space-y-3 pt-1 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Название голоса
              </label>
              <input
                type="text"
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                placeholder="например, Голос начальника (Дмитрий) или Мой голос"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800"
              />
              {/* Quick Preset Names */}
              <div className="flex flex-wrap gap-1.5 mt-2">
                <span className="text-[11px] text-slate-400 self-center mr-1">Быстрый выбор:</span>
                {[
                  "Голос начальника",
                  "Тимлид команды",
                  "Product Manager",
                  "Мой привычный голос",
                ].map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setVoiceName(name)}
                    className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Назначение / роль в ИТ-продукте
              </label>
              <input
                type="text"
                value={voiceRole}
                onChange={(e) => setVoiceRole(e.target.value)}
                placeholder="например, Озвучка SaaS-демо, туториалов, скринкастов для разработчиков"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800"
              />
            </div>
          </div>

          {/* Gemini Analysis Preview (if already analyzed) */}
          {analysisResult && (
            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-800">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                <span>Тембр успешно распознан Gemini</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-emerald-950">
                <div>
                  <span className="text-emerald-700">Пол/подача:</span>{" "}
                  <strong>{analysisResult.gender}</strong>
                </div>
                <div>
                  <span className="text-emerald-700">Базовый голос:</span>{" "}
                  <strong>{analysisResult.closestVoice}</strong>
                </div>
                <div className="col-span-2">
                  <span className="text-emerald-700">Тембр и интонация:</span>{" "}
                  <strong>{analysisResult.timbre}</strong>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
          <button
            type="button"
            onClick={closeModal}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 transition-colors cursor-pointer"
          >
            Отмена
          </button>

          <button
            type="button"
            disabled={!audioBase64}
            aria-disabled={isAnalyzing}
            onClick={handleAnalyzeAndSave}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>ИИ анализирует тембр...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Сохранить в голоса компании</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
