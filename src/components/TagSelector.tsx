import { useState } from "react";
import { DEFAULT_VOICE_TAGS, VOICE_TAG_CATEGORIES } from "../constants";
import { VoiceTag } from "../types";
import { Plus, Tag, Sparkles, HelpCircle } from "lucide-react";

interface TagSelectorProps {
  onInsertTag: (tag: string) => void;
}

export function TagSelector({ onInsertTag }: TagSelectorProps) {
  const [customTags, setCustomTags] = useState<VoiceTag[]>(() => {
    try {
      const saved = localStorage.getItem("tts_custom_voice_tags");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [newTagInput, setNewTagInput] = useState("");
  const [showHelp, setShowHelp] = useState(false);

  const handleAddCustomTag = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTagInput.trim();
    if (!trimmed) return;

    // Normalize tag with brackets if user didn't include them
    const formattedTag = trimmed.startsWith("[") && trimmed.endsWith("]")
      ? trimmed
      : `[${trimmed}]`;

    // Check if already exists
    const exists = [...DEFAULT_VOICE_TAGS, ...customTags].some(
      (t) => t.tag.toLowerCase() === formattedTag.toLowerCase()
    );

    if (!exists) {
      const newTag: VoiceTag = {
        id: `custom-${Date.now()}`,
        tag: formattedTag,
        label: formattedTag,
        category: "custom",
      };
      const updated = [...customTags, newTag];
      setCustomTags(updated);
      try {
        localStorage.setItem("tts_custom_voice_tags", JSON.stringify(updated));
      } catch (err) {
        console.error(err);
      }
    }

    // Immediately insert into text
    onInsertTag(formattedTag);
    setNewTagInput("");
  };

  const handleDeleteCustomTag = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = customTags.filter((t) => t.id !== id);
    setCustomTags(updated);
    try {
      localStorage.setItem("tts_custom_voice_tags", JSON.stringify(updated));
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div id="voice-tags-container" className="space-y-3.5 pt-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Tag className="w-4 h-4 text-indigo-600" />
          <h4 className="text-sm font-semibold text-slate-800 tracking-tight">
            Оттенки звучания и режиссерские теги
          </h4>
        </div>
        <button
          type="button"
          onClick={() => setShowHelp(!showHelp)}
          className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1 cursor-pointer"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span>Как это работает?</span>
        </button>
      </div>

      {showHelp && (
        <div className="p-3 bg-indigo-50/70 border border-indigo-100 rounded-xl text-xs text-indigo-950 space-y-1">
          <p className="font-semibold">Вставка оттенков звучания:</p>
          <p className="text-indigo-800 leading-relaxed">
            Нажимайте на теги, чтобы вставить их в нужное место текста. Модель не станет читать слова в скобках, а передаст эту эмоцию, интонацию или звук (например, сделает паузу, перейдет на шепот или добавит смех).
          </p>
        </div>
      )}

      {/* Categories from user screenshot */}
      <div className="space-y-3">
        {VOICE_TAG_CATEGORIES.map((cat) => {
          const categoryTags = DEFAULT_VOICE_TAGS.filter((t) => t.category === cat.id);

          return (
            <div key={cat.id} className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-600 pl-0.5">
                {cat.label}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {categoryTags.map((tagItem) => (
                  <button
                    type="button"
                    key={tagItem.id}
                    id={`tag-btn-${tagItem.id}`}
                    onClick={() => onInsertTag(tagItem.tag)}
                    title={`Вставить ${tagItem.tag} в текст`}
                    className="px-3 py-1.5 rounded-xl border border-indigo-100 bg-indigo-50/50 hover:bg-indigo-100/70 hover:border-indigo-300 text-indigo-900 text-xs font-medium transition-all shadow-2xs hover:scale-102 active:scale-98 cursor-pointer select-none"
                  >
                    {tagItem.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })}

        {/* Custom Tags Section if any */}
        {customTags.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-600 pl-0.5 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-500" />
              <span>Ваши сохраненные теги</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {customTags.map((tagItem) => (
                <div
                  key={tagItem.id}
                  className="group inline-flex items-center rounded-xl border border-purple-200 bg-purple-50 text-purple-900 text-xs font-medium transition-all shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() => onInsertTag(tagItem.tag)}
                    className="px-3 py-1.5 cursor-pointer hover:text-purple-700"
                  >
                    {tagItem.label}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteCustomTag(tagItem.id, e)}
                    title="Удалить тег"
                    className="pr-2 text-purple-400 hover:text-rose-600 cursor-pointer text-xs"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Custom Tag Input */}
        <form onSubmit={handleAddCustomTag} className="pt-1 flex items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              id="input-custom-tag"
              value={newTagInput}
              onChange={(e) => setNewTagInput(e.target.value)}
              placeholder="Вписать свой оттенок, например: [с сарказмом], [таинственно], [с придыханием]..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800 placeholder-slate-400 transition-all"
            />
          </div>
          <button
            type="submit"
            disabled={!newTagInput.trim()}
            id="btn-add-custom-tag"
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Вставить тег</span>
          </button>
        </form>
      </div>
    </div>
  );
}
