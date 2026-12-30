// CON-6O commit 1 — one daily report opened (AM-542 D 2): what was done (the
// quantity, the crew hours, the labour and the equipment by the rates), the
// people (hours, regular, overtime, double, rate, amount), the equipment
// (hours, rate, amount; rented: the supplier's invoice is the cost, and the
// amount expected by its rate), the note, and the cost by your rates with the
// line that says it is not an entry in the books; the names without a rate;
// the older versions, each with who and when. Every number is the server's
// string, shown as it came (money grouped, never computed).
import { useEffect, useId, useRef, type FC, type ReactNode } from 'react';
import { Card } from '@/components/t2/Card';
import { useReport, type Report, type ReportMachine } from '@/hooks/useDailyReports';
import type { Job } from '@/hooks/useJobs';
import { button2Cls, money } from '@/views/accounting/construction/parts';
import * as R from './reportTexts';
import * as T from './texts';

const qty = (q: string, unit: string) => `${Number(q).toLocaleString('en-CA', { maximumFractionDigits: 3 })} ${unit}`.trim();
const th = 'py-2 pr-3 font-medium';
const thr = `${th} text-right`;
const td = 'whitespace-nowrap py-2 pr-3 text-right tabular-nums';

const Sub: FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <div className="mt-5">
    <h4 className="text-sm font-semibold text-gray-900">{title}</h4>
    {children}
  </div>
);
const Pair: FC<{ term: string; children: ReactNode }> = ({ term, children }) => (
  <>
    <dt className="text-gray-600">{term}</dt>
    <dd className="text-right tabular-nums">{children}</dd>
  </>
);
const amountOf = (m: ReportMachine) => (m.ownership === 'rented' ? null : m.cost_by_rates === null ? R.T_NO_RATE : money(m.cost_by_rates));

