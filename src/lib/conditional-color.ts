import type { Field, Item } from './db';
import { evaluateFormula } from './field-utils';

export type ColorApplyTo = 'row' | 'cell';

export type ColorRule = {
  id: string;
  columnKey: string;
  operator: string;
  value: string;
  color: string; // hex atau '__match_option__'
  applyTo: ColorApplyTo;
};

export type ColumnKindForColor = 'text' | 'number' | 'date';

export function getColorColumnKind(colKey: string, field?: Field): ColumnKindForColor {
  if (colKey === '__date') return 'date';
  if (colKey === '__name' || colKey === '__status') return 'text';
  if (field) {
    if (field.type === 'date') return 'date';
    if (field.type === 'number') return 'number';
    if (field.type === 'checkbox') return 'text';
    if (field.type === 'formula') return 'text';
  }
  return 'text';
}

export type ColorOperator = { value: string; label: string };

export function getColorOperators(kind: ColumnKindForColor): ColorOperator[] {
  if (kind === 'number') {
    return [
      { value: 'equals', label: 'Equals' },
      { value: 'not_equals', label: 'Does not equal' },
      { value: 'gt', label: 'Greater than' },
      { value: 'gte', label: 'Greater or equal' },
      { value: 'lt', label: 'Less than' },
      { value: 'lte', label: 'Less or equal' },
      { value: 'empty', label: 'Is empty' },
      { value: 'not_empty', label: 'Is not empty' },
    ];
  }
  if (kind === 'date') {
    return [
      { value: 'is_today', label: 'Is today' },
      { value: 'is_tomorrow', label: 'Is tomorrow' },
      { value: 'is_yesterday', label: 'Is yesterday' },
      { value: 'is_this_week', label: 'Is this week' },
      { value: 'is_next_week', label: 'Is next week' },
      { value: 'is_within_next_3_days', label: 'Next 3 days' },
      { value: 'is_within_next_7_days', label: 'Next 7 days' },
      { value: 'is_within_past_7_days', label: 'Past 7 days' },
      { value: 'is_within_past_year', label: 'Past year' },
      { value: 'before', label: 'Is before' },
      { value: 'after', label: 'Is after' },
      { value: 'on', label: 'Is on' },
      { value: 'empty', label: 'Is empty' },
      { value: 'not_empty', label: 'Is not empty' },
    ];
  }
  return [
    { value: 'contains', label: 'Contains' },
    { value: 'not_contains', label: 'Does not contain' },
    { value: 'equals', label: 'Equals' },
    { value: 'not_equals', label: 'Does not equal' },
    { value: 'starts_with', label: 'Starts with' },
    { value: 'ends_with', label: 'Ends with' },
    { value: 'empty', label: 'Is empty' },
    { value: 'not_empty', label: 'Is not empty' },
  ];
}

export function getDefaultColorOperator(kind: ColumnKindForColor): string {
  if (kind === 'number') return 'equals';
  if (kind === 'date') return 'is_today';
  return 'contains';
}

