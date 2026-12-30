import { NextRequest, NextResponse } from 'next/server';
import { google } from 'googleapis';
import { getGoogleAuthClient, hasGoogleToken } from '@/lib/google-auth';

function foregroundFor(hex: string) {
  const m = hex.replace('#', '').match(/^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return '#ffffff';
  const r = parseInt(m[1], 16), g = parseInt(m[2], 16), b = parseInt(m[3], 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? '#000000' : '#ffffff';
}

export async function POST(req: NextRequest) {
  try {
    const res = new NextResponse();
    if (!(await hasGoogleToken(req))) {
      return NextResponse.json({ error: 'Belum login Google' }, { status: 401 });
    }
    const oauth2Client = await getGoogleAuthClient(req, res);
    const { calendarId, summary, backgroundColor } = await req.json();
    if (!calendarId) return NextResponse.json({ error: 'calendarId kosong' }, { status: 400 });

    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

    if (summary) {
      await calendar.calendars.patch({
        calendarId,
        requestBody: { summary },
      });
    }

    if (backgroundColor && /^#[0-9a-fA-F]{6}$/.test(backgroundColor)) {
      try {
        await calendar.calendarList.patch({
          calendarId,
          requestBody: {
            backgroundColor,
            foregroundColor: foregroundFor(backgroundColor),
          },
        });
      } catch (e: any) {
        console.warn('[update-calendar] color patch failed:', e?.message);
      }
    }

    const jsonResponse = NextResponse.json({ success: true });
    res.cookies.getAll().forEach((c) => jsonResponse.cookies.set(c.name, c.value, c));
    return jsonResponse;
  } catch (error: any) {
    console.error('Error Update GCal Calendar:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}