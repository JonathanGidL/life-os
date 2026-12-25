import { connection, NextRequest, NextResponse } from 'next/server';
import { google } from 'googleapis';
import { createClient } from '@supabase/supabase-js';
import { getGoogleAuthClient } from '@/lib/google-auth';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export async function GET(req: NextRequest) {
  await connection();
  try {
    const res = new NextResponse();
    const oauth2Client = await getGoogleAuthClient(req, res);

    const accessToken = req.cookies.get('gcal_access_token')?.value;
    const refreshToken = req.cookies.get('gcal_refresh_token')?.value;
    const { data: dbTok } = await supabase.from('gcal_tokens').select('refresh_token').eq('id', '1').maybeSingle();
    if (!accessToken && !refreshToken && !dbTok?.refresh_token) {
      return NextResponse.json({ error: 'Belum login Google — klik Hubungkan di Settings' }, { status: 401 });
    }

    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

    // Tarik event 1 bulan ke belakang & 2 bulan ke depan
    const timeMin = new Date(); timeMin.setMonth(timeMin.getMonth() - 1);
    const timeMax = new Date(); timeMax.setMonth(timeMax.getMonth() + 2);

    const response = await calendar.events.list({
      calendarId: 'primary',
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
    });

    const events = response.data.items || [];
    let newCount = 0;
    let updateCount = 0;

    for (const event of events) {
      if (!event.id) continue;

      let notionId = null;
      if (event.description) {
        const match = event.description.match(/\[ID:\s*([a-zA-Z0-9-]+)\]/);
        if (match) notionId = match[1];
      }

      const itemData = {
        title: event.summary || 'Untitled Event',
        type: 'event',
        category: 'GCAL',
        start_time: event.start?.dateTime || event.start?.date,
        end_time: event.end?.dateTime || event.end?.date,
        is_all_day: !event.start?.dateTime,
        gcal_event_id: event.id,
        notion_id: notionId,
        updated_at: new Date().toISOString(),
      };

      const { data: existing } = await supabase
        .from('items')
        .select('id')
        .eq('gcal_event_id', event.id)
        .maybeSingle();

      if (existing) {
        await supabase.from('items').update(itemData).eq('id', existing.id);
        updateCount++;
      } else {
        await supabase.from('items').insert([itemData]);
        newCount++;
      }
    }

    const jsonResponse = NextResponse.json({ 
      success: true, 
      message: `Sync selesai. ${newCount} event baru, ${updateCount} event di-update.` 
    });

    // Salin cookie baru
    res.cookies.getAll().forEach(cookie => {
      jsonResponse.cookies.set(cookie.name, cookie.value, cookie);
    });

    return jsonResponse;

  } catch (error: any) {
    console.error("GCal Sync Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}