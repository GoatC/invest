/**
 * How long the app waits for, keeps and refreshes the pages it fetches ahead (components/preload.tsx),
 * shared with the native app's memory cache (lib/native/timing.ts → LongViewCore Timing.swift).
 */

/** The opening screen never holds the app back longer than this. */
export const WAIT_MS = 8000;
/** Nor does it flash by: long enough to be seen as a screen. */
export const SHOW_MS = 500;
/** After the last awaited page's answer has come in, the router gets this long to put it away. */
export const SETTLE_MS = 60;
/** Back on screen after this long away, the app reloads what it shows. */
export const RESUME_MS = 5 * 60_000;
/** How long a page fetched ahead is kept: staleTimes.static in next.config.ts (seconds there). */
export const KEEP_MS = 30 * 60_000;
/** The opening screen's fade, matching .splash.leaving in globals.css. */
export const LEAVE_MS = 380;
