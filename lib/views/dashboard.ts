import type { SupabaseClient } from '@supabase/supabase-js';

import type { PosterMilestone } from '@/components/poster-motion';
import { loadAllocationData, type AllocationData } from '@/lib/data/allocation';
import { loadLastAttribution } from '@/lib/data/attribution';
import { DataError, orDataError } from '@/lib/data/core';
import { loadLastRun, loadPlanData, type PlanData } from '@/lib/data/planning';
import { loadMilestoneStep } from '@/lib/data/poster';
import { loadRedFlagData, type RedFlagData } from '@/lib/data/red-flags';
import { loadRiskData } from '@/lib/data/risk';
import { loadProposals, loadRules } from '@/lib/data/rules';
import { loadWorkbench, type WorkbenchData } from '@/lib/data/valuation';
import { loadMarketEvents } from '@/lib/data/volatility';
import { loadWindfallPlan, type WindfallPlanRecord } from '@/lib/data/windfall';
import { addDays } from '@/lib/dates';
import { allocation, classDrifts, sleeveTargets } from '@/lib/models/allocation';
import { glowOf, milestoneOf, readGlowSettings, type Glow } from '@/lib/models/glow';
import { comingWeek, readWeeklyReview } from '@/lib/models/notify';
import { buildSeries, type DayPoint } from '@/lib/models/performance';
import { buildPortfolio, type Portfolio } from '@/lib/models/portfolio';
import { againstPlan, monthEnds, savedPlan } from '@/lib/models/projection';
import { recentLine, riskReport, sparkline } from '@/lib/models/risk';
import { valueLine, type ValueLine } from '@/lib/models/value-line';
import { nextFiling } from '@/lib/models/workbench';
import { ruleBoard } from '@/lib/rule-text';

/** The risk card's three values: the report, its sparkline and the recent line. */
export type RiskView = { report: ReturnType<typeof riskReport>; line: ReturnType<typeof sparkline>; recent: ReturnType<typeof recentLine> };

/** Everything the dashboard shows, read and derived once; each section keeps its own DataError. */
export type DashboardView = {
  /** The instant the view was built (ISO), for the shell's bridge. */
  at: string;
  today: string;
  data: AllocationData;
  portfolio: Portfolio;
  totalTwd: number;
  /** The whole portfolio day by day (F18); null when the plan data could not be read. */
  days: readonly DayPoint[] | null;
  /** Null until two closes hold a value, or when the history could not be read. */
  line: ValueLine | null;
  /** Null before config glow exists. */
  glow: Glow | null;
  milestone: PosterMilestone | null;
  rules: { items: ReturnType<typeof ruleBoard>; tone: 'alert' | 'watch' | 'ok' };
  risk: RiskView | DataError;
  workbench: WorkbenchData | DataError;
  flags: RedFlagData | DataError;
  coming: { events: ReturnType<typeof comingWeek>; dcaDaySet: boolean };
  split: ReturnType<typeof allocation>;
  windfall: WindfallPlanRecord | undefined | DataError;
  plan: PlanData | DataError;
  planRows: { saved: boolean; rows: ReturnType<typeof againstPlan> };
  simulation: Awaited<ReturnType<typeof loadLastRun>> | DataError;
  attribution: Awaited<ReturnType<typeof loadLastAttribution>> | DataError;
};

