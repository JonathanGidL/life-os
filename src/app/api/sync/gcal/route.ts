import { connection, NextRequest, NextResponse } from 'next/server';
import { google } from 'googleapis';
import { createClient } from '@supabase/supabase-js';
import { getGoogleAuthClient, hasGoogleToken } from '@/lib/google-auth';
const SPECIAL_EVENT_TYPES = ['birthday', 'workingLocation', 'outOfOffice', 'focusTime', 'fromGmail'];

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

function parseRRule(rrules: (string[] | null | undefined)): any {
  if (!rrules || rrules.length === 0) return null;
  const rrule = rrules.find((r) => r.startsWith('RRULE:'));
  if (!rrule) return null;
  const parts: Record<string, string> = {};
  rrule.slice(6).split(';').forEach((p) => {
    const [k, v] = p.split('=');
    if (k && v) parts[k] = v;
  });
  const freqMap: Record<string, string> = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' };
  const rule: any = {
    frequency: freqMap[parts.FREQ] || 'week',
    interval: parseInt(parts.INTERVAL || '1', 10),
  };
  if (parts.BYDAY) {
    rule.byWeekday = parts.BYDAY.split(',').map((d) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(d));
  }
  if (parts.COUNT) rule.ends = { type: 'after', count: parseInt(parts.COUNT, 10) };
  if (parts.UNTIL) rule.ends = { type: 'on', date: parts.UNTIL };
  return rule;
}

export async function GET(req: NextRequest) {
  await connection();
  try {
    const res = new NextResponse();
    if (!(await hasGoogleToken(req))) {
      return NextResponse.json({ error: 'Belum login Google' }, { status: 401 });
    }
    const oauth2Client = await getGoogleAuthClient(req, res);
    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

    // Daftar kalender yang mau ditarik: primary + semua gcal_id category
    const { data: cats } = await supabase.from('categories').select('name, gcal_id').not('gcal_id', 'is', null);
    const { data: taskLabels } = await supabase.from('task_labels').select('name, gcal_id').not('gcal_id', 'is', null);

    const catMap = new Map((cats || []).map((c: any) => [c.gcal_id, c.name]));
    const taskLabelMap = new Map((taskLabels || []).map((t: any) => [t.gcal_id, t.name]));

    const calIds: string[] = ['primary'];
    for (const c of cats || []) if (c.gcal_id && !calIds.includes(c.gcal_id)) calIds.push(c.gcal_id);
    for (const t of taskLabels || []) if (t.gcal_id && !calIds.includes(t.gcal_id)) calIds.push(t.gcal_id);

    const timeMin = new Date(); timeMin.setMonth(timeMin.getMonth() - 1);
    const timeMax = new Date(); timeMax.setMonth(timeMax.getMonth() + 2);

    let newCount = 0, updateCount = 0, deleteCount = 0;

    for (const calId of calIds) {
      const { data: tok } = await supabase
        .from('gcal_sync_tokens').select('sync_token').eq('calendar_id', calId).maybeSingle();

      const params: any = {
        calendarId: calId,
        singleEvents: true,
        orderBy: 'startTime',
        maxResults: 2500,
      };
      if (tok?.sync_token) params.syncToken = tok.sync_token;
      else { params.timeMin = timeMin.toISOString(); params.timeMax = timeMax.toISOString(); }

      const r = await calendar.events.list(params);
      const events = r.data.items || [];

      for (const event of events) {
        if (!event.id) continue;

        // Deleted event → hapus dari items
        if (event.status === 'cancelled') {
          await supabase.from('items').delete().eq('gcal_event_id', event.id);
          deleteCount++;
          continue;
        }

        // Instance dari recurring → skip (kita simpan master-nya saja)
        if (event.recurringEventId) continue;

        let notionId = null;
        if (event.description) {
          const m = event.description.match(/\[ID:\s*([a-zA-Z0-9-]+)\]/);
          if (m) notionId = m[1];
        }

        const parsedRec = parseRRule(event.recurrence);
        const isAllDay = !event.start?.dateTime;
        const eventType: string | undefined = (event as any).eventType;
        const isSpecialType = !!eventType && SPECIAL_EVENT_TYPES.includes(eventType);

        // --- Lookup existing: coba gcal_event_id dulu, lalu orbitId dari extendedProperties ---
        let existing: any = null;
        const { data: byGcal } = await supabase
          .from('items')
          .select('id, updated_at, metadata')
          .eq('gcal_event_id', event.id)
          .maybeSingle();
        if (byGcal) existing = byGcal;

        const orbitId: string | null = event.extendedProperties?.private?.orbitId || null;
        if (!existing && orbitId) {
          const { data: byOrbit } = await supabase
            .from('items').select('id, updated_at, metadata').eq('id', orbitId).maybeSingle();
          if (byOrbit) {
            existing = byOrbit;
            await supabase.from('items').update({
              gcal_event_id: event.id,
              gcal_calendar_id: calId,
            }).eq('id', byOrbit.id);
          }
        }

        if (existing) {
          // skip kalau remote tidak lebih baru
          if (
            event.updated &&
            existing.updated_at &&
            new Date(event.updated).getTime() <= new Date(existing.updated_at).getTime()
          ) {
            continue;
          }
          const updateData: any = {
            title: event.summary || 'Untitled Event',
            start_time: event.start?.dateTime || event.start?.date,
            end_time: event.end?.dateTime || event.end?.date,
            is_all_day: isAllDay,
            gcal_calendar_id: calId,
            updated_at: event.updated || new Date().toISOString(),
          };
          if (eventType && !(existing.metadata && (existing.metadata as any).eventType)) {
            updateData.metadata = {
              ...((existing.metadata as any) || {}),
              eventType,
            };
          }
          if (parsedRec) updateData.recurrence = parsedRec;
          await supabase.from('items').update(updateData).eq('id', existing.id);
          updateCount++;
        } else {
          // Mapping kalender → kategori (hindari hardcode GCAL)
          const { data: catRow } = await supabase
            .from('categories').select('name').eq('gcal_id', calId).maybeSingle();
          const isTaskCal = taskLabelMap.has(calId);
          const mappedCategory = isTaskCal
            ? taskLabelMap.get(calId)!
            : (catMap.get(calId) || 'GCAL');

          const insertData: any = {
            title: event.summary || 'Untitled Event',
            type: isTaskCal ? 'task' : 'event',
            category: mappedCategory,
            status: 'Not Started',
            priority: 'Medium',
            start_time: event.start?.dateTime || event.start?.date,
            end_time: event.end?.dateTime || event.end?.date,
            is_all_day: isAllDay,
            gcal_event_id: event.id,
            gcal_calendar_id: calId,
            notion_id: notionId,
            metadata: eventType ? { eventType } : {},
            updated_at: event.updated || new Date().toISOString(),
          };
          if (parsedRec) insertData.recurrence = parsedRec;
          await supabase.from('items').insert([insertData]);
          newCount++;
        }
      }

      if (r.data.nextSyncToken) {
        await supabase.from('gcal_sync_tokens').upsert({
          calendar_id: calId,
          sync_token: r.data.nextSyncToken,
          updated_at: new Date().toISOString(),
        });
      }
    }

    const jsonResponse = NextResponse.json({
      success: true,
      message: `Sync selesai. +${newCount} baru, ↻${updateCount} update, ✗${deleteCount} hapus.`,
    });
    res.cookies.getAll().forEach((c) => jsonResponse.cookies.set(c.name, c.value, c));
    return jsonResponse;

  } catch (error: any) {
    console.error('GCal Sync Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}