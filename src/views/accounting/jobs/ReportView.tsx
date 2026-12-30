// CON-6O commit 1 — one daily report opened (AM-542 D 2): what was done (the
// quantity, the crew hours, the labour and the equipment by the rates), the
// people (hours, regular, overtime, double, rate, amount), the equipment
// (hours, rate, amount; rented: the supplier's invoice is the cost, and the
// amount expected by its rate), the note, and the cost by your rates with the
// line that says it is not an entry in the books; the names without a rate;
// the older versions, each with who and when. Every number is the server's
// string, shown as it came (money grouped, never computed).
//
// CON-6R (AM-556 A 3, B): under an item's work hours, small, "4 people × 7 h"
// (the server's workers and hours_each); the row without an item is "Other
// work", its quantity empty. "Open" at an older version opens it under its own
// line, on a grey ground, headed "Older version, 12:01 pm. It no longer
// counts." (its one "Close" is the button at its line, AM-557 5): first "What changed" (one line a difference between
// it and the version after it, the two answers' own numbers, nothing added
// up), then the report as above without a list of versions. One open at a time.
import { useEffect, useId, useRef, useState, type FC, type ReactNode } from 'react';
import { Card } from '@/components/t2/Card';
import { useReport, type HistoryRow, type Report, type ReportItem, type ReportMachine } from '@/hooks/useDailyReports';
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
const plain = R.plainNumber;
const itemName = (i: ReportItem) => (i.job_item_id ? i.description : R.T_OTHER_WORK_ROW);
// AM-556 A 3: "4 people × 7 h", small, under the work hours (the server's two numbers).
const PairLine: FC<{ i: ReportItem }> = ({ i }) =>
  i.workers != null && i.hours_each != null ? <span className="block text-xs text-gray-600">{R.peopleTimes(i.workers, plain(i.hours_each))}</span> : null;

// AM-556 B: what changed between an older version and the version after it,
// in the words of the screen; each number is one of the two answers' own.
export const changes = (older: Report, newer: Report, unitOf: (id: string | null) => string): string[] => {
  const out: string[] = [];
  const h = (v: string | null | undefined) => `${plain(v ?? '0')} h`;
  // AM-560 4: worked → no work, or back, is one line and nothing else; why is
  // the day's note when it has one, else its reason as the report says it.
  if (older.no_work !== newer.no_work) {
    const none = older.no_work ? older : newer;
    const why = none.no_work_note?.trim() || (none.no_work_reason ? R.REASON_WORDS[none.no_work_reason] : '');
    return [older.no_work ? R.noWorkToWorked(why) : R.workedToNoWork(why)];
  }
  if (older.no_work && newer.no_work) {
    if ((older.no_work_reason ?? '') !== (newer.no_work_reason ?? ''))
      out.push(R.changedLine(R.T_WHY, older.no_work_reason ? R.REASON_WORDS[older.no_work_reason] : '—', newer.no_work_reason ? R.REASON_WORDS[newer.no_work_reason] : '—'));
    if (older.no_work_note !== newer.no_work_note) out.push(R.T_WHY_CHANGED);
  }
  const keys = <T,>(a: T[], b: T[], k: (x: T) => string) => [...new Set([...b.map(k), ...a.map(k)])];
  const itemKey = (i: ReportItem) => i.job_item_id ?? '';
  for (const k of keys(older.items, newer.items, itemKey)) {
    const o = older.items.find((i) => itemKey(i) === k);
    const n = newer.items.find((i) => itemKey(i) === k);
    const label = itemName((n ?? o)!);
    const unit = unitOf(k || null);
    if (k && plain(o?.quantity ?? '0') !== plain(n?.quantity ?? '0')) out.push(R.changedLine(label, qty(o?.quantity ?? '0', unit), qty(n?.quantity ?? '0', unit)));
    if (plain(o?.crew_hours ?? '0') !== plain(n?.crew_hours ?? '0')) out.push(R.changedLine(label, h(o?.crew_hours), h(n?.crew_hours)));
    else if (o?.workers != null && n?.workers != null && (o.workers !== n.workers || plain(o.hours_each) !== plain(n.hours_each)))
      out.push(R.changedLine(label, R.peopleTimes(o.workers, plain(o.hours_each)), R.peopleTimes(n.workers, plain(n.hours_each))));
  }
  for (const k of keys(older.people, newer.people, (p) => p.person_id)) {
    const o = older.people.find((p) => p.person_id === k);
    const n = newer.people.find((p) => p.person_id === k);
    if (plain(o?.hours ?? '0') !== plain(n?.hours ?? '0')) out.push(R.changedLine((n ?? o)!.name, h(o?.hours), h(n?.hours)));
  }
  const machineKey = (m: ReportMachine) => `${m.machine_id}|${m.job_item_id ?? ''}`;
  for (const k of keys(older.machines, newer.machines, machineKey)) {
    const o = older.machines.find((m) => machineKey(m) === k);
    const n = newer.machines.find((m) => machineKey(m) === k);
    if (plain(o?.hours ?? '0') !== plain(n?.hours ?? '0')) out.push(R.changedLine((n ?? o)!.name, h(o?.hours), h(n?.hours)));
  }
  if ((older.note ?? '') !== (newer.note ?? '')) out.push(R.T_NOTE_CHANGED);
  return out;
};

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
  // AM-556 B: the older version open under its own line (one at a time); its button.
  const [openOld, setOpenOld] = useState<string | null>(null);
  const oldButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const closeOld = (id: string) => {
    setOpenOld(null);
    window.setTimeout(() => oldButtons.current[id]?.focus(), 0);
  };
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
  const currentId = r.history[0]?.id ?? r.id;
  // AM-556 B: the report that counts is never listed under "Older versions" (nor this one).
  const older = r.history.filter((h) => h.id !== r.id && h.id !== currentId);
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

        <ReportContent r={r} unitOf={unitOf} />

        {actions && <div className="mt-4 flex flex-wrap gap-2">{actions(r)}</div>}

        {older.length > 0 && (
          <Sub title={R.T_OLDER}>
            <ul className="mt-1 space-y-1">
              {older.map((h) => {
                const at = r.history.findIndex((x) => x.id === h.id);
                const after = r.history[at - 1]?.id ?? currentId;
                const isOpen = openOld === h.id;
                return (
                  <li key={h.id} className="text-sm text-gray-800">
                    <div className="flex flex-wrap items-center gap-x-3">
                      <span>{R.whoWhen(h)}</span>
                      <button
                        ref={(b) => {
                          oldButtons.current[h.id] = b;
                        }}
                        type="button"
                        aria-expanded={isOpen}
                        className="min-h-11 font-medium text-[var(--color-primary)] underline underline-offset-2"
                        onClick={() => (isOpen ? closeOld(h.id) : setOpenOld(h.id))}
                      >
                        {isOpen ? R.T_CLOSE : R.T_OPEN}
                      </button>
                    </div>
                    {isOpen && <OlderVersion row={h} afterId={after} have={r} unitOf={unitOf} />}
                  </li>
                );
              })}
            </ul>
          </Sub>
        )}
      </section>
    </Card>
  );
};

