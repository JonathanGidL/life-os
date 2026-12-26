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

export async function POST(req: NextRequest) {
  await connection();
  try {
    const res = new NextResponse();
    if (!(await hasGoogleToken(req))) {
      return NextResponse.json({ error: 'Belum login Google' }, { status: 401 });
    }
    const oauth2Client = await getGoogleAuthClient(req, res);

    const { title, start_time, end_time, description, calendarId, gcalEventId, isAllDay, recurrence, orbitId } = await req.json();
    if (!title || !start_time) return NextResponse.json({ error: 'Data tidak lengkap' }, { status: 400 });
    const baseExtended = orbitId ? { extendedProperties: { private: { orbitId } } } : {};

    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
    const targetCalendarId = calendarId || 'primary';

    const dateOnly = isAllDay || (typeof start_time === 'string' && start_time.length === 10);
    let eventBody: any;

    if (dateOnly) {
      const sd = start_time.slice(0, 10);
      const ed0 = end_time ? end_time.slice(0, 10) : sd;
      const edNext = new Date(ed0);
      edNext.setDate(edNext.getDate() + 1);
      eventBody = {
        summary: title,
        description: description || '',
        start: { date: sd },
        end: { date: edNext.toISOString().slice(0, 10) },
        ...baseExtended,
      };
    } else {
      eventBody = {
        summary: title,
        description: description || '',
        start: { dateTime: start_time, timeZone: 'Asia/Jakarta' },
        ...baseExtended,
      };
    }

    const rrules = buildRRule(recurrence);
    if (rrules.length > 0) eventBody.recurrence = rrules;

    let response;
    if (gcalEventId) {
      try {
        response = await calendar.events.patch({
          calendarId: targetCalendarId,
          eventId: gcalEventId,
          requestBody: eventBody,
        });
      } catch (err: any) {
        if (err.code === 404) {
          response = await calendar.events.insert({ calendarId: targetCalendarId, requestBody: eventBody });
        } else throw err;
      }
    } else {
      response = await calendar.events.insert({ calendarId: targetCalendarId, requestBody: eventBody });
    }

    const jsonResponse = NextResponse.json({ success: true, gcalEventId: response.data.id });
    res.cookies.getAll().forEach((c) => jsonResponse.cookies.set(c.name, c.value, c));
    return jsonResponse;
  } catch (error: any) {
    console.error('Error Push GCal Event:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}