import Link from 'next/link';
import { Suspense, type CSSProperties } from 'react';

import { AlertTiles, ICON } from '@/components/alert-tiles';
import { AllocationDonut } from '@/components/allocation-charts';
import { Bi, Zh } from '@/components/bi';
import { DataProblem } from '@/components/data-problem';
import { NativePosterLine } from '@/components/native-poster-line';
import { PosterMotion, type PosterMilestone } from '@/components/poster-motion';
import { Facts } from '@/components/facts';
import { AgainstPlanChart } from '@/components/plan-charts';
import { ProposalHashForward } from '@/components/proposal-hash-forward';
import { RefreshData } from '@/components/refresh-data';
import { RiskCard } from '@/components/risk-card';
import { RiskDetails } from '@/components/risk-details';
import { requireSession } from '@/lib/auth';
import { loadLastAttribution } from '@/lib/data/attribution';
import { DataError } from '@/lib/data/core';
import { loadLastRun } from '@/lib/data/planning';
import type { RedFlagData } from '@/lib/data/red-flags';
import type { WorkbenchData } from '@/lib/data/valuation';
import type { WindfallPlanRecord } from '@/lib/data/windfall';
import { attributionLine, longDate, monteCarloLine, PLAN_CHART_LABEL, planFacts, planStatus, posterChartLabel, posterValue, ruleHead, unavailableText, watchLine, weekMove, windfallFacts, windfallSplit } from '@/lib/dashboard-text';
import { taipeiToday } from '@/lib/dates';
import { percent } from '@/lib/format';
import { LABELS, type Bilingual } from '@/lib/i18n';
import { linePath, type Gain, type ValueLine } from '@/lib/models/value-line';
import type { Glow } from '@/lib/models/glow';
import type { Portfolio } from '@/lib/models/portfolio';
import { loadDashboardView, type DashboardView, type RiskView } from '@/lib/views/dashboard';
import { LIGHT_ICON, lightText } from '@/lib/red-flag-text';

import { Banners } from './banner';

/**
 * The weekly dashboard, the home screen (PRD Section 5): the poster with the portfolio's value and
 * the line of its rise and fall at the top, then the Value at Risk (its distribution and make-up
 * folded under it), the watchlist, the coming week, the allocation, the windfall and the plan, and
 * the rule warnings last, or second while one stands. Each part reads its own data, so one that
 * fails to load leaves the others in place.
 */
export default async function Dashboard() {
  const { supabase } = await requireSession();
  const view = await loadDashboardView(supabase, taipeiToday());
  if (view instanceof DataError) return <DataProblem table={view.table} detail={view.detail} />;
  const { at, today, portfolio, totalTwd, line, glow, milestone, risk, workbench, flags, windfall, plan, simulation, attribution } = view;

  return (
    <>
      <Hero at={at} today={today} totalTwd={totalTwd} line={line} glow={glow} milestone={milestone} />
      <Suspense fallback={null}>
        <Banners slot="page" />
      </Suspense>
      <RuleBoard items={view.rules.items} tone={view.rules.tone} />
      <div className="dash-row">
        <div className="dash-main">
          {risk instanceof DataError ? <Unavailable what={{ en: 'Value at Risk', zh: '風險值' }} error={risk} /> : <Risk risk={risk} />}
        </div>
        <div className="dash-side">
          {workbench instanceof DataError ? <Unavailable what={{ en: 'the watchlist', zh: '觀察清單' }} error={workbench} /> : <Watchlist data={workbench} flags={flags instanceof DataError ? undefined : flags} />}
          <ComingWeek events={view.coming.events} dcaDaySet={view.coming.dcaDaySet} />
        </div>
      </div>
      <div className="dash-row">
        <div className="dash-main">
          <Donut split={view.split} />
        </div>
        <div className="dash-side">
          <Windfall portfolio={portfolio} plan={windfall} today={today} />
          {plan instanceof DataError ? <Unavailable what={{ en: 'the plan', zh: '計畫' }} error={plan} /> : <AgainstPlan saved={view.planRows.saved} rows={view.planRows.rows} />}
        </div>
      </div>
      {!(simulation instanceof DataError) && simulation && <MonteCarloUpdate run={simulation} today={today} />}
      {!(attribution instanceof DataError) && attribution && <AttributionUpdate last={attribution} today={today} />}
      {/* The rule warnings themselves have their own page since 2026-11-19 (Hugo): the rules row above is the dashboard's. */}
      <ProposalHashForward />
    </>
  );
}

