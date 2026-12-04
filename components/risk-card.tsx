import type { ReactNode } from 'react';

import type { RiskReport, VarPoint } from '@/lib/models/risk';
import { blocker, RISK_CONFIG_MISSING, RISK_TITLE, riskHorizons, riskInfo } from '@/lib/risk-text';

import { Bi } from './bi';
import { Info } from './info';
import { VarFigure } from './risk-charts';

/**
 * The N4 card: today's VaR of the whole portfolio with its toggle and line (4 weeks daily, or 52 weeks), or why there
 * is none yet; `children` (the folded distribution and make-up) go at its foot.
 */
export function RiskCard({ report, line, recent, children }: { report: RiskReport | undefined; line: readonly VarPoint[]; recent: readonly VarPoint[]; children?: ReactNode }) {
  const why = report ? blocker(report) : undefined;
  return (
    <section className="card form" id="value-at-risk">
      <h2>
        <Bi {...RISK_TITLE} />
      </h2>
      {!report ? (
        <p className="banner warn">
          <Bi {...RISK_CONFIG_MISSING} />
        </p>
      ) : why ? (
        <p className="banner info">
          <Bi {...why} />
        </p>
      ) : (
        <VarFigure horizons={riskHorizons(report.settings)} weekVar={report.weekVar ?? 0} valueTwd={report.measured.valueTwd} line={line} recent={recent} />
      )}
      {report && report.measured.valueTwd > 0 && <RiskInfo report={report} />}
      {children}
    </section>
  );
}

function RiskInfo({ report }: { report: RiskReport }) {
  const { window, unpriced } = riskInfo(report);
  return (
    <Info>
      <Bi {...window} />
      {unpriced && (
        <>
          {' '}
          <Bi {...unpriced} />
        </>
      )}
    </Info>
  );
}
