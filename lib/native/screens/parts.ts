/**
 * The pieces every screen model is made of (docs/prd/12-native-app.md, "Part 1"): a link, a section
 * that could not be read, an ⓘ text, an alert tile and a fact, each with its words in Chinese and its
 * accessible name apart. Mirrored in Swift by LongViewCore; the dashboard's and the data toast's tiles
 * (components/alert-tiles.tsx, components/facts.tsx) are drawn from these.
 */
import { ALERT_ICON, FACT_ICON, type AlertGauge, type AlertItem, type AlertTone } from '@/lib/alerts';
import type { FactTone } from '@/components/facts';
import { bi, HOW_LABEL, INFO_MARK, zh, type Bilingual } from '@/lib/i18n';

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
  /** The status icon beside the label (✓ ! ✕), empty for none. */
  icon: string;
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
    icon: ALERT_ICON[item.tone],
    code: item.code ?? null,
    title: zh(item.title),
    // The page's link name is the whole tile's text (its code, title, figure and chips), as VoiceOver reads it.
    a11y: [item.code, bi(item.title, true), item.value, ...(item.chips ?? []).map((chip) => `${zh(chip.label)} ${chip.value}`)].filter(Boolean).join(' '),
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
    icon: FACT_ICON[entry.tone ?? 'none'],
    a11y: `${bi(entry.label, true)} ${entry.value}${entry.note ? ` ${bi(entry.note)}` : ''}`,
  };
}

/** A name and its VoiceOver name. */
export interface Named {
  label: string;
  a11y: string;
}

export const named = (text: Bilingual): Named => ({ label: zh(text), a11y: bi(text, true) });

/** A fold: its summary line and what opens. */
export interface Fold<T> {
  summary: string;
  a11y: string;
  content: T;
}

export const fold = <T>(summary: Bilingual, content: T): Fold<T> => ({ summary: zh(summary), a11y: bi(summary), content });

/** An ⓘ fold the page shows with its visible line "ⓘ 說明" (components/info.tsx beside a h3, not a card's h2). */
export const infoFold = (text: Bilingual): Fold<InfoModel> => ({ ...fold(HOW_LABEL, info(text)), summary: `${INFO_MARK} ${zh(HOW_LABEL)}` });

/**
 * One cell of a table, with the styling the page's cell has: `end` is its `num` class (right-aligned), `strong` a
 * <strong>, `header` a <th> (a row's title cell: the page draws it as a column head, 0.8rem 600 muted), `small` its `small` class, `nowrap` its `nowrap` class. In a table shown as cards (TableModel.cards)
 * the page left-aligns and wraps every cell, so `end` and `nowrap` apply to the plain table only.
 */
export interface TableCell {
  text: string;
  /** A muted small note after the text on the same line (the returns table's 超過風險值). */
  note: string | null;
  end: boolean;
  strong: boolean;
  header: boolean;
  small: boolean;
  nowrap: boolean;
}

export interface TableColumn extends Named {
  end: boolean;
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

export const cell = (text: string, style: Partial<Omit<TableCell, 'text'>> = {}): TableCell => ({ text, note: null, end: false, strong: false, header: false, small: false, nowrap: false, ...style });

/** A column named by a bilingual label (or unnamed, as the correlations' corner), `end` for the page's `num` columns. */
export type ColumnSpec = { label: Bilingual | null; end?: boolean };

export const columns = (specs: readonly ColumnSpec[]): TableColumn[] => specs.map((column) => ({ label: column.label ? zh(column.label) : '', a11y: column.label ? bi(column.label, true) : '', end: column.end === true }));

export function table(specs: readonly ColumnSpec[], rows: readonly TableRow[], foot: readonly TableRow[] = []): TableModel {
  return { columns: columns(specs), rows: [...rows], foot: [...foot], cards: specs.length > 3 };
}