/** The line's drawing box; it stretches to the poster's width, the stroke keeping its weight. */
const LINE = { width: 390, height: 132, pad: 16 };

/** The total as the poster shows it: a small currency sign, the whole dollars, the cents faded. */
function PosterValue({ twdValue, ring }: { twdValue: number; ring: boolean }) {
  const { currency, whole, decimals } = posterValue(twdValue);
  return (
    <strong className="hero-value">
      <span className="hero-currency">{currency}</span>
      {whole}
      <span className="hero-decimals">{decimals}</span>
      {/* A new NT$100,000 step: the ring that plays once around the value (components/poster-motion.tsx). */}
      {ring && <span className="hero-ring" aria-hidden="true" />}
    </strong>
  );
}

/** The 7-day move as one capsule in the colour of its direction: ▲ or ▼ with the return and the TWD, or 持平. */
function WeekCapsule({ gain, tone }: { gain: Gain; tone: Glow['tone'] }) {
  const { mark, change, text } = weekMove(gain, tone);
  return (
    <span className="hero-move" data-tone={tone}>
      {mark}
      {change !== null && <span>{change}</span>}
      <span>{text}</span>
    </span>
  );
}

/**
 * The poster at the top (Ink design 2026-11-18, docs/design-handoff/02-components.md): the date
 * and the refresh button, the portfolio's value (both pools), the 7-day move as one capsule, and the line of the
 * portfolio's rise and fall edge to edge along the foot, ending in today's dot. One glow from the top-right corner in
 * the colour of the 7-day move, its strength the size of the move. No closes' date, legend, ⓘ or expand button on it
 *. The pools and the gain since the start live on Holdings.
 */
