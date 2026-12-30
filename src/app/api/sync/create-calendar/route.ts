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
      return NextResponse.json({ error: 'Belum login Google — Hubungkan di Settings' }, { status: 401 });
    }
    const oauth2Client = await getGoogleAuthClient(req, res);
    const { categoryName, color } = await req.json();
    if (!categoryName) return NextResponse.json({ error: 'Nama kategori kosong' }, { status: 400 });

    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
    const response = await calendar.calendars.insert({
      requestBody: { summary: `Orbit - ${categoryName}`, timeZone: 'Asia/Jakarta' },
    });

    const newId = response.data.id!;
    if (color && /^#[0-9a-fA-F]{6}$/.test(color)) {
      try {
        await calendar.calendarList.patch({
          calendarId: newId,
          requestBody: { backgroundColor: color, foregroundColor: foregroundFor(color) },
        });
      } catch (e: any) {
        console.warn('[create-calendar] color patch failed:', e?.message);
      }
    }

    const jsonResponse = NextResponse.json({ success: true, gcalId: newId });
    res.cookies.getAll().forEach((cookie) => jsonResponse.cookies.set(cookie.name, cookie.value, cookie));
    return jsonResponse;
  } catch (error: any) {
    console.error('Error Create GCal:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}