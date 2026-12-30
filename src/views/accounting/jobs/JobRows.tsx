// CON-7U commit 1 — the parts of the job's page (AM-550 B, C): "Needs you
// today", the three figures and the closed rows.
//
// A row is its name and one short fact; it opens at a press. The address
// remembers the open row (?row=…, pushed, so Back closes it and Forward opens
// it again). What a row holds stays in the page while it is closed (hidden,
// never taken away), so nothing read, typed or under way is lost.
// A row opens by itself when a message or an error appears inside it (any
// role="status" or role="alert"), and it stays open while a write of its own
// is under way (WriteWatch: the head's press does not close it then).
// CON-6R (con7u_review F-4): a closed row with an error (role="alert") inside
// says it as its fact (open, the error stands below its head, once).
//
// The numbers are the server's: the contract from the job's answer; invoiced
// and left from the preview (AM-550 D). No sum is made here.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Job, JobPerson } from '@/hooks/useJobs';
import type { DaysState } from '@/hooks/useDailyReports';
import type { PreviewState } from '@/hooks/useProgressInvoice';
import { useOrgNow } from '@/hooks/useOrgNow';
import { copyAtPress, fetchLink, mailLink, type EmailResult, type LinkResult } from '@/hooks/useForemanLink';
import { WriteWatch, button2Cls, buttonCls, fieldCls, money, useOneWrite } from '@/views/accounting/construction/parts';
import * as R from './reportTexts';
import * as T from './texts';

// ── The rows and the address ─────────────────────────────────────────────────
export type RowKey = 'reports' | 'invoices' | 'crew' | 'work' | 'costs';
export const ROW_PARAM = 'row';
const KEYS: RowKey[] = ['reports', 'invoices', 'crew', 'work', 'costs'];

export const useRows = () => {
  const [params, setParams] = useSearchParams();
  const asked = params.get(ROW_PARAM);
  const openKey = KEYS.includes(asked as RowKey) ? (asked as RowKey) : null;
  const [writes, setWrites] = useState<Partial<Record<RowKey, number>>>({});
  const busy = (k: RowKey) => (writes[k] ?? 0) > 0;
  const go = useCallback(
    (k: RowKey | null, replace: boolean) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (k) next.set(ROW_PARAM, k);
          else next.delete(ROW_PARAM);
          return next;
        },
        { replace },
      ),
    [setParams],
  );
  const watchers = useMemo(() => {
    const out = {} as Record<RowKey, (delta: 1 | -1) => void>;
    for (const k of KEYS) out[k] = (delta) => setWrites((w) => ({ ...w, [k]: Math.max(0, (w[k] ?? 0) + delta) }));
    return out;
  }, []);
  return {
    isOpen: (k: RowKey) => openKey === k || busy(k),
    // A press on the head: opens it (pushed), or closes it unless a write of its own is under way.
    toggle: (k: RowKey) => {
      if (openKey === k) {
        if (!busy(k)) go(null, false);
      } else go(k, false);
    },
    // Opened by the page (a message, "Fill in"): `replace` when nobody pressed it.
    open: (k: RowKey, replace: boolean) => {
      if (openKey !== k) go(k, replace);
    },
    watch: (k: RowKey) => watchers[k],
  };
};
export type Rows = ReturnType<typeof useRows>;

const SAYS = '[role="status"],[role="alert"]';

