import { VOICE_STYLES } from "../constants";
import { VoiceStyle } from "../types";
import {
  Mic,
  Smile,
  BookOpen,
  Flame,
  Sparkles,
  Radio,
  Zap,
  Volume1,
  SlidersHorizontal,
  Lock,
  AudioWaveform,
} from "lucide-react";

interface StyleSelectorProps {
  selectedStyle: string;
  onSelectStyle: (styleId: string) => void;
  customInstruction: string;
  onChangeCustomInstruction: (val: string) => void;
  selectedPitch?: string;
  onChangePitch?: (pitch: string) => void;
  pitchLock?: boolean;
  onTogglePitchLock?: (val: boolean) => void;
}

const ICONS_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Mic,
  Smile,
  BookOpen,
  Flame,
  Sparkles,
  Radio,
  Zap,
  Volume1,
};

const PITCH_OPTIONS = [
  {
    id: "stable",
    label: "Стабильная высота",
    description: "Ровный тон без скачков и перепадов регистра",
    badge: "Рекомендуется",
  },
  {
    id: "low",
    label: "Низкий / Баритон",
    description: "Глубокий, плотный и бархатный мужской тембр",
    badge: "Глубокий",
  },
  {
    id: "medium",
    label: "Естественный средний",
    description: "Классическая разговорная высота диктора",
    badge: "Стандарт",
  },
  {
    id: "high",
    label: "Звонкий / Высокий",
    description: "Более открытый и звонкий тон подачи",
    badge: "Выше",
  },
];

export function StyleSelector({
  selectedStyle,
  onSelectStyle,
  customInstruction,
  onChangeCustomInstruction,
  selectedPitch = "stable",
  onChangePitch,
  pitchLock = true,
  onTogglePitchLock,
}: StyleSelectorProps) {
  return (
    <div id="style-selector-section" className="space-y-4">
      <div className="flex items-center justify-between">
        <label className="text-sm font-semibold text-slate-800 tracking-tight flex items-center gap-1.5">
          <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
          <span>Стиль и интонация озвучки</span>
        </label>
        <span className="text-xs text-slate-500 font-medium">
          Подача для ИТ-продуктов и обучающих видео
        </span>
      </div>

      <div id="style-pills-list" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {VOICE_STYLES.map((style: VoiceStyle) => {
          const isSelected = selectedStyle === style.id;
          const Icon = ICONS_MAP[style.iconName] || Mic;

          return (
            <button
              type="button"
              id={`style-btn-${style.id}`}
              key={style.id}
              onClick={() => onSelectStyle(style.id)}
              className={`text-left p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                isSelected
                  ? "border-indigo-600 bg-indigo-50/70 text-indigo-950 ring-2 ring-indigo-500/20 shadow-sm"
                  : "border-slate-200 hover:border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                    isSelected
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                    isSelected
                      ? "bg-indigo-200/70 text-indigo-800"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {style.badge}
                </span>
              </div>

              <div>
                <h5 className="font-semibold text-xs leading-tight mb-1">
                  {style.label}
                </h5>
                <p className="text-[11px] text-slate-500 line-clamp-2 leading-snug">
                  {style.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Pitch & Height Stability Controls */}
      <div className="pt-2 border-t border-slate-100 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <AudioWaveform className="w-4 h-4 text-indigo-600" />
            <h4 className="text-xs font-bold text-slate-800 tracking-tight">
              Высота голоса и фиксация регистра (Pitch)
            </h4>
          </div>

          {onTogglePitchLock && (
            <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-slate-700">
              <input
                type="checkbox"
                checked={pitchLock}
                onChange={(e) => onTogglePitchLock(e.target.checked)}
                className="w-3.5 h-3.5 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
              />
              <span className="flex items-center gap-1 font-medium text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 text-[11px]">
                <Lock className="w-3 h-3 text-emerald-600" />
                <span>Фиксация регистра включена (без скачков высоты)</span>
              </span>
            </label>
          )}
        </div>

        {/* Pitch Selection Buttons */}
        {onChangePitch && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PITCH_OPTIONS.map((opt) => {
              const isSelected = selectedPitch === opt.id;
              return (
                <button
                  type="button"
                  key={opt.id}
                  id={`pitch-btn-${opt.id}`}
                  onClick={() => onChangePitch(opt.id)}
                  className={`text-left p-2.5 rounded-xl border text-xs transition-all cursor-pointer ${
                    isSelected
                      ? "border-indigo-500 bg-indigo-50/80 text-indigo-950 font-semibold ring-1 ring-indigo-400"
                      : "border-slate-200 bg-white hover:border-slate-300 text-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <span className="font-semibold text-xs">{opt.label}</span>
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded-md ${
                        isSelected
                          ? "bg-indigo-200 text-indigo-900 font-bold"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {opt.badge}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 line-clamp-1 leading-snug">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Optional Custom Style Prompt override toggle */}
      <div id="custom-style-prompt-container" className="pt-1">
        <details className="group">
          <summary className="text-xs font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer select-none list-none flex items-center gap-1">
            <span className="group-open:rotate-90 transition-transform">▸</span>
            <span>Дополнительные режиссерские указания (опционально)</span>
          </summary>
          <div className="mt-2 pl-3 border-l-2 border-indigo-200">
            <input
              type="text"
              id="custom-style-input"
              value={customInstruction}
              onChange={(e) => onChangeCustomInstruction(e.target.value)}
              placeholder="Например: Говорить уверенным баритоном без повышения тона в конце предложений..."
              className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Оставьте пустым для использования выбранного стиля и настроек высоты тона.
            </p>
          </div>
        </details>
      </div>
    </div>
  );
}
