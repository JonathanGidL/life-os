import { NextRequest, NextResponse, connection } from 'next/server';
import { google } from 'googleapis';
import { getGoogleAuthClient, hasGoogleToken } from '@/lib/google-auth';

function buildRRule(rec: any): string[] {
  if (!rec) return [];
  const map: Record<string, string> = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' };
  const parts = [`FREQ=${map[rec.frequency] || 'WEEKLY'}`, `INTERVAL=${rec.interval || 1}`];
  if (rec.frequency === 'week' && rec.byWeekday?.length) {
    const days = rec.byWeekday.map((d: number) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]);
    parts.push(`BYDAY=${days.join(',')}`);
  }
  if (rec.ends?.type === 'on' && rec.ends.date) {
    const d = new Date(rec.ends.date);
    const iso = d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    parts.push(`UNTIL=${iso}`);
  } else if (rec.ends?.type === 'after' && rec.ends.count) {
    parts.push(`COUNT=${rec.ends.count}`);
  }
  return [`RRULE:${parts.join(';')}`];
}

function toJakartaYMD(input?: string | null): string | null {
  if (!input) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
  const d = new Date(input);
  if (isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return y && m && day ? `${y}-${m}-${day}` : null;
}

function nextYMD(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export async function POST(req: NextRequest) {
  await connection();
  try {
    const res = new NextResponse();
    if (!(await hasGoogleToken(req))) {
      return NextResponse.json({ error: 'Belum login Google' }, { status: 401 });
    }
    const oauth2Client = await getGoogleAuthClient(req, res);

    const { title, start_time, end_time, description, calendarId, gcalEventId, oldCalendarId, isAllDay, recurrence, orbitId } = await req.json();
    if (!title || !start_time) {
      return NextResponse.json({ error: 'Data tidak lengkap' }, { status: 400 });
    }
    const baseExtended = orbitId ? { extendedProperties: { private: { orbitId } } } : {};

    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
    const targetCalendarId = calendarId || 'primary';

    const dateOnly =
      !!isAllDay ||
      (typeof start_time === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(start_time));

    let eventBody: any;

    if (dateOnly) {
      const sd = toJakartaYMD(start_time);
      const ed0 = toJakartaYMD(end_time) || sd;

      if (!sd || !ed0) {
        return NextResponse.json({ error: 'Tanggal start/end tidak valid' }, { status: 400 });
      }

      // All-day end.date bersifat exclusive (hari setelah hari terakhir)
      let endYMD = nextYMD(ed0);
      if (endYMD <= sd) endYMD = nextYMD(sd);

      eventBody = {
        summary: title,
        description: description || '',
        start: { date: sd, dateTime: null, timeZone: null },
        end: { date: endYMD, dateTime: null, timeZone: null },
        ...baseExtended,
      };
    } else {
      const endISO = end_time || start_time;

      if (!start_time || isNaN(new Date(start_time).getTime())) {
        return NextResponse.json({ error: 'start_time tidak valid' }, { status: 400 });
      }

      eventBody = {
        summary: title,
        description: description || '',
        start: { dateTime: start_time, timeZone: 'Asia/Jakarta', date: null },
        end: { dateTime: endISO, timeZone: 'Asia/Jakarta', date: null },
        ...baseExtended,
      };
    }

    const rrules = buildRRule(recurrence);
    if (rrules.length > 0) eventBody.recurrence = rrules;

    console.log('[push-event] raw body:', { title, start_time, end_time, isAllDay, calendarId, gcalEventId });
    console.log('[push-event] eventBody:', JSON.stringify(eventBody, null, 2));

    let response: any;
    let currentEventId = gcalEventId;

    if (gcalEventId) {
      // 1) Pindah kalender dulu jika beda
      if (oldCalendarId && oldCalendarId !== targetCalendarId) {
        try {
          const moved = await calendar.events.move({
            calendarId: oldCalendarId,
            eventId: gcalEventId,
            destination: targetCalendarId,
          });
          if (moved.data.id) currentEventId = moved.data.id; // ID bisa berubah setelah move
        } catch (err: any) {
          if (err.code !== 404 && err.code !== 400) throw err;
        }
      }

      // 2) Patch di kalender target
      try {
        response = await calendar.events.patch({
          calendarId: targetCalendarId,
          eventId: currentEventId!,
          requestBody: eventBody,
        });
      } catch (err: any) {
        if (err.code !== 404) throw err;

        // 3) Sebelum insert, cari event di kalender lama/primary
        const searchCals = Array.from(new Set([oldCalendarId, 'primary', targetCalendarId].filter(Boolean))) as string[];
        for (const cid of searchCals) {
          try {
            await calendar.events.get({ calendarId: cid, eventId: gcalEventId });
            if (cid !== targetCalendarId) {
              const moved = await calendar.events.move({
                calendarId: cid,
                eventId: gcalEventId,
                destination: targetCalendarId,
              });
              if (moved.data.id) currentEventId = moved.data.id;
            }
            response = await calendar.events.patch({
              calendarId: targetCalendarId,
              eventId: currentEventId!,
              requestBody: eventBody,
            });
            break;
          } catch { /* lanjut cari di kalender lain */ }
        }

        // 4) Jika benar-benar tidak ada di mana pun baru insert
        if (!response) {
          response = await calendar.events.insert({
            calendarId: targetCalendarId,
            requestBody: eventBody,
          });
        }
      }
    } else {
      response = await calendar.events.insert({
        calendarId: targetCalendarId,
        requestBody: eventBody,
      });
    }

    const jsonResponse = NextResponse.json({ success: true, gcalEventId: response.data.id });
    res.cookies.getAll().forEach((c) => jsonResponse.cookies.set(c.name, c.value, c));
    return jsonResponse;
  } catch (error: any) {
    console.error('Error Push GCal Event:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}