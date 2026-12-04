import { dataProblemText } from '@/lib/dashboard-text';

import { Bi } from './bi';

/** Shown instead of a page when a database read fails, with the most likely fix. */
export function DataProblem({ table, detail }: { table: string; detail: string }) {
  const { text, hint } = dataProblemText(table, detail);
  return (
    <section className="card">
      <p className="banner danger" role="alert">
        <Bi {...text} />
      </p>
      <p className="muted">
        <Bi {...hint} />
      </p>
    </section>
  );
}
