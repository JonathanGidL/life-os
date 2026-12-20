'use client';

import type { RecurrenceRule } from '@/lib/db';

const FREQ = [
  { value: 'day', label: 'day' },
  { value: 'week', label: 'week' },
  { value: 'month', label: 'month' },
  { value: 'year', label: 'year' },
] as const;

// Monday-first display, mapped to JS getDay() values
const WEEKDAYS = [
  { day: 1, label: 'M' }, { day: 2, label: 'T' }, { day: 3, label: 'W' },
  { day: 4, label: 'T' }, { day: 5, label: 'F' }, { day: 6, label: 'S' },
  { day: 0, label: 'S' },
];

export default function RecurrenceEditor({
  value, onChange,
}: {
  value: RecurrenceRule | null | undefined;
  onChange: (r: RecurrenceRule | null) => void;
}) {
  const rule = value;
  if (!rule) return null;

  const setRule = (patch: Partial<RecurrenceRule>) => onChange({ ...rule, ...patch });
  const endsType = rule.ends?.type || 'never';

  const toggleWeekday = (day: number) => {
    const cur = rule.byWeekday || [];
    const next = cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day].sort();
    setRule({ byWeekday: next });
  };

  return (
    <div className="p-3 bg-[#0f0f12] border border-[#27272A] rounded-xl space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[10px] font-bold text-zinc-500 font-mono tracking-wider">REPEAT EVERY</span>
        <input
          type="number"
          min={1}
          value={rule.interval}
          onChange={(e) => setRule({ interval: Math.max(1, parseInt(e.target.value) || 1) })}
          className="w-14 bg-[#18181C] border border-[#27272A] rounded-lg px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-blue-500"
        />
        <select
          value={rule.frequency}
          onChange={(e) => setRule({ frequency: e.target.value as any, byWeekday: e.target.value === 'week' ? rule.byWeekday || [] : undefined })}
          className="bg-[#18181C] border border-[#27272A] rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-blue-500"
        >
          {FREQ.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </div>

      {rule.frequency === 'week' && (
        <div>
          <p className="text-[10px] font-bold text-zinc-500 font-mono tracking-wider mb-1.5">REPEAT ON</p>
          <div className="flex gap-1">
            {WEEKDAYS.map((wd) => {
              const active = (rule.byWeekday || []).includes(wd.day);
              return (
                <button
                  key={wd.day}
                  type="button"
                  onClick={() => toggleWeekday(wd.day)}
                  className={`w-7 h-7 rounded-full text-[11px] font-mono font-semibold transition-colors ${
                    active ? 'bg-blue-500 text-white' : 'bg-[#18181C] border border-[#27272A] text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {wd.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <p className="text-[10px] font-bold text-zinc-500 font-mono tracking-wider mb-1.5">ENDS</p>
        <div className="space-y-1.5">
          {(['never', 'on', 'after'] as const).map((t) => (
            <label key={t} className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="radio"
                checked={endsType === t}
                onChange={() => {
                  if (t === 'never') setRule({ ends: undefined });
                  else if (t === 'on') setRule({ ends: { type: 'on', date: rule.ends?.date || new Date().toISOString().slice(0, 10) } });
                  else setRule({ ends: { type: 'after', count: rule.ends?.count || 5 } });
                }}
                className="accent-blue-500"
              />
              {t === 'never' && 'Never'}
              {t === 'on' && (
                <>
                  On
                  <input
                    type="date"
                    value={rule.ends?.date || ''}
                    onChange={(e) => setRule({ ends: { type: 'on', date: e.target.value } })}
                    disabled={endsType !== 'on'}
                    className="bg-[#18181C] border border-[#27272A] rounded-md px-2 py-0.5 text-xs text-white focus:outline-none focus:border-blue-500 [color-scheme:dark] disabled:opacity-40"
                  />
                </>
              )}
              {t === 'after' && (
                <>
                  After
                  <input
                    type="number"
                    min={1}
                    value={rule.ends?.count || 5}
                    onChange={(e) => setRule({ ends: { type: 'after', count: Math.max(1, parseInt(e.target.value) || 1) } })}
                    disabled={endsType !== 'after'}
                    className="w-14 bg-[#18181C] border border-[#27272A] rounded-md px-2 py-0.5 text-xs text-white focus:outline-none focus:border-blue-500 disabled:opacity-40"
                  />
                  occurrences
                </>
              )}
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

export function recurrenceSummary(rule: RecurrenceRule | null | undefined): string {
  if (!rule) return 'Never';
  const iv = rule.interval;
  const freq = iv === 1 ? rule.frequency : `${rule.frequency}s`;
  const base = iv === 1 ? `Every ${rule.frequency}` : `Every ${iv} ${freq}`;
  if (rule.ends?.type === 'after') return `${base} · ${rule.ends.count}x`;
  if (rule.ends?.type === 'on') return `${base} · until ${rule.ends.date}`;
  return base;
}