function Hero({
  at,
  today,
  totalTwd,
  line,
  glow,
  milestone,
}: {
  /** The instant the server rendered the page (ISO), for the shell's bridge. */
  at: string;
  today: string;
  totalTwd: number;
  /** Null before config glow or app_state exist. */
  milestone: PosterMilestone | null;
  /** Null until two closes hold a value, or when the history could not be read. */
  line: ValueLine | null;
  /** Null before config glow exists. */
  glow: Glow | null;
}) {
  const drawn = line ? linePath(line.points.map((point) => point.change), LINE.width, LINE.height, LINE.pad) : null;
  const tone = glow?.tone ?? 'flat';
  return (
    <section className="hero" id="this-week" data-at={at} data-tone={tone} style={{ '--glow-k': glow?.k ?? 0 } as CSSProperties}>
      <div className="hero-glow" aria-hidden="true" />
      <svg className="hero-grain" aria-hidden="true" focusable="false">
        <filter id="hero-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#hero-grain)" />
      </svg>
      <div className="hero-body">
        <div className="hero-head">
          <span className="hero-date">
            <span>{longDate(today)}</span>
          </span>
          <span className="hero-tools">
            {/* Lent to the shell's bar as glass buttons (G02): 帳號 on the left, opened in a sheet, as 搜尋 is (G05). */}
            <Link href="/account" prefetch className="icon-button" aria-label="帳號 Account" data-shell-action="account" data-shell-symbol="person.crop.circle" data-shell-sheet="/account?sheet=account" data-shell-placement="leading">
              <svg width="20" height="20" viewBox="0 0 22 22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <circle cx="11" cy="8" r="3.6" />
                <path d="M4.5 18.5c1.3-3 3.8-4.5 6.5-4.5s5.2 1.5 6.5 4.5" />
              </svg>
            </Link>
            <Link href="/search" prefetch className="icon-button" aria-label="搜尋 Search" data-shell-action="search" data-shell-symbol="magnifyingglass" data-shell-sheet="/search?sheet=search">
              <svg width="20" height="20" viewBox="0 0 22 22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
                <circle cx="9.5" cy="9.5" r="6.5" />
                <path d="M14.5 14.5l5 5" />
              </svg>
            </Link>
            <Link href="/notifications" prefetch className="icon-button" aria-label="推播 Notifications" data-shell-action="notifications" data-shell-symbol="bell">
              <svg width="20" height="20" viewBox="0 0 22 22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 15V10a5 5 0 0110 0v5l1.5 2h-13z" />
                <path d="M9 19.5a2 2 0 004 0" />
              </svg>
            </Link>
            <RefreshData quiet shellAction />
          </span>
        </div>
        <h1>
          <Zh en="Portfolio value" zh="總市值" />
        </h1>
        <PosterValue twdValue={totalTwd} ring={milestone?.celebrate === true} />
        <PosterMotion dataDate={line?.points[line.points.length - 1]?.date ?? today} milestone={milestone} />
        {line?.week && <WeekCapsule gain={line.week} tone={tone} />}
      </div>
      {drawn && line && (
        <div className="hero-chart" data-native-chart="poster">
          <svg
            viewBox={`0 0 ${LINE.width} ${LINE.height}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={posterChartLabel(line)}
          >
            <line className="hero-zero" x1="0" x2={LINE.width} y1={drawn.zero.toFixed(1)} y2={drawn.zero.toFixed(1)} />
            <path className="hero-line" d={drawn.path} />
          </svg>
          {/* Today: a dot in the colour of the 7-day move; a box of its own, so the stretched line does not squash it. */}
          <span className="hero-dot" aria-hidden="true" style={{ '--x': `${((drawn.end.x / LINE.width) * 100).toFixed(2)}%`, top: `${((drawn.end.y / LINE.height) * 100).toFixed(2)}%` } as CSSProperties} />
          <NativePosterLine changes={line.points.map((point) => point.change)} />
        </div>
      )}
    </section>
  );
}

/** 6. The watchlist: each watched stock's distance to its buy and trim zones (F12), and its red-flag light (N3). */
/** F5's monthly re-run, in the week it updates only (PRD Section 5): the median at the last mark and the chance of the goal. */
/**
 * The rules at a glance under the poster (Liquid Glass proposal C05, Hugo 2026-11-15): R1, R2 and
 * F8's drift as a line's service board, always there with their standing (lib/rule-text.ts).
 */
function RuleBoard({ items, tone }: DashboardView['rules']) {
  if (items.length === 0) return null;
  // Closed by default: the worst state's badge, how many need him, and which rules; a tap opens the tiles.
  const { count, which } = ruleHead({ items, tone });
  return (
    <section className="card form rule-board" id="rule-board">
      <details className="rule-fold">
        <summary>
          <span className={`alert-icon ${tone}`} aria-hidden="true">
            {ICON[tone]}
          </span>
          <span className="rule-fold-text">
            <span className="rule-fold-head">
              <h2>
                <Bi en="Rules" zh="規則" />
              </h2>
              <span className={`rule-fold-count ${tone}`}>{count}</span>
            </span>
            {which && <span className="rule-fold-which">{which}</span>}
          </span>
        </summary>
        <AlertTiles items={items} tone={tone} />
        <Link href="/proposals" prefetch className="rule-fold-more">
          規則警示與建議
        </Link>
      </details>
    </section>
  );
}

function MonteCarloUpdate({ run, today }: { run: NonNullable<Awaited<ReturnType<typeof loadLastRun>>>; today: string }) {
  const line = monteCarloLine(run, today);
  if (!line) return null;
  return (
    <section className="card form" id="dashboard-monte-carlo">
      <h2>
        <Bi {...line.title} />
      </h2>
      <p>
        <Bi {...line.text} />{' '}
        <Link href="/monte-carlo">
          <Bi {...line.link} />
        </Link>
      </p>
    </section>
  );
}

/** N2's monthly run, in the week it updates only (PRD Section 5): the month's effects, level 1. */
function AttributionUpdate({ last, today }: { last: NonNullable<Awaited<ReturnType<typeof loadLastAttribution>>>; today: string }) {
  const line = attributionLine(last, today);
  if (!line) return null;
  return (
    <section className="card form" id="dashboard-attribution">
      <h2>
        <Bi {...line.title} />
      </h2>
      <p>
        <Bi {...line.text} />{' '}
        <Link href="/attribution">
          <Bi {...line.link} />
        </Link>
      </p>
    </section>
  );
}

function Watchlist({ data, flags }: { data: WorkbenchData; flags: RedFlagData | undefined }) {
  const watched = data.stocks.filter((stock) => stock.watch?.active);
  const lightOf = new Map((flags?.companies ?? []).map((company) => [company.security.ticker, company.assessment]));
  const light = (ticker: string) => {
    const assessment = lightOf.get(ticker);
    if (!assessment) return null;
    const icon = LIGHT_ICON[assessment.light ?? 'none'];
    return (
      <Link href={`/red-flags?t=${encodeURIComponent(ticker)}`}>
        <span className={`status-icon ${icon.className}`} aria-hidden="true">
          {icon.icon}
        </span>
        <Bi en={`${lightText(assessment.light).en}, ${Math.round(assessment.coverage)}% covered`} zh={`${lightText(assessment.light).zh}，覆蓋 ${Math.round(assessment.coverage)}%`} />
      </Link>
    );
  };
  return (
    <section className="card form" id="dashboard-watchlist">
      <div className="row spread">
        <h2>
          <Bi en="Watchlist" zh="觀察清單" />
        </h2>
        <Link href="/holdings#valuation">
          <Bi en="Valuation" zh="估值" />
        </Link>
      </div>
      {watched.length === 0 ? (
        <p className="muted">
          <Bi en="No stock watched: add one under Holdings → Valuation." zh="尚無觀察中的個股：請在「持倉 → 估值」加入。" />
        </p>
      ) : (
        <ul className="summary-lines">
          {watched.map((bench) => {
            const ticker = bench.security.ticker;
            const { linked, text } = watchLine(bench, data.rules);
            return (
              <li key={ticker}>
                {linked && (
                  <>
                    <Link href={`/valuation?t=${encodeURIComponent(ticker)}`}>{ticker}</Link>{' '}
                  </>
                )}
                <Bi {...text} /> {light(ticker)}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Unavailable({ what, error }: { what: Bilingual; error: DataError }) {
  return (
    <p className="banner info" role="status">
      <Bi {...unavailableText(what, error)} />
    </p>
  );
}

/** 3. The VaR card. */
function Risk({ risk: { report, line, recent } }: { risk: RiskView }) {
  return (
    <RiskCard report={report} line={line} recent={recent}>
      <RiskDetails report={report} line={line} />
    </RiskCard>
  );
}

/** 4. The allocation donut, regular pool, with its three lenses and the 80/20 target ring. */
function Donut({ split }: { split: DashboardView['split'] }) {
  return (
    <section className="card form">
      <div className="row spread">
        <h2>
          <Bi en="Allocation, regular pool" zh="資產配置（一般資金池）" />
        </h2>
        <Link href="/allocation">
          <Bi en="Other pools and the table" zh="其他資金池與表格" />
        </Link>
      </div>
      {split.totalTwd <= 0 ? (
        <p className="muted">
          <Bi en="This pool holds nothing priced yet." zh="這個資金池目前沒有已計價的持有。" />
        </p>
      ) : (
        <AllocationDonut slices={split.slices} withTarget label={{ en: 'Donut chart of the regular pool’s allocation; the Allocation page lists every slice.', zh: '一般資金池的資產配置圓餅圖；資產配置頁列出每個區塊。' }} />
      )}
    </section>
  );
}

/** 5. The windfall: what is invested, what still waits as cash, and where the tranche plan stands (F3). */
function Windfall({ portfolio, plan, today }: { portfolio: Portfolio; plan: WindfallPlanRecord | undefined | DataError; today: string }) {
  const split = windfallSplit(portfolio.holdings);
  const { total, deployed } = split;
  return (
    <section className="card form">
      <div className="row spread">
        <h2>
          <Bi en="Windfall progress" zh="大額資金進度" />
        </h2>
        <Link href="/windfall">
          <Bi {...LABELS.windfall} />
        </Link>
      </div>
      {total <= 0 ? (
        <p className="muted">
          <Bi en="None yet." zh="尚無。" />
        </p>
      ) : (
        <>
          <div className="meter" role="img" aria-label={`Deployed ${percent(deployed / total)} 已投入 ${percent(deployed / total)}`}>
            <span style={{ width: `${Math.max(0, Math.min(100, (deployed / total) * 100))}%` }} />
          </div>
          <Facts facts={windfallFacts(split)} />
        </>
      )}
      {plan instanceof DataError ? <Unavailable what={{ en: 'the windfall plan', zh: '大額資金計畫' }} error={plan} /> : <PlanStatus plan={plan} today={today} />}
    </section>
  );
}

/** The tranche plan in one line: how far along, on schedule or accelerated, and the next date. */
function PlanStatus({ plan, today }: { plan: WindfallPlanRecord | undefined; today: string }) {
  if (!plan) {
    return (
      <p className="muted small">
        <Bi en="No tranche plan yet." zh="尚無分批計畫。" />
      </p>
    );
  }
  return (
    <p className="small">
      <Bi {...planStatus(plan, today)} />
    </p>
  );
}

/** 7. What falls in the coming seven days. */
function ComingWeek({ events, dcaDaySet }: { events: DashboardView['coming']['events']; dcaDaySet: boolean }) {
  return (
    <section className="card form">
      <h2>
        <Bi en="Coming week" zh="下週事件" />
      </h2>
      {events.length === 0 ? (
        <p className="muted">
          <Bi en="Nothing scheduled in the next seven days." zh="未來七天沒有排定的事件。" />
        </p>
      ) : (
        <ul className="compact-list coming-week">
          {events.map((event) => (
            <li key={`${event.date}${event.what.en}`}>
              <span className="nowrap">
                {event.date}
                {event.time ? ` ${event.time}` : ''}
              </span>{' '}
              <Bi {...event.what} />
            </li>
          ))}
        </ul>
      )}
      {!dcaDaySet && (
        <p className="muted small">
          <Bi en="DCA day not set." zh="未設定扣款日。" />{' '}
          <Link href="/rules#settings">
            <Bi {...LABELS.rules} />
          </Link>
        </p>
      )}
    </section>
  );
}

/** 8. Actual vs projected (F2), against the plan saved on the calculator. */
function AgainstPlan({ saved, rows }: DashboardView['planRows']) {
  const latest = rows[rows.length - 1];
  return (
    <section className="card form">
      <div className="row spread">
        <h2>
          <Bi en="Actual vs plan" zh="實際與計畫對照" />
        </h2>
        <Link href="/plan#actual-vs-plan">
          <Bi {...LABELS.calculator} />
        </Link>
      </div>
      {!saved ? (
        <p className="muted">
          <Bi en="No plan saved yet." zh="尚未儲存計畫。" />
        </p>
      ) : !latest || latest.index === 0 ? (
        <p className="muted">
          <Bi en="Starts after the plan's first month." zh="計畫第一個月結束後開始。" />
        </p>
      ) : (
        <>
          <Facts facts={planFacts(latest)} />
          <AgainstPlanChart rows={rows} label={PLAN_CHART_LABEL} />
        </>
      )}
    </section>
  );
}
