import { SAMPLE_PRESETS } from "../constants";
import { SamplePreset } from "../types";
import { Type, Sparkles, Trash2, Copy, Check, Gauge, Volume2, ShieldCheck, Eye, EyeOff, History, Upload, BookmarkPlus } from "lucide-react";
import { useState, useRef } from "react";
import { TagSelector } from "./TagSelector";

interface TextInputAreaProps {
  text: string;
  onChangeText: (text: string) => void;
  onApplyPreset: (preset: SamplePreset) => void;
  playbackRate: number;
  onChangePlaybackRate: (rate: number) => void;
  textHistoryCount?: number;
  onOpenTextHistory?: () => void;
  onUploadFile?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSaveCurrentText?: () => void;
}

export function TextInputArea({
  text,
  onChangeText,
  onApplyPreset,
  playbackRate,
  onChangePlaybackRate,
  textHistoryCount = 0,
  onOpenTextHistory,
  onUploadFile,
  onSaveCurrentText,
}: TextInputAreaProps) {
  const [copied, setCopied] = useState(false);
  const [showCleanPreview, setShowCleanPreview] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const charCount = text.length;

  // Extract bracketed tags for intelligence banner
  const detectedTags = Array.from(new Set(text.match(/\[[^\]]+\]/g) || []));
  const hasTags = detectedTags.length > 0;

  // Calculate clean text preview without tags, preserving all user words
  const cleanSpokenPreview = text
    .replace(/[\[\{]([^\]\}]+)[\]\}]/g, (_match, inner) => {
      const key = inner.trim().toLowerCase();
      if (key === "пауза" || key === "длинная пауза") return " ... ";
      if (key === "короткая пауза") return " , ";
      if (key === "смех" || key === "смешок") return " 😆 ";
      if (key === "вздох" || key === "вдох") return " 💨 ";
      if (
        [
          "радостно", "грустно", "злость", "удивление", "нежно",
          "иронично", "разговорный тон", "профессиональный тон",
          "шёпот", "шепот", "громче", "тише", "быстрее", "медленнее",
          "спокойно", "уверенно", "бодро", "энергично"
        ].includes(key)
      ) {
        return " ";
      }
      // Preserve user content inside brackets (e.g. [Регистрация] -> Регистрация)
      return ` ${inner} `;
    })
    .replace(/\s+/g, " ")
    .trim();

  const handleCopy = () => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleClear = () => {
    onChangeText("");
  };

  // Cursor-aware tag insertion
  const handleInsertTag = (tag: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      onChangeText(text ? `${text} ${tag} ` : `${tag} `);
      return;
    }

    const start = textarea.selectionStart ?? text.length;
    const end = textarea.selectionEnd ?? text.length;

    // Insert tag with spaces around it if needed
    const before = text.substring(0, start);
    const after = text.substring(end);

    const prefix = before.length > 0 && !before.endsWith(" ") && !before.endsWith("\n") ? " " : "";
    const suffix = after.length > 0 && !after.startsWith(" ") && !after.startsWith("\n") ? " " : " ";

    const insertion = `${prefix}${tag}${suffix}`;
    const newText = before + insertion + after;

    onChangeText(newText);

    // Reposition cursor right after inserted tag
    setTimeout(() => {
      textarea.focus();
      const newCursorPos = start + insertion.length;
      textarea.setSelectionRange(newCursorPos, newCursorPos);
    }, 10);
  };

  return (
    <div id="text-input-section" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <label
            htmlFor="tts-text-input"
            className="text-sm font-semibold text-slate-800 tracking-tight flex items-center gap-1.5"
          >
            <Type className="w-4 h-4 text-indigo-600" />
            <span>Текст для озвучки</span>
          </label>

          {/* Quick History Access */}
          {onOpenTextHistory && (
            <button
              type="button"
              id="btn-goto-text-history"
              onClick={onOpenTextHistory}
              title="Перейти к сохраненным и загруженным текстам"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-indigo-600" />
              <span>История текстов</span>
              {textHistoryCount > 0 && (
                <span className="px-1.5 py-0.2 bg-indigo-100 text-indigo-800 text-[10px] font-bold rounded-full">
                  {textHistoryCount}
                </span>
              )}
            </button>
          )}

          {/* Quick File Upload */}
          {onUploadFile && (
            <label
              htmlFor="quick-upload-text-file"
              title="Загрузить текст из файла (.txt, .md)"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 hover:text-slate-900 text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              <span>Загрузить файл</span>
              <input
                id="quick-upload-text-file"
                type="file"
                accept=".txt,.md,.text,text/plain,text/markdown"
                className="hidden"
                onChange={onUploadFile}
              />
            </label>
          )}

          {/* Quick Save */}
          {onSaveCurrentText && text.trim().length > 0 && (
            <button
              type="button"
              id="quick-save-current-text"
              onClick={onSaveCurrentText}
              title="Сохранить текущий текст в историю текстов"
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-emerald-50 text-emerald-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-emerald-600" />
              <span>Сохранить в историю</span>
            </button>
          )}
        </div>

        {/* Speed Rate Pill Selectors */}
        <div id="playback-speed-controls" className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
          <span className="text-[11px] text-slate-500 font-medium px-1.5 flex items-center gap-1">
            <Gauge className="w-3 h-3 text-slate-500" />
            Скорость:
          </span>
          {[0.75, 1.0, 1.25, 1.5].map((rate) => (
            <button
              type="button"
              id={`speed-btn-${rate}`}
              key={rate}
              onClick={() => onChangePlaybackRate(rate)}
              className={`px-2 py-0.5 rounded-md font-semibold text-[11px] transition-all cursor-pointer ${
                playbackRate === rate
                  ? "bg-white text-indigo-600 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {rate}x
            </button>
          ))}
        </div>
      </div>

      {/* Preset Inspiration Pills */}
      <div id="sample-presets-bar" className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        <span className="text-[11px] text-slate-600 font-medium flex items-center gap-1 whitespace-nowrap pl-0.5">
          <Sparkles className="w-3 h-3 text-amber-500" />
          Примеры:
        </span>
        {SAMPLE_PRESETS.map((preset) => (
          <button
            type="button"
            id={`preset-btn-${preset.id}`}
            key={preset.id}
            onClick={() => onApplyPreset(preset)}
            className="whitespace-nowrap px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/50 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
          >
            {preset.title}
          </button>
        ))}
      </div>

      {/* Textarea */}
      <div className="relative rounded-xl border border-slate-200 bg-white focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20 transition-all shadow-xs">
        <textarea
          ref={textareaRef}
          id="tts-text-input"
          value={text}
          onChange={(e) => onChangeText(e.target.value)}
          placeholder="Введите или вставьте текст, который хотите озвучить... Вы можете использовать теги настроения и пауз из панели ниже!"
          rows={5}
          className="w-full p-3.5 text-sm text-slate-800 placeholder-slate-400 bg-transparent resize-y focus:outline-none leading-relaxed min-h-[120px]"
        />

        {/* Textarea Bottom Bar */}
        <div className="flex items-center justify-between px-3.5 py-2 border-t border-slate-100 bg-slate-50/50 rounded-b-xl text-xs text-slate-500">
          <div className="flex items-center gap-3 font-mono text-[11px]">
            <span>{charCount} символов</span>
            <span>•</span>
            <span>{wordCount} слов</span>
          </div>

          <div className="flex items-center gap-1">
            {text.length > 0 && (
              <>
                <button
                  type="button"
                  id="btn-copy-text"
                  onClick={handleCopy}
                  title="Скопировать текст"
                  className="p-1 rounded hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer flex items-center gap-1 text-[11px]"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-600 font-medium">Скопировано</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Копировать</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  id="btn-clear-text"
                  onClick={handleClear}
                  title="Очистить поле"
                  className="p-1 rounded hover:bg-rose-50 text-slate-500 hover:text-rose-600 transition-colors cursor-pointer flex items-center gap-1 text-[11px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Очистить</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Smart Tags Status Notice */}
      {hasTags && (
        <div className="p-2.5 bg-emerald-50/80 border border-emerald-200/80 rounded-xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-start sm:items-center gap-2 text-emerald-900">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <span className="font-semibold text-emerald-950">Режиссёрские теги применены: </span>
              <span className="text-emerald-800">
                диктор передаст оттенки ({detectedTags.join(", ")}), слова в скобках <span className="font-medium underline decoration-emerald-500">не будут произноситься</span>.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowCleanPreview(!showCleanPreview)}
            className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-medium text-[11px] bg-white/70 px-2 py-1 rounded-lg border border-emerald-200 shrink-0 cursor-pointer self-start sm:self-auto"
          >
            {showCleanPreview ? (
              <>
                <EyeOff className="w-3 h-3" />
                <span>Скрыть чистый текст</span>
              </>
            ) : (
              <>
                <Eye className="w-3 h-3" />
                <span>Что услышит слушатель</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Clean Spoken Speech Preview */}
      {hasTags && showCleanPreview && (
        <div className="p-3 bg-slate-100/90 border border-slate-200 rounded-xl text-xs space-y-1">
          <div className="flex items-center gap-1 text-slate-700 font-semibold">
            <Volume2 className="w-3.5 h-3.5 text-indigo-600" />
            <span>Чистый текст, который озвучит диктор (без слов тегов):</span>
          </div>
          <p className="text-slate-800 italic bg-white p-2 rounded-lg border border-slate-200/70 leading-relaxed font-sans">
            «{cleanSpokenPreview || "..."}»
          </p>
        </div>
      )}

      {/* Voice Tags Panel from Screenshot */}
      <div className="p-3.5 bg-white rounded-2xl border border-slate-200/90 shadow-2xs">
        <TagSelector onInsertTag={handleInsertTag} />
      </div>
    </div>
  );
}
