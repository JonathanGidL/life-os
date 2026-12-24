'use client';

import { useEffect, useState, useMemo } from 'react';
import { X, Plus, Save, ChevronDown, ChevronUp, Wand2, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Field, type Item } from '@/lib/db';
import { evaluateFormula, getLegacyDefaultExpression } from '@/lib/field-utils';
import { v4 as uuidv4 } from 'uuid';
import FieldOptionsEditor, { type OptionItem } from './FieldOptionsEditor';

type FieldType = Field['type'];

const TYPE_OPTIONS: { value: FieldType; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'long_text', label: 'Long Text / Notes' },
  { value: 'number', label: 'Number' },
  { value: 'select', label: 'Select' },
  { value: 'multi_select', label: 'Multi-select' },
  { value: 'status', label: 'Status' },
  { value: 'date', label: 'Date' },
  { value: 'checkbox', label: 'Checkbox' },
  { value: 'url', label: 'URL' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'formula', label: 'Formula' },
];

const FORMULA_TEMPLATES: { name: string; description: string; expression: string }[] = [
  {
    name: 'Days Left',
    description: 'Hitung mundur hari dengan pewarnaan otomatis',
    expression: `ifs(
  empty({Date}), "",
  daysLeft({Date}) < 0, style(format("{} days", daysLeft({Date})), "danger"),
  daysLeft({Date}) <= 3, style(format("{} days", daysLeft({Date})), "danger"),
  daysLeft({Date}) <= 7, style(format("{} days", daysLeft({Date})), "warn"),
  format("{} days", daysLeft({Date}))
)`,
  },
  {
    name: 'Grade',
    description: 'Nilai huruf dari field {Score} (A/B/C/R)',
    expression: `ifs(
  empty({Score}), "",
  {Score} > 100 || {Score} < 0, style("#INV", "neutral"),
  {Score} >= 93, style("A", "good"),
  {Score} >= 85, style("B", "#eab308"),
  {Score} >= 75, style("C", "#f97316"),
  {Score} >= 0, style("R", "danger"),
  ""
)`,
  },
  {
    name: 'Progress',
    description: 'Format {Done} / {Total} (persen)',
    expression: `format("{}/{} ({}%)", {Done}, {Total}, round({Done} / {Total} * 100))`,
  },
  {
    name: 'Concatenate',
    description: 'Gabung dua field dengan pemisah',
    expression: `format("{} — {}", {Title}, {Category})`,
  },
  {
    name: 'Simple Countdown',
    description: 'Hari menuju {Date} dengan warna',
    expression: `style(format("{} days", daysLeft({Date})), daysLeft({Date}) <= 3 ? "warn" : "good")`,
  },
];

const FORMULA_HELP: { name: string; sig: string; desc: string }[] = [
  { name: 'Field Reference', sig: '{FieldName}', desc: 'Rujuk field apa saja: {Date}, {Score}, {Test Type}, {Title}, {Status}, {Category}, atau key metadata lainnya.' },
  { name: 'today()', sig: 'today()', desc: 'Tanggal hari ini (00:00).' },
  { name: 'now()', sig: 'now()', desc: 'Waktu sekarang.' },
  { name: 'daysLeft()', sig: 'daysLeft({Date})', desc: 'Hari menuju tanggal (negatif jika sudah lewat).' },
  { name: 'daysBetween()', sig: 'daysBetween(a, b, "days"|"months"|"years")', desc: 'Selisih hari/bulan/tahun antara dua tanggal.' },
  { name: 'formatDate()', sig: 'formatDate({Date}, "DD MMM YYYY")', desc: 'Format tanggal sesuai pola.' },
  { name: 'empty()', sig: 'empty(x)', desc: 'true jika kosong.' },
  { name: 'format()', sig: 'format("{} hari", 5)', desc: 'Substitusi {} dengan argumen berurutan.' },
  { name: 'style()', sig: 'style(text, "good"|"warn"|"danger"|"info"|"#hex")', desc: 'Beri warna pill ke hasil teks.' },
  { name: 'if()', sig: 'if(cond, then, else)', desc: 'Kondisional (bisa juga ditulis IF).' },
  { name: 'ifs()', sig: 'ifs(c1, v1, c2, v2, ..., default)', desc: 'Multi-kondisi ala switch (bisa juga IFS).' },
  { name: 'Math', sig: 'round, floor, ceil, abs, min, max, sum, count, avg', desc: 'Operasi matematika & array.' },
  { name: 'String', sig: 'concat, join, lowercase, uppercase, trim, contains, startsWith, endsWith, length, tostring', desc: 'Operasi teks.' },
];

