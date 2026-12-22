'use client';

import { useEffect, useState } from 'react';
import { X, Save } from 'lucide-react';
import FieldOptionsEditor, { type OptionItem } from './FieldOptionsEditor';
import { NOTION_COLORS } from '@/lib/field-utils';

export default function OptionsEditorModal({
  open, onClose, title, options, colorMap, groups, onSave,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  options: string[];
  colorMap: Record<string, string>;
  groups?: { todo?: string[]; inProgress?: string[]; complete?: string[] };
  onSave: (options: string[], colors: Record<string, string>) => Promise<void> | void;
}) {
  const [list, setList] = useState<OptionItem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      const items: OptionItem[] = options.map((o, i) => ({
        name: o,
        color: colorMap[o] || NOTION_COLORS[(i + 3) % NOTION_COLORS.length].hex,
      }));
      setList(items);
    }
  }, [open, options, colorMap]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    const names = list.map((o) => o.name.trim()).filter(Boolean);
    const unique = Array.from(new Set(names));
    const colors: Record<string, string> = {};
    for (const o of list) {
      if (o.name && o.color) colors[o.name] = o.color;
    }
    await onSave(unique, colors);
    setSaving(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="bg-[#121215] border border-[#27272A] rounded-2xl w-full max-w-md p-6 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <FieldOptionsEditor value={list} onChange={setList} groups={groups}/>

        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-xs text-zinc-400 hover:bg-[#18181C]">Batal</button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </div>
    </div>
  );
}