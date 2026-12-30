import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: NextRequest) {
  const { itemId } = await req.json();
  if (!itemId) return NextResponse.json({ error: 'itemId kosong' }, { status: 400 });

  const now = new Date().toISOString();
  const { error } = await supabase.from('items').update({
    reminder_ack_at: now,
    reminder_sent_at: now,
    updated_at: now,
  }).eq('id', itemId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}