import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The app talks to Supabase only; no external fonts are loaded. Inside the iOS shell a holding may
  // show its logo from Financial Modeling Prep (lib/ticker-mark.ts); the referrer stays same-origin.
  poweredByHeader: false,
  // Once online (Vercel), no other site may frame the app, and the browser asks for nothing it does not use.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        ],
      },
      {
        // The service worker is fetched afresh, so a new version reaches the phone at once.
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        ],
      },
    ];
  },
  experimental: {
    // A page seen in the last five minutes opens again from the phone's memory, without asking the
    // server (dynamic), and a page of the navigation fetched ahead when the app opens is kept for
    // thirty minutes (static; components/preload.tsx fetches the set again when that is up, after a
    // save, and when the app comes back from the background): the market data changes once a
    // night, and every server action that saves something clears these pages
    // (lib/action-redirect.ts), as does the refresh button (components/refresh-data.tsx).
    staleTimes: { dynamic: 300, static: 1800 },
    // A CSV import sends the whole statement to the server, which checks it again. Vercel caps a
    // request at 4.5 MB; the import page refuses larger files first (lib/csv/limits.ts).
    serverActions: { bodySizeLimit: '4mb' },
    // Next.js upgrades done by an agent stay on security releases only.
    agentUpgrade: 'security',
  },
};

export default nextConfig;