export default function AddFieldModal({
  isOpen,
  onClose,
  categoryName,
  fieldToEdit,
  presetCreatedAt,
}: {
  isOpen: boolean;
  onClose: () => void;
  categoryName: string;
  fieldToEdit?: Field | null;
  presetCreatedAt?: string;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState<FieldType>('text');
  const [optionsList, setOptionsList] = useState<OptionItem[]>([]);
  const [formulaExpression, setFormulaExpression] = useState('');
  const [showHelp, setShowHelp] = useState(false);
  const [previewResult, setPreviewResult] = useState('');
  const [previewTone, setPreviewTone] = useState<'good' | 'warn' | 'danger' | 'info' | 'neutral'>('neutral');

  const categoryFields = useLiveQuery(
    () => db.fields.where('categoryName').equals(categoryName).toArray(),
    [categoryName]
  ) || [];

  const availableFields = useMemo(() => {
    const standard = ['Title', 'Status', 'Category', 'Date', 'EndDate'];
    const custom = categoryFields
      .filter((f) => !f.name.startsWith('__') && f.type !== 'formula' && !standard.includes(f.name))
      .map((f) => f.name);
    return Array.from(new Set([...standard, ...custom]));
  }, [categoryFields]);

  useEffect(() => {
    if (!isOpen) return;
    if (fieldToEdit) {
      setName(fieldToEdit.name === '__status_options' ? 'Status' : fieldToEdit.name);
      setType(fieldToEdit.type);
      const colors = fieldToEdit.optionColors || {};
      setOptionsList(
        (fieldToEdit.options || []).map((n) => ({ name: n, color: colors[n] }))
      );
      let expr = fieldToEdit.formulaExpression || '';
      if (!expr && fieldToEdit.type === 'formula') {
        expr = getLegacyDefaultExpression(fieldToEdit);
      }
      setFormulaExpression(expr);
    } else {
      setName('');
      setType('text');
      setOptionsList([]);
      setFormulaExpression('');
    }
    setShowHelp(false);
    setPreviewResult('');
    setPreviewTone('neutral');
  }, [isOpen, fieldToEdit]);

  useEffect(() => {
    if (type !== 'formula' || !formulaExpression.trim()) {
      setPreviewResult('');
      setPreviewTone('neutral');
      return;
    }
    const timeout = setTimeout(() => {
      try {
        const dummyItem: Item = {
          id: 'preview',
          title: 'Sample Task',
          type: 'event',
          category: categoryName.toUpperCase(),
          status: 'Not Started',
          priority: 'Medium',
          is_all_day: false,
          metadata: {
            Score: 95, Nilai: 95, Done: 3, Total: 5,
            Priority: 'High', Difficulty: 'Mid', Notes: 'Sample',
            Description: 'Sample', Link: 'https://example.com',
          },
          start_time: new Date(Date.now() + 5 * 86400000).toISOString(),
          end_time: new Date(Date.now() + 5 * 86400000 + 3600000).toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        const dummyField: Field = {
          id: 'preview',
          categoryName,
          name: 'test',
          type: 'formula',
          formulaExpression,
          created_at: new Date().toISOString(),
        };
        const res = evaluateFormula(dummyField, dummyItem);
        setPreviewResult(res.display);
        setPreviewTone(res.tone);
      } catch {
        setPreviewResult('#ERR');
        setPreviewTone('danger');
      }
    }, 300);
    return () => clearTimeout(timeout);
  }, [formulaExpression, type, categoryName]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const isOptionType = ['select', 'multi_select', 'status'].includes(type);
    const parsedOptions = isOptionType ? optionsList.map((o) => o.name) : [];
    const parsedColors: Record<string, string> = {};
    if (isOptionType) {
      for (const o of optionsList) {
        if (o.color) parsedColors[o.name] = o.color;
      }
    }

    const fieldData: Omit<Field, 'id' | 'categoryName' | 'created_at'> = {
      name: fieldToEdit?.name === '__status_options' ? '__status_options' : name.trim(),
      type,
      options: parsedOptions,
      optionColors: Object.keys(parsedColors).length > 0 ? parsedColors : undefined,
      formulaExpression: type === 'formula' ? formulaExpression.trim() : undefined,
    };

    if (fieldToEdit) {
      await db.fields.update(fieldToEdit.id, fieldData,);
    } else {
      await db.fields.add({
        id: uuidv4(),
        categoryName,
        ...fieldData,
        created_at: presetCreatedAt || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
    onClose();
  };

  const insertSnippet = (snippet: string) => {
    setFormulaExpression((prev) => prev + snippet);
  };

  const toneClass = (tone: string) => {
    if (tone === 'good') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    if (tone === 'warn') return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    if (tone === 'danger') return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    if (tone === 'info') return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
    return 'bg-zinc-800 text-zinc-300 border-zinc-700';
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="bg-[#121215] border border-[#27272A] rounded-2xl w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-semibold text-white">
            {fieldToEdit ? 'Edit Kolom' : 'Tambah Kolom Baru'}
          </h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1.5 font-mono">NAMA KOLOM</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={fieldToEdit?.name === '__status_options'}
              placeholder="Misal: Priority Level"
              className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 disabled:opacity-60"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1.5 font-mono">TIPE DATA</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as FieldType)}
              className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
            >
              {TYPE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>

          {['select', 'multi_select', 'status'].includes(type) && (
            <div>
              <label className="block text-xs font-bold text-zinc-500 mb-1.5 font-mono">PILIHAN</label>
              <FieldOptionsEditor value={optionsList} onChange={setOptionsList} />
            </div>
          )}

          {type === 'formula' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-zinc-500 font-mono">CUSTOM EXPRESSION</label>
                <button
                  type="button"
                  onClick={() => setShowHelp((s) => !s)}
                  className="text-[10px] text-blue-400 hover:text-blue-300 flex items-center gap-1"
                >
                  {showHelp ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  Bantuan fungsi
                </button>
              </div>

              <textarea
                value={formulaExpression}
                onChange={(e) => setFormulaExpression(e.target.value)}
                placeholder="Misal: daysLeft({Date})"
                className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-blue-500 font-mono resize-none h-32"
                spellCheck={false}
              />

              {previewResult && (
                <div className="flex items-center gap-2 text-xs bg-[#18181C] border border-[#27272A] rounded-lg px-3 py-2">
                  <span className="text-zinc-500 font-mono text-[10px]">PREVIEW:</span>
                  <span className={`font-mono font-semibold px-2 py-0.5 rounded border text-[11px] ${toneClass(previewTone)}`}>
                    {previewResult}
                  </span>
                </div>
              )}

              <div>
                <p className="text-[10px] text-zinc-500 font-mono mb-1">FIELD YANG BISA DIRUJUK:</p>
                <div className="flex flex-wrap gap-1">
                  {availableFields.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => insertSnippet(`{${f}}`)}
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#18181C] border border-[#27272A] text-blue-300 hover:border-blue-500/40 transition-colors"
                    >
                      {`{${f}}`}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[10px] text-zinc-500 font-mono mb-1 flex items-center gap-1">
                  <Wand2 className="w-3 h-3" /> TEMPLATE CEPAT:
                </p>
                <div className="flex flex-wrap gap-1">
                  {FORMULA_TEMPLATES.map((t) => (
                    <button
                      key={t.name}
                      type="button"
                      onClick={() => setFormulaExpression(t.expression)}
                      className="text-[10px] px-2 py-1 rounded bg-[#18181C] border border-[#27272A] text-zinc-300 hover:border-blue-500/40 transition-colors"
                      title={t.description}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>

              {showHelp && (
                <div className="bg-[#0f0f12] border border-[#27272A] rounded-xl p-3 max-h-64 overflow-y-auto custom-scrollbar">
                  <p className="text-[11px] font-semibold text-white mb-2">Fungsi &amp; Sintaks</p>
                  <div className="space-y-1.5">
                    {FORMULA_HELP.map((h) => (
                      <div key={h.name} className="text-[10px] leading-relaxed">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-blue-300 font-mono">{h.name}</span>
                          <span className="text-zinc-500 font-mono">{h.sig}</span>
                        </div>
                        <p className="text-zinc-400 mt-0.5">{h.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 rounded-xl flex items-center justify-center gap-2 transition-colors"
          >
            {fieldToEdit ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {fieldToEdit ? 'Simpan Perubahan' : 'Simpan Kolom'}
          </button>

          {fieldToEdit && (
            <button
              type="button"
              onClick={async () => {
                const isStatusCfg = fieldToEdit.name === '__status_options';
                const msg = isStatusCfg
                  ? 'Reset daftar status ke default?'
                  : `Hapus kolom "${fieldToEdit.name}"? Nilai di semua baris ikut dihapus.`;
                if (!confirm(msg)) return;

                if (!isStatusCfg) {
                  const itemsInCat = await db.items
                    .filter((i) => i.category?.toUpperCase() === categoryName.toUpperCase())
                    .toArray();
                  for (const it of itemsInCat) {
                    if (it.metadata && fieldToEdit.name in it.metadata) {
                      const next = { ...it.metadata };
                      delete next[fieldToEdit.name];
                      await db.items.update(it.id, {
                        metadata: next,
                        updated_at: new Date().toISOString(),
                        sync_status: 'pending',
                      });
                    }
                  }
                }

                await db.fields.delete(fieldToEdit.id);
                await (await import('@/lib/supabase')).supabase.from('fields').delete().eq('id', fieldToEdit.id);
                onClose();
              }}
              className="w-full bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/20 text-rose-400 font-medium py-2.5 rounded-xl flex items-center justify-center gap-2 transition-colors mt-2"
            >
              <Trash2 className="w-4 h-4" />
              {fieldToEdit.name === '__status_options' ? 'Reset Status' : 'Hapus Kolom'}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}