import Link from 'next/link';

import { weeksBeyond, type RiskReport, type VarPoint } from '@/lib/models/risk';
import { binRange, distribution, isBeyond, RETURNS_TABLE, riskFormula, riskInputs, riskMethod, weekLabel, weeklyTable } from '@/lib/risk-text';

import { Bi } from './bi';
import { Facts } from './facts';
import { Info, MethodDetails } from './info';
import { ReturnHistogram } from './risk-charts';

/**
 * Everything behind the VaR figure, folded under it on the dashboard (it was the Value at Risk
 * page): where the VaR sits among past weeks, what it is made of, the formula with today's numbers,
 * the 52-week line as a table and how it is all worked out.
 */
export function RiskDetails({ report, line }: { report: RiskReport | undefined; line: readonly VarPoint[] }) {
  const ready = report && report.weekVar !== null && report.sigma !== null && report.measured.exposures.length > 0;
  const beyond = ready ? weeksBeyond(report.mixReturns, report.z * (report.sigma ?? 0)) : null;
  return (
    <details className="risk-details" id="risk-details">
      <summary>
        <Bi en="Distribution and make-up" zh="分布圖與組成" />
        {ready && beyond !== null && (
          <span className="muted">
            {' · '}
            <Bi en={`${beyond} of ${report.mixReturns.length} weeks beyond the VaR`} zh={`${report.mixReturns.length} 週中 ${beyond} 週超過風險值`} />
          </span>
        )}
      </summary>
      <div className="form">
        {ready && report && (
          <>
            <Distribution report={report} />
            <Inputs report={report} />
            <Formula report={report} />
            {line.length > 1 && <WeeklyTable line={line} />}
          </>
        )}
        <Method report={report} />
      </div>
    </details>
  );
}

function Distribution({ report }: { report: RiskReport }) {
  const { cutoff, title, facts, info, bins, chartLabel } = distribution(report);
  return (
    <div className="form risk-part">
      <h3>
        <Bi {...title} />
      </h3>
      <Facts facts={facts} />
      <Info>
        <Bi {...info} />
      </Info>
      <ReturnHistogram bins={bins} cutoff={cutoff} cutoffLabel={weekLabel(report)} label={chartLabel} />
      <details>
        <summary>
          <Bi {...RETURNS_TABLE.summary} />
        </summary>
        <div className="table-wrap">
          <table className="compact">
            <thead>
              <tr>
                <th>
                  <Bi {...RETURNS_TABLE.columns[0]!} />
                </th>
                <th className="num">
                  <Bi {...RETURNS_TABLE.columns[1]!} />
                </th>
              </tr>
            </thead>
            <tbody>
              {bins.map((bin) => (
                <tr key={bin.from}>
                  <td className="nowrap">
                    {binRange(bin)}
                    {isBeyond(bin, cutoff) && (
                      <span className="muted small">
                        {' '}
                        <Bi {...RETURNS_TABLE.beyond} />
                      </span>
                    )}
                  </td>
                  <td className="num">{bin.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function Inputs({ report }: { report: RiskReport }) {
  const inputs = riskInputs(report);
  const { columns, cash, total } = inputs;
  return (
    <div className="form risk-part">
      <h3>
        <Bi {...inputs.title} />
      </h3>
      <Info>
        <Bi {...inputs.info} />
      </Info>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>
                <Bi {...columns[0]!} />
              </th>
              <th>
                <Bi {...columns[1]!} />
              </th>
              <th className="num">
                <Bi {...columns[2]!} />
              </th>
              <th className="num">
                <Bi {...columns[3]!} />
              </th>
              <th className="num">
                <Bi {...columns[4]!} />
              </th>
            </tr>
          </thead>
          <tbody>
            {inputs.rows.map((row) => (
              <tr key={row.proxy}>
                <td>
                  <strong>{row.proxy}</strong>
                </td>
                <td className="small">{row.names}</td>
                <td className="num">{row.weight}</td>
                <td className="num">{row.sigma}</td>
                <td className="num">{row.share}</td>
              </tr>
            ))}
            {cash && (
              <tr>
                <td>
                  <Bi {...cash.label} />
                </td>
                <td className="small">{cash.names}</td>
                <td className="num">{cash.weight}</td>
                <td className="num">{cash.sigma}</td>
                <td className="num">{cash.share}</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td>
                <strong>
                  <Bi {...total.label} />
                </strong>
              </td>
              <td className="small">{total.value}</td>
              <td className="num">{total.weight}</td>
              <td className="num">
                <strong>{total.sigma}</strong>
              </td>
              <td className="num">{total.share}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {inputs.standIns && (
        <p className="muted small">
          <Bi {...inputs.standIns} />
        </p>
      )}
      <details>
        <summary>
          <Bi {...inputs.correlations.summary} />
        </summary>
        <div className="table-wrap">
          <table className="compact">
            <thead>
              <tr>
                <th />
                {inputs.correlations.proxies.map((proxy) => (
                  <th key={proxy} className="num">
                    {proxy}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {inputs.correlations.proxies.map((proxy, i) => (
                <tr key={proxy}>
                  <th>{proxy}</th>
                  {inputs.correlations.rows[i]?.map((value, j) => (
                    <td key={j} className="num">
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function Formula({ report }: { report: RiskReport }) {
  const { label, lines } = riskFormula(report);
  return (
    <div className="form risk-part" id="formula">
      <Info label={label}>
        <ul className="formula">
          {lines.map((line) => (
            <li key={line.en}>
              <Bi {...line} />
            </li>
          ))}
        </ul>
      </Info>
    </div>
  );
}

function WeeklyTable({ line }: { line: readonly VarPoint[] }) {
  const table = weeklyTable(line);
  return (
    <div className="risk-part">
      <details>
        <summary>
          <Bi {...table.summary} />
        </summary>
        <div className="table-wrap">
          <table className="compact">
            <thead>
              <tr>
                <th>
                  <Bi {...table.columns[0]!} />
                </th>
                <th className="num">
                  <Bi {...table.columns[1]!} />
                </th>
                <th className="num">
                  <Bi {...table.columns[2]!} />
                </th>
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr key={row.date}>
                  <td className="nowrap">{row.date}</td>
                  <td className="num">{row.value}</td>
                  <td className="num">{row.share}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function Method({ report }: { report: RiskReport | undefined }) {
  const { notes, link } = riskMethod(report);
  return (
    <div className="risk-part">
      <MethodDetails notes={notes} />
      <p className="muted small">
        <Link href={link.href}>
          <Bi {...link.label} />
        </Link>
      </p>
    </div>
  );
}