export const Row: FC<{ k: RowKey; rows: Rows; title: string; fact?: string | null; children: ReactNode }> = ({ k, rows, title, fact, children }) => {
  const uid = useId();
  const open = rows.isOpen(k);
  const bodyRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [error, setError] = useState<string | null>(null);
  // A message or an error inside opens the row (AM-550 C 5).
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return undefined;
    const says = (node: Node | null): boolean => {
      if (!node) return false;
      const el = node instanceof Element ? node : node.parentElement;
      if (!el || !body.contains(el)) return false;
      return !!el.closest(SAYS) || (el.querySelector?.(SAYS) ?? null) !== null;
    };
    const alertWords = () => body.querySelector('[role="alert"]')?.textContent?.trim() || null;
    setError(alertWords());
    if (body.querySelector(SAYS) && !openRef.current) rowsRef.current.open(k, true);
    const observer = new MutationObserver((records) => {
      setError(alertWords());
      if (openRef.current) return;
      const spoke = records.some((r) => says(r.target) || Array.from(r.addedNodes).some(says));
      if (spoke) rowsRef.current.open(k, true);
    });
    observer.observe(body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['role'] });
    return () => observer.disconnect();
  }, [k]);
  return (
    <section aria-labelledby={`${uid}-head`} className="border-b border-gray-200 last:border-b-0">
      <h2 className="m-0">
        <button
          id={`${uid}-head`}
          type="button"
          aria-expanded={open}
          aria-controls={`${uid}-body`}
          className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
          onClick={() => rows.toggle(k)}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-gray-900">{title}</span>
            {error && !open ? (
              <span className="mt-0.5 block break-words text-sm text-red-700">{error}</span>
            ) : (
              fact && <span className="mt-0.5 block break-words text-sm text-gray-600">{fact}</span>
            )}
          </span>
          <span aria-hidden="true" className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-90' : ''}`}>
            ›
          </span>
        </button>
      </h2>
      <div id={`${uid}-body`} ref={bodyRef} hidden={!open} className="px-1 pb-4 sm:px-3">
        <WriteWatch.Provider value={rows.watch(k)}>{children}</WriteWatch.Provider>
      </div>
    </section>
  );
};

// ── The three figures (AM-550 C 3) ───────────────────────────────────────────
const Figure: FC<{ term: string; value: string | null; asking?: boolean }> = ({ term, value, asking }) => (
  // CON-7U walk: on a phone one figure a line (term, then the amount), so a
  // number never breaks inside; three side by side from 640 px.
  <div className="flex min-w-0 items-baseline justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-2.5 sm:block sm:py-3">
    <dt className="text-sm font-medium text-gray-600">{term}</dt>
    <dd className={`whitespace-nowrap text-lg font-semibold tabular-nums sm:mt-1 sm:text-2xl ${asking ? 'text-gray-400' : 'text-gray-900'}`} aria-busy={asking || undefined}>
      {asking ? '…' : value}
    </dd>
  </div>
);

export const Figures: FC<{ job: Job; preview: PreviewState }> = ({ job, preview }) => {
  const asking = preview.kind === 'loading';
  const p = preview.kind === 'preview' ? preview.preview : null;
  // The preview failed or refused: Invoiced and Left are not shown (AM-551 A).
  const both = asking || !!p;
  return (
    <dl className={`mt-5 grid gap-2 sm:gap-3 ${both ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:max-w-xs'}`}>
      <Figure term={T.T_FIG_CONTRACT} value={money(job.contract_amount)} />
      {both && <Figure term={T.T_FIG_INVOICED} value={p ? money(p.invoiced_total) : null} asking={asking} />}
      {both && <Figure term={T.T_FIG_LEFT} value={p ? money(p.left_total) : null} asking={asking} />}
    </dl>
  );
};

// ── Needs you today (AM-550 C 2) ─────────────────────────────────────────────
// At most four lines (AM-555 B 1: the draft that waits), each with one button;
// nothing to do: no part.
export type Line = { key: string; words: string; button: ReactNode };

export const NeedsYou: FC<{ lines: Line[]; after?: ReactNode }> = ({ lines, after }) => {
  const id = useId();
  if (lines.length === 0) return null;
  return (
    <section aria-labelledby={id} className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
      <h2 id={id} className="text-sm font-semibold text-amber-900">
        {T.T_NEEDS_YOU}
      </h2>
      <ul className="mt-1">
        {lines.slice(0, 4).map((l) => (
          // CON-7U walk: the button stays beside its words at every width.
          <li key={l.key} className="flex items-center justify-between gap-3 border-t border-amber-200 py-2 first:border-t-0">
            <span className="min-w-0 flex-1 break-words text-[15px] text-gray-900">{l.words}</span>
            <span className="shrink-0">{l.button}</span>
          </li>
        ))}
      </ul>
      {after}
    </section>
  );
};

