import { OAuth2Client } from 'google-auth-library';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export async function saveTokensToSupabase(tokens: {
  access_token?: string | null;
  refresh_token?: string | null;
  expiry_date?: number | null;
}) {
  const payload: any = { id: '1', updated_at: new Date().toISOString() };
  if (tokens.access_token) payload.access_token = tokens.access_token;
  if (tokens.refresh_token) payload.refresh_token = tokens.refresh_token;
  if (tokens.expiry_date) payload.expiry_date = tokens.expiry_date;
  await supabase.from('gcal_tokens').upsert(payload, { onConflict: 'id' });
}

export async function hasGoogleToken(req: NextRequest): Promise<boolean> {
  if (req.cookies.get('gcal_access_token')?.value) return true;
  if (req.cookies.get('gcal_refresh_token')?.value) return true;
  const { data } = await supabase
    .from('gcal_tokens')
    .select('access_token, refresh_token')
    .eq('id', '1')
    .maybeSingle();
  return !!(data?.access_token || data?.refresh_token);
}

export async function getGoogleAuthClient(req: NextRequest, res: NextResponse) {
  let accessToken = req.cookies.get('gcal_access_token')?.value;
  let refreshToken = req.cookies.get('gcal_refresh_token')?.value;
  let expiryDate = req.cookies.get('gcal_expiry_date')?.value;

  if (!accessToken && !refreshToken) {
    const { data } = await supabase
      .from('gcal_tokens')
      .select('*')
      .eq('id', '1')
      .maybeSingle();
    if (data) {
      accessToken = data.access_token || undefined;
      refreshToken = data.refresh_token || undefined;
      expiryDate = data.expiry_date ? String(data.expiry_date) : undefined;
    }
  }

  const origin = new URL(req.url).origin;
  const oauth2Client = new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${origin}/api/auth/callback/google`
  );

  oauth2Client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
    expiry_date: expiryDate ? parseInt(expiryDate) : undefined,
  });

  // 🔥 Paksa refresh kalau access_token expired/belum ada tapi refresh_token ada
  const needsRefresh = !accessToken || (expiryDate && parseInt(expiryDate) < Date.now());
  if (needsRefresh && refreshToken) {
    try {
      const { credentials } = await oauth2Client.refreshAccessToken();
      oauth2Client.setCredentials(credentials);
      if (credentials.access_token) {
        res.cookies.set('gcal_access_token', credentials.access_token, { httpOnly: true, maxAge: 3600 });
      }
      if (credentials.expiry_date) {
        res.cookies.set('gcal_expiry_date', credentials.expiry_date.toString(), { httpOnly: true, maxAge: 365 * 24 * 60 * 60 });
      }
      if (credentials.refresh_token) {
        res.cookies.set('gcal_refresh_token', credentials.refresh_token, { httpOnly: true, maxAge: 365 * 24 * 60 * 60 });
      }
      await saveTokensToSupabase(credentials);
    } catch (err: any) {
      console.error('[gcal] refresh failed:', err?.message);
      throw new Error('Token Google tidak valid — login ulang di Settings');
    }
  }

  oauth2Client.on('tokens', async (tokens) => {
    if (tokens.access_token) {
      res.cookies.set('gcal_access_token', tokens.access_token, { httpOnly: true, maxAge: 3600 });
    }
    if (tokens.refresh_token) {
      res.cookies.set('gcal_refresh_token', tokens.refresh_token, { httpOnly: true, maxAge: 365 * 24 * 60 * 60 });
    }
    if (tokens.expiry_date) {
      res.cookies.set('gcal_expiry_date', tokens.expiry_date.toString(), { httpOnly: true, maxAge: 365 * 24 * 60 * 60 });
    }
    await saveTokensToSupabase(tokens);
  });

  return oauth2Client;
}