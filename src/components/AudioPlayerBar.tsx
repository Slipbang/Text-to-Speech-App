import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Download,
  Check,
} from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { AudioVisualizer } from "./AudioVisualizer";

interface AudioPlayerBarProps {
  audioUrl: string | null;
  isPlaying: boolean;
  playNonce?: number;
  stopNonce?: number;
  onBeforePlay?: () => void;
  onPlay: () => void;
  onPause: () => void;
  onReplay: () => void;
  voiceName?: string;
  styleName?: string;
  playbackRate: number;
  format?: "mp3" | "wav";
}

export function AudioPlayerBar({
  audioUrl,
  isPlaying,
  playNonce = 0,
  stopNonce = 0,
  onBeforePlay,
  onPlay,
  onPause,
  onReplay,
  voiceName = "Kore",
  styleName = "Natural",
  playbackRate,
  format = "mp3",
}: AudioPlayerBarProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const playAttemptRef = useRef(0);
  const lastPlayNonceRef = useRef(playNonce);
  const lastStopNonceRef = useRef(stopNonce);
  const prevAudioUrlRef = useRef<string | null>(null);
  const isSwitchingRef = useRef(false);

  const applyAudioSettings = (audio: HTMLAudioElement) => {
    audio.defaultPlaybackRate = playbackRate;
    audio.playbackRate = playbackRate;
    audio.volume = isMuted ? 0 : volume;
  };

  const attemptPlay = (fromStart: boolean, isReplay = false) => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    const attempt = ++playAttemptRef.current;
    onBeforePlay?.();
    if (fromStart) {
      audio.currentTime = 0;
      setCurrentTime(0);
    }
    applyAudioSettings(audio);

    let playResult: Promise<void> | undefined;
    try {
      playResult = audio.play();
    } catch {
      if (playAttemptRef.current === attempt) {
        onPause();
      }
      return;
    }

    if (playResult && typeof playResult.then === "function") {
      playResult.then(
        () => {
          if (playAttemptRef.current === attempt) {
            if (isReplay) {
              onReplay();
            } else {
              onPlay();
            }
          }
        },
        () => {
          if (playAttemptRef.current === attempt) {
            if (!audio.paused) {
              audio.pause();
            }
            onPause();
          }
        }
      );
    } else if (isReplay) {
      onReplay();
    } else {
      onPlay();
    }
  };

  // Sync playback rate and volume whenever settings change or audio element mounts/reloads
  useEffect(() => {
    if (audioRef.current) {
      applyAudioSettings(audioRef.current);
    }
  }, [playbackRate, volume, isMuted, audioUrl]);

  // Handle source changes and explicit play triggers
  useEffect(() => {
    if (!audioUrl) {
      playAttemptRef.current += 1;
      prevAudioUrlRef.current = null;
      lastPlayNonceRef.current = playNonce;
      setCurrentTime(0);
      setDuration(0);
      onPause();
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;

    const sourceChanged = prevAudioUrlRef.current !== audioUrl;
    const shouldPlay = playNonce !== lastPlayNonceRef.current;
    lastPlayNonceRef.current = playNonce;

    if (sourceChanged) {
      prevAudioUrlRef.current = audioUrl;
      playAttemptRef.current += 1;
      isSwitchingRef.current = true;
      audio.pause();
      audio.src = audioUrl;
      applyAudioSettings(audio);
      audio.load();
      isSwitchingRef.current = false;
      setCurrentTime(0);
      setDuration(0);
      if (!shouldPlay) {
        onPause();
      }
    }

    if (shouldPlay) {
      attemptPlay(true);
    }
  }, [audioUrl, playNonce]);

  // Handle external stop requests (e.g. switching engine, playing a sample, or local speech)
  useEffect(() => {
    if (stopNonce === lastStopNonceRef.current) return;
    lastStopNonceRef.current = stopNonce;
    playAttemptRef.current += 1;
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    onPause();
  }, [stopNonce]);

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
      if (!duration || isNaN(duration)) {
        setDuration(audioRef.current.duration || 0);
      }
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      applyAudioSettings(audioRef.current);
      setDuration(audioRef.current.duration || 0);
    }
  };

  const handleEnded = () => {
    playAttemptRef.current += 1;
    onPause();
    setCurrentTime(0);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    setCurrentTime(time);
    if (audioRef.current) {
      audioRef.current.currentTime = time;
    }
  };

  const handleTogglePlay = () => {
    if (!audioUrl) return;
    if (isPlaying) {
      playAttemptRef.current += 1;
      audioRef.current?.pause();
      onPause();
    } else {
      attemptPlay(false);
    }
  };

  const handleReplayInternal = () => {
    if (!audioUrl || !audioRef.current) return;
    attemptPlay(true, true);
  };

  const handleDownload = () => {
    if (!audioUrl) return;
    const a = document.createElement("a");
    a.href = audioUrl;
    const ext = format === "wav" ? "wav" : "mp3";
    a.download = `it-voiceover-${voiceName.toLowerCase().replace(/[^a-z0-9]/g, "-")}-${Date.now()}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2000);
  };

  const formatTime = (secs: number) => {
    if (isNaN(secs) || secs < 0) return "0:00";
    const minutes = Math.floor(secs / 60);
    const seconds = Math.floor(secs % 60);
    return `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
  };

  if (!audioUrl) {
    return (
      <div id="player-empty-state" className="p-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-center">
        <AudioVisualizer isPlaying={false} />
        <p className="text-xs text-slate-500 mt-2 font-medium">
          Ready to speak. Click &quot;Hear Spoken Aloud&quot; to synthesize and play audio.
        </p>
      </div>
    );
  }

  return (
    <div
      id="active-audio-player"
      className="p-4 rounded-xl border border-slate-200 bg-white shadow-xs space-y-3"
    >
      <audio
        ref={audioRef}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onDurationChange={handleLoadedMetadata}
        onEnded={handleEnded}
        onPlay={() => {
          if (!isSwitchingRef.current) onPlay();
        }}
        onPause={() => {
          if (!isSwitchingRef.current) onPause();
        }}
        onError={() => {
          playAttemptRef.current += 1;
          onPause();
        }}
        className="hidden"
      />

      {/* Waveform Visualizer */}
      <AudioVisualizer isPlaying={isPlaying} />

      {/* Progress & Scrub Bar */}
      <div className="space-y-1">
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-mono text-slate-500 w-9">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            id="audio-scrub-slider"
            min={0}
            max={duration || 100}
            step={0.05}
            value={currentTime}
            onChange={handleSeek}
            className="flex-1 h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
          />
          <span className="text-[11px] font-mono text-slate-500 w-9 text-right">
            {formatTime(duration)}
          </span>
        </div>
      </div>

      {/* Player Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2">
          {/* Replay */}
          <button
            type="button"
            id="btn-replay-audio"
            onClick={handleReplayInternal}
            title="Replay from start"
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          {/* Main Play / Pause */}
          <button
            type="button"
            id="btn-toggle-play"
            onClick={handleTogglePlay}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            {isPlaying ? (
              <>
                <Pause className="w-4 h-4 fill-current" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>Play</span>
              </>
            )}
          </button>

          {/* Voice and Style Badges */}
          <div className="hidden sm:flex items-center gap-1.5 pl-2 text-xs">
            <span className="px-2 py-0.5 rounded-md bg-slate-100 font-semibold text-slate-700 text-[11px]">
              {voiceName}
            </span>
            <span className="text-slate-400">•</span>
            <span className="px-2 py-0.5 rounded-md bg-indigo-50 font-medium text-indigo-700 text-[11px]">
              {styleName}
            </span>
          </div>
        </div>

        {/* Volume & Download */}
        <div className="flex items-center gap-3">
          {/* Volume slider */}
          <div className="flex items-center gap-1.5 text-slate-600">
            <button
              type="button"
              id="btn-toggle-mute"
              onClick={() => setIsMuted(!isMuted)}
              className="p-1 hover:text-slate-900 cursor-pointer"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-500" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              id="volume-slider"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                setVolume(parseFloat(e.target.value));
                if (isMuted) setIsMuted(false);
              }}
              className="w-16 h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
            />
          </div>

          {/* Download Audio */}
          <button
            type="button"
            id="btn-download-mp3"
            onClick={handleDownload}
            title="Скачать готовую аудиодорожку в формате MP3"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/60 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
          >
            {downloaded ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700 font-semibold">Сохранено</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 text-indigo-600" />
                <span>Скачать MP3</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
