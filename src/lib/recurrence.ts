import type { Item } from './db';

function startOfWeek(d: Date): Date {
  const x = new Date(d);
  x.setDate(x.getDate() - x.getDay());
  x.setHours(0, 0, 0, 0);
  return x;
}

export function expandRecurrence(item: Item, rangeStart: Date, rangeEnd: Date): Item[] {
  if (!item.recurrence || !item.start_time) return [item];
  const baseStart = new Date(item.start_time);
  if (isNaN(baseStart.getTime())) return [item];

  const baseEnd = item.end_time ? new Date(item.end_time) : null;
  const durationMs = baseEnd ? baseEnd.getTime() - baseStart.getTime() : 0;
  const rule = item.recurrence;
  const interval = Math.max(1, rule.interval || 1);
  const ends = rule.ends;
  const baseWeek = startOfWeek(baseStart);

  const results: Item[] = [];
  const cursor = new Date(baseStart);
  let count = 0;
  let iter = 0;

  while (iter++ < 10000) {
    if (cursor.getTime() > rangeEnd.getTime() + 86400000) break;
    if (ends?.type === 'on' && ends.date) {
      const endD = new Date(ends.date);
      endD.setHours(23, 59, 59, 999);
      if (cursor.getTime() > endD.getTime()) break;
    }

    let matches = true;
    if (rule.frequency === 'day') {
      matches = cursor.getTime() >= baseStart.getTime();
    } else if (rule.frequency === 'week') {
      const cw = startOfWeek(cursor);
      const weekDiff = Math.round((cw.getTime() - baseWeek.getTime()) / (7 * 86400000));
      const weekMatches = weekDiff % interval === 0;
      const dayMatches = rule.byWeekday && rule.byWeekday.length > 0
        ? rule.byWeekday.includes(cursor.getDay())
        : cursor.getDay() === baseStart.getDay();
      matches = weekMatches && dayMatches && cursor.getTime() >= baseStart.getTime();
    } else if (rule.frequency === 'month') {
      matches = cursor.getTime() >= baseStart.getTime() && cursor.getDate() === baseStart.getDate();
    } else if (rule.frequency === 'year') {
      matches = cursor.getTime() >= baseStart.getTime() && cursor.getDate() === baseStart.getDate() && cursor.getMonth() === baseStart.getMonth();
    }

    if (matches) {
      const isBase = cursor.getTime() === baseStart.getTime();
      const startIso = cursor.toISOString();
      const endIso = durationMs > 0 ? new Date(cursor.getTime() + durationMs).toISOString() : null;
      if (cursor.getTime() >= rangeStart.getTime() - 86400000) {
        results.push({
          ...item,
          id: isBase ? item.id : `${item.id}::${startIso}`,
          start_time: startIso,
          end_time: endIso,
          recurrence: isBase ? item.recurrence : undefined,
        });
      }
      count++;
      if (ends?.type === 'after' && ends.count && count >= ends.count) break;
    }

    if (rule.frequency === 'day') cursor.setDate(cursor.getDate() + interval);
    else if (rule.frequency === 'week') cursor.setDate(cursor.getDate() + 1);
    else if (rule.frequency === 'month') cursor.setMonth(cursor.getMonth() + interval);
    else if (rule.frequency === 'year') cursor.setFullYear(cursor.getFullYear() + interval);
  }

  return results.length > 0 ? results : [item];
}

export function expandAllRecurrences(items: Item[], rangeStart: Date, rangeEnd: Date): Item[] {
  const out: Item[] = [];
  for (const it of items) {
    if (it.recurrence && it.start_time) out.push(...expandRecurrence(it, rangeStart, rangeEnd));
    else out.push(it);
  }
  return out;
}