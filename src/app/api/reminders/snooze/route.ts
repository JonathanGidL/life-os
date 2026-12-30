import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: NextRequest) {
  const { itemId, minutes = 10 } = await req.json();
  if (!itemId) return NextResponse.json({ error: 'itemId kosong' }, { status: 400 });

  const next = new Date(Date.now() + minutes * 60 * 1000).toISOString();
  const { error } = await supabase.from('items').update({
    reminder_at: next,
    reminder_sent_at: null,
    reminder_ack_at: null,
    reminder_sent_count: 0,
    updated_at: new Date().toISOString(),
  }).eq('id', itemId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, reminder_at: next });
}