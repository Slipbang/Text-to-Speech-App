import { useState, useMemo } from "react";
import { TextHistoryItem } from "../types";
import {
  History,
  Search,
  Star,
  FileText,
  Upload,
  ArrowUpRight,
  Trash2,
  Copy,
  Check,
  Download,
  Edit2,
  Calendar,
  Sparkles,
  Tag,
  Volume2,
} from "lucide-react";

interface TextHistoryProps {
  items: TextHistoryItem[];
  onSelectText: (text: string) => void;
  onSelectAndSpeak?: (text: string) => void;
  onDeleteItem: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onUpdateTitle: (id: string, newTitle: string) => void;
  onClearHistory: () => void;
  onUploadFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSaveCurrentText: () => void;
  currentTextLength: number;
}

export function TextHistory({
  items,
  onSelectText,
  onSelectAndSpeak,
  onDeleteItem,
  onToggleFavorite,
  onUpdateTitle,
  onClearHistory,
  onUploadFile,
  onSaveCurrentText,
  currentTextLength,
}: TextHistoryProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "favorites" | "files">("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (filterMode === "favorites" && !item.isFavorite) return false;
      if (filterMode === "files" && item.source !== "file") return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.text.toLowerCase().includes(q) ||
        (item.category && item.category.toLowerCase().includes(q))
      );
    });
  }, [items, searchQuery, filterMode]);

  const handleCopy = (item: TextHistoryItem, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(item.text);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDownload = (item: TextHistoryItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const blob = new Blob([item.text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${item.title.replace(/[^a-zA-Zа-яА-Я0-9_-]/g, "_") || "script"}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const startEditing = (item: TextHistoryItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(item.id);
    setEditingTitle(item.title);
  };

  const saveEditing = (id: string, e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (editingTitle.trim()) {
      onUpdateTitle(id, editingTitle.trim());
    }
    setEditingId(null);
  };

  const formatDate = (timestamp: number) => {
    const d = new Date(timestamp);
    const now = new Date();
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();

    if (isToday) {
      return `Сегодня, ${d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`;
    }
    return d.toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div id="text-history-section" className="space-y-4">
      {/* Header and Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
            <History className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-800 tracking-tight">
                История загруженных текстов и скриптов
              </h3>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                {items.length}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Сохраненные тексты для озвучки, загруженные файлы и сценарии онбординга
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Upload Text File Button */}
          <label
            htmlFor="upload-text-file-input"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition-all cursor-pointer shadow-2xs hover:scale-101 active:scale-99"
          >
            <Upload className="w-3.5 h-3.5 text-indigo-600" />
            <span>Загрузить файл (.txt, .md)</span>
            <input
              id="upload-text-file-input"
              type="file"
              accept=".txt,.md,.text,text/plain,text/markdown"
              className="hidden"
              onChange={onUploadFile}
            />
          </label>

          {/* Save Current Text Button */}
          {currentTextLength > 0 && (
            <button
              type="button"
              id="btn-save-current-text"
              onClick={onSaveCurrentText}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold transition-all cursor-pointer shadow-2xs hover:scale-101 active:scale-99"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-600" />
              <span>Сохранить текущий текст</span>
            </button>
          )}

          {items.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              title="Очистить историю текстов"
              className="p-1.5 rounded-xl hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer text-xs"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-1">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по названию или тексту сценария..."
            className="w-full pl-9 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all placeholder-slate-400"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-medium shrink-0">
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
              filterMode === "all"
                ? "bg-white text-indigo-700 shadow-2xs font-semibold"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Все ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("favorites")}
            className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer ${
              filterMode === "favorites"
                ? "bg-white text-amber-600 shadow-2xs font-semibold"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
            <span>Избранные ({items.filter((i) => i.isFavorite).length})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("files")}
            className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer ${
              filterMode === "files"
                ? "bg-white text-indigo-700 shadow-2xs font-semibold"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <FileText className="w-3 h-3 text-indigo-600" />
            <span>Файлы ({items.filter((i) => i.source === "file").length})</span>
          </button>
        </div>
      </div>

      {/* Items List */}
      {filteredItems.length === 0 ? (
        <div className="p-8 text-center bg-slate-50/70 border border-dashed border-slate-200 rounded-2xl text-slate-500 space-y-2">
          <FileText className="w-8 h-8 text-slate-400 mx-auto stroke-1" />
          <p className="text-xs font-medium">
            {searchQuery
              ? "Ничего не найдено по вашему запросу."
              : "История текстов пуста. Введите текст и нажмите «Озвучить» или загрузите файл!"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 max-h-[460px] overflow-y-auto pr-1">
          {filteredItems.map((item) => {
            const isEditing = editingId === item.id;

            return (
              <div
                key={item.id}
                id={`text-history-item-${item.id}`}
                className="group p-4 bg-white border border-slate-200 hover:border-indigo-300 rounded-2xl transition-all shadow-2xs hover:shadow-xs space-y-2.5 relative"
              >
                {/* Top Row: Title, Category, Source, Date & Actions */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    {isEditing ? (
                      <form
                        onSubmit={(e) => saveEditing(item.id, e)}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          className="px-2 py-1 text-xs border border-indigo-500 rounded-lg focus:outline-none flex-1 font-semibold"
                          autoFocus
                        />
                        <button
                          type="submit"
                          className="px-2 py-1 bg-indigo-600 text-white rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Ок
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => onSelectText(item.text)}
                          className="text-left font-bold text-xs sm:text-sm text-slate-900 hover:text-indigo-600 transition-colors cursor-pointer truncate max-w-[280px] sm:max-w-md"
                          title="Нажмите, чтобы вставить текст в редактор"
                        >
                          {item.title}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => startEditing(item, e)}
                          title="Переименовать заголовок"
                          className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-slate-700 transition-opacity cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>

                        {/* Badges */}
                        {item.category && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100">
                            {item.category}
                          </span>
                        )}
                        {item.source === "file" && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                            <FileText className="w-2.5 h-2.5" />
                            <span>Файл</span>
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        <span>{formatDate(item.createdAt)}</span>
                      </span>
                      <span>•</span>
                      <span>{item.wordCount} слов</span>
                      <span>•</span>
                      <span>{item.charCount} символов</span>
                      {item.tagsCount > 0 && (
                        <>
                          <span>•</span>
                          <span className="text-indigo-600 font-medium flex items-center gap-0.5">
                            <Tag className="w-2.5 h-2.5" />
                            <span>{item.tagsCount} тегов</span>
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Header Quick Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(item.id)}
                      title={item.isFavorite ? "Убрать из избранного" : "В избранное"}
                      className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer text-slate-400 hover:text-amber-500"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          item.isFavorite ? "fill-amber-400 text-amber-500" : ""
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleCopy(item, e)}
                      title="Скопировать весь текст"
                      className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer text-slate-400 hover:text-slate-800"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleDownload(item, e)}
                      title="Скачать файл (.txt)"
                      className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer text-slate-400 hover:text-slate-800"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      title="Удалить из истории"
                      className="p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Text Snippet with stylized preview */}
                <div
                  onClick={() => onSelectText(item.text)}
                  className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-100 text-xs text-slate-700 leading-relaxed cursor-pointer hover:bg-indigo-50/40 hover:border-indigo-100 transition-colors line-clamp-3 font-sans select-none"
                  title="Нажмите, чтобы вставить этот текст в редактор"
                >
                  {item.text}
                </div>

                {/* Bottom Action Bar */}
                <div className="flex items-center justify-between pt-1">
                  <div className="text-[11px] text-slate-400 italic">
                    Нажмите на карточку для загрузки в поле ввода
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectText(item.text)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/50 text-indigo-700 text-xs font-semibold transition-all cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      <span>Загрузить в редактор</span>
                    </button>

                    {onSelectAndSpeak && (
                      <button
                        type="button"
                        onClick={() => onSelectAndSpeak(item.text)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-all cursor-pointer shadow-2xs"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Озвучить</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
