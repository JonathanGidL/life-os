import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import RealtimeSync from '@/components/RealtimeSync';
import SearchPalette from '@/components/SearchPalette';
import GoogleAutoSync from "@/components/GoogleAutoSync";
import GCalOutboxWorker from "@/components/GCalOutboxWorker";
import NotificationManager from "@/components/NotificationManager";

// Load font
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  title: "orbit",
  description: "Your time, aligned.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#09090B",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`dark ${jakarta.variable} ${jetbrains.variable}`} data-accent="blue" suppressHydrationWarning>
      <body className="font-sans bg-[#09090B] text-zinc-200 antialiased selection:bg-blue-500/30">
        
        {/* 🛠️ SCRIPT TEMA */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                const preset = localStorage.getItem('orbit-accent') || 'blue';
                if (preset === 'custom') {
                  const custom = localStorage.getItem('orbit-accent-custom');
                  if (custom && /^#[0-9a-fA-F]{6}$/.test(custom)) {
                    document.documentElement.setAttribute('data-accent', 'custom');
                    const adjust = (hex, delta) => {
                      const m = hex.replace('#','').match(/^([a-f\\d]{2})([a-f\\d]{2})([a-f\\d]{2})$/i);
                      if (!m) return hex;
                      const c = (v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2,'0');
                      return '#' + c(parseInt(m[1],16)+delta) + c(parseInt(m[2],16)+delta) + c(parseInt(m[3],16)+delta);
                    };
                    document.documentElement.style.setProperty('--accent-500', custom);
                    document.documentElement.style.setProperty('--accent-600', adjust(custom, -20));
                    document.documentElement.style.setProperty('--accent-400', adjust(custom, 40));
                    document.documentElement.style.setProperty('--accent-cyan', adjust(custom, 80));
                  } else {
                    document.documentElement.setAttribute('data-accent', 'blue');
                  }
                } else {
                  document.documentElement.setAttribute('data-accent', preset);
                }
              } catch (e) {}
            `,
          }}
        />

        {/* Efek Gradient Glow */}
        <div className="fixed inset-0 z-[-1] overflow-hidden pointer-events-none">
          <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-blue-500/10 blur-[120px] rounded-full transition-colors duration-500"></div>
          <div className="absolute bottom-0 right-1/4 w-[600px] h-[600px] bg-cyan-500/10 blur-[120px] rounded-full transition-colors duration-500"></div>
        </div>

        <RealtimeSync/>
        <GCalOutboxWorker/>
        <NotificationManager/>
        <GoogleAutoSync/>
        <SearchPalette/>
        {children}
        
        {/* Script Service Worker */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js');
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}