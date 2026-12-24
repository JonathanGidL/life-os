'use client';

import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type NoteLabel } from '@/lib/db';
import { X, Plus, Trash2, Tag } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { syncFromCloud } from '@/lib/sync';

const DEFAULT_COLORS = [
  '#3B82F6', '#A855F7', '#10B981', '#F59E0B', '#EF4444',
  '#06B6D4', '#EC4899', '#84CC16', '#F97316', '#6366F1',
];

export default function NoteLabelsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const labels = useLiveQuery(() => db.noteLabels.toArray()) || [];
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(DEFAULT_COLORS[0]);

  if (!open) return null;

  const addLabel = async () => {
    const name = newName.trim();
    if (!name) return;
    if (labels.some((l) => l.name.toLowerCase() === name.toLowerCase())) return;
    await db.noteLabels.add({
      id: uuidv4(),
      name,
      color: newColor,
      created_at: new Date().toISOString(),
    });
    setNewName('');
    setNewColor(DEFAULT_COLORS[(labels.length + 1) % DEFAULT_COLORS.length]);
    syncFromCloud();
  };

  const updateColor = async (label: NoteLabel, color: string) => {
    await db.noteLabels.update(label.id, { color });
    syncFromCloud();
  };

  const removeLabel = async (id: string) => {
    if (!confirm('Hapus label ini? Label pada catatan lama tetap tersimpan sebagai teks.')) return;
    await db.noteLabels.delete(id);
    await (await import('@/lib/supabase')).supabase.from('note_labels').delete().eq('id', id);
    syncFromCloud();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="bg-[#121215] border border-[#27272A] rounded-2xl w-full max-w-md p-6 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-blue-400" />
            <h2 className="text-lg font-semibold text-white">Kelola Label Catatan</h2>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-2 mb-4">
          <input
            type="color"
            value={newColor}
            onChange={(e) => setNewColor(e.target.value)}
            className="w-10 h-10 rounded-lg border border-[#27272A] bg-transparent cursor-pointer shrink-0"
          />
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addLabel()}
            placeholder="Nama label baru..."
            className="flex-1 bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
          />
          <button
            onClick={addLabel}
            className="bg-blue-600 hover:bg-blue-500 text-white p-2.5 rounded-xl transition-colors"
            title="Tambah label"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          {labels.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-6">Belum ada label.</p>
          ) : (
            labels.map((l) => (
              <div
                key={l.id}
                className="flex items-center gap-2 bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-2"
              >
                <input
                  type="color"
                  value={l.color}
                  onChange={(e) => updateColor(l, e.target.value)}
                  className="w-7 h-7 rounded-md border border-[#27272A] bg-transparent cursor-pointer shrink-0"
                />
                <span
                  className="flex-1 px-2 py-0.5 rounded border text-xs font-semibold"
                  style={{
                    color: l.color,
                    borderColor: l.color + '80',
                    backgroundColor: l.color + '20',
                  }}
                >
                  {l.name}
                </span>
                <button
                  onClick={() => removeLabel(l.id)}
                  className="text-zinc-500 hover:text-rose-500 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="flex justify-end mt-5">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs text-zinc-400 hover:bg-[#18181C]"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}