import { NextRequest, NextResponse } from 'next/server';
import { google } from 'googleapis';
import { getGoogleAuthClient, hasGoogleToken } from '@/lib/google-auth';

export async function POST(req: NextRequest) {
  try {
    const res = new NextResponse();
    const oauth2Client = await getGoogleAuthClient(req, res);

    if (!(await hasGoogleToken(req))) {
      return NextResponse.json({ error: 'Belum login Google — Hubungkan di Settings' }, { status: 401 });
    }

    const { eventId, calendarId } = await req.json();
    if (!eventId) return NextResponse.json({ error: 'Event ID kosong' }, { status: 400 });

    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

    // Hapus event dari Google Calendar
    await calendar.events.delete({
      calendarId: calendarId || 'primary',
      eventId: eventId
    });

    const jsonResponse = NextResponse.json({ success: true });
    
    res.cookies.getAll().forEach(cookie => {
      jsonResponse.cookies.set(cookie.name, cookie.value, cookie);
    });

    return jsonResponse;

  } catch (error: any) {
    console.error("Error Delete GCal Event:", error);
    // Kalau 404, berarti event udah nggak ada di GCal, anggap sukses aja
    if (error.code === 404) return NextResponse.json({ success: true });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}