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

    const { categoryName } = await req.json();
    if (!categoryName) return NextResponse.json({ error: 'Nama kategori kosong' }, { status: 400 });

    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
    
    const response = await calendar.calendars.insert({
      requestBody: {
        summary: `Orbit - ${categoryName}`,
        timeZone: 'Asia/Jakarta',
      },
    });

    const jsonResponse = NextResponse.json({ success: true, gcalId: response.data.id });
    
    // Salin cookie baru (kalau token di-refresh) ke response akhir
    res.cookies.getAll().forEach(cookie => {
      jsonResponse.cookies.set(cookie.name, cookie.value, cookie);
    });

    return jsonResponse;

  } catch (error: any) {
    console.error("Error Create GCal:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}