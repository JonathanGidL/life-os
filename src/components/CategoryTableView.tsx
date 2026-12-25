'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Field, type Item } from '@/lib/db';
import { syncFromCloud, softDeleteItem } from '@/lib/sync';
import {
  Loader2, Plus, ArrowUpDown, Filter, Trash2, Settings2,
  CheckSquare, Square, ExternalLink, ListChecks, GripVertical, Palette,
} from 'lucide-react';
import { useState, useEffect, useMemo, useRef } from 'react';
import AddFieldModal from './AddFieldModal';
import PopoverSelect from './PopoverSelect';
import ExpandableTextCell from './ExpandableTextCell';
import ColumnMenu, { type ColumnMenuAction } from './ColumnMenu';
import FilterBuilder, {
  type FilterRule, type FilterMatchMode, type FilterColumn,
  getDefaultFilterOperator,
} from './FilterBuilder';
import ColumnCalcMenu from './ColumnCalcMenu';
import ConditionalColorModal, { type ColorColumn } from './ConditionalColorModal';
import OptionsEditorModal from './OptionsEditorModal';
import {
  evaluateFormula, inferFieldMeta, toDateInputValue, toTimeInputValue, NOTION_COLORS,
} from '@/lib/field-utils';
import { computeCalc, getCalcKind, type CalcFieldKind, type CalcKey } from '@/lib/column-calc';
import {
  type ColorRule, getColorColumnKind, findMatchingColorRule, hexWithAlpha,
} from '@/lib/conditional-color';
import { DEFAULT_STATUS_GROUPS, getAllGroupOptions } from '@/lib/status-groups';
import { v4 as uuidv4 } from 'uuid';

const SYSTEM_KEYS = ['url', 'id', 'created', 'edited', 'gcal', 'notion'];
const isSystemKey = (k: string) => SYSTEM_KEYS.some((s) => k.toLowerCase().includes(s));

const DEFAULT_STATUSES = ['Not Started', 'In Progress', 'Done', 'Cancelled', 'STUDIED ✓', 'NOT STUDIED'];

const COL_WIDTH = { name: 220, status: 140, date: 170 };

function getFieldWidth(f: Field): number {
  switch (f.type) {
    case 'long_text': return 240;
    case 'formula': return 140;
    case 'select': return 160;
    case 'multi_select': return 200;
    case 'checkbox': return 60;
    case 'url': return 220;
    case 'date': return 160;
    case 'status': return 140;
    case 'number': return 120;
    default: return 160;
  }
}

function getFilterKindForCol(colKey: string, field?: Field): 'text' | 'number' | 'date' {
  if (colKey === '__date') return 'date';
  if (field) {
    if (field.type === 'date') return 'date';
    if (field.type === 'number' || field.type === 'checkbox') return 'number';
  }
  return 'text';
}

function isEmptyFilterValue(v: any): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

function getItemValueForColumn(item: Item, colKey: string, field?: Field): any {
  if (colKey === '__name') return item.title || '';
  if (colKey === '__status') return item.status || '';
  if (colKey === '__date') return item.start_time || null;
  if (colKey.startsWith('field:') && field) {
    const raw = item.metadata?.[field.name];
    if (field.type === 'formula') return evaluateFormula(field, item).display;
    return raw;
  }
  return undefined;
}

function matchFilterRule(item: Item, rule: FilterRule, field?: Field): boolean {
  const kind = getFilterKindForCol(rule.columnKey, field);
  const raw = getItemValueForColumn(item, rule.columnKey, field);
  const value = rule.value.trim();
  const empty = isEmptyFilterValue(raw);

  if (rule.operator === 'empty') return empty;
  if (rule.operator === 'not_empty') return !empty;
  if (empty) return false;

  if (kind === 'number') {
    const n = typeof raw === 'boolean' ? (raw ? 1 : 0) : parseFloat(String(raw).replace(',', '.'));
    const v = parseFloat(value.replace(',', '.'));
    if (isNaN(n) || isNaN(v)) return false;
    switch (rule.operator) {
      case 'equals': return n === v;
      case 'not_equals': return n !== v;
      case 'gt': return n > v;
      case 'gte': return n >= v;
      case 'lt': return n < v;
      case 'lte': return n <= v;
      default: return true;
    }
  }

  if (kind === 'date') {
    const d = new Date(raw);
    if (isNaN(d.getTime())) return false;
    const v = new Date(value);
    if (isNaN(v.getTime())) return false;
    const day = (x: Date) => {
      const y = new Date(x);
      y.setHours(0, 0, 0, 0);
      return y.getTime();
    };
    const dd = day(d), vv = day(v);
    switch (rule.operator) {
      case 'before': return dd < vv;
      case 'after': return dd > vv;
      case 'on': return dd === vv;
      default: return true;
    }
  }

  const strRaw = Array.isArray(raw) ? raw.join(', ') : String(raw ?? '');
  const a = strRaw.toLowerCase();
  const b = value.toLowerCase();
  switch (rule.operator) {
    case 'contains': return a.includes(b);
    case 'not_contains': return !a.includes(b);
    case 'equals': return a === b;
    case 'not_equals': return a !== b;
    case 'starts_with': return a.startsWith(b);
    case 'ends_with': return a.endsWith(b);
    default: return true;
  }
}

function getGroupValue(item: Item, colKey: string, field?: Field): string {
  const raw = getItemValueForColumn(item, colKey, field);
  if (isEmptyFilterValue(raw)) return 'Empty';
  if (Array.isArray(raw)) return raw.join(', ');
  if (colKey === '__date' && raw) {
    const d = new Date(raw);
    if (!isNaN(d.getTime())) return d.toLocaleDateString('en-US');
  }
  return String(raw);
}

type RowItem = { type: 'item'; item: Item };
type RowGroup = { type: 'group'; key: string; label: string; count: number };
type DisplayRow = RowItem | RowGroup;