export function getValueKindForOperator(
  kind: ColumnKindForColor,
  operator: string
): 'none' | 'text' | 'number' | 'date' {
  if (operator === 'empty' || operator === 'not_empty') return 'none';
  if (kind === 'number') return 'number';
  if (kind === 'date') {
    if (operator === 'before' || operator === 'after' || operator === 'on') return 'date';
    return 'none';
  }
  return 'text';
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function dayDiff(target: Date, base: Date): number {
  return Math.round((startOfDay(target).getTime() - startOfDay(base).getTime()) / 86400000);
}

function getItemValue(item: Item, colKey: string, field?: Field): any {
  if (colKey === '__name') return item.title || '';
  if (colKey === '__status') return item.status || '';
  if (colKey === '__date') return item.start_time || null;
  if (colKey.startsWith('field:') && field) {
    const raw = item.metadata?.[field.name];
    if (field.type === 'formula') return evaluateFormula(field, item).display;
    if (field.type === 'checkbox') return raw ? 'Yes' : 'No';
    return raw;
  }
  return undefined;
}

export function evaluateColorRule(item: Item, rule: ColorRule, field?: Field): boolean {
  const kind = getColorColumnKind(rule.columnKey, field);
  const raw = getItemValue(item, rule.columnKey, field);
  const empty =
    raw === null ||
    raw === undefined ||
    raw === '' ||
    (Array.isArray(raw) && raw.length === 0);

  if (rule.operator === 'empty') return empty;
  if (rule.operator === 'not_empty') return !empty;
  if (empty) return false;

  if (kind === 'number') {
    const n = parseFloat(String(raw).replace(',', '.'));
    const v = parseFloat(rule.value.replace(',', '.'));
    if (isNaN(n) || isNaN(v)) return false;
    switch (rule.operator) {
      case 'equals': return n === v;
      case 'not_equals': return n !== v;
      case 'gt': return n > v;
      case 'gte': return n >= v;
      case 'lt': return n < v;
      case 'lte': return n <= v;
      default: return false;
    }
  }

  if (kind === 'date') {
    const d = new Date(raw);
    if (isNaN(d.getTime())) return false;
    const now = new Date();
    const diff = dayDiff(d, now);

    switch (rule.operator) {
      case 'is_today': return diff === 0;
      case 'is_tomorrow': return diff === 1;
      case 'is_yesterday': return diff === -1;
      case 'is_within_next_3_days': return diff >= 0 && diff <= 3;
      case 'is_within_next_7_days': return diff >= 0 && diff <= 7;
      case 'is_within_past_7_days': return diff <= 0 && diff >= -7;
      case 'is_within_past_year': return diff <= 0 && diff >= -365;
      case 'is_this_week': {
        const dow = now.getDay();
        const dist = dow === 0 ? -6 : 1 - dow;
        const mon = startOfDay(now);
        mon.setDate(mon.getDate() + dist);
        const sun = new Date(mon);
        sun.setDate(mon.getDate() + 6);
        const dd = startOfDay(d);
        return dd >= mon && dd <= sun;
      }
      case 'is_next_week': {
        const dow = now.getDay();
        const dist = dow === 0 ? -6 : 1 - dow;
        const mon = startOfDay(now);
        mon.setDate(mon.getDate() + dist + 7);
        const sun = new Date(mon);
        sun.setDate(mon.getDate() + 6);
        const dd = startOfDay(d);
        return dd >= mon && dd <= sun;
      }
      case 'before': {
        const v = new Date(rule.value);
        if (isNaN(v.getTime())) return false;
        return startOfDay(d).getTime() < startOfDay(v).getTime();
      }
      case 'after': {
        const v = new Date(rule.value);
        if (isNaN(v.getTime())) return false;
        return startOfDay(d).getTime() > startOfDay(v).getTime();
      }
      case 'on': {
        const v = new Date(rule.value);
        if (isNaN(v.getTime())) return false;
        return startOfDay(d).getTime() === startOfDay(v).getTime();
      }
      default: return false;
    }
  }

  const str = Array.isArray(raw) ? raw.join(', ') : String(raw ?? '');
  const a = str.toLowerCase();
  const b = rule.value.toLowerCase();
  switch (rule.operator) {
    case 'contains': return a.includes(b);
    case 'not_contains': return !a.includes(b);
    case 'equals': return a === b;
    case 'not_equals': return a !== b;
    case 'starts_with': return a.startsWith(b);
    case 'ends_with': return a.endsWith(b);
    default: return false;
  }
}

export function resolveRuleColor(
  rule: ColorRule,
  optionColors?: Record<string, string>
): string | null {
  if (rule.color !== '__match_option__') return rule.color;
  if (!optionColors) return null;
  const exact = optionColors[rule.value];
  if (exact) return exact;
  const key = Object.keys(optionColors).find(
    (k) => k.toLowerCase() === rule.value.toLowerCase()
  );
  return key ? optionColors[key] : null;
}

export function findMatchingColorRule(
  item: Item,
  rules: ColorRule[],
  getField: (colKey: string) => Field | undefined,
  getOptionColors: (colKey: string) => Record<string, string> | undefined,
  applyTo: ColorApplyTo,
  targetColKey?: string
): { rule: ColorRule; color: string } | null {
  for (const rule of rules) {
    if (rule.applyTo !== applyTo) continue;
    if (applyTo === 'cell' && rule.columnKey !== targetColKey) continue;

    const field = getField(rule.columnKey);
    if (!evaluateColorRule(item, rule, field)) continue;

    const color = resolveRuleColor(rule, getOptionColors(rule.columnKey));
    if (color) return { rule, color };
  }
  return null;
}

export function hexWithAlpha(hex: string, alphaHex: string): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  return hex + alphaHex;
}