// What a report says (D 2): the work, the people, the equipment, the note and
// the cost by your rates. Also inside an older version (AM-556 B).
const ReportContent: FC<{ r: Report; unitOf: (itemId: string | null) => string }> = ({ r, unitOf }) => {
  // AM-546 5: rented equipment's cost is the supplier's invoice; a missing rate
  // of its own is no gap. A person or owned equipment of the same name stays named.
  const rentedNoRate = new Set(r.machines.filter((m) => m.ownership === 'rented' && m.rate === null).map((m) => m.name));
  const othersNoRate = new Set([...r.people.filter((p) => p.rate === null).map((p) => p.name), ...r.machines.filter((m) => m.ownership !== 'rented' && m.rate === null).map((m) => m.name)]);
  const missingRates = r.rate_missing.filter((n) => !rentedNoRate.has(n) || othersNoRate.has(n));
  return (
    <>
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
                          <td className="max-w-xs break-words py-2 pr-3 text-gray-900">{itemName(i)}</td>
                          <td className={td}>{i.job_item_id ? qty(i.quantity, unitOf(i.job_item_id)) : ''}</td>
                          <td className={td}>
                            {i.crew_hours}
                            <PairLine i={i} />
                          </td>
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
                      <p className="break-words text-sm font-medium text-gray-900">{itemName(i)}</p>
                      <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                        <Pair term={R.T_QUANTITY}>{i.job_item_id ? qty(i.quantity, unitOf(i.job_item_id)) : ''}</Pair>
                        <Pair term={R.T_WORK_HOURS}>
                          {i.crew_hours}
                          <PairLine i={i} />
                        </Pair>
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

    </>
  );
};

// AM-556 B: an older version, opened under its own line: grey, its heading,
// "What changed" against the version after it, then its report. AM-557 5: one
// "Close", the button at its line.
const OlderVersion: FC<{ row: HistoryRow; afterId: string; have: Report; unitOf: (itemId: string | null) => string }> = ({ row, afterId, have, unitOf }) => {
  const old = useReport(row.id, row.id === have.id ? have : null);
  const next = useReport(afterId, afterId === have.id ? have : null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const headId = useId();
  const ready = old.value.kind === 'report' && next.value.kind === 'report';
  useEffect(() => {
    if (ready) headRef.current?.focus();
  }, [ready]);
  const failed = old.value.kind === 'failed' || next.value.kind === 'failed';
  const lines = old.value.kind === 'report' && next.value.kind === 'report' ? changes(old.value.report, next.value.report, unitOf) : [];
  return (
    <section aria-labelledby={headId} className="mt-2 rounded-lg bg-gray-100 px-3 py-3">
      <h5 id={headId} ref={headRef} tabIndex={-1} className="text-sm font-semibold text-gray-900 focus:outline-none">
        {R.olderTitle(R.timeWords(row.sent_at))}
      </h5>
      {failed ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-red-700">
            {R.T_REPORT_FAILED}
          </p>
          <button
            type="button"
            className={button2Cls}
            onClick={() => {
              if (old.value.kind === 'failed') old.retry();
              if (next.value.kind === 'failed') next.retry();
            }}
          >
            {T.T_TRY_AGAIN}
          </button>
        </div>
      ) : !ready ? (
        <p className="mt-2 text-sm text-gray-500">{R.T_REPORT_LOADING}</p>
      ) : (
        <>
          {lines.length > 0 && (
            <Sub title={R.T_WHAT_CHANGED}>
              <ul aria-label={R.T_WHAT_CHANGED} className="mt-1 space-y-0.5 text-sm text-gray-900">
                {lines.map((l, n) => (
                  <li key={n}>{l}</li>
                ))}
              </ul>
            </Sub>
          )}
          <ReportContent r={(old.value as { report: Report }).report} unitOf={unitOf} />
        </>
      )}
    </section>
  );
};
