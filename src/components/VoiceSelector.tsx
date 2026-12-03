import { VOICES } from "../constants";
import { VoiceOption, UserVoiceProfile } from "../types";
import {
  User,
  Sparkles,
  Check,
  Mic,
  Play,
  Pause,
  Edit3,
  Upload,
  Plus,
  Trash2,
  Briefcase,
  FileAudio,
} from "lucide-react";
import { useState, useRef, useEffect, useCallback } from "react";

interface VoiceSelectorProps {
  selectedVoice: string;
  onSelectVoice: (voiceId: string) => void;
  userVoiceProfiles: UserVoiceProfile[];
  onOpenVoiceModal: (profile?: UserVoiceProfile) => void;
  onDeleteProfile: (id: string) => void;
  stopNonce?: number;
  onSamplePlayStart?: () => void;
}

export function VoiceSelector({
  selectedVoice,
  onSelectVoice,
  userVoiceProfiles,
  onOpenVoiceModal,
  onDeleteProfile,
  stopNonce = 0,
  onSamplePlayStart,
}: VoiceSelectorProps) {
  const [playingProfileId, setPlayingProfileId] = useState<string | null>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const sampleAttemptRef = useRef(0);
  const pendingProfileIdRef = useRef<string | null>(null);
  const isSwitchingSampleRef = useRef(false);
  const lastStopNonceRef = useRef(stopNonce);

  const stopSample = useCallback(() => {
    sampleAttemptRef.current += 1;
    pendingProfileIdRef.current = null;
    const audio = sampleAudioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setPlayingProfileId(null);
  }, []);

  useEffect(() => {
    if (stopNonce === lastStopNonceRef.current) return;
    lastStopNonceRef.current = stopNonce;
    stopSample();
  }, [stopNonce, stopSample]);

  useEffect(() => {
    if (!playingProfileId) return;
    const active = userVoiceProfiles.find((profile) => profile.id === playingProfileId);
    if (!active?.audioBase64) {
      stopSample();
    }
  }, [userVoiceProfiles, playingProfileId, stopSample]);

  useEffect(() => () => {
    stopSample();
    if (sampleAudioRef.current) {
      sampleAudioRef.current.removeAttribute("src");
      sampleAudioRef.current.load();
    }
  }, [stopSample]);

  const togglePlaySample = (e: React.MouseEvent, profile: UserVoiceProfile) => {
    e.stopPropagation();
    if (!profile.audioBase64) return;

    if (playingProfileId === profile.id) {
      stopSample();
      return;
    }

    onSamplePlayStart?.();
    const audio = sampleAudioRef.current;
    if (!audio) return;

    const attempt = ++sampleAttemptRef.current;
    pendingProfileIdRef.current = profile.id;
    isSwitchingSampleRef.current = true;
    audio.pause();
    if (audio.getAttribute("src") !== profile.audioBase64) {
      audio.src = profile.audioBase64;
      audio.load();
    }
    audio.currentTime = 0;
    isSwitchingSampleRef.current = false;
    setPlayingProfileId(null);

    let playResult: Promise<void> | undefined;
    try {
      playResult = audio.play();
    } catch {
      if (sampleAttemptRef.current === attempt) {
        pendingProfileIdRef.current = null;
        setPlayingProfileId(null);
      }
      return;
    }

    if (playResult && typeof playResult.then === "function") {
      playResult.then(
        () => {
          if (sampleAttemptRef.current === attempt) {
            setPlayingProfileId(profile.id);
          }
        },
        () => {
          if (sampleAttemptRef.current === attempt) {
            pendingProfileIdRef.current = null;
            if (!audio.paused) {
              audio.pause();
            }
            setPlayingProfileId(null);
          }
        }
      );
    } else {
      setPlayingProfileId(profile.id);
    }
  };

  return (
    <div id="voice-selector-section" className="space-y-3">
      {/* Header and Add Voice Action */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-sm font-semibold text-slate-800 tracking-tight flex items-center gap-1.5">
          <User className="w-4 h-4 text-indigo-600" />
          <span>Голоса для озвучки ИТ-продуктов</span>
        </label>

        <button
          type="button"
          id="btn-open-voice-recorder"
          onClick={() => onOpenVoiceModal()}
          className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
        >
          <Plus className="w-3.5 h-3.5 text-indigo-600" />
          <span>Залить голос начальника / записать свой</span>
        </button>
      </div>

      {/* Hidden audio element for previewing sample audio */}
      <audio
        ref={sampleAudioRef}
        onPlay={() => {
          if (!isSwitchingSampleRef.current && pendingProfileIdRef.current) {
            setPlayingProfileId(pendingProfileIdRef.current);
          }
        }}
        onPause={() => {
          if (!isSwitchingSampleRef.current) {
            setPlayingProfileId(null);
          }
        }}
        onEnded={() => {
          sampleAttemptRef.current += 1;
          pendingProfileIdRef.current = null;
          setPlayingProfileId(null);
        }}
        onError={() => {
          sampleAttemptRef.current += 1;
          pendingProfileIdRef.current = null;
          setPlayingProfileId(null);
        }}
        className="hidden"
      />

      {/* Custom Uploaded / Recorded Voices Section */}
      {userVoiceProfiles.length > 0 && (
        <div className="space-y-2 mb-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <Briefcase className="w-3.5 h-3.5 text-indigo-500" />
            <span>Пользовательские голоса компании ({userVoiceProfiles.length})</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {userVoiceProfiles.map((profile) => {
              const isSelected = selectedVoice === profile.id;
              const isPlaying = playingProfileId === profile.id;

              return (
                <div
                  key={profile.id}
                  onClick={() => onSelectVoice(profile.id)}
                  className={`p-3.5 rounded-xl border transition-all relative overflow-hidden cursor-pointer ${
                    isSelected
                      ? "border-indigo-600 bg-indigo-50/70 shadow-xs ring-2 ring-indigo-500/20"
                      : "border-slate-200 hover:border-indigo-200 bg-white hover:bg-slate-50/80"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isSelected ? "bg-indigo-600 text-white" : "bg-indigo-100 text-indigo-700"
                        }`}
                      >
                        {profile.source === "upload" ? (
                          <FileAudio className="w-4 h-4" />
                        ) : (
                          <Mic className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-xs text-slate-900 leading-tight truncate">
                          {profile.name}
                        </h4>
                        <span className="text-[10px] text-slate-500 flex items-center gap-1 truncate">
                          {profile.source === "upload" ? (
                            <>
                              <Upload className="w-2.5 h-2.5" />
                              <span>Файл {profile.fileName ? `(${profile.fileName})` : ""}</span>
                            </>
                          ) : (
                            <>
                              <Mic className="w-2.5 h-2.5" />
                              <span>Запись с микрофона</span>
                            </>
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {/* Play sample button */}
                      {profile.audioBase64 && (
                        <button
                          type="button"
                          onClick={(e) => togglePlaySample(e, profile)}
                          title={isPlaying ? "Остановить образец" : "Прослушать образец"}
                          aria-label={isPlaying ? "Остановить образец" : "Прослушать образец"}
                          className="p-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                        >
                          {isPlaying ? (
                            <Pause className="w-3 h-3 text-indigo-600" />
                          ) : (
                            <Play className="w-3 h-3 fill-current text-slate-700" />
                          )}
                        </button>
                      )}

                      {/* Edit button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenVoiceModal(profile);
                        }}
                        title="Редактировать"
                        className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>

                      {/* Delete button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteProfile(profile.id);
                        }}
                        title="Удалить голос"
                        className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>

                      {/* Selected check */}
                      <div
                        className={`w-5 h-5 rounded-full flex items-center justify-center ml-1 ${
                          isSelected ? "bg-indigo-600 text-white" : "border border-slate-300"
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-600 line-clamp-1 mb-1">
                    {profile.role || "Озвучка продуктов компании"}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 pt-1.5 border-t border-slate-100">
                    <span>Тембр: <strong className="text-slate-700">{profile.analysis?.timbre || "Деловой"}</strong></span>
                    <span>•</span>
                    <span>База: <strong className="text-slate-700">{profile.analysis?.closestVoice || "Charon"}</strong></span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Prebuilt IT Product Voices */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
          <span>Базовые дружелюбные ИТ-голоса (Gemini TTS)</span>
        </div>

        <div id="voice-options-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {VOICES.map((voice: VoiceOption) => {
            const isSelected = selectedVoice === voice.id;

            return (
              <button
                type="button"
                id={`voice-card-${voice.id}`}
                key={voice.id}
                onClick={() => onSelectVoice(voice.id)}
                className={`text-left p-3 rounded-xl border transition-all relative overflow-hidden group cursor-pointer ${
                  isSelected
                    ? "border-indigo-600 bg-indigo-50/60 shadow-xs ring-2 ring-indigo-500/20"
                    : "border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50/80"
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                        isSelected
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-700 group-hover:bg-slate-200"
                      }`}
                    >
                      {voice.name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-semibold text-xs text-slate-900 leading-tight truncate">
                        {voice.name}
                      </h4>
                      <span className="text-[10px] text-slate-500">{voice.gender}</span>
                    </div>
                  </div>

                  {isSelected ? (
                    <span className="flex items-center justify-center w-5 h-5 rounded-full bg-indigo-600 text-white shrink-0">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                  ) : (
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                      {voice.trait.split(" ")[0]}
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                  {voice.description}
                </p>

                <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center gap-1.5 text-[10px] font-medium text-slate-500">
                  <Sparkles className="w-3 h-3 text-indigo-500" />
                  <span>{voice.trait}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
