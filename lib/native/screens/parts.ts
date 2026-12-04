/**
 * The pieces every screen model is made of (docs/prd/12-native-app.md, "Part 1"): a link, a section
 * that could not be read, an ⓘ text, an alert tile and a fact, each with its words in Chinese and its
 * accessible name apart. Mirrored in Swift by LongViewCore; the dashboard's and the data toast's tiles
 * (components/alert-tiles.tsx, components/facts.tsx) are drawn from these.
 */
import type { AlertGauge, AlertItem, AlertTone } from '@/lib/alerts';
import type { FactTone } from '@/components/facts';
import { bi, zh, type Bilingual } from '@/lib/i18n';

/** A link of the site: its Chinese name and the path it opens. */
export interface LinkModel {
  label: string;
  a11y: string;
  href: string;
}

/** A section of a screen that could not be read, which the page shows as a one-line status. */
export interface Unavailable {
  unavailable: { text: string; a11y: string };
}

export type Section<T> = T | Unavailable;

/** An ⓘ's text, which the screen shows in a sheet. */
export interface InfoModel {
  text: string;
  a11y: string;
}

export interface AlertChipModel {
  label: string;
  a11y: string;
  value: string;
}

/** One tile of components/alert-tiles.tsx, as it receives an AlertItem. */
export interface AlertTileModel {
  key: string;
  tone: AlertTone;
  code: string | null;
  title: string;
  a11y: string;
  value: string | null;
  gauge: AlertGauge | null;
  chips: AlertChipModel[];
  link: LinkModel | null;
}

export interface AlertTilesModel {
  tone: AlertTone;
  items: AlertTileModel[];
}

/** One fact of components/facts.tsx. */
export interface FactModel {
  label: string;
  value: string;
  note: string | null;
  tone: FactTone;
  /** Label, figure and note in one sentence for VoiceOver. */
  a11y: string;
}

export const say = (text: Bilingual, label = false) => ({ text: zh(text), a11y: bi(text, label) });

export const link = (label: Bilingual, href: string): LinkModel => ({ label: zh(label), a11y: bi(label, true), href });

export const unavailable = (text: Bilingual): Unavailable => ({ unavailable: say(text) });

export const info = (text: Bilingual): InfoModel => say(text);

export function alertTile(item: AlertItem): AlertTileModel {
  return {
    key: item.key,
    tone: item.tone,
    code: item.code ?? null,
    title: zh(item.title),
    a11y: bi(item.title, true),
    value: item.value ?? null,
    gauge: item.gauge ?? null,
    chips: (item.chips ?? []).map((chip) => ({ label: zh(chip.label), a11y: chip.label.en, value: chip.value })),
    link: item.href ? link(item.title, item.href) : null,
  };
}

/** The tiles of one group; `tone` is the group's, which the tile list takes from its first item when the page gives none. */
export function alertTiles(items: readonly AlertItem[], tone: AlertTone | undefined = items[0]?.tone): AlertTilesModel {
  return { tone: tone ?? 'info', items: items.map(alertTile) };
}

export function fact(entry: { label: Bilingual; value: string; note?: Bilingual; tone?: FactTone }): FactModel {
  return {
    label: zh(entry.label),
    value: entry.value,
    note: entry.note ? zh(entry.note) : null,
    tone: entry.tone ?? 'none',
    a11y: `${bi(entry.label, true)} ${entry.value}${entry.note ? ` ${bi(entry.note)}` : ''}`,
  };
}

/** One cell of a table, with the styling the page's cell has: `end` is its `num` class, `strong` a <strong> or <th>, `small` its `small` class. */
export interface TableCell {
  text: string;
  /** A muted small note after the text on the same line (the returns table's 超過風險值). */
  note: string | null;
  align: 'start' | 'end';
  strong: boolean;
  small: boolean;
  nowrap: boolean;
}

export interface TableColumn {
  label: string;
  a11y: string;
  align: 'start' | 'end';
}

export interface TableRow {
  key: string;
  cells: TableCell[];
}

/**
 * A table of the page. `cards`: more than three columns, which a phone shows as a card per row (globals.css
 * "Row cards"): the first cell is the card's title, every other cell sits under its column's `label`; the
 * head is then hidden. `foot` rows are the page's <tfoot>, drawn after the rows the same way.
 */
export interface TableModel {
  columns: TableColumn[];
  rows: TableRow[];
  foot: TableRow[];
  cards: boolean;
}

export const cell = (text: string, style: Partial<Omit<TableCell, 'text'>> = {}): TableCell => ({ text, note: null, align: 'start', strong: false, small: false, nowrap: false, ...style });

/** A column named by a bilingual label (or unnamed, as the correlations' corner), `end` for the page's `num` columns. */
export type ColumnSpec = { label: Bilingual | null; end?: boolean };

export function table(columns: readonly ColumnSpec[], rows: readonly TableRow[], foot: readonly TableRow[] = []): TableModel {
  return {
    columns: columns.map((column) => ({ label: column.label ? zh(column.label) : '', a11y: column.label ? bi(column.label, true) : '', align: column.end ? ('end' as const) : ('start' as const) })),
    rows: [...rows],
    foot: [...foot],
    cards: columns.length > 3,
  };
}
