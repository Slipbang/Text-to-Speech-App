import { useState, useRef, useEffect } from "react";
import { UserVoiceProfile } from "../types";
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
  const [recordDuration, setRecordDuration] = useState(editingProfile?.duration || 0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);

  // Playback preview state
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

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
      setAudioUrl(editingProfile.audioUrl || null);
      setFileName(editingProfile.fileName || null);
      setRecordDuration(editingProfile.duration || 0);
      setAnalysisResult(editingProfile.analysis || null);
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

  useEffect(() => {
    if (!isOpen) {
      cleanupStream();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      setIsPlayingPreview(false);
    }
  }, [isOpen]);

  const cleanupStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    setIsRecording(false);
  };

  // Handle file selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processAudioFile(file);
  };

  const processAudioFile = (file: File) => {
    setErrorMsg(null);
    if (!file.type.startsWith("audio/") && !file.name.match(/\.(mp3|wav|m4a|ogg|aac|flac|webm)$/i)) {
      setErrorMsg("Пожалуйста, выберите аудиофайл (MP3, WAV, M4A, OGG, AAC или WEBM).");
      return;
    }

    // Check size (< 20MB)
    if (file.size > 20 * 1024 * 1024) {
      setErrorMsg("Размер файла не должен превышать 20 МБ.");
      return;
    }

    setFileName(file.name);
    setFileSizeStr((file.size / (1024 * 1024)).toFixed(2) + " MB");
    setMimeType(file.type || "audio/mp3");
    setAnalysisResult(null);

    const blobUrl = URL.createObjectURL(file);
    setAudioUrl(blobUrl);
    setAudioBlob(file);

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onloadend = () => {
      setAudioBase64(reader.result as string);
    };

    // Calculate approximate duration via Audio element
    const tempAudio = new Audio(blobUrl);
    tempAudio.onloadedmetadata = () => {
      setRecordDuration(Math.round(tempAudio.duration));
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
    setErrorMsg(null);
    audioChunksRef.current = [];
    setAudioBlob(null);
    setAudioUrl(null);
    setAudioBase64(null);
    setAnalysisResult(null);
    setFileName("recording.webm");

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Запись звука не поддерживается в этом браузере.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 44100,
        },
      });
      streamRef.current = stream;

      const detectedMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      setMimeType(detectedMime);

      const mediaRecorder = new MediaRecorder(stream, { mimeType: detectedMime });
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const finalBlob = new Blob(audioChunksRef.current, { type: detectedMime });
        setAudioBlob(finalBlob);
        const url = URL.createObjectURL(finalBlob);
        setAudioUrl(url);

        const reader = new FileReader();
        reader.readAsDataURL(finalBlob);
        reader.onloadend = () => {
          setAudioBase64(reader.result as string);
        };
      };

      mediaRecorder.start(200);
      setIsRecording(true);
      setRecordDuration(0);

      timerIntervalRef.current = window.setInterval(() => {
        setRecordDuration((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      console.error("Recording error:", err);
      setErrorMsg(
        err.message || "Не удалось получить доступ к микрофону. Проверьте разрешения в браузере."
      );
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
    }
    cleanupStream();
  };

  const togglePreviewPlay = () => {
    if (!previewAudioRef.current) return;
    if (isPlayingPreview) {
      previewAudioRef.current.pause();
      setIsPlayingPreview(false);
    } else {
      previewAudioRef.current.currentTime = 0;
      previewAudioRef.current.play().catch(console.error);
      setIsPlayingPreview(true);
    }
  };

  // Analyze voice with Gemini and save
  const handleAnalyzeAndSave = async () => {
    if (!audioBase64) {
      setErrorMsg(
        activeTab === "upload"
          ? "Пожалуйста, загрузите аудиофайл с голосом."
          : "Сначала запишите образец речи с микрофона."
      );
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      const response = await fetch("/api/analyze-voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType: mimeType || audioBlob?.type || "audio/mp3",
        }),
      });

      const data = await response.json();
      if (!response.ok || !data.analysis) {
        throw new Error(data.error || "Не удалось проанализировать аудио.");
      }

      setAnalysisResult(data.analysis);

      const newProfile: UserVoiceProfile = {
        id: editingProfile?.id || `user-voice-${Date.now()}`,
        name: voiceName.trim() || (activeTab === "upload" ? "Голос начальника" : "Мой голос"),
        role: voiceRole.trim() || "Озвучка продуктов ИТ",
        source: activeTab,
        fileName: fileName || undefined,
        audioBase64,
        audioUrl: audioUrl || undefined,
        createdAt: Date.now(),
        duration: recordDuration,
        analysis: data.analysis,
      };

      onSaveProfile(newProfile);
      setIsAnalyzing(false);
      onClose();
    } catch (err: any) {
      console.error("Voice analysis error:", err);
      setErrorMsg(err.message || "Ошибка при анализе тембра голоса.");
      setIsAnalyzing(false);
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
        id="add-voice-modal-content"
        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Briefcase className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Добавление голоса для ИТ-продуктов
              </h3>
              <p className="text-[11px] text-slate-500">
                Загрузите голос начальника или запишите свой для дружелюбной озвучки
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-5 pt-3 border-b border-slate-100 flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("upload")}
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
            onClick={() => setActiveTab("microphone")}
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
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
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
                    или нажмите для выбора (MP3, WAV, M4A, OGG до 20 МБ)
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.webm"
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
                      onClick={startRecording}
                      className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                    >
                      <Mic className="w-4 h-4" />
                      <span>{audioUrl ? "Записать заново" : "Начать запись"}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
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
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 transition-colors cursor-pointer"
          >
            Отмена
          </button>

          <button
            type="button"
            disabled={!audioBase64 || isAnalyzing}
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