export default function CategoryTableView({ category }: { category: string }) {
  const [isLoading, setIsLoading] = useState(true);
  const [isFieldModalOpen, setIsFieldModalOpen] = useState(false);
  const [editingField, setEditingField] = useState<Field | null>(null);
  const [pendingInsert, setPendingInsert] = useState<{ createdAt: string } | null>(null);

  const [optionsEditor, setOptionsEditor] = useState<{ isStatus?: boolean; field?: Field } | null>(null);

  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' }>({ key: 'default', direction: 'desc' });
  const [freezeUpTo, setFreezeUpTo] = useState<string>('__name');
  const [isMobile, setIsMobile] = useState(false);

  const [calcConfig, setCalcConfig] = useState<Record<string, CalcKey>>({});
  const [calcMenu, setCalcMenu] = useState<{ columnKey: string; x: number; y: number; kind: CalcFieldKind } | null>(null);

  const [colWidths, setColWidths] = useState<Record<string, number>>({});
  const [colMenu, setColMenu] = useState<{ colKey: string; anchor: { x: number; y: number } } | null>(null);
  const [hiddenCols, setHiddenCols] = useState<string[]>([]);
  const [hiddenMenuOpen, setHiddenMenuOpen] = useState(false);
  const [wrapCols, setWrapCols] = useState<Record<string, boolean>>({});
  const [colOrder, setColOrder] = useState<string[]>([]);

  const [filterRules, setFilterRules] = useState<FilterRule[]>([]);
  const [filterMatchMode, setFilterMatchMode] = useState<FilterMatchMode>('all');
  const [filterBuilderOpen, setFilterBuilderOpen] = useState(false);
  const [groupBy, setGroupBy] = useState<string | null>(null);

  const [colorRules, setColorRules] = useState<ColorRule[]>([]);
  const [colorModalOpen, setColorModalOpen] = useState(false);

  const [dragColKey, setDragColKey] = useState<string | null>(null);
  const [dragOverColKey, setDragOverColKey] = useState<string | null>(null);

  const migratingRef = useRef(false);
  const seededRef = useRef(false);

  const itemsRaw = useLiveQuery(
    () => db.items.filter((i) => i.category?.toUpperCase() === category.toUpperCase() && i.type !== 'note').toArray()
  );
  const fields = useLiveQuery(() => db.fields.filter((f) => f.categoryName === category).toArray());

  const items = useMemo(() => (itemsRaw || []).filter((i) => !i.deleted_at), [itemsRaw]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`orbit-freeze-${category}`);
      setFreezeUpTo(saved || '__name');
      const savedW = localStorage.getItem(`orbit-colwidths-${category}`);
      if (savedW) {
        const parsed = JSON.parse(savedW);
        delete parsed.__checkbox;
        setColWidths(parsed);
      } else setColWidths({});
      const savedH = localStorage.getItem(`orbit-hidden-${category}`);
      setHiddenCols(savedH ? JSON.parse(savedH).filter((k: string) => k !== '__checkbox') : []);
      const savedWrap = localStorage.getItem(`orbit-wrap-${category}`);
      setWrapCols(savedWrap ? JSON.parse(savedWrap) : {});
      const savedOrder = localStorage.getItem(`orbit-colorder-${category}`);
      setColOrder(savedOrder ? JSON.parse(savedOrder).filter((k: string) => k !== '__checkbox') : []);
      const savedFilters = localStorage.getItem(`orbit-filters-${category}`);
      if (savedFilters) {
        const p = JSON.parse(savedFilters);
        setFilterRules(Array.isArray(p.rules) ? p.rules : []);
        setFilterMatchMode(p.matchMode === 'any' ? 'any' : 'all');
        setGroupBy(p.groupBy || null);
      } else {
        setFilterRules([]);
        setFilterMatchMode('all');
        setGroupBy(null);
      }
      const savedCalc = localStorage.getItem(`orbit-calc-${category}`);
      setCalcConfig(savedCalc ? JSON.parse(savedCalc) : {});
      const savedColors = localStorage.getItem(`orbit-colorrules-${category}`);
      if (savedColors) {
        const parsed = JSON.parse(savedColors);
        const valid = Array.isArray(parsed)
          ? parsed.filter((r: ColorRule) => r.columnKey && (r.columnKey.startsWith('field:') || ['__name', '__status', '__date'].includes(r.columnKey)))
          : [];
        setColorRules(valid);
      } else setColorRules([]);
    } catch {
      setFreezeUpTo('__name');
    }
    setColMenu(null);
  }, [category]);

  useEffect(() => { try { localStorage.setItem(`orbit-colwidths-${category}`, JSON.stringify(colWidths)); } catch {} }, [colWidths, category]);
  useEffect(() => { try { localStorage.setItem(`orbit-hidden-${category}`, JSON.stringify(hiddenCols)); } catch {} }, [hiddenCols, category]);
  useEffect(() => { try { localStorage.setItem(`orbit-wrap-${category}`, JSON.stringify(wrapCols)); } catch {} }, [wrapCols, category]);
  useEffect(() => { try { localStorage.setItem(`orbit-colorder-${category}`, JSON.stringify(colOrder)); } catch {} }, [colOrder, category]);
  useEffect(() => { try { localStorage.setItem(`orbit-filters-${category}`, JSON.stringify({ rules: filterRules, matchMode: filterMatchMode, groupBy })); } catch {} }, [filterRules, filterMatchMode, groupBy, category]);
  useEffect(() => { try { localStorage.setItem(`orbit-colorrules-${category}`, JSON.stringify(colorRules)); } catch {} }, [colorRules, category]);

  // Auto-migrate fields
  useEffect(() => {
    if (!itemsRaw || !fields || migratingRef.current) return;
    if (itemsRaw.length === 0 && fields.length === 0) return;

    const run = async () => {
      migratingRef.current = true;
      try {
        const existingByName = new Map<string, Field>();
        fields.forEach((f) => existingByName.set(f.name.toLowerCase(), f));

        const metadataKeys = new Set<string>();
        itemsRaw.forEach((item) => Object.keys(item.metadata || {}).forEach((k) => { if (!isSystemKey(k)) metadataKeys.add(k); }));

        const updates: Field[] = [];
        for (const key of Array.from(metadataKeys)) {
          const values = itemsRaw.map((i) => i.metadata?.[key]).filter((v) => v !== undefined);
          const existing = existingByName.get(key.toLowerCase());
          const inferred = inferFieldMeta(key, values);

          if (!existing) {
            updates.push({
              id: uuidv4(), categoryName: category, name: key,
              type: (inferred.type as Field['type']) || 'text',
              options: inferred.options || [],
              formulaType: inferred.formulaType,
              formulaExpression: inferred.formulaExpression,
              created_at: new Date().toISOString(),
            });
          } else if (existing.type === 'text' && inferred.type && inferred.type !== 'text') {
            updates.push({ ...existing, type: inferred.type as Field['type'], options: inferred.options?.length ? inferred.options : existing.options, formulaType: inferred.formulaType ?? existing.formulaType });
          } else if (['select', 'multi_select', 'status'].includes(existing.type)) {
            const merged = Array.from(new Set([...(existing.options || []), ...(inferred.options || [])]));
            if (merged.length !== (existing.options || []).length) updates.push({ ...existing, options: merged });
          }
        }
        if (updates.length > 0) await db.fields.bulkPut(updates);
      } finally {
        migratingRef.current = false;
      }
    };
    run();
  }, [itemsRaw, fields, category]);

  // Seed status groups for specific categories
  useEffect(() => {
    if (!fields || !category || seededRef.current) return;
    const catUpper = category.toUpperCase();
    const defaults = DEFAULT_STATUS_GROUPS[catUpper];
    if (!defaults) return;
    const statusField = fields.find(f => f.name === '__status_options');
    const allGroupOptions = getAllGroupOptions(defaults);
    const existingOptions = statusField?.options || [];
    const mergedOptions = Array.from(new Set([...existingOptions, ...allGroupOptions]));
    const missingColors = mergedOptions.some(o => !(statusField?.optionColors?.[o]));
    const needsUpdate = !statusField || mergedOptions.length !== existingOptions.length || !statusField.statusGroups || missingColors;
    if (!needsUpdate) { seededRef.current = true; return; }
    const colors: Record<string, string> = { ...(statusField?.optionColors || {}) };
    mergedOptions.forEach((o, i) => {
      if (!colors[o]) colors[o] = NOTION_COLORS[i % NOTION_COLORS.length].hex;
    });
    const groups = statusField?.statusGroups || defaults;
    if (statusField) {
      db.fields.update(statusField.id, { options: mergedOptions, optionColors: colors, statusGroups: groups });
    } else {
      db.fields.add({
        id: uuidv4(), categoryName: category, name: '__status_options', type: 'status',
        options: mergedOptions, optionColors: colors, statusGroups: groups,
        created_at: new Date().toISOString(),
      });
    }
    seededRef.current = true;
  }, [fields, category]);

  useEffect(() => {
    if (itemsRaw !== undefined && fields !== undefined) setIsLoading(false);
  }, [itemsRaw, fields]);

  const visibleFields = useMemo(
    () =>
      (fields || [])
        .filter((f) => f.name !== '__status_options')
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()),
    [fields]
  );

  const statusConfigField = useMemo(() => (fields || []).find((f) => f.name === '__status_options'), [fields]);

  const statusGroups = useMemo(() => {
    if (statusConfigField?.statusGroups) return statusConfigField.statusGroups;
    return DEFAULT_STATUS_GROUPS[category.toUpperCase()];
  }, [statusConfigField, category]);

  const statusOptions = useMemo(() => {
    const fromItems = (itemsRaw || []).map((i) => i.status).filter(Boolean);
    const stored = statusConfigField?.options || [];
    return Array.from(new Set([...DEFAULT_STATUSES, ...fromItems, ...stored]));
  }, [itemsRaw, statusConfigField]);

  const statusColors = useMemo(() => statusConfigField?.optionColors || {}, [statusConfigField]);

  const saveStatusConfig = async (options: string[], colors: Record<string, string>) => {
    const finalColors: Record<string, string> = {};
    options.forEach((o, i) => {
      finalColors[o] = colors[o] || NOTION_COLORS[i % NOTION_COLORS.length].hex;
    });

    // prune groups to existing options
    const existingGroups = statusConfigField?.statusGroups || DEFAULT_STATUS_GROUPS[category.toUpperCase()];
    let prunedGroups: Field['statusGroups'] = undefined;
    if (existingGroups) {
      const filterGroup = (arr?: string[]) => (arr || []).filter((o) => options.includes(o));
      prunedGroups = {
        todo: filterGroup(existingGroups.todo),
        inProgress: filterGroup(existingGroups.inProgress),
        complete: filterGroup(existingGroups.complete),
      };
    }

    if (statusConfigField) {
      await db.fields.update(statusConfigField.id, {
        options,
        optionColors: finalColors,
        ...(prunedGroups ? { statusGroups: prunedGroups } : {}),
      });
    } else {
      await db.fields.add({
        id: uuidv4(), categoryName: category, name: '__status_options',
        type: 'status', options, optionColors: finalColors,
        statusGroups: prunedGroups,
        created_at: new Date().toISOString(),
      });
    }
    syncFromCloud();
  };

  const handleCreateStatusOption = async (opt: string) => {
    const next = Array.from(new Set([...statusOptions, opt]));
    await saveStatusConfig(next, statusColors);
  };

  const handleCreateFieldOption = async (field: Field, opt: string) => {
    const next = Array.from(new Set([...(field.options || []), opt]));
    const existingColors = field.optionColors || {};
    const palette = NOTION_COLORS;
    const color = existingColors[opt] || palette[Object.keys(existingColors).length % palette.length].hex;
    await db.fields.update(field.id, { options: next, optionColors: { ...existingColors, [opt]: color } });
    syncFromCloud();
  };

  const handleEditTitle = async (id: string, newTitle: string) => {
    const item = items.find((i) => i.id === id);
    await db.items.update(id, { title: newTitle, updated_at: new Date().toISOString(), sync_status: 'pending' });
    syncFromCloud();
  };

  const handleEditMetadata = async (id: string, fieldName: string, value: any) => {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    await db.items.update(id, { metadata: { ...(item.metadata || {}), [fieldName]: value }, updated_at: new Date().toISOString(), sync_status: 'pending' });
    syncFromCloud();
  };

  const handleEditStatus = async (id: string, status: string) => {
    await db.items.update(id, { status, updated_at: new Date().toISOString(), sync_status: 'pending' });
    syncFromCloud();
  };

  const handleEditDate = async (id: string, dateVal: string) => {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    let iso: string | null = null;
    if (dateVal) {
      const [y, m, d] = dateVal.split('-').map(Number);
      const old = item.start_time && !item.is_all_day ? new Date(item.start_time) : null;
      const nd = new Date(y, m - 1, d, old ? old.getHours() : 0, old ? old.getMinutes() : 0, 0);
      iso = nd.toISOString();
    }
    await db.items.update(id, { start_time: iso, updated_at: new Date().toISOString(), sync_status: 'pending' });
    syncFromCloud();
  };

  const handleEditTime = async (id: string, timeVal: string) => {
    const item = items.find((i) => i.id === id);
    if (!item || !item.start_time) return;
    const base = new Date(item.start_time);
    if (!timeVal) {
      base.setHours(0, 0, 0, 0);
      await db.items.update(id, { start_time: base.toISOString(), is_all_day: true, updated_at: new Date().toISOString(), sync_status: 'pending' });
    } else {
      const [h, mi] = timeVal.split(':').map(Number);
      base.setHours(h, mi, 0, 0);
      await db.items.update(id, { start_time: base.toISOString(), is_all_day: false, updated_at: new Date().toISOString(), sync_status: 'pending' });
    }
    syncFromCloud();
  };

  const handleDeleteRow = async (id: string) => {
    if (!confirm('Hapus baris ini?')) return;
    await softDeleteItem(id);
  };

  const handleAddRow = async () => {
    const newItem: Item = {
      id: uuidv4(), title: 'New Row', type: 'event', category: category.toUpperCase(),
      status: 'Not Started', priority: 'Medium', is_all_day: false, metadata: {},
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      deleted_at: null, sync_status: 'pending',
    };
    await db.items.add(newItem);
    syncFromCloud();
  };

  const getFieldForColKey = (colKey: string): Field | undefined => {
    if (!colKey.startsWith('field:')) return undefined;
    return visibleFields.find((f) => `field:${f.id}` === colKey);
  };

  const getOptionColorsForColKey = (colKey: string): Record<string, string> | undefined => {
    if (colKey === '__status') return statusColors;
    const field = getFieldForColKey(colKey);
    if (field && ['select', 'multi_select', 'status'].includes(field.type)) {
      return field.optionColors || {};
    }
    return undefined;
  };

  const baseColumns = useMemo(
    () => [
      { key: '__name', name: 'Name', width: COL_WIDTH.name, kind: 'name' as const, field: undefined as Field | undefined },
      { key: '__status', name: 'Status', width: COL_WIDTH.status, kind: 'status' as const, field: undefined },
      { key: '__date', name: 'Date', width: COL_WIDTH.date, kind: 'date' as const, field: undefined },
      ...visibleFields.map((f) => ({
        key: `field:${f.id}`, name: f.name, width: getFieldWidth(f), kind: 'field' as const, field: f,
      })),
    ],
    [visibleFields]
  );

  const orderedBase = useMemo(() => {
    if (colOrder.length === 0) return baseColumns;
    const idx = new Map<string, number>();
    colOrder.forEach((k, i) => idx.set(k, i));
    return [...baseColumns].sort((a, b) => {
      const ia = idx.has(a.key) ? idx.get(a.key)! : 9999;
      const ib = idx.has(b.key) ? idx.get(b.key)! : 9999;
      return ia - ib;
    });
  }, [baseColumns, colOrder]);

  const allColumns = useMemo(
    () =>
      orderedBase
        .filter((c) => !hiddenCols.includes(c.key))
        .map((c) => ({ ...c, width: colWidths[c.key] ?? c.width })),
    [orderedBase, hiddenCols, colWidths]
  );

  const freezeIndex = useMemo(() => {
    if (isMobile) return -1;
    if (freezeUpTo === 'none') return -1;
    return allColumns.findIndex((c) => c.key === freezeUpTo);
  }, [isMobile, freezeUpTo, allColumns]);

  const getCellSticky = (colKey: string, isHeader: boolean, isFooter = false) => {
    const idx = allColumns.findIndex((c) => c.key === colKey);
    if (idx < 0) return { style: {} as React.CSSProperties, className: '' };
    const col = allColumns[idx];

    const baseStyle: React.CSSProperties = {
      width: col.width,
      minWidth: col.width,
      maxWidth: col.width,
    };

    const isFrozen = freezeIndex >= 0 && idx <= freezeIndex;
    const isLast = isFrozen && idx === freezeIndex;

    if (isFooter) {
      const style: React.CSSProperties = { ...baseStyle, position: 'sticky', bottom: 0 };
      if (isFrozen) {
        const left = allColumns.slice(0, idx).reduce((s, c) => s + c.width, 0);
        style.left = `${left}px`;
      }
      const z = isFrozen ? 'z-40' : 'z-30';
      const borderClass = isLast ? 'border-r border-[#27272A] shadow-[2px_0_6px_rgba(0,0,0,0.35)]' : '';
      return { style, className: `${z} bg-[#121215] border-t border-[#27272A] ${borderClass}` };
    }

    if (!isFrozen) return { style: baseStyle, className: '' };

    const left = allColumns.slice(0, idx).reduce((s, c) => s + c.width, 0);
    const z = isHeader ? 'z-30' : 'z-10';
    const bg = isHeader ? 'bg-[#18181C]' : 'bg-[#121215] group-hover:bg-[#18181C]';

    return {
      style: { ...baseStyle, position: 'sticky' as const, left: `${left}px` },
      className: `${z} ${bg} ${isLast ? 'border-r border-[#27272A] shadow-[2px_0_6px_rgba(0,0,0,0.35)]' : ''}`,
    };
  };

  const updateFreeze = (value: string) => {
    setFreezeUpTo(value);
    try { localStorage.setItem(`orbit-freeze-${category}`, value); } catch {}
  };

  const setCalc = (columnKey: string, key: CalcKey) => {
    setCalcConfig((prev) => {
      const next = { ...prev };
      if (key === 'none') delete next[columnKey];
      else next[columnKey] = key;
      try { localStorage.setItem(`orbit-calc-${category}`, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const filterColumns: FilterColumn[] = useMemo(
    () =>
      orderedBase
        .map((c) => ({
          key: c.key,
          label: c.name || c.key,
          kind: getFilterKindForCol(c.key, c.field),
          field: c.field,
        })),
    [orderedBase]
  );

  const colorColumns: ColorColumn[] = useMemo(
    () =>
      orderedBase.map((c) => {
        let hasOptions = false;
        if (c.key === '__status') hasOptions = true;
        else if (c.field && ['select', 'multi_select', 'status'].includes(c.field.type)) hasOptions = true;
        return {
          key: c.key,
          label: c.name || c.key,
          kind: getColorColumnKind(c.key, c.field),
          hasOptions,
        };
      }),
    [orderedBase]
  );

  const processedItems = useMemo(() => {
    let result = [...items];

    if (filterRules.length > 0) {
      result = result.filter((item) => {
        const evals = filterRules.map((rule) => {
          const field = getFieldForColKey(rule.columnKey);
          return matchFilterRule(item, rule, field);
        });
        return filterMatchMode === 'all' ? evals.every(Boolean) : evals.some(Boolean);
      });
    }

    const getSortVal = (item: Item): string | number => {
      const key = sortConfig.key;
      if (key === 'default') return new Date(item.created_at || 0).getTime();
      if (key === '__name') return (item.title || '').toLowerCase();
      if (key === '__status') return (item.status || '').toLowerCase();
      if (key === '__date') return item.start_time ? new Date(item.start_time).getTime() : 0;
      const field = getFieldForColKey(key);
      if (!field) return '';
      const raw = getItemValueForColumn(item, key, field);
      if (field.type === 'formula') {
        const n = parseFloat(evaluateFormula(field, item).display);
        return isNaN(n) ? evaluateFormula(field, item).display.toLowerCase() : n;
      }
      if (field.type === 'number' || field.type === 'checkbox') {
        const n = typeof raw === 'boolean' ? (raw ? 1 : 0) : parseFloat(String(raw).replace(',', '.'));
        return isNaN(n) ? 0 : n;
      }
      if (field.type === 'date') return raw ? new Date(raw).getTime() : 0;
      if (Array.isArray(raw)) return raw.join(', ').toLowerCase();
      return String(raw ?? '').toLowerCase();
    };

    if (sortConfig.key === 'default') {
      result.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
    } else {
      result.sort((a, b) => {
        const va = getSortVal(a);
        const vb = getSortVal(b);
        if (va === vb) return 0;
        if (va === null || va === undefined) return 1;
        if (vb === null || vb === undefined) return -1;
        if (va < vb) return sortConfig.direction === 'asc' ? -1 : 1;
        if (va > vb) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return result;
  }, [items, filterRules, filterMatchMode, sortConfig, visibleFields]);

  const displayRows: DisplayRow[] = useMemo(() => {
    if (!groupBy) return processedItems.map((item) => ({ type: 'item', item }));

    const groups = new Map<string, Item[]>();
    for (const item of processedItems) {
      const field = getFieldForColKey(groupBy);
      const label = getGroupValue(item, groupBy, field);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label)!.push(item);
    }
    const labels = Array.from(groups.keys()).sort((a, b) => a.localeCompare(b));
    const rows: DisplayRow[] = [];
    for (const label of labels) {
      const arr = groups.get(label)!;
      rows.push({ type: 'group', key: label, label, count: arr.length });
      for (const item of arr) rows.push({ type: 'item', item });
    }
    return rows;
  }, [processedItems, groupBy, visibleFields]);

  const sortOptions = useMemo(
    () => ['default', ...allColumns.map((c) => c.key)],
    [allColumns]
  );

  const sortLabels = useMemo(() => {
    const m: Record<string, string> = { default: 'Urutkan: Default' };
    allColumns.forEach((c) => { m[c.key] = c.name || c.key; });
    return m;
  }, [allColumns]);

  const moveColumn = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    const visibleKeys = allColumns.map((c) => c.key);
    const fromIdx = visibleKeys.indexOf(fromKey);
    const toIdx = visibleKeys.indexOf(toKey);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...visibleKeys];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setColOrder([...next, ...hiddenCols]);
  };

  const startResize = (colKey: string, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = colWidths[colKey] ?? allColumns.find((c) => c.key === colKey)?.width ?? 150;

    const onMove = (ev: PointerEvent) => {
      const delta = ev.clientX - startX;
      const newW = Math.max(60, Math.min(800, startW + delta));
      setColWidths((prev) => ({ ...prev, [colKey]: newW }));
    };
    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  };

  const openColMenu = (colKey: string, e: React.MouseEvent) => {
    e.preventDefault();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setColMenu({ colKey, anchor: { x: rect.left, y: rect.bottom + 6 } });
  };

  const isColFrozen = (colKey: string) => {
    if (freezeIndex < 0) return false;
    const idx = allColumns.findIndex((c) => c.key === colKey);
    return idx >= 0 && idx <= freezeIndex;
  };

  const handleColAction = async (action: ColumnMenuAction) => {
    if (!colMenu) return;
    const colKey = colMenu.colKey;
    const field = getFieldForColKey(colKey);

    if (action === 'edit') {
      if (colKey === '__status') setOptionsEditor({ isStatus: true });
      else if (field) { setEditingField(field); setIsFieldModalOpen(true); }
      return;
    }
    if (action === 'freeze') { updateFreeze(colKey); return; }
    if (action === 'unfreeze') { updateFreeze('none'); return; }

    if (action === 'sort_asc') { setSortConfig({ key: colKey, direction: 'asc' }); return; }
    if (action === 'sort_desc') { setSortConfig({ key: colKey, direction: 'desc' }); return; }

    if (action === 'group_by') { setGroupBy((prev) => (prev === colKey ? null : colKey)); return; }

    if (action === 'filter') {
      const kind = getFilterKindForCol(colKey, field);
      setFilterRules((prev) => [...prev, { id: uuidv4(), columnKey: colKey, operator: getDefaultFilterOperator(kind), value: '' }]);
      setFilterBuilderOpen(true);
      return;
    }

    if (action === 'hide') { setHiddenCols((prev) => Array.from(new Set([...prev, colKey]))); return; }
    if (action === 'wrap') { setWrapCols((prev) => ({ ...prev, [colKey]: !prev[colKey] })); return; }

    if (action === 'calculate') {
      const btn = document.querySelector(`[data-calc-col="${colKey}"]`) as HTMLElement | null;
      const rect = btn?.getBoundingClientRect() || { left: colMenu.anchor.x, bottom: colMenu.anchor.y };
      const kind = getCalcKind(colKey, field);
      setCalcMenu({ columnKey: colKey, x: rect.left, y: rect.bottom + 6, kind });
      return;
    }

    if (action === 'insert_left' || action === 'insert_right') {
      const sorted = [...visibleFields].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      const idx = field ? sorted.findIndex((f) => f.id === field.id) : -1;
      let newTime: number;
      if (field && idx >= 0) {
        const cur = new Date(field.created_at).getTime();
        if (action === 'insert_left') newTime = idx > 0 ? (new Date(sorted[idx - 1].created_at).getTime() + cur) / 2 : cur - 1000;
        else newTime = idx < sorted.length - 1 ? (cur + new Date(sorted[idx + 1].created_at).getTime()) / 2 : cur + 1000;
      } else newTime = Date.now();
      setPendingInsert({ createdAt: new Date(newTime).toISOString() });
      setEditingField(null);
      setIsFieldModalOpen(true);
      return;
    }

    if (action === 'duplicate' && field) {
      const sorted = [...visibleFields].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      const idx = sorted.findIndex((f) => f.id === field.id);
      const cur = new Date(field.created_at).getTime();
      const newTime = idx < sorted.length - 1
        ? (cur + new Date(sorted[idx + 1].created_at).getTime()) / 2
        : cur + 1000;
      await db.fields.add({
        id: uuidv4(), categoryName: field.categoryName, name: `${field.name} copy`,
        type: field.type, options: [...(field.options || [])],
        optionColors: { ...(field.optionColors || {}) },
        formulaExpression: field.formulaExpression,
        created_at: new Date(newTime).toISOString(),
      });
      syncFromCloud();
      return;
    }

    if (action === 'delete' && field) {
      if (!confirm(`Hapus kolom "${field.name}"? Nilai di semua baris ikut dihapus.`)) return;
      const itemsInCat = items.filter((i) => i.category?.toUpperCase() === category.toUpperCase());
      for (const it of itemsInCat) {
        if (it.metadata && field.name in it.metadata) {
          const next = { ...it.metadata };
          delete next[field.name];
          await db.items.update(it.id, { metadata: next, updated_at: new Date().toISOString(), sync_status: 'pending' });
        }
      }
      await db.fields.delete(field.id);
      const { supabase } = await import('@/lib/supabase');
      await supabase.from('fields').delete().eq('id', field.id);
      syncFromCloud();
      return;
    }
  };

  const renderHeaderCell = (
    colKey: string,
    children: React.ReactNode,
    opts?: {
      colKind?: 'name' | 'status' | 'date' | 'field';
      extraClass?: string;
    }
  ) => {
    const s = getCellSticky(colKey, true);
    const colKind = opts?.colKind || 'field';
    const extraClass = opts?.extraClass || '';
    const wrapClass = wrapCols[colKey] ? 'whitespace-normal break-words' : '';

    const dragProps = {
      onDragOver: (e: React.DragEvent) => { e.preventDefault(); setDragOverColKey(colKey); },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        if (dragColKey && dragColKey !== colKey) moveColumn(dragColKey, colKey);
        setDragColKey(null);
        setDragOverColKey(null);
      },
      onDragLeave: () => setDragOverColKey((cur) => (cur === colKey ? null : cur)),
    };

    return (
      <th
        key={colKey}
        style={s.style}
        {...dragProps}
        className={`relative px-2.5 py-1.5 text-[10px] font-bold text-zinc-400 font-mono group/header ${extraClass} ${wrapClass} ${s.className} ${
          dragOverColKey === colKey && dragColKey && dragColKey !== colKey ? 'bg-blue-500/10' : ''
        }`}
      >
        <div className="flex items-center gap-1">
          <span
            draggable
            onDragStart={(e) => { e.stopPropagation(); setDragColKey(colKey); e.dataTransfer.effectAllowed = 'move'; }}
            onDragEnd={() => { setDragColKey(null); setDragOverColKey(null); }}
            className="cursor-grab active:cursor-grabbing text-zinc-600 hover:text-zinc-400 p-0.5 shrink-0"
            title="Drag untuk pindah kolom"
          >
            <GripVertical className="w-3 h-3" />
          </span>

          <button
            type="button"
            onClick={(e) => openColMenu(colKey, e)}
            className="flex items-center gap-1.5 hover:text-white transition-colors flex-1 min-w-0 text-left"
          >
            {children}
          </button>
        </div>
        <div
          onPointerDown={(e) => startResize(colKey, e)}
          className="absolute top-1 bottom-1 right-0 w-1.5 cursor-col-resize rounded transition-colors hover:bg-blue-500/60 active:bg-blue-500"
          style={{ touchAction: 'none' }}
        />
      </th>
    );
  };

  const renderBodyCell = (
    colKey: string,
    children: React.ReactNode,
    extraClass = '',
    cellBg?: string
  ) => {
    const s = getCellSticky(colKey, false);
    const style = cellBg ? { ...s.style, backgroundColor: cellBg } : s.style;
    return (
      <td key={colKey} style={style} className={`px-2.5 py-1.5 overflow-hidden ${extraClass} ${s.className}`}>
        {children}
      </td>
    );
  };

  const renderCellForColumn = (col: (typeof allColumns)[number], item: Item) => {
    const colKey = col.key;
    const wrapClass = wrapCols[colKey] ? 'whitespace-normal break-words' : '';

    const cellMatch = findMatchingColorRule(
      item,
      colorRules,
      getFieldForColKey,
      getOptionColorsForColKey,
      'cell',
      colKey
    );
    const cellBg = cellMatch ? hexWithAlpha(cellMatch.color, '2E') : undefined;

    if (colKey === '__name') {
      return renderBodyCell(colKey,
        <input type="text" defaultValue={item.title || ''}
          onBlur={(e) => { if (e.target.value !== (item.title || '')) handleEditTitle(item.id, e.target.value); }}
          className="bg-transparent text-xs text-zinc-100 font-medium focus:outline-none focus:bg-[#121215] focus:border-b focus:border-blue-500 w-full"
          placeholder="Untitled" />,
        wrapClass, cellBg
      );
    }

    if (colKey === '__status') {
      return renderBodyCell(colKey,
        <PopoverSelect statusMode value={item.status || 'Not Started'} options={statusOptions}
          colorMap={statusColors} groups={statusGroups}
          onChange={(v) => handleEditStatus(item.id, String(v))}
          onCreateOption={handleCreateStatusOption}
          onManageOptions={() => setOptionsEditor({ isStatus: true })} />,
        'px-3 py-2', cellBg
      );
    }

    if (colKey === '__date') {
      return renderBodyCell(colKey,
        <div className="flex flex-col gap-0.5 min-w-0 w-full">
          <input type="date" value={toDateInputValue(item.start_time)}
            onChange={(e) => handleEditDate(item.id, e.target.value)}
            className="bg-transparent text-[11px] text-zinc-300 font-mono focus:outline-none focus:bg-[#121215] focus:border-b focus:border-blue-500 [color-scheme:dark] w-full min-w-0" />
          {item.start_time && (
            <input type="time" value={toTimeInputValue(item.start_time)}
              onChange={(e) => handleEditTime(item.id, e.target.value)}
              className="bg-transparent text-[11px] text-zinc-400 font-mono focus:outline-none focus:bg-[#121215] focus:border-b focus:border-blue-500 [color-scheme:dark] w-[70px]" />
          )}
        </div>,
        '', cellBg
      );
    }

    const f = col.field;
    if (!f) return renderBodyCell(colKey, null, '', cellBg);
    const rawVal = item.metadata?.[f.name];

    if (f.type === 'long_text') {
      return renderBodyCell(colKey,
        <ExpandableTextCell value={rawVal ? String(rawVal) : ''} onSave={(v) => handleEditMetadata(item.id, f.name, v)} />,
        `max-w-[260px] ${wrapClass}`, cellBg
      );
    }

    if (f.type === 'select') {
      return renderBodyCell(colKey,
        <PopoverSelect value={rawVal ? String(rawVal) : ''} options={f.options || []} colorMap={f.optionColors}
          onChange={(v) => handleEditMetadata(item.id, f.name, v || null)}
          onCreateOption={(opt) => handleCreateFieldOption(f, opt)}
          onManageOptions={() => setOptionsEditor({ field: f })} />,
        'px-3 py-2', cellBg
      );
    }

    if (f.type === 'multi_select') {
      const arr = Array.isArray(rawVal) ? rawVal : rawVal ? String(rawVal).split(',').map((s) => s.trim()).filter(Boolean) : [];
      return renderBodyCell(colKey,
        <PopoverSelect multi value={arr} options={f.options || []} colorMap={f.optionColors}
          onChange={(v) => handleEditMetadata(item.id, f.name, v)}
          onCreateOption={(opt) => handleCreateFieldOption(f, opt)}
          onManageOptions={() => setOptionsEditor({ field: f })} />,
        'px-3 py-2', cellBg
      );
    }

    if (f.type === 'status') {
      return renderBodyCell(colKey,
        <PopoverSelect statusMode value={rawVal ? String(rawVal) : ''} options={f.options || []} colorMap={f.optionColors}
          groups={f.statusGroups}
          onChange={(v) => handleEditMetadata(item.id, f.name, v || null)}
          onCreateOption={(opt) => handleCreateFieldOption(f, opt)}
          onManageOptions={() => setOptionsEditor({ field: f })} />,
        'px-3 py-2', cellBg
      );
    }

    if (f.type === 'checkbox') {
      const checked = Boolean(rawVal);
      return renderBodyCell(colKey,
        <button onClick={() => handleEditMetadata(item.id, f.name, !checked)} className="text-zinc-400 hover:text-white">
          {checked ? <CheckSquare className="w-4 h-4 text-blue-400" /> : <Square className="w-4 h-4" />}
        </button>,
        '', cellBg
      );
    }

    if (f.type === 'formula') {
      const res = evaluateFormula(f, item);
      const toneMap: Record<string, string> = {
        good: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        warn: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        danger: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        info: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
        neutral: 'bg-zinc-800 text-zinc-300 border-zinc-700',
      };
      const cls = toneMap[res.tone] || toneMap.neutral;
      const inlineStyle = res.customColor ? {
        backgroundColor: `color-mix(in srgb, ${res.customColor} 15%, transparent)`,
        borderColor: `color-mix(in srgb, ${res.customColor} 55%, transparent)`,
        color: res.customColor,
      } : undefined;
      return renderBodyCell(colKey,
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border ${res.customColor ? '' : cls}`}
          style={inlineStyle}
          title={res.error || f.formulaExpression}
        >
          {res.display}
        </span>,
        '', cellBg
      );
    }

    if (f.type === 'date') {
      return renderBodyCell(colKey,
        <input type="date" value={toDateInputValue(rawVal ? String(rawVal) : '')}
          onChange={(e) => handleEditMetadata(item.id, f.name, e.target.value ? new Date(`${e.target.value}T00:00:00`).toISOString() : null)}
          className="bg-transparent text-[11px] text-zinc-300 font-mono focus:outline-none focus:bg-[#121215] focus:border-b focus:border-blue-500 [color-scheme:dark]" />,
        '', cellBg
      );
    }

    if (f.type === 'url') {
      const urlStr = rawVal ? String(rawVal) : '';
      return renderBodyCell(colKey,
        <div className="flex items-center gap-1.5">
          <input type="url" defaultValue={urlStr} onBlur={(e) => handleEditMetadata(item.id, f.name, e.target.value)}
            className="bg-transparent text-xs text-blue-300 focus:outline-none focus:bg-[#121215] focus:border-b focus:border-blue-500 min-w-[120px]" placeholder="-" />
          {urlStr && <a href={urlStr} target="_blank" rel="noreferrer" className="text-zinc-500 hover:text-blue-400"><ExternalLink className="w-3 h-3" /></a>}
        </div>,
        '', cellBg
      );
    }

    if (f.type === 'number') {
      return renderBodyCell(colKey,
        <input type="number" defaultValue={rawVal !== null && rawVal !== undefined ? String(rawVal) : ''}
          onBlur={(e) => handleEditMetadata(item.id, f.name, e.target.value === '' ? null : Number(e.target.value))}
          className="bg-transparent text-xs text-zinc-200 font-mono focus:outline-none focus:bg-[#121215] focus:border-b focus:border-blue-500 w-20" placeholder="-" />,
        '', cellBg
      );
    }

    if (f.type === 'datetime') {
      const v = rawVal ? String(rawVal) : '';
      const d = v ? new Date(v) : null;
      const localStr = d && !isNaN(d.getTime()) ? d.toISOString().slice(0, 16) : '';
      return renderBodyCell(colKey,
        <input type="datetime-local" value={localStr}
          onChange={(e) => {
            const v2 = e.target.value;
            handleEditMetadata(item.id, f.name, v2 ? new Date(v2).toISOString() : null);
          }}
          className="bg-transparent text-[10px] text-zinc-300 font-mono focus:outline-none focus:bg-[#121215] focus:border-b focus:border-blue-500 [color-scheme:dark] w-full min-w-[140px]" />,
        '', cellBg
      );
    }

    return renderBodyCell(colKey,
      <input type={f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : 'text'}
        defaultValue={rawVal !== null && rawVal !== undefined ? String(rawVal) : ''}
        onBlur={(e) => handleEditMetadata(item.id, f.name, e.target.value)}
        className="bg-transparent text-xs text-zinc-300 focus:outline-none focus:bg-[#121215] focus:border-b focus:border-blue-500 w-full min-w-[100px]" placeholder="-" />,
      wrapClass, cellBg
    );
  };

  if (isLoading || !itemsRaw || !fields) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-zinc-500">
        <Loader2 className="w-8 h-8 animate-spin mb-4 text-blue-500" />
        <p>Memuat tabel {category}...</p>
      </div>
    );
  }

  return (
    <>
      <div className="w-full bg-[#121215] border border-[#27272A] rounded-2xl overflow-hidden flex flex-col h-[calc(100vh-128px)] md:h-[calc(100vh-150px)] min-h-[420px] shadow-lg">
        <div className="px-3 py-2 border-b border-[#27272A] bg-[#121215] flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => setFilterBuilderOpen(true)}
              className="flex items-center gap-1.5 bg-[#18181C] border border-[#27272A] hover:border-blue-500/40 rounded-lg px-2 py-1 text-[11px] text-zinc-300 hover:text-white transition-colors"
            >
              <Filter className="w-3 h-3 text-zinc-500" /> Filter
              {filterRules.length > 0 && (
                <span className="text-[9px] font-mono bg-blue-500/20 text-blue-300 border border-blue-500/30 px-1 rounded">
                  {filterRules.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setColorModalOpen(true)}
              className="flex items-center gap-1.5 bg-[#18181C] border border-[#27272A] hover:border-blue-500/40 rounded-lg px-2 py-1 text-[11px] text-zinc-300 hover:text-white transition-colors"
            >
              <Palette className="w-3 h-3 text-zinc-500" /> Warna
              {colorRules.length > 0 && (
                <span className="text-[9px] font-mono bg-blue-500/20 text-blue-300 border border-blue-500/30 px-1 rounded">
                  {colorRules.length}
                </span>
              )}
            </button>

            <div className="flex items-center gap-1.5">
              <ArrowUpDown className="w-3 h-3 text-zinc-500" />
              <PopoverSelect
                compact
                value={sortConfig.key}
                options={sortOptions}
                labels={sortLabels}
                onChange={(v) => {
                  const key = String(v);
                  setSortConfig({ key, direction: key === 'default' ? 'desc' : 'asc' });
                }}
              />
            </div>

            {sortConfig.key !== 'default' && (
              <button
                onClick={() => setSortConfig({ ...sortConfig, direction: sortConfig.direction === 'asc' ? 'desc' : 'asc' })}
                className="flex items-center gap-1 bg-[#18181C] border border-[#27272A] rounded-lg px-2 py-1 text-[11px] text-zinc-300 hover:text-white"
              >
                {sortConfig.direction === 'asc' ? 'A-Z / 1-9' : 'Z-A / 9-1'}
              </button>
            )}

            <button
              onClick={() => setOptionsEditor({ isStatus: true })}
              className="flex items-center gap-1.5 bg-[#18181C] border border-[#27272A] hover:border-blue-500/40 rounded-lg px-2 py-1 text-[11px] text-zinc-300 hover:text-white transition-colors"
            >
              <ListChecks className="w-3 h-3" /> Atur Status
            </button>

            {hiddenCols.length > 0 && (
              <div className="relative">
                <button
                  onClick={() => setHiddenMenuOpen((o) => !o)}
                  className="flex items-center gap-1.5 bg-[#18181C] border border-[#27272A] hover:border-blue-500/40 rounded-lg px-2 py-1 text-[11px] text-zinc-300 hover:text-white transition-colors"
                >
                  Hidden ({hiddenCols.length})
                </button>
                {hiddenMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setHiddenMenuOpen(false)} />
                    <div className="absolute left-0 top-full mt-1 z-50 w-56 bg-[#18181C] border border-[#2E323F] rounded-xl shadow-2xl overflow-hidden">
                      {hiddenCols.map((key) => {
                        const c = orderedBase.find((x) => x.key === key);
                        return (
                          <button
                            key={key}
                            onClick={() => {
                              setHiddenCols((prev) => prev.filter((k) => k !== key));
                              setHiddenMenuOpen(false);
                            }}
                            className="w-full text-left px-3 py-2 text-xs text-zinc-300 hover:bg-[#222633] flex items-center justify-between"
                          >
                            <span>{c?.name || key}</span>
                            <span className="text-[10px] text-blue-400">Unhide</span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] text-zinc-500 font-mono">{processedItems.length} baris</span>
            <button
              onClick={handleAddRow}
              className="flex items-center gap-1 bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium px-2.5 py-1 rounded-lg transition-colors"
            >
              <Plus className="w-3 h-3" /> New Row
            </button>
          </div>
        </div>

        <div className="overflow-auto custom-scrollbar flex-1">
          <table className="w-full text-left border-collapse min-w-max">
            <thead className="sticky top-0 bg-[#18181C] z-20 border-b border-[#27272A]">
              <tr>
                {allColumns.map((col) => {
                  if (col.key === '__name') return renderHeaderCell('__name', 'Name', { colKind: 'name' });
                  if (col.key === '__status') return renderHeaderCell('__status', 'Status', { colKind: 'status' });
                  if (col.key === '__date') return renderHeaderCell('__date', 'Date', { colKind: 'date' });
                  const f = col.field!;
                  return renderHeaderCell(
                    col.key,
                    (
                      <span className="inline-flex items-center gap-1.5">
                        {f.name}
                        {f.type === 'formula' && <span className="text-[9px] text-blue-400 font-normal">ƒ</span>}
                        <Settings2 className="w-2.5 h-2.5 opacity-30 group-hover/header:opacity-100" />
                      </span>
                    ),
                    { colKind: 'field', extraClass: 'whitespace-nowrap' }
                  );
                })}
                <th className="px-2 py-1.5">
                  <button
                    onClick={() => { setEditingField(null); setPendingInsert(null); setIsFieldModalOpen(true); }}
                    className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-[#222634]"
                    title="Tambah Kolom"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#27272A]/60">
              {displayRows.length === 0 ? (
                <tr>
                  <td colSpan={allColumns.length + 1} className="text-center py-8 text-zinc-500 text-xs">
                    Tidak ada data. Klik &quot;New Row&quot; untuk menambah.
                  </td>
                </tr>
              ) : displayRows.map((row) => {
                if (row.type === 'group') {
                  return (
                    <tr key={`group-${row.key}`} className="bg-[#18181C]/60">
                      <td colSpan={allColumns.length + 1} className="px-3 py-1.5 text-[11px] font-semibold text-zinc-300">
                        <div className="flex items-center gap-2">
                          <span>{row.label}</span>
                          <span className="text-[10px] font-mono text-zinc-500 bg-[#121215] border border-[#27272A] px-1.5 py-0.5 rounded">
                            {row.count}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                }

                const item = row.item;
                const rowMatch = findMatchingColorRule(
                  item,
                  colorRules,
                  getFieldForColKey,
                  getOptionColorsForColKey,
                  'row'
                );
                const rowBg = rowMatch ? hexWithAlpha(rowMatch.color, '1A') : undefined;
                const rowStyle = rowBg ? { backgroundColor: rowBg } : undefined;

                return (
                  <tr
                    key={item.id}
                    style={rowStyle}
                    className={`${rowBg ? 'hover:brightness-110' : 'hover:bg-[#18181C]/60'} transition-all group`}
                  >
                    {allColumns.map((col) => renderCellForColumn(col, item))}
                    <td className="px-2 py-1.5">
                      <button
                        onClick={() => handleDeleteRow(item.id)}
                        className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-rose-500 transition-all p-1"
                        title="Hapus Baris"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>

            <tfoot>
              <tr className="bg-[#121215]">
                {allColumns.map((col) => {
                  const colKey = col.key;
                  const field = col.field;
                  const kind = getCalcKind(colKey, field);
                  const calc = (calcConfig[colKey] || 'none') as CalcKey;
                  const res = computeCalc(processedItems, colKey, field, calc);
                  const s = getCellSticky(colKey, false, true);

                  return (
                    <td key={colKey} style={s.style} className={`px-2 py-1 ${s.className}`}>
                      <button
                        data-calc-col={colKey}
                        onClick={(e) => {
                          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                          setCalcMenu({ columnKey: colKey, x: rect.left, y: rect.bottom + 6, kind });
                        }}
                        className="group/calc flex items-center gap-1.5 text-[10px] font-mono whitespace-nowrap transition-colors"
                        title={res ? 'Klik untuk ubah kalkulasi' : 'Klik untuk menambah kalkulasi'}
                      >
                        {res ? (
                          <>
                            <span className="uppercase tracking-wider text-zinc-500 group-hover/calc:text-zinc-300">
                              {res.label}
                            </span>
                            <span className="text-zinc-200 font-semibold">{res.value}</span>
                          </>
                        ) : (
                          <span className="text-zinc-600 group-hover/calc:text-zinc-400">Calculate</span>
                        )}
                      </button>
                    </td>
                  );
                })}
                <td
                  className="px-2 py-1 z-30 bg-[#121215] border-t border-[#27272A]"
                  style={{ position: 'sticky', bottom: 0, minWidth: 40 }}
                />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <AddFieldModal
        isOpen={isFieldModalOpen}
        onClose={() => { setIsFieldModalOpen(false); setEditingField(null); setPendingInsert(null); }}
        categoryName={category}
        fieldToEdit={editingField}
        presetCreatedAt={pendingInsert?.createdAt}
      />

      <OptionsEditorModal
        open={!!optionsEditor}
        onClose={() => setOptionsEditor(null)}
        title={optionsEditor?.isStatus ? 'Atur Label Status' : `Edit Opsi: ${optionsEditor?.field?.name || ''}`}
        options={optionsEditor?.isStatus ? statusOptions : (optionsEditor?.field?.options || [])}
        colorMap={optionsEditor?.isStatus ? statusColors : (optionsEditor?.field?.optionColors || {})}
        groups={optionsEditor?.isStatus ? statusGroups : undefined}
        onSave={async (opts, colors) => {
          if (optionsEditor?.isStatus) {
            await saveStatusConfig(opts, colors);
          } else if (optionsEditor?.field) {
            const field = optionsEditor.field;
            const updatedColors: Record<string, string> = {};
            opts.forEach((o, i) => {
              updatedColors[o] = colors[o] || NOTION_COLORS[i % NOTION_COLORS.length].hex;
            });
            await db.fields.update(field.id, { options: opts, optionColors: updatedColors });
            syncFromCloud();
          }
        }}
      />

      <ColumnCalcMenu
        anchor={calcMenu ? { x: calcMenu.x, y: calcMenu.y } : null}
        kind={calcMenu?.kind || 'text'}
        current={(calcMenu && calcConfig[calcMenu.columnKey]) || 'none'}
        onSelect={(key) => { if (calcMenu) setCalc(calcMenu.columnKey, key); }}
        onClose={() => setCalcMenu(null)}
      />

      {colMenu && (
        <ColumnMenu
          anchor={colMenu.anchor}
          columnName={
            colMenu.colKey === '__name' ? 'Name'
              : colMenu.colKey === '__status' ? 'Status'
              : colMenu.colKey === '__date' ? 'Date'
              : visibleFields.find((f) => `field:${f.id}` === colMenu.colKey)?.name || ''
          }
          columnKind={
            colMenu.colKey === '__name' ? 'name'
              : colMenu.colKey === '__status' ? 'status'
              : colMenu.colKey === '__date' ? 'date'
              : 'field'
          }
          isFrozen={isColFrozen(colMenu.colKey)}
          isWrapped={!!wrapCols[colMenu.colKey]}
          isGrouped={groupBy === colMenu.colKey}
          onAction={handleColAction}
          onClose={() => setColMenu(null)}
        />
      )}

      <FilterBuilder
        open={filterBuilderOpen}
        onClose={() => setFilterBuilderOpen(false)}
        columns={filterColumns}
        rules={filterRules}
        matchMode={filterMatchMode}
        onChange={(rules, mode) => { setFilterRules(rules); setFilterMatchMode(mode); }}
      />

      <ConditionalColorModal
        open={colorModalOpen}
        onClose={() => setColorModalOpen(false)}
        rules={colorRules}
        columns={colorColumns}
        onChange={setColorRules}
      />
    </>
  );
}