export const ReportView: FC<{
  job: Job;
  reportId: string;
  weekday: string;
  handed: Report | null;
  onOpen: (reportId: string) => void;
  onClose: () => void;
  actions?: (report: Report) => ReactNode;
  // false: the caller puts the focus on its own words (a question about this report).
  takeFocus?: boolean;
}> = ({ job, reportId, weekday, handed, onOpen, onClose, actions, takeFocus = true }) => {
  const { value, retry } = useReport(reportId, handed);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const loaded = value.kind === 'report' ? value.report.id : null;
  // The focus goes to the report's heading when it stands on the page.
  useEffect(() => {
    if (loaded && takeFocus) titleRef.current?.focus();
  }, [loaded, takeFocus]);
  const unitOf = (itemId: string | null) => (itemId ? job.items.find((i) => i.id === itemId)?.unit ?? '' : '');

  if (value.kind === 'loading') return <p className="mt-3 text-sm text-gray-500">{R.T_REPORT_LOADING}</p>;
  if (value.kind === 'failed') {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <p role="alert" className="text-sm text-red-700">
          {R.T_REPORT_FAILED}
        </p>
        <button type="button" className={button2Cls} onClick={retry}>
          {T.T_TRY_AGAIN}
        </button>
        <button type="button" className={button2Cls} onClick={onClose}>
          {R.T_CLOSE}
        </button>
      </div>
    );
  }
  const r = value.report;
  const older = r.history.filter((h) => h.id !== r.id);
  // AM-546 5: rented equipment's cost is the supplier's invoice; a missing rate
  // of its own is no gap. A person or owned equipment of the same name stays named.
  const rentedNoRate = new Set(r.machines.filter((m) => m.ownership === 'rented' && m.rate === null).map((m) => m.name));
  const othersNoRate = new Set([...r.people.filter((p) => p.rate === null).map((p) => p.name), ...r.machines.filter((m) => m.ownership !== 'rented' && m.rate === null).map((m) => m.name)]);
  const missingRates = r.rate_missing.filter((n) => !rentedNoRate.has(n) || othersNoRate.has(n));
  const currentId = r.history[0]?.id ?? r.id;
  return (
    <Card padding className="mt-3 border border-gray-200">
      <section aria-labelledby={titleId}>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h4 id={titleId} ref={titleRef} tabIndex={-1} className="text-base font-semibold text-gray-900 focus:outline-none">
            {R.reportTitle(weekday, r.day)}
          </h4>
          <button type="button" className={button2Cls} onClick={onClose}>
            {R.T_CLOSE}
          </button>
        </div>
        <p className="mt-1 text-sm text-gray-700">
          {[r.crew.label, R.byWords(r), r.replaces ? R.T_CORRECTED : null, r.more_than_job ? R.T_MORE_THAN_JOB : null].filter(Boolean).join(' · ')}
        </p>
        {!r.current && (
          <p className="mt-2 text-sm text-gray-800">
            {R.T_NOT_COUNTING}{' '}
            <button type="button" className="font-medium text-[var(--color-primary)] underline underline-offset-2" onClick={() => onOpen(currentId)}>
              {R.T_SHOW_CURRENT}
            </button>
          </p>
        )}

        {r.no_work ? (
          <Sub title={R.T_NO_WORK_DAY}>
            <p className="mt-1 text-sm text-gray-900">{r.no_work_reason ? R.REASON_WORDS[r.no_work_reason] : ''}</p>
            {r.no_work_note && <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-800">{r.no_work_note}</p>}
          </Sub>
        ) : (
          <>
            {r.items.length > 0 && (
              <Sub title={R.T_WHAT_DONE}>
                <div className="mt-2 hidden overflow-x-auto md:block">
                  <table className="w-full text-sm" aria-label={R.T_WHAT_DONE}>
                    <thead>
                      <tr className="border-b border-gray-200 text-left text-xs text-gray-600">
                        <th className={th}>{R.T_ITEM}</th>
                        <th className={thr}>{R.T_QUANTITY}</th>
                        <th className={thr}>{R.T_WORK_HOURS}</th>
                        <th className={thr}>{R.T_LABOUR}</th>
                        <th className={thr}>{R.T_EQUIPMENT}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.items.map((i) => (
                        <tr key={i.job_item_id ?? 'none'} className="border-b border-gray-100 align-top">
                          <td className="max-w-xs break-words py-2 pr-3 text-gray-900">{i.description}</td>
                          <td className={td}>{qty(i.quantity, unitOf(i.job_item_id))}</td>
                          <td className={td}>{i.crew_hours}</td>
                          <td className={td}>{money(i.labour_cost_by_rates)}</td>
                          <td className={td}>{money(i.equipment_cost_by_rates)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="mt-2 space-y-2 md:hidden" aria-label={R.T_WHAT_DONE}>
                  {r.items.map((i) => (
                    <li key={i.job_item_id ?? 'none'} className="rounded-lg border border-gray-200 p-3">
                      <p className="break-words text-sm font-medium text-gray-900">{i.description}</p>
                      <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                        <Pair term={R.T_QUANTITY}>{qty(i.quantity, unitOf(i.job_item_id))}</Pair>
                        <Pair term={R.T_WORK_HOURS}>{i.crew_hours}</Pair>
                        <Pair term={R.T_LABOUR}>{money(i.labour_cost_by_rates)}</Pair>
                        <Pair term={R.T_EQUIPMENT}>{money(i.equipment_cost_by_rates)}</Pair>
                      </dl>
                    </li>
                  ))}
                </ul>
              </Sub>
            )}

            {r.people.length > 0 && (
              <Sub title={R.T_PEOPLE}>
                <div className="mt-2 hidden overflow-x-auto md:block">
                  <table className="w-full text-sm" aria-label={R.T_PEOPLE}>
                    <thead>
                      <tr className="border-b border-gray-200 text-left text-xs text-gray-600">
                        <th className={th}>{R.T_NAME}</th>
                        <th className={thr}>{R.T_HOURS}</th>
                        <th className={thr}>{R.T_REGULAR}</th>
                        <th className={thr}>{R.T_OVERTIME}</th>
                        <th className={thr}>{R.T_DOUBLE}</th>
                        <th className={thr}>{R.T_RATE}</th>
                        <th className={thr}>{R.T_AMOUNT}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.people.map((p) => (
                        <tr key={p.person_id} className="border-b border-gray-100 align-top">
                          <td className="max-w-xs break-words py-2 pr-3 text-gray-900">{p.name}</td>
                          <td className={td}>{p.hours}</td>
                          <td className={td}>{p.regular ?? ''}</td>
                          <td className={td}>{p.overtime ?? ''}</td>
                          <td className={td}>{p.double ?? ''}</td>
                          <td className={td}>{p.rate === null ? R.T_NO_RATE : money(p.rate)}</td>
                          <td className={td}>{p.cost_by_rates === null ? '' : money(p.cost_by_rates)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="mt-2 space-y-2 md:hidden" aria-label={R.T_PEOPLE}>
                  {r.people.map((p) => (
                    <li key={p.person_id} className="rounded-lg border border-gray-200 p-3">
                      <p className="break-words text-sm font-medium text-gray-900">{p.name}</p>
                      <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                        <Pair term={R.T_HOURS}>{p.hours}</Pair>
                        <Pair term={R.T_REGULAR}>{p.regular ?? ''}</Pair>
                        <Pair term={R.T_OVERTIME}>{p.overtime ?? ''}</Pair>
                        <Pair term={R.T_DOUBLE}>{p.double ?? ''}</Pair>
                        <Pair term={R.T_RATE}>{p.rate === null ? R.T_NO_RATE : money(p.rate)}</Pair>
                        <Pair term={R.T_AMOUNT}>{p.cost_by_rates === null ? '' : money(p.cost_by_rates)}</Pair>
                      </dl>
                    </li>
                  ))}
                </ul>
              </Sub>
            )}

            {r.machines.length > 0 && (
              <Sub title={R.T_EQUIPMENT}>
                <ul className="mt-2 space-y-2" aria-label={R.T_EQUIPMENT}>
                  {r.machines.map((m) => (
                    <li key={`${m.machine_id}|${m.job_item_id ?? ''}`} className="rounded-lg border border-gray-200 p-3">
                      <p className="break-words text-sm font-medium text-gray-900">{m.name}</p>
                      {m.ownership === 'rented' && <p className="text-sm text-gray-700">{R.T_RENTED}</p>}
                      <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:max-w-md">
                        <Pair term={R.T_HOURS}>{m.hours}</Pair>
                        <Pair term={R.T_RATE}>{m.rate === null ? R.T_NO_RATE : money(m.rate)}</Pair>
                        {m.ownership === 'rented' ? (
                          m.expected !== null && <Pair term={R.T_EXPECTED}>{money(m.expected)}</Pair>
                        ) : (
                          <Pair term={R.T_AMOUNT}>{amountOf(m)}</Pair>
                        )}
                      </dl>
                    </li>
                  ))}
                </ul>
              </Sub>
            )}
          </>
        )}

        {r.note && (
          <Sub title={R.T_NOTE}>
            <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-800">{r.note}</p>
          </Sub>
        )}

        {!r.no_work && (
          <Sub title={R.T_COST}>
            <dl className="mt-2 grid max-w-xs grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <Pair term={R.T_LABOUR}>{money(r.cost_by_rates.labour)}</Pair>
              <Pair term={R.T_EQUIPMENT}>{money(r.cost_by_rates.equipment)}</Pair>
              <Pair term={R.T_TOTAL}>
                <span className="font-semibold">{money(r.cost_by_rates.total)}</span>
              </Pair>
            </dl>
            <p className="mt-2 text-sm text-gray-700">{R.T_NOT_BOOKS}</p>
            {missingRates.length > 0 && (
              <p role="note" className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {R.rateMissing(missingRates)}
              </p>
            )}
          </Sub>
        )}

        {actions && <div className="mt-4 flex flex-wrap gap-2">{actions(r)}</div>}

        {older.length > 0 && (
          <Sub title={R.T_OLDER}>
            <ul className="mt-1 space-y-1">
              {older.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-x-3 text-sm text-gray-800">
                  <span>{R.whoWhen(h)}</span>
                  <button type="button" className="min-h-11 font-medium text-[var(--color-primary)] underline underline-offset-2" onClick={() => onOpen(h.id)}>
                    {R.T_OPEN}
                  </button>
                </li>
              ))}
            </ul>
          </Sub>
        )}
      </section>
    </Card>
  );
};
