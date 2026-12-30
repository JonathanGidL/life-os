'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Palette, User, Link as LinkIcon, RefreshCw, DownloadCloud, CheckCircle2,
  Wifi, WifiOff, LogOut
} from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { syncFromCloud } from '@/lib/sync';
import { ensurePushSubscription } from '@/lib/notifications';
import { db, withOutboxSuppressed } from '@/lib/db';
import { requeueGCal } from '@/lib/gcal-requeue';

type AccentPreset = 'blue' | 'purple' | 'emerald';

const PRESETS: { id: AccentPreset; name: string; gradient: string }[] = [
  { id: 'blue', name: 'Electric Blue', gradient: 'linear-gradient(to top right, #2563eb, #22d3ee)' },
  { id: 'purple', name: 'Neon Purple', gradient: 'linear-gradient(to top right, #9333ea, #f472b6)' },
  { id: 'emerald', name: 'Emerald', gradient: 'linear-gradient(to top right, #059669, #2dd4bf)' },
];

function hexToRgb(hex: string) {
  const m = hex.replace('#', '').match(/^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return null;
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}
function adjustHex(hex: string, delta: number) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const clamp = (v: number) => Math.max(0, Math.min(255, v));
  return '#' + [rgb.r, rgb.g, rgb.b].map((v) => clamp(v + delta).toString(16).padStart(2, '0')).join('');
}
function applyAccent(value: string) {
  const root = document.documentElement;
  if (value === 'blue' || value === 'purple' || value === 'emerald') {
    root.setAttribute('data-accent', value);
    ['--accent-600','--accent-500','--accent-400','--accent-cyan'].forEach((v) => root.style.removeProperty(v));
    localStorage.setItem('orbit-accent', value);
    localStorage.removeItem('orbit-accent-custom');
  } else if (/^#[0-9a-fA-F]{6}$/.test(value)) {
    root.setAttribute('data-accent', 'custom');
    root.style.setProperty('--accent-600', adjustHex(value, -20));
    root.style.setProperty('--accent-500', value);
    root.style.setProperty('--accent-400', adjustHex(value, 40));
    root.style.setProperty('--accent-cyan', adjustHex(value, 80));
    localStorage.setItem('orbit-accent', 'custom');
    localStorage.setItem('orbit-accent-custom', value);
  }
}

export default function SettingsPage() {
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [connected, setConnected] = useState<boolean | null>(null);
  const [connectionSource, setConnectionSource] = useState('');
  const [activePreset, setActivePreset] = useState('blue');
  const [customColor, setCustomColor] = useState('#3b82f6');
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [notifStatus, setNotifStatus] = useState<'loading' | 'default' | 'granted' | 'denied' | 'unsupported'>('loading');
  const [isEnablingNotif, setIsEnablingNotif] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resetMsg, setResetMsg] = useState('');

  // const [isNotionSyncing, setIsNotionSyncing] = useState(false);
  // const [notionMsg, setNotionMsg] = useState('');
  // const [notionSummary, setNotionSummary] = useState<any>(null);
  // const [lastNotionSync, setLastNotionSync] = useState<string | null>(null);
  const [workspaceName, setWorkspaceName] = useState('Personal Workspace');
  const [tzOffset, setTzOffset] = useState<string>('+07:00');

  const checkStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', { cache: 'no-store' });
      const data = await res.json();
      setConnected(!!data.connected);
      setConnectionSource(data.source || '');
    } catch {
      setConnected(false);
    }
  }, []);

  useEffect(() => {
    const preset = localStorage.getItem('orbit-accent') || 'blue';
    setActivePreset(preset);
    if (preset === 'custom') {
      const custom = localStorage.getItem('orbit-accent-custom');
      if (custom) setCustomColor(custom);
    }
    // setLastNotionSync(localStorage.getItem('orbit-last-notion-sync'));
    setWorkspaceName(localStorage.getItem('orbit-workspace-name') || 'Personal Workspace');
    setTzOffset(localStorage.getItem('orbit-tz-offset') || '+07:00');
    checkStatus();

    if (typeof Notification === 'undefined') {
      setNotifStatus('unsupported');
    } else if (Notification.permission === 'granted') {
      setNotifStatus('granted');
      // coba re-subscribe diam-diam tiap buka settings
      ensurePushSubscription().catch(() => {});
    } else if (Notification.permission === 'denied') {
      setNotifStatus('denied');
    } else {
      setNotifStatus('default');
    }
  }, [checkStatus]);

  const handleConnect = () => { window.location.href = '/api/auth/google'; };

  // 🔥 Fungsi ini yang tadinya hilang
  const handleCustomColor = (hex: string) => {
    setCustomColor(hex);
    applyAccent(hex);
    setActivePreset('custom');
  };

  const handleDisconnect = async () => {
    if (!confirm('Putuskan koneksi Google Calendar?')) return;
    setIsDisconnecting(true);
    try {
      await fetch('/api/auth/status', { method: 'DELETE' });
      await checkStatus();
    } catch {}
    setIsDisconnecting(false);
  };

  const handleSyncGcal = async () => {
    setIsSyncing(true); setSyncMsg('Menarik data dari Google Calendar...');
    try {
      const res = await fetch('/api/sync/gcal');
      const data = await res.json();
      if (data.success) { setSyncMsg(data.message); await syncFromCloud(); }
      else setSyncMsg(`Gagal: ${data.error}`);
    } catch { setSyncMsg('Kesalahan jaringan.'); }
    setIsSyncing(false);
  };

  // const handleNotionSync = async (forceOverwrite = false) => {
  //   setIsNotionSyncing(true);
  //   setNotionMsg(forceOverwrite
  //     ? 'Menarik data dari Notion (force overwrite)...'
  //     : 'Menarik data dari Notion (smart merge — editan Orbit lebih baru akan dipertahankan)...');
  //   setNotionSummary(null);
  //   try {
  //     const res = await fetch('/api/notion/sync', {
  //       method: 'POST',
  //       headers: { 'Content-Type': 'application/json' },
  //       body: JSON.stringify({ forceOverwrite }),
  //     });
  //     const data = await res.json();
  //     if (data.success) {
  //       setNotionMsg('Sync Notion selesai!');
  //       setNotionSummary(data.result);
  //       const now = new Date().toISOString();
  //       localStorage.setItem('orbit-last-notion-sync', now);
  //       setLastNotionSync(now);
  //       await syncFromCloud();
  //     } else {
  //       setNotionMsg(`Gagal: ${data.error}`);
  //     }
  //   } catch (e: any) {
  //     setNotionMsg('Kesalahan jaringan: ' + e.message);
  //   }
  //   setIsNotionSyncing(false);
  // };

  const handleEnableNotifications = async () => {
    setIsEnablingNotif(true);
    try {
      const sub = await ensurePushSubscription();
      if (sub) {
        setNotifStatus('granted');
      } else if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
        setNotifStatus('denied');
      } else {
        setNotifStatus('default');
      }
    } catch (e) {
      console.error('[notif] enable error:', e);
    }
    setIsEnablingNotif(false);
  };

  const handleResetGCal = async () => {
    if (!confirm('Hapus semua kalender Orbit + Tasks di GCal, buat ulang, lalu sync ulang semua item? Tidak bisa dibatalkan.')) return;
    setIsResetting(true);
    setResetMsg('Menghapus & membuat ulang kalender...');
    try {
      const res = await fetch('/api/sync/reset-orbit-calendars', { method: 'POST' });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Gagal reset');

      await withOutboxSuppressed(async () => {
        for (const c of data.categories || []) {
          await db.categories.update(c.id, { gcalId: c.gcal_id, updated_at: c.updated_at });
        }
        for (const l of data.taskLabels || []) {
          await db.taskLabels.update(l.id, { gcalId: l.gcal_id, updated_at: l.updated_at });
        }
        await db.gcalOutbox.clear();
        const allItems = await db.items.toArray();
        for (const it of allItems) {
          if (it.type !== 'event' && it.type !== 'task') continue;
          if (it.category === 'GCAL') continue;
          const et = it.metadata?.eventType;
          if (et && ['birthday','workingLocation','outOfOffice','focusTime','fromGmail'].includes(et)) continue;
          await db.items.update(it.id, {
            gcal_event_id: null,
            gcal_calendar_id: null,
            sync_status: 'pending',
            updated_at: new Date().toISOString(),
          });
        }
      });

      await syncFromCloud();
      const queued = await requeueGCal();
      setResetMsg(`Reset selesai. ${queued ?? '?'} item diantrekan. Biarkan tab ini terbuka sampai outbox kosong (throttle 10 item/15s).`);
      window.dispatchEvent(new Event('orbit:sync'));
    } catch (e: any) {
      setResetMsg('Gagal: ' + e.message);
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto">
        <header className="mb-10">
          <h1 className="text-3xl font-bold text-white mb-2 tracking-tight">Settings</h1>
          <p className="text-zinc-400">Sesuaikan tampilan, profil, dan integrasi aplikasimu.</p>
        </header>

        <div className="space-y-6">
          {/* APPEARANCE */}
          <section className="bg-[#121215] border border-[#27272A] rounded-2xl p-6 shadow-lg">
            <div className="flex items-center gap-3 mb-6 border-b border-[#27272A] pb-4">
              <Palette className="w-5 h-5 text-blue-400" />
              <h2 className="text-lg font-bold text-white">Appearance</h2>
            </div>
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-2">Tema Warna</label>
                <div className="flex gap-3">
                  <button className="w-10 h-10 rounded-full bg-[#09090B] border-2 border-blue-500 ring-2 ring-blue-500/20" title="Dark Mode"></button>
                  <button className="w-10 h-10 rounded-full bg-white border-2 border-transparent opacity-50 cursor-not-allowed" title="Light Mode"></button>
                </div>
                <p className="text-xs text-zinc-500 mt-2">Hanya mendukung Dark Mode.</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-3">Warna Aksen (Preset)</label>
                <div className="flex gap-3 flex-wrap">
                  {PRESETS.map((p) => (
                    <button key={p.id} onClick={() => { applyAccent(p.id); setActivePreset(p.id); }}
                      className={`relative w-12 h-12 rounded-xl border-2 transition-transform hover:scale-110 ${activePreset === p.id ? 'border-white ring-2 ring-white/30' : 'border-zinc-700'}`}
                      style={{ background: p.gradient }} title={p.name} />
                  ))}
                </div>
                <p className="text-xs text-zinc-500 mt-2">Aktif: <span className="font-mono">{activePreset === 'custom' ? customColor : activePreset}</span></p>
              </div>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-medium text-zinc-300">Custom Color</label>
                  {activePreset === 'custom' && (
                    <span className="text-[10px] font-mono px-2 py-0.5 bg-blue-500/20 text-blue-300 border border-blue-500/30 rounded">
                      Aktif
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <label
                    className="relative w-11 h-11 rounded-xl border border-[#27272A] cursor-pointer overflow-hidden shrink-0 transition-transform active:scale-95 hover:border-zinc-500"
                    style={{ backgroundColor: customColor }}
                    title="Klik untuk pilih warna"
                  >
                    <input
                      type="color"
                      value={customColor}
                      onChange={(e) => {
                        const v = e.target.value;
                        setCustomColor(v);
                        handleCustomColor(v);
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <span className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-white/10" />
                  </label>

                  <input
                    type="text"
                    value={customColor}
                    onChange={(e) => {
                      const v = e.target.value;
                      setCustomColor(v);
                      if (/^#[0-9a-fA-F]{6}$/.test(v)) handleCustomColor(v);
                    }}
                    className="flex-1 min-w-0 h-11 bg-[#18181C] border border-[#27272A] rounded-xl px-4 text-sm text-white font-mono focus:outline-none focus:border-blue-500"
                    placeholder="#3b82f6"
                  />
                </div>

                <p className="text-xs text-zinc-500 mt-2">Warna aksen + glow background ikut warna custom ini.</p>
              </div>
            </div>
          </section>

          {/* WORKSPACE */}
          <section className="bg-[#121215] border border-[#27272A] rounded-2xl p-6 shadow-lg">
            <div className="flex items-center gap-3 mb-6 border-b border-[#27272A] pb-4">
              <User className="w-5 h-5 text-blue-400" />
              <h2 className="text-lg font-bold text-white">Workspace</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-2">Nama Workspace</label>
                <input type="text" value={workspaceName}
                  onChange={(e) => { setWorkspaceName(e.target.value); localStorage.setItem('orbit-workspace-name', e.target.value); }}
                  className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-2">Zona Waktu (UTC offset)</label>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-zinc-400 font-mono">UTC</span>
                  <input type="text" value={tzOffset}
                    onChange={(e) => { setTzOffset(e.target.value); localStorage.setItem('orbit-tz-offset', e.target.value); }}
                    placeholder="+07:00"
                    className="w-24 bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-blue-500" />
                </div>
                <p className="text-[10px] text-zinc-500 mt-1">Format: +HH:MM atau -HH:MM (contoh +07:00 untuk WIB)</p>
              </div>
            </div>
          </section>

          {/* INTEGRATIONS */}
          <section className="bg-[#121215] border border-[#27272A] rounded-2xl p-6 shadow-lg">
            <div className="flex items-center gap-3 mb-6 border-b border-[#27272A] pb-4">
              <LinkIcon className="w-5 h-5 text-blue-400" />
              <h2 className="text-lg font-bold text-white">Integrations</h2>
            </div>

            {/* Google Calendar */}
            <div className="p-4 border border-[#27272A] rounded-xl bg-[#18181C] mb-4">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-1 flex-wrap">
                    <h3 className="text-sm font-bold text-white">Google Calendar</h3>
                    {connected === null && (<span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-400 border border-zinc-700">Mengecek...</span>)}
                    {connected === true && (<span className="flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"><Wifi className="w-3 h-3" /> Connected</span>)}
                    {connected === false && (<span className="flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30"><WifiOff className="w-3 h-3" /> Not Connected</span>)}
                  </div>
                  <p className="text-xs text-zinc-400">
                    {connected ? 'Sinkronisasi jadwal dua arah. Token tersimpan aman di cloud & browser.' : 'Hubungkan akun Google untuk mulai sinkronisasi.'}
                  </p>
                  {connected && connectionSource && (
                    <p className="text-[10px] font-mono text-zinc-500 mt-1">
                      Sumber: {connectionSource === 'cookie' ? 'Browser ini' : 'Cloud (Supabase)'}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {!connected ? (
                    <button onClick={handleConnect} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
                      <RefreshCw className="w-4 h-4" /> Hubungkan
                    </button>
                  ) : (
                    <>
                      <button onClick={handleSyncGcal} disabled={isSyncing}
                        className="flex items-center gap-2 bg-[#121215] border border-[#27272A] hover:bg-[#27272A] text-zinc-200 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50">
                        <DownloadCloud className="w-4 h-4" /> {isSyncing ? 'Menarik...' : 'Tarik Data'}
                      </button>
                      <button onClick={handleDisconnect} disabled={isDisconnecting}
                        className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/20 text-rose-400 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50">
                        <LogOut className="w-4 h-4" /> {isDisconnecting ? 'Memutus...' : 'Putuskan'}
                      </button>
                    </>
                  )}
                </div>
              </div>
              {syncMsg && (
                <div className="mt-4 p-3 bg-blue-500/10 border border-blue-500/20 rounded-lg text-sm text-blue-400 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> {syncMsg}
                </div>
              )}
            </div>

            {/* Reset Resync */}
            <div className="p-4 border border-rose-500/30 rounded-xl bg-rose-950/10 mb-4">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex-1">
                  <h3 className="text-sm font-bold text-rose-300">Re-Sync Google Calendar</h3>
                  <p className="text-xs text-zinc-400">
                    Sync ulang semua item dari DB.
                  </p>
                </div>
                {/* <button
                  onClick={handleResetGCal}
                  disabled={isResetting}
                  className="flex items-center gap-2 bg-rose-600 hover:bg-rose-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {isResetting ? 'Memproses...' : 'Reset & Re-Sync GCal'}
                </button> */}
                <button
                  onClick={async () => {
                    const q = await requeueGCal();
                    setResetMsg(`${q} item diantrekan ulang ke gcalOutbox.`);
                  }}
                  className="flex items-center gap-2 bg-amber-600 hover:bg-amber-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                  Requeue ke GCal
                </button>
              </div>
              {resetMsg && (
                <p className="text-xs text-amber-300 mt-3">{resetMsg}</p>
              )}
            </div>

            {/* Reminder / Push Notifications */}
            <div className="p-4 border border-[#27272A] rounded-xl bg-[#18181C] mb-4">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-1 flex-wrap">
                    <h3 className="text-sm font-bold text-white">Reminder Notifications</h3>
                    {notifStatus === 'granted' && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        Aktif
                      </span>
                    )}
                    {notifStatus === 'default' && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-400 border border-zinc-700">
                        Belum aktif
                      </span>
                    )}
                    {notifStatus === 'denied' && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 border border-rose-500/30">
                        Diblokir
                      </span>
                    )}
                    {notifStatus === 'unsupported' && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-400 border border-zinc-700">
                        Tidak didukung
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400">
                    {notifStatus === 'granted'
                      ? 'Perangkat ini akan menerima reminder walau aplikasi ditutup.'
                      : notifStatus === 'denied'
                      ? 'Notifikasi diblokir. Buka pengaturan situs di browser (ikon gembok) → Notifications → Allow.'
                      : notifStatus === 'unsupported'
                      ? 'Browser ini tidak mendukung Web Push.'
                      : 'Aktifkan push notification agar reminder muncul di perangkat ini.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {notifStatus === 'default' && (
                    <button
                      onClick={handleEnableNotifications}
                      disabled={isEnablingNotif}
                      className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                    >
                      {isEnablingNotif ? 'Mengaktifkan...' : 'Aktifkan Reminder'}
                    </button>
                  )}
                  {notifStatus === 'granted' && (
                    <button
                      onClick={handleEnableNotifications}
                      disabled={isEnablingNotif}
                      className="flex items-center gap-2 bg-[#121215] border border-[#27272A] hover:bg-[#27272A] text-zinc-200 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                    >
                      {isEnablingNotif ? 'Menyegarkan...' : 'Re-subscribe'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Notion Sync
            <div className="p-4 border border-[#27272A] rounded-xl bg-[#18181C]">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-1 flex-wrap">
                    <Database className="w-4 h-4 text-purple-400" />
                    <h3 className="text-sm font-bold text-white">Notion Sync</h3>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-300 border border-purple-500/30">
                      Transition Mode
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400">
                    Tarik data terbaru dari Notion ke Orbit. <strong>Editan Orbit yang lebih baru akan dipertahankan</strong> (smart merge) — kecuali pakai Force.
                  </p>
                  {lastNotionSync && (
                    <p className="text-[10px] font-mono text-zinc-500 mt-1">
                      Terakhir sync: {new Date(lastNotionSync).toLocaleString('id-ID')}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button onClick={() => handleNotionSync(false)} disabled={isNotionSyncing}
                    className="flex items-center gap-2 bg-purple-600 hover:bg-purple-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50">
                    <DownloadCloud className="w-4 h-4" /> {isNotionSyncing ? 'Menarik...' : 'Sync dari Notion'}
                  </button>
                  <button onClick={() => {
                    if (confirm('Force Overwrite akan menimpa editan Orbit dengan data Notion. Yakin?')) handleNotionSync(true);
                  }} disabled={isNotionSyncing}
                    className="flex items-center gap-2 bg-[#121215] border border-purple-500/30 hover:bg-purple-500/10 text-purple-300 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50">
                    <AlertTriangle className="w-4 h-4" /> Force
                  </button>
                </div>
              </div>

              {notionMsg && (
                <div className="mt-4 p-3 bg-purple-500/10 border border-purple-500/20 rounded-lg text-sm text-purple-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> {notionMsg}
                </div>
              )}

              {notionSummary && (
                <div className="mt-3 p-3 bg-[#121215] border border-[#27272A] rounded-lg">
                  <div className="flex items-center gap-4 text-xs font-mono mb-2">
                    <span className="text-emerald-400">+{notionSummary.inserted} inserted</span>
                    <span className="text-blue-400">↻{notionSummary.updated} updated</span>
                    <span className="text-zinc-500">⏭ {notionSummary.skipped} skipped</span>
                    {notionSummary.errors?.length > 0 && (
                      <span className="text-rose-400">✗ {notionSummary.errors.length} errors</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-[10px] font-mono text-zinc-400">
                    {notionSummary.perCategory?.map((c: any) => (
                      <div key={c.category} className="bg-[#18181C] rounded px-2 py-1 border border-[#27272A]">
                        <span className="text-zinc-300">{c.category}</span><br />
                        <span className="text-emerald-400">+{c.inserted}</span> <span className="text-blue-400">↻{c.updated}</span> <span className="text-zinc-500">⏭{c.skipped}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div> */}
          </section>
        </div>
      </div>
    </AppLayout>
  );
}