// The missing daily reports of past days: the server's count (today is never
// in it); one day named, or how many.
export const missingLine = (days: DaysState, job: Job): { words: string; day: string | null } | null => {
  const last = days.kind === 'days' ? days.pages[days.pages.length - 1] : null;
  if (!last) return null;
  const count = last.reports?.missing ?? job.reports?.missing ?? 0;
  if (count <= 0) return null;
  const all = days.kind === 'days' ? days.pages.flatMap((p) => p.days) : [];
  const missing = all.filter((d) => d.state === 'missing' && d.day !== last.today);
  const newest = missing[0] ?? null;
  if (count === 1 && newest) return { words: T.missingDay(R.dayWords(newest.weekday, newest.day)), day: newest.day };
  return { words: T.missingCount(count), day: newest?.day ?? null };
};

// "Send Dave the link" — E-mail the link when he has an address, else Copy
// link, as at his name (AM-556 C 2; the link is fetched at the press only; it
// is never kept: CON-6O useForemanLink; the e-mail's answer carries none).
export const useLinkCopy = (person: JobPerson | null) => {
  const orgRef = useOrgNow();
  const { busy, run } = useOneWrite();
  const [said, setSaid] = useState<{ words: string; bad: boolean } | null>(null);
  const [byHand, setByHand] = useState<string | null>(null);
  const copy = async () => {
    if (busy || !person) return;
    const org = orgRef.current;
    const keep = () => orgRef.current === org && org !== null;
    const clip = copyAtPress();
    setSaid(null);
    setByHand(null);
    const got = (await run(() => fetchLink(person.id, false, keep))) as LinkResult | 'busy';
    if (got === 'busy') return clip.give(null);
    if (!got || got.kind !== 'link') {
      clip.give(null);
      if (!got) return;
      setSaid({ words: got.kind === 'off' ? R.T_LINKS_OFF : got.kind === 'lost' ? R.T_LINK_LOST : got.words ?? R.T_LINK_FAILED, bad: true });
      return;
    }
    clip.give(got.link);
    const copied = await clip.done;
    if (!keep()) return;
    if (copied) setSaid({ words: [R.copiedFor(R.firstName(person.full_name)), got.note].filter(Boolean).join(' '), bad: false });
    else {
      setByHand(got.link);
      setSaid({ words: [R.T_COPY_BY_HAND, got.note].filter(Boolean).join(' '), bad: false });
    }
  };
  const email = async () => {
    if (busy || !person) return;
    const org = orgRef.current;
    const keep = () => orgRef.current === org && org !== null;
    setSaid(null);
    setByHand(null);
    const got = (await run(() => mailLink(person.id, keep))) as EmailResult | 'busy';
    if (got === 'busy' || !got) return;
    if (got.kind === 'sent') return setSaid({ words: R.emailed(R.firstName(person.full_name)), bad: false });
    setSaid({ words: got.kind === 'off' ? R.T_LINKS_OFF : got.kind === 'lost' ? R.T_LINK_LOST : got.words ?? R.T_LINK_FAILED, bad: true });
  };
  return { busy, said, byHand, copy, email };
};

export const LinkSaid: FC<{ said: { words: string; bad: boolean } | null; byHand: string | null }> = ({ said, byHand }) => {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!byHand) return;
    ref.current?.focus();
    ref.current?.select();
  }, [byHand]);
  return (
    <>
      {said && (
        <p role={said.bad ? 'alert' : 'status'} className={`mt-1 text-sm ${said.bad ? 'text-red-700' : 'text-green-800'}`}>
          {said.words}
        </p>
      )}
      {byHand && (
        <input ref={ref} type="text" readOnly className={`${fieldCls} mt-2 font-mono text-sm`} aria-label={R.T_LINK_FIELD} value={byHand} onFocus={(e) => e.currentTarget.select()} />
      )}
    </>
  );
};

// `blue`: the one main button of "Needs you today" when no "Make invoice" or "Open" stands (con7u_review F-5).
export const SecondButton: FC<{ words: string; busy?: boolean; blue?: boolean; onPress: () => void }> = ({ words, busy, blue, onPress }) => (
  <button type="button" className={blue ? buttonCls : button2Cls} aria-disabled={busy || undefined} onClick={() => !busy && onPress()}>
    {words}
  </button>
);

// AM-555 B 9: a part inside an open row has no frame and no shadow of its own
// (no card inside a card); its words line up with the row's name.
export const RowPart: FC<{ className?: string; children: ReactNode }> = ({ className = '', children }) => (
  <div className={`mt-5 px-3 sm:px-1 ${className}`.trim()}>{children}</div>
);