/** The dashboard's reads and derivations: the page and its native screen model both read this one. */
export async function loadDashboardView(supabase: SupabaseClient, today: string): Promise<DashboardView | DataError> {
  // Every read starts at once; the red flags reuse the holdings the allocation read.
  const holdings = loadAllocationData(supabase);
  const [data, riskData, proposals, plan, settings, windfall, workbench, flags, simulation, attribution, marketEvents, lastStep] = await Promise.all([
    orDataError(holdings),
    orDataError(loadRiskData(supabase, today)),
    orDataError(Promise.all([loadProposals(supabase, today), loadRules(supabase)])),
    orDataError(loadPlanData(supabase, today)),
    orDataError(
      (async () => {
        const { data: rows, error } = await supabase.from('config').select('key, value').in('key', ['dca', 'weekly_review', 'glow']);
        if (error) throw new DataError('config', error.message);
        return (rows ?? []) as Array<{ key: string; value: unknown }>;
      })(),
    ),
    orDataError(loadWindfallPlan(supabase)),
    orDataError(loadWorkbench(supabase, today)),
    orDataError(holdings.then((rows) => loadRedFlagData(supabase, today, undefined, rows))),
    orDataError(loadLastRun(supabase, 'monte_carlo')),
    orDataError(loadLastAttribution(supabase)),
    orDataError(loadMarketEvents(supabase, today, addDays(today, 6))),
    orDataError(loadMilestoneStep(supabase)),
  ]);
  if (data instanceof DataError) return data;
  const portfolio = buildPortfolio(data);
  const rules = proposals instanceof DataError ? [] : proposals[1];
  // The whole portfolio day by day (F18): the poster's line, and the regular pool's month ends against the plan.
  const days = plan instanceof DataError ? null : buildSeries(plan.input);

  const windfallTwd = portfolio.holdings.filter((holding) => holding.pool === 'windfall').reduce((total, holding) => total + (holding.valueTwd ?? 0), 0);
  const line = days ? valueLine(days) : null;
  // The poster's glow (Ink design, docs/design-handoff): its colour and strength from the 7-day move, its thresholds from config glow.
  const glowSettings = settings instanceof DataError ? undefined : readGlowSettings(settings.find((row) => row.key === 'glow')?.value);
  const glow = glowSettings ? glowOf(line?.week?.change === null || line?.week?.change === undefined ? null : line.week.change * 100, glowSettings) : null;
  // The milestone ring (04-motion.md): the total passing a new multiple of config glow's step, kept on the server.
  const totalTwd = portfolio.pool.totalTwd + windfallTwd;
  const reached = glowSettings && !(lastStep instanceof DataError) ? milestoneOf(totalTwd, lastStep, glowSettings) : null;
  const milestone: PosterMilestone | null = reached && !(lastStep instanceof DataError) ? { ...reached, record: lastStep === null || reached.celebrate } : null;

  const items = ruleBoard(portfolio.holdings, data.caps, classDrifts(portfolio.classes, data.bands, portfolio.pool.totalTwd));
  const tone = items.some((item) => item.tone === 'alert') ? 'alert' : items.some((item) => item.tone === 'watch') ? 'watch' : 'ok';

  let risk: RiskView | DataError = riskData as DataError;
  if (!(riskData instanceof DataError)) {
    const report = riskReport(portfolio.holdings, riskData.input, today);
    risk = { report, line: sparkline(riskData.saved, today, report), recent: recentLine(riskData.saved, today, report) };
  }

  const settingRows = settings instanceof DataError ? [] : settings;
  const dca = settingRows.find((row) => row.key === 'dca')?.value as Record<string, unknown> | undefined;
  const day = typeof dca?.['day_of_month'] === 'number' ? dca['day_of_month'] : null;
  const annual = rules.find((rule) => rule.condition === 'first_weekend_of_month' && rule.enabled);
  const month = annual ? (annual.threshold as Record<string, unknown> | null)?.['month'] : undefined;
  const events = comingWeek(
    today,
    day,
    readWeeklyReview(settingRows.find((row) => row.key === 'weekly_review')?.value),
    typeof month === 'number' ? month : null,
    windfall instanceof DataError ? [] : (windfall?.tranches ?? []),
    workbench instanceof DataError
      ? []
      : workbench.stocks.flatMap((bench) => {
          const due = nextFiling(bench.security.market, bench.series.quarters);
          return due ? [{ ticker: bench.security.ticker, ...due }] : [];
        }),
    marketEvents instanceof DataError ? [] : (marketEvents ?? []),
  );

  const saved = plan instanceof DataError || !plan.settings ? null : savedPlan(plan.settings);
  const planRows = { saved: saved !== null, rows: saved ? againstPlan(monthEnds(days ?? [], 'regular'), saved.start, saved) : [] };

  return {
    at: new Date().toISOString(),
    today,
    data,
    portfolio,
    totalTwd,
    days,
    line,
    glow,
    milestone,
    rules: { items, tone },
    risk,
    workbench,
    flags,
    coming: { events, dcaDaySet: day !== null },
    split: allocation(portfolio.holdings, 'regular', sleeveTargets(data.assetClasses)),
    windfall,
    plan,
    planRows,
    simulation,
    attribution,
  };
}
