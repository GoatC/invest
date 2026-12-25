/**
 * Warnings as data for components/alert-tiles.tsx: each a status, a code, a name, the figure, a
 * gauge against its limit and a few short chips, in place of a sentence per warning.
 */
import { bi, zh, type Bilingual } from './i18n';

export type AlertTone = 'alert' | 'watch' | 'info' | 'ok';

/** A small figure under a tile's headline: a word or two of Chinese (English on hover) and the figure. */
export interface AlertChip {
  label: Bilingual;
  value: string;
}

/** Where a figure stands against its limit, drawn as a bar with the limit (and the target) marked. */
export interface AlertGauge {
  value: number;
  limit: number;
  target?: number;
}

export interface AlertItem {
  /** Unique within the list. */
  key: string;
  tone: AlertTone;
  /** A short code in front, e.g. R1, R2. */
  code?: string;
  /** What the tile is about: a name, shown in both languages. */
  title: Bilingual;
  /** The headline figure. */
  value?: string;
  gauge?: AlertGauge;
  chips?: readonly AlertChip[];
  href?: string;
  /** The tile's id, for a link to it (e.g. proposal-12). */
  anchor?: string;
}

/** The status icon of each tone, as components/alert-tiles.tsx draws it (and the native tile). */
export const ALERT_ICON: Record<AlertTone, string> = { alert: '✕', watch: '!', info: 'i', ok: '✓' };

export type FactTone = 'ok' | 'watch' | 'alert' | 'none';

/** The status icon of a fact's tone (components/facts.tsx), empty for none. */
export const FACT_ICON = { ok: '✓', watch: '!', alert: '✕', none: '' } as const;

// What the native screen models and the web layout both draw from an AlertItem (docs/prd/12-native-app.md, "Part 1"); mirrored in Swift by LongViewCore.

/** A link of the site: its Chinese name and the path it opens. */
export interface LinkModel {
  label: string;
  a11y: string;
  href: string;
}

export const link = (label: Bilingual, href: string): LinkModel => ({ label: zh(label), a11y: bi(label, true), href });

export interface AlertChipModel {
  label: string;
  a11y: string;
  value: string;
}

/** One tile of components/alert-tiles.tsx, as it receives an AlertItem. */
export interface AlertTileModel {
  key: string;
  tone: AlertTone;
  /** The status icon the tile draws (✕ ! i ✓). */
  icon: string;
  code: string | null;
  title: string;
  a11y: string;
  value: string | null;
  gauge: AlertGauge | null;
  chips: AlertChipModel[];
  link: LinkModel | null;
}

export function alertTile(item: AlertItem): AlertTileModel {
  return {
    key: item.key,
    tone: item.tone,
    icon: ALERT_ICON[item.tone],
    code: item.code ?? null,
    title: zh(item.title),
    // The page's link name is the whole tile's text (its code, title, figure and chips), as VoiceOver reads it.
    a11y: [item.code, bi(item.title, true), item.value, ...(item.chips ?? []).map((chip) => `${zh(chip.label)} ${chip.value}`)].filter(Boolean).join(' '),
    value: item.value ?? null,
    gauge: item.gauge ?? null,
    chips: (item.chips ?? []).map((chip) => ({ label: zh(chip.label), a11y: bi(chip.label, true), value: chip.value })),
    link: item.href ? link(item.title, item.href) : null,
  };
}
