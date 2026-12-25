import type { Field, Item } from './db';

// ==========================================
// PILL STYLING (untuk select/status)
// ==========================================

const PILL_PALETTE = [
  'bg-amber-900/60 text-amber-200 border-amber-700/50',
  'bg-rose-900/60 text-rose-200 border-rose-700/50',
  'bg-blue-900/60 text-blue-200 border-blue-700/50',
  'bg-yellow-900/60 text-yellow-200 border-yellow-700/50',
  'bg-emerald-900/60 text-emerald-200 border-emerald-700/50',
  'bg-purple-900/60 text-purple-200 border-purple-700/50',
  'bg-pink-900/60 text-pink-200 border-pink-700/50',
  'bg-orange-900/60 text-orange-200 border-orange-700/50',
  'bg-cyan-900/60 text-cyan-200 border-cyan-700/50',
  'bg-zinc-800 text-zinc-300 border-zinc-700',
];

function hashString(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function getPillClass(value: string, isStatus = false): string {
  const v = (value || '').trim().toLowerCase();
  if (isStatus) {
    if (v.includes('done') || v.includes('selesai') || v.includes('complete'))
      return 'bg-emerald-900/60 text-emerald-200 border-emerald-700/50';
    if (v.includes('studied') && !v.includes('not'))
      return 'bg-cyan-900/60 text-cyan-200 border-cyan-700/50';
    if (v.includes('not studied') || v.includes('not started') || v.includes('belum'))
      return 'bg-amber-900/60 text-amber-200 border-amber-700/50';
    if (v.includes('progress') || v.includes('sedang'))
      return 'bg-yellow-900/60 text-yellow-200 border-yellow-700/50';
    if (v.includes('cancel') || v.includes('batal'))
      return 'bg-rose-900/60 text-rose-200 border-rose-700/50';
  }
  if (v === 'high' || v === 'tinggi' || v === 'urgent')
    return 'bg-rose-900/60 text-rose-200 border-rose-700/50';
  if (v === 'mid' || v === 'medium' || v === 'sedang')
    return 'bg-yellow-900/60 text-yellow-200 border-yellow-700/50';
  if (v === 'low' || v === 'rendah')
    return 'bg-emerald-900/60 text-emerald-200 border-emerald-700/50';
  if (v.startsWith('pas-')) return 'bg-amber-900/60 text-amber-200 border-amber-700/50';
  return PILL_PALETTE[hashString(v) % PILL_PALETTE.length];
}

export const STATUS_DEFAULT_COLORS: Record<string, string> = {
  'Not Started': '#F59E0B',
  'In Progress': '#EAB308',
  'Done': '#10B981',
  'Cancelled': '#F43F5E',
  'STUDIED ✓': '#06B6D4',
  'NOT STUDIED': '#F59E0B',
};

export const NOTION_COLORS: { key: string; name: string; hex: string }[] = [
  { key: 'default', name: 'Default', hex: '#9ca3af' },
  { key: 'gray', name: 'Gray', hex: '#71717a' },
  { key: 'brown', name: 'Brown', hex: '#b8825a' },
  { key: 'orange', name: 'Orange', hex: '#fb923c' },
  { key: 'yellow', name: 'Yellow', hex: '#fbbf24' },
  { key: 'green', name: 'Green', hex: '#4ade80' },
  { key: 'blue', name: 'Blue', hex: '#60a5fa' },
  { key: 'purple', name: 'Purple', hex: '#c084fc' },
  { key: 'pink', name: 'Pink', hex: '#f472b6' },
  { key: 'red', name: 'Red', hex: '#f87171' },
];

export function hexToRgb(hex: string) {
  const m = hex.replace('#', '').match(/^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return null;
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

export function resolvePillStyle(
  label: string,
  colorMap?: Record<string, string>
): React.CSSProperties | undefined {
  const color = colorMap?.[label];
  if (!color) return undefined;
  const rgb = hexToRgb(color);
  if (!rgb) return undefined;
  return {
    backgroundColor: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.18)`,
    borderColor: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.55)`,
    color,
  };
}

// ==========================================
// FIELD TYPE INFERENCE
// ==========================================

export function inferFieldMeta(name: string, values: any[]): Partial<Field> {
  const lower = name.toLowerCase();
  const nonNull = values.filter((v) => v !== null && v !== undefined && v !== '');
  const uniqueStrings = Array.from(new Set(nonNull.map((v) => String(v).trim()).filter(Boolean)));

  const nonNullStr = nonNull.filter((v) => typeof v === 'string');
  if (
    /(notes?|catatan|description|deskripsi|keterangan|summary)/i.test(lower) ||
    nonNullStr.some((v) => v.includes('\n') || v.length > 80)
  ) {
    return { type: 'long_text' };
  }

  if (nonNull.some((v) => Array.isArray(v))) {
    const flat = nonNull.flatMap((v) => (Array.isArray(v) ? v : [v])).map(String);
    return { type: 'multi_select', options: Array.from(new Set(flat)) };
  }

  const isSelectName = /(test\s*type|subject|mapel|pelajaran|priority|prioritas|difficulty|kesulitan|level|status|category|kategori|tag|tipe|type)/i.test(name);
  if (isSelectName || (uniqueStrings.length > 0 && uniqueStrings.length <= 25 && nonNull.every((v) => typeof v === 'string' || typeof v === 'number'))) {
    if (/subject/i.test(name) && nonNull.some((v) => typeof v === 'string' && v.includes(','))) {
      const flat = nonNull.flatMap((v) => String(v).split(',').map((s) => s.trim())).filter(Boolean);
      return { type: 'multi_select', options: Array.from(new Set(flat)) };
    }
    return { type: 'select', options: uniqueStrings };
  }

  if (nonNull.every((v) => typeof v === 'number')) return { type: 'number' };
  if (nonNull.every((v) => typeof v === 'boolean')) return { type: 'checkbox' };
  if (/url|link/i.test(name)) return { type: 'url' };
  if (/email/i.test(name)) return { type: 'email' };
  if (/phone|telp|hp/i.test(name)) return { type: 'phone' };
  if (/(date|tanggal|deadline|reminder|due|scheduled|when)/i.test(name)) {
    return { type: 'datetime' as any };
  }

  return { type: 'text' };
}

// ==========================================
// DATE / INPUT HELPERS
// ==========================================

export function toDateInputValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function toTimeInputValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  if (d.getHours() === 0 && d.getMinutes() === 0) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatMetadataValue(val: any): string {
  if (val === null || val === undefined || val === '') return '-';
  if (Array.isArray(val)) return val.join(', ');
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  return String(val);
}

// ==========================================
// FORMULA ENGINE — Custom Expression
// ==========================================

export type FormulaTone = 'good' | 'warn' | 'danger' | 'info' | 'neutral';

export type FormulaResult = {
  display: string;
  tone: FormulaTone;
  customColor?: string;
  error?: string;
};

type StyleReturn = {
  __orbitStyle: true;
  text: string;
  tone?: FormulaTone;
  color?: string;
  toString(): string;
};

function isStyleReturn(v: any): v is StyleReturn {
  return v !== null && typeof v === 'object' && v.__orbitStyle === true;
}

function styleFn(text: any, toneOrColor?: any): StyleReturn {
  const str = text === null || text === undefined ? '' : String(text);
  let tone: FormulaTone = 'neutral';
  let color: string | undefined;

  if (toneOrColor) {
    const s = String(toneOrColor).toLowerCase().trim();
    if (s === 'good' || s === 'success' || s === 'green') tone = 'good';
    else if (s === 'warn' || s === 'warning' || s === 'yellow' || s === 'orange') tone = 'warn';
    else if (s === 'danger' || s === 'error' || s === 'red' || s === 'bad') tone = 'danger';
    else if (s === 'info' || s === 'blue') tone = 'info';
    else if (s === 'neutral' || s === 'gray' || s === 'grey') tone = 'neutral';
    else if (/^#[0-9a-f]{6}$/i.test(s) || /^#[0-9a-f]{3}$/i.test(s)) color = s;
  }

  return {
    __orbitStyle: true,
    text: str,
    tone,
    color,
    toString() { return str; },
  };
}

function toDate(v: any): Date | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (typeof v === 'object' && v.start) return toDate(v.start);
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function daysLeftFn(v: any): number {
  const d = toDate(v);
  if (!d) return 0;
  const today = startOfDay(new Date());
  const target = startOfDay(d);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function daysBetweenFn(a: any, b: any, unit: string = 'days'): number {
  const da = toDate(a);
  const db_ = toDate(b);
  if (!da || !db_) return 0;
  const diff = Math.abs(db_.getTime() - da.getTime());
  const u = String(unit).toLowerCase();
  if (u === 'months' || u === 'month') return Math.round(diff / (86400000 * 30));
  if (u === 'years' || u === 'year') return Math.round(diff / (86400000 * 365));
  if (u === 'hours' || u === 'hour') return Math.round(diff / 3600000);
  if (u === 'minutes' || u === 'minute') return Math.round(diff / 60000);
  return Math.round(diff / 86400000);
}

function formatDateFn(v: any, format: string = 'YYYY-MM-DD'): string {
  const d = toDate(v);
  if (!d) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const Y = d.getFullYear();
  const M = pad(d.getMonth() + 1);
  const D = pad(d.getDate());
  const h = pad(d.getHours());
  const m = pad(d.getMinutes());
  const s = pad(d.getSeconds());
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  return format
    .replace(/YYYY/g, String(Y))
    .replace(/YY/g, String(Y).slice(-2))
    .replace(/MMMM/g, MONTHS_FULL[d.getMonth()])
    .replace(/MMM/g, MONTHS[d.getMonth()])
    .replace(/MM/g, M)
    .replace(/DDDD/g, DAYS_FULL[d.getDay()])
    .replace(/DDD/g, DAYS[d.getDay()])
    .replace(/DD/g, D)
    .replace(/HH/g, h)
    .replace(/mm/g, m)
    .replace(/ss/g, s)
    .replace(/D/g, String(d.getDate()))
    .replace(/M/g, String(d.getMonth() + 1));
}

function formatFn(template: string, ...args: any[]): string {
  if (template === null || template === undefined) return '';
  let idx = 0;
  return String(template).replace(/\{(\d*)\}/g, (_m, num) => {
    if (num === '') return String(args[idx++] ?? '');
    const n = parseInt(num, 10);
    return String(args[n] ?? '');
  });
}

function concatFn(...args: any[]): string {
  return args.map((a) => (a === null || a === undefined ? '' : String(a))).join('');
}

function joinFn(arr: any, sep: string = ', '): string {
  if (!Array.isArray(arr)) return arr === null || arr === undefined ? '' : String(arr);
  return arr.map((a) => (a === null || a === undefined ? '' : String(a))).join(sep);
}

function buildFormulaContext(item: Item): Record<string, any> {
  const ctx: Record<string, any> = {
    Title: item.title || '',
    Status: item.status || '',
    Category: item.category || '',
    Date: item.start_time || null,
    EndDate: item.end_time || null,
    IsAllDay: item.is_all_day,
    CreatedAt: item.created_at,
    UpdatedAt: item.updated_at,
  };

  const meta = item.metadata || {};
  for (const [k, v] of Object.entries(meta)) {
    if (!(k in ctx)) ctx[k] = v;
  }

  for (const [k, v] of Object.entries({ ...ctx })) {
    const lower = k.toLowerCase();
    if (!(lower in ctx)) ctx[lower] = v;
  }

  return ctx;
}

function ifFn(cond: any, thenVal: any, elseVal: any) {
  return cond ? thenVal : elseVal;
}

function ifsFn(...args: any[]) {
  for (let i = 0; i < args.length - 1; i += 2) {
    if (args[i]) return args[i + 1];
  }
  return args.length % 2 === 1 ? args[args.length - 1] : null;
}

function buildHelpers(): Record<string, any> {
  const base: Record<string, any> = {
    today: () => startOfDay(new Date()),
    now: () => new Date(),
    daysLeft: daysLeftFn,
    daysBetween: daysBetweenFn,
    formatDate: formatDateFn,
    year: (v: any) => { const d = toDate(v); return d ? d.getFullYear() : 0; },
    month: (v: any) => { const d = toDate(v); return d ? d.getMonth() + 1 : 0; },
    day: (v: any) => { const d = toDate(v); return d ? d.getDate() : 0; },
    weekday: (v: any) => { const d = toDate(v); return d ? d.getDay() : 0; },

    IF: ifFn,
    IFS: ifsFn,

    empty: (v: any) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0),
    notEmpty: (v: any) => !(v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)),

    style: styleFn,

    format: formatFn,
    concat: concatFn,
    join: joinFn,
    lowercase: (s: any) => String(s ?? '').toLowerCase(),
    uppercase: (s: any) => String(s ?? '').toUpperCase(),
    trim: (s: any) => String(s ?? '').trim(),
    contains: (s: any, sub: any) => String(s ?? '').toLowerCase().includes(String(sub ?? '').toLowerCase()),
    startsWith: (s: any, sub: any) => String(s ?? '').toLowerCase().startsWith(String(sub ?? '').toLowerCase()),
    endsWith: (s: any, sub: any) => String(s ?? '').toLowerCase().endsWith(String(sub ?? '').toLowerCase()),
    length: (v: any) => {
      if (v === null || v === undefined) return 0;
      if (Array.isArray(v)) return v.length;
      return String(v).length;
    },
    tostring: (v: any) => (v === null || v === undefined ? '' : String(v)),

    round: (n: any, dec: number = 0) => {
      const num = parseFloat(String(n));
      if (isNaN(num)) return 0;
      const f = Math.pow(10, dec);
      return Math.round(num * f) / f;
    },
    floor: (n: any) => Math.floor(parseFloat(String(n)) || 0),
    ceil: (n: any) => Math.ceil(parseFloat(String(n)) || 0),
    abs: (n: any) => Math.abs(parseFloat(String(n)) || 0),
    min: (...args: any[]) => Math.min(...args.map((a) => parseFloat(String(a)) || 0)),
    max: (...args: any[]) => Math.max(...args.map((a) => parseFloat(String(a)) || 0)),
    sum: (arr: any) => {
      if (!Array.isArray(arr)) return 0;
      return arr.reduce((acc, v) => acc + (parseFloat(String(v)) || 0), 0);
    },
    count: (arr: any) => (Array.isArray(arr) ? arr.length : 0),
    avg: (arr: any) => {
      if (!Array.isArray(arr) || arr.length === 0) return 0;
      const s = arr.reduce((acc, v) => acc + (parseFloat(String(v)) || 0), 0);
      return s / arr.length;
    },
  };

  const out: Record<string, any> = { ...base };
  for (const [k, v] of Object.entries(base)) {
    const upper = k.toUpperCase();
    if (upper !== k && !(upper in out)) out[upper] = v;
  }
  return out;
}

function preprocessExpression(expr: string): string {
  let out = '';
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      out += ch;
      i++;
      while (i < expr.length) {
        const c = expr[i];
        out += c;
        i++;
        if (c === '\\' && i < expr.length) { out += expr[i]; i++; continue; }
        if (c === quote) break;
      }
      continue;
    }

    const rest = expr.slice(i);
    const prevCh = i > 0 ? expr[i - 1] : '';
    const isBoundary = !prevCh || !/[a-zA-Z0-9_$.]/.test(prevCh);

    if (isBoundary) {
      const ifMatch = /^if\s*\(/.exec(rest);
      if (ifMatch) { out += 'IF('; i += ifMatch[0].length; continue; }
      const ifsMatch = /^ifs\s*\(/.exec(rest);
      if (ifsMatch) { out += 'IFS('; i += ifsMatch[0].length; continue; }
    }

    out += ch;
    i++;
  }
  return out;
}

function runExpression(expr: string, ctx: Record<string, any>): any {
  const refMap = new Map<string, string>();
  const refPlaceholders: string[] = [];
  const refValues: any[] = [];

  const withRefs = expr.replace(/\{([^}]+)\}/g, (_m, name) => {
    const key = String(name).trim();
    if (refMap.has(key)) return refMap.get(key)!;
    const placeholder = `__ref_${refPlaceholders.length}__`;
    refMap.set(key, placeholder);
    refPlaceholders.push(placeholder);
    refValues.push(ctx[key]);
    return placeholder;
  });

  const preprocessed = preprocessExpression(withRefs);
  const helpers = buildHelpers();
  const helperNames = Object.keys(helpers);
  const allNames = [...helperNames, ...refPlaceholders];
  const allValues = [...helperNames.map((n) => helpers[n]), ...refValues];

  const body = `"use strict"; return (${preprocessed});`;
  const fn = new Function(...allNames, body) as (...args: any[]) => any;
  return fn(...allValues);
}

function normalizeResult(raw: any): FormulaResult {
  if (isStyleReturn(raw)) {
    return {
      display: raw.text,
      tone: raw.color ? 'neutral' : (raw.tone || 'neutral'),
      customColor: raw.color,
    };
  }
  if (raw === null || raw === undefined) return { display: '-', tone: 'neutral' };
  if (typeof raw === 'boolean') return { display: raw ? 'Yes' : 'No', tone: raw ? 'good' : 'neutral' };
  if (typeof raw === 'number') {
    if (isNaN(raw)) return { display: '-', tone: 'neutral' };
    return { display: String(raw), tone: 'neutral' };
  }
  if (raw instanceof Date) {
    return { display: raw.toLocaleDateString(), tone: 'neutral' };
  }
  if (Array.isArray(raw)) {
    return { display: raw.join(', '), tone: 'neutral' };
  }
  return { display: String(raw), tone: 'neutral' };
}

export function getLegacyDefaultExpression(field: Field): string {
  const type = (field as any).formulaType;
  if (type === 'days_left') {
    return `ifs(
  empty({Date}), "",
  daysLeft({Date}) < 0, style(format("{} days", daysLeft({Date})), "danger"),
  daysLeft({Date}) <= 3, style(format("{} days", daysLeft({Date})), "danger"),
  daysLeft({Date}) <= 7, style(format("{} days", daysLeft({Date})), "warn"),
  format("{} days", daysLeft({Date}))
)`;
  }
  if (type === 'grade') {
    return `ifs(
  empty({Score}), "",
  {Score} > 100 || {Score} < 0, style("#INV", "neutral"),
  {Score} >= 93, style("A", "good"),
  {Score} >= 85, style("B", "#eab308"),
  {Score} >= 75, style("C", "#f97316"),
  {Score} >= 0, style("R", "danger"),
  ""
)`;
  }
  return '';
}

export function evaluateFormula(field: Field, item: Item): FormulaResult {
  let expr = field.formulaExpression?.trim() || '';
  if (!expr) {
    expr = getLegacyDefaultExpression(field);
    if (!expr) return { display: '-', tone: 'neutral' };
  }

  try {
    const ctx = buildFormulaContext(item);
    const raw = runExpression(expr, ctx);
    return normalizeResult(raw);
  } catch (e: any) {
    console.warn('Formula eval error:', e?.message);
    return { display: '#ERR', tone: 'danger', error: e?.message || 'Error' };
  }
}