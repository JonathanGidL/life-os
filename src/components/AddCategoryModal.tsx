'use client';

import { useState } from 'react';
import { X, Plus, Loader2 } from 'lucide-react';
import { db } from '@/lib/db';
import { v4 as uuidv4 } from 'uuid';
import { syncFromCloud } from '@/lib/sync';

export default function AddCategoryModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState('#3B82F6');
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const all = await db.categories.toArray();
    if (all.some((c) => c.name.toUpperCase() === name.trim().toUpperCase())) {
      alert('Kategori dengan nama ini sudah ada.');
      return;
    }

    setIsLoading(true);

    let gcalId = null;

    try {
      // 1. Tembak API untuk bikin kalender baru di GCal
      const res = await fetch('/api/sync/create-calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categoryName: name.trim().toUpperCase(), color })
      });
      
      const data = await res.json();
      if (data.success) {
        gcalId = data.gcalId;
      } else {
        alert("Gagal bikin Google Calendar: " + data.error);
      }
    } catch (error) {
      console.error("Gagal konek ke API GCal", error);
    }

    // 2. Simpan kategori ke Database lokal
    await db.categories.add({
      id: uuidv4(),
      name: name.toUpperCase(),
      color: color,
      gcalId: gcalId, // Simpan ID GCal-nya
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    await syncFromCloud();

    setName('');
    setIsLoading(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="bg-[#12151E] border border-[#222634] rounded-2xl w-full max-w-sm p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-semibold text-white">Tambah Tabel Baru</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1.5 font-mono">NAMA KATEGORI</label>
            <input 
              type="text" 
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Misal: PROJECTS"
              className="w-full bg-[#181C26] border border-[#262B3A] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1.5 font-mono">WARNA INDIKATOR</label>
            <input 
              type="color" 
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-full h-10 bg-[#181C26] border border-[#262B3A] rounded-xl cursor-pointer"
            />
          </div>

          <button type="submit" disabled={isLoading} className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-50">
            {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {isLoading ? 'Membuat Kalender...' : 'Buat Tabel'}
          </button>
        </form>
      </div>
    </div>
  );
}