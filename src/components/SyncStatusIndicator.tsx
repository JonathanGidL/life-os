'use client';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { syncFromCloud } from '@/lib/sync';
import { RefreshCw, Wifi, WifiOff, AlertTriangle, ChevronDown } from 'lucide-react';

export default function SyncStatusIndicator({ compact = false }: { compact?: boolean }) {
  const pending = useLiveQuery(() => db.items.filter((i) => !i.deleted_at && i.sync_status === 'pending').count()) || 0;
  const conflicts = useLiveQuery(() => db.items.filter((i) => !i.deleted_at && !!i.metadata?._conflict).count()) || 0;
  const [online, setOnline] = useState(true);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const read = () => setLastSync(localStorage.getItem('orbit-last-sync'));
    read();
    const onSync = () => read();
    window.addEventListener('orbit:sync', onSync as any);
    const iv = setInterval(read, 10000);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      window.removeEventListener('orbit:sync', onSync as any);
      clearInterval(iv);
    };
  }, []);

  const doSync = async () => {
    setSyncing(true);
    await syncFromCloud();
    setSyncing(false);
  };

  const dotColor = !online ? '#ef4444' : conflicts > 0 ? '#f59e0b' : pending > 0 ? '#eab308' : '#10b981';
  const label = !online ? 'Offline' : syncing ? 'Syncing...'
    : conflicts > 0 ? `${conflicts} conflict`
    : pending > 0 ? `${pending} pending`
    : lastSync ? `Synced ${new Date(lastSync).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`
    : 'Synced';

  if (!expanded) {
    return (
      <button
        onClick={() => setExpanded(true)}
        title="Lihat detail sync"
        className={`flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#18181C] hover:border-blue-500/40 ${
          compact ? 'px-2 py-1 text-[10px]' : 'px-3 py-1.5 text-[11px]'
        } text-zinc-300`}
      >
        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: dotColor }} />
        <span className="font-mono">{!online ? 'Offline' : pending + conflicts === 0 ? 'Synced' : `${pending + conflicts}`}</span>
      </button>
    );
  }

  return (
    <div className="flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#18181C] px-2 py-1 text-[10px] text-zinc-300">
      <button onClick={doSync} className="flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: dotColor }} />
        {!online ? <WifiOff className="w-3 h-3" /> : conflicts > 0 ? <AlertTriangle className="w-3 h-3 text-amber-400" /> : <Wifi className="w-3 h-3 text-zinc-500" />}
        <span className="font-mono whitespace-nowrap">{label}</span>
        <RefreshCw className={`w-3 h-3 text-zinc-500 ${syncing ? 'animate-spin' : ''}`} />
      </button>
      <button onClick={() => setExpanded(false)} className="text-zinc-500 hover:text-white p-1" title="Collapse">
        <ChevronDown className="w-3 h-3" />
      </button>
    </div>
  );
}