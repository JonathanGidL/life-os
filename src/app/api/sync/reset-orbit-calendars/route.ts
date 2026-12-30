import { NextRequest, NextResponse, connection } from 'next/server';
import { google } from 'googleapis';
import { createClient } from '@supabase/supabase-js';
import { getGoogleAuthClient, hasGoogleToken } from '@/lib/google-auth';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

function foregroundFor(hex: string) {
  const m = hex.replace('#', '').match(/^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return '#ffffff';
  const r = parseInt(m[1], 16), g = parseInt(m[2], 16), b = parseInt(m[3], 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? '#000000' : '#ffffff';
}

export async function POST(req: NextRequest) {
  await connection();
  try {
    const res = new NextResponse();
    if (!(await hasGoogleToken(req))) {
      return NextResponse.json({ error: 'Belum login Google' }, { status: 401 });
    }
    const oauth2Client = await getGoogleAuthClient(req, res);
    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

    const { data: cats } = await supabase
      .from('categories')
      .select('id, name, color, gcal_id')
      .neq('name', 'GCAL');

    const { data: tls } = await supabase.from('task_labels').select('id, gcal_id');

    const oldIds = new Set<string>();
    for (const c of cats || []) if (c.gcal_id) oldIds.add(c.gcal_id);
    for (const t of tls || []) if (t.gcal_id) oldIds.add(t.gcal_id);

    // 1. Hapus kalender lama
    for (const calId of oldIds) {
      try {
        await calendar.calendars.delete({ calendarId: calId });
      } catch (e: any) {
        if (e.code !== 404 && e.code !== 403) {
          console.warn('[reset] delete calendar fail:', calId, e?.message);
        }
      }
    }

    // 2. Hapus sync token lama
    if (oldIds.size > 0) {
      await supabase.from('gcal_sync_tokens').delete().in('calendar_id', Array.from(oldIds));
    }

    // 3. Buat ulang kalender per kategori
    const newCategories: any[] = [];
    for (const c of cats || []) {
      const created = await calendar.calendars.insert({
        requestBody: { summary: `Orbit - ${c.name}`, timeZone: 'Asia/Jakarta' },
      });
      const newId = created.data.id!;
      if (c.color && /^#[0-9a-fA-F]{6}$/.test(c.color)) {
        try {
          await calendar.calendarList.patch({
            calendarId: newId,
            requestBody: { backgroundColor: c.color, foregroundColor: foregroundFor(c.color) },
          });
        } catch {}
      }
      const now = new Date().toISOString();
      await supabase.from('categories').update({ gcal_id: newId, updated_at: now }).eq('id', c.id);
      newCategories.push({ id: c.id, name: c.name, gcal_id: newId, updated_at: now });
    }

    // 4. Buat ulang kalender Tasks
    let tasksCalId: string | null = null;
    if ((tls || []).length > 0) {
      const createdTasks = await calendar.calendars.insert({
        requestBody: { summary: 'Tasks', timeZone: 'Asia/Jakarta' },
      });
      tasksCalId = createdTasks.data.id!;
      const now = new Date().toISOString();
      const ids = (tls || []).map((t: any) => t.id);
      if (ids.length > 0) {
        await supabase.from('task_labels').update({ gcal_id: tasksCalId, updated_at: now }).in('id', ids);
      }
    }

    // 5. Null-kan gcal ids di items agar di-sync ulang
    const now = new Date().toISOString();
    await supabase
      .from('items')
      .update({ gcal_event_id: null, gcal_calendar_id: null, updated_at: now })
      .in('type', ['event', 'task'])
      .neq('category', 'GCAL')
      .is('deleted_at', null);

    const jsonResponse = NextResponse.json({
      success: true,
      categories: newCategories,
      taskLabels: (tls || []).map((t: any) => ({ id: t.id, gcal_id: tasksCalId, updated_at: now })),
      tasksCalendarId: tasksCalId,
    });
    res.cookies.getAll().forEach((c) => jsonResponse.cookies.set(c.name, c.value, c));
    return jsonResponse;
  } catch (error: any) {
    console.error('Reset Orbit Calendars error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}