'use client';

import { useState, useEffect } from 'react';
import Sidebar from './Sidebar';
import Link from 'next/link';
import { LayoutDashboard, Calendar as CalendarNav, KanbanSquare, FileText, Settings, CheckSquare, FolderOpen } from 'lucide-react';
import { usePathname } from 'next/navigation';
import SyncStatusIndicator from '../SyncStatusIndicator';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const navItems = [
    { name: 'Dashboard', href: '/', icon: LayoutDashboard },
    { name: 'Tasks', href: '/tasks', icon: CheckSquare },
    { name: 'Projects', href: '/projects', icon: FolderOpen },
    { name: 'Calendar', href: '/calendar', icon: CalendarNav },
    { name: 'Board', href: '/board', icon: KanbanSquare },
    { name: 'Notes', href: '/notes', icon: FileText },
    { name: 'Settings', href: '/settings', icon: Settings },
  ];

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Sidebar Desktop */}
      <div className="hidden lg:block shrink-0">
        <Sidebar />
      </div>

      {/* Main content — transparent agar glow dari layout.tsx kelihatan */}
      <main className="flex-1 overflow-y-auto custom-scrollbar relative z-10 pb-24 lg:pb-0">
        <div className="max-w-[1600px] mx-auto p-4 md:p-8">
          {children}
        </div>
      </main>

      {/* Floating Glass Pill Nav — icon only, mobile */}
      <div
        className="lg:hidden fixed left-0 right-0 z-50 flex justify-center px-4 pointer-events-none"
        style={{ bottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <nav
          suppressHydrationWarning
          className="pointer-events-auto relative flex items-center gap-0.5 p-1 rounded-full bg-[#121215]/85 backdrop-blur-2xl border border-[#27272A]/80 shadow-2xl shadow-black/60"
        >
          <span className="pointer-events-none absolute inset-x-0 top-0 h-px rounded-full bg-gradient-to-r from-transparent via-white/10 to-transparent" />

          {navItems.map((item) => {
            // 🔥 Hydration safety: pakai active state hanya setelah mount
            const isActive = mounted && pathname === item.href;
            return (
              <Link
                key={item.name}
                href={item.href}
                aria-label={item.name}
                title={item.name}
                suppressHydrationWarning
                className="relative flex items-center justify-center w-10 h-10 rounded-full transition-all duration-200 active:scale-90 group"
              >
                {isActive && (
                  <span className="absolute inset-0 rounded-full bg-blue-500/20 border border-blue-500/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_0_16px_rgba(59,130,246,0.2)]" />
                )}

                <item.icon
                  className={`relative z-10 w-[18px] h-[18px] transition-colors ${
                    isActive ? 'text-blue-300' : 'text-zinc-500 group-hover:text-zinc-300'
                  }`}
                  strokeWidth={isActive ? 2.4 : 1.8}
                />
              </Link>
            );
          })}
        </nav>
      </div>

      <div
        className="lg:hidden fixed left-3 z-30 sync-status-mobile"
        style={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <SyncStatusIndicator compact />
      </div>
    </div>
  );
}