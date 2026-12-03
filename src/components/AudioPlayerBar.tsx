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

  // Sync playback rate to audio element
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Sync volume to audio element
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  // Handle source changes
  useEffect(() => {
    if (!audioRef.current || !audioUrl) return;
    audioRef.current.src = audioUrl;
    audioRef.current.load();
    setCurrentTime(0);
  }, [audioUrl]);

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
      setDuration(audioRef.current.duration || 0);
    }
  };

  const handleEnded = () => {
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
      audioRef.current?.pause();
      onPause();
    } else {
      audioRef.current?.play().catch(console.error);
      onPlay();
    }
  };

  const handleReplayInternal = () => {
    if (audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(console.error);
      onReplay();
    }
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
        onEnded={handleEnded}
        onPlay={onPlay}
        onPause={onPause}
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
