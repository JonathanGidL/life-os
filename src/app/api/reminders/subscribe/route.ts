import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: NextRequest) {
  const { device_id, endpoint, keys, platform, user_agent } = await req.json();
  if (!device_id || !endpoint || !keys?.p256dh || !keys?.auth) {
    return NextResponse.json({ error: 'Subscription tidak lengkap' }, { status: 400 });
  }

  const { error } = await supabase.from('push_subscriptions').upsert({
    device_id,
    endpoint,
    p256dh: keys.p256dh,
    auth: keys.auth,
    platform: platform || null,
    user_agent: user_agent || null,
    last_seen_at: new Date().toISOString(),
    disabled_at: null,
  }, { onConflict: 'endpoint' });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // bersihkan endpoint lama untuk device yang sama
  await supabase
    .from('push_subscriptions')
    .delete()
    .eq('device_id', device_id)
    .neq('endpoint', endpoint);

  return NextResponse.json({ success: true });
}