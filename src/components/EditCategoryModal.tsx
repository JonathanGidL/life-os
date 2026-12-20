'use client';

import { useEffect, useState } from 'react';
import { X, Save } from 'lucide-react';
import type { Category } from '@/lib/db';

export default function EditCategoryModal({
  open, onClose, category, onSave,
}: {
  open: boolean;
  onClose: () => void;
  category: Category | null;
  onSave: (newName: string, newColor: string) => Promise<void> | void;
}) {
  const [name, setName] = useState('');
  const [color, setColor] = useState('#3B82F6');

  useEffect(() => {
    if (open && category) {
      setName(category.name);
      setColor(category.color || '#3B82F6');
    }
  }, [open, category]);

  if (!open || !category) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onSave(name.trim(), color);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="bg-[#121215] border border-[#27272A] rounded-2xl w-full max-w-sm p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">Edit Kategori</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1.5 font-mono">NAMA KATEGORI</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              autoFocus
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1.5 font-mono">WARNA</label>
            <div className="flex items-center gap-2">
              <label className="relative w-11 h-11 rounded-xl border border-[#27272A] cursor-pointer overflow-hidden shrink-0" style={{ backgroundColor: color }}>
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
              </label>
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="flex-1 bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
          <button type="submit" className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 rounded-xl flex items-center justify-center gap-2 transition-colors">
            <Save className="w-4 h-4" /> Simpan
          </button>
        </form>
      </div>
    </div>
  );
}