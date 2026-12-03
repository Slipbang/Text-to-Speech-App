import { TTSHistoryItem } from "../types";
import { Play, Download, Trash2, Clock, Volume2 } from "lucide-react";

interface ClipHistoryProps {
  history: TTSHistoryItem[];
  onPlayClip: (item: TTSHistoryItem) => void;
  onDeleteClip: (id: string) => void;
  onClearHistory: () => void;
  activeClipId: string | null;
}

export function ClipHistory({
  history,
  onPlayClip,
  onDeleteClip,
  onClearHistory,
  activeClipId,
}: ClipHistoryProps) {
  if (history.length === 0) {
    return null;
  }

  const formatTimestamp = (ts: number) => {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  return (
    <div id="clip-history-section" className="space-y-3 pt-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-slate-800 tracking-tight flex items-center gap-1.5">
          <Clock className="w-4 h-4 text-indigo-600" />
          <span>Spoken Clips History ({history.length})</span>
        </h4>
        <button
          type="button"
          id="btn-clear-history"
          onClick={onClearHistory}
          className="text-xs text-slate-500 hover:text-rose-600 transition-colors font-medium cursor-pointer"
        >
          Clear All
        </button>
      </div>

      <div id="history-items-list" className="space-y-2">
        {history.map((item) => {
          const isActive = activeClipId === item.id;

          return (
            <div
              key={item.id}
              id={`history-clip-${item.id}`}
              className={`p-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                isActive
                  ? "border-indigo-500 bg-indigo-50/50 shadow-xs"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <button
                  type="button"
                  id={`btn-history-play-${item.id}`}
                  onClick={() => onPlayClip(item)}
                  title="Play this clip"
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    isActive
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-700"
                  }`}
                >
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </button>

                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-800 font-medium truncate mb-1">
                    &ldquo;{item.text}&rdquo;
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-700">
                      {item.voice}
                    </span>
                    <span>•</span>
                    <span className="capitalize">{item.style}</span>
                    <span>•</span>
                    <span>{item.duration}s</span>
                    <span>•</span>
                    <span>{formatTimestamp(item.timestamp)}</span>
                    <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                      MP3
                    </span>
                    {item.engine === "browser" && (
                      <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[10px] font-medium">
                        Device Voice
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {item.audioUrl && (
                  <a
                    href={item.audioUrl}
                    download={`speech-${item.voice.toLowerCase()}-${item.id}.${item.format || "mp3"}`}
                    title="Скачать MP3"
                    className="p-1.5 rounded hover:bg-indigo-50 text-indigo-600 hover:text-indigo-800 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  id={`btn-delete-clip-${item.id}`}
                  onClick={() => onDeleteClip(item.id)}
                  title="Remove from history"
                  className="p-1.5 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
