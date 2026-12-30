// CON-7U commit 2 — "Make invoice", a page of its own (AM-551 C, D, E).
//
// The quantities start from the preview: what the foreman reported and is not
// invoiced yet (`this` of the preview with {}), or, to change a draft, its own
// numbers (`in_draft` of the preview with `replaces`, AM-553 B 2; without the
// key the fields start empty). After 400 ms of quiet the preview is asked
// with the typed quantities; the old figures stay grey until it answers. The
// page makes no sum: every figure and every amount is the server's.
//
// "Make the draft" sends one body (one client_key a form, the same at every
// try); a lost answer is sent again once with the same key; an answer after
// another business was chosen is silence. The refusals stand at their place
// in the server's words. The draft made, the books' invoice page opens.
//
// CON-6R (AM-556 D, F): the body carries `seen` (the preview's billed); 409
// job_moved_on asks the preview again and keeps what is typed. Nothing is
// typed while the draft is made (F-2); the figures are grey as soon as they
// are not the answer for what is typed (F-3); a draft deleted in the books:
// "This draft was deleted in the books." and the way back (F-6); the focus on
// the heading (F-7); the way back one line, cut at its end (F-8); an item the
// preview calls `over`: "This is more than the contract has left." at its field.
import { useEffect, useId, useMemo, useRef, useState, type FC } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Job } from '@/hooks/useJobs';
import type { Res } from '@/hooks/useEstimates';
import { useOrgNow } from '@/hooks/useOrgNow';
import { useOrgContext } from '@/context/OrgContext';
import { useAllAccounts } from '@/hooks/useAllAccounts';
import {
  askPreview, codeOf, detailOf, invoicePath, isMade, isPreview, isZero, lostAnswer, makeProgressInvoice, newClientKey, plainQuantity, readQuantity,
  type InvoiceBody, type OverItem, type Preview, type PreviewItem, type Quantity,
} from '@/hooks/useProgressInvoice';
import { Banner, button2Cls, buttonCls, fieldCls, money, useOneWrite } from '@/views/accounting/construction/parts';
import * as T from './texts';

export const QUIET_MS = 400;
// The state the books' invoice page reads (commit 3).
export type DraftMade = { progressDraft: { days: number | null } };

type Field = { raw: string; error: string | null };
type First = { kind: 'loading' } | { kind: 'failed' } | { kind: 'refused'; words: string } | { kind: 'ready'; preview: Preview };
type Problem = { place?: string; field?: string; detail?: string };

const startOf = (item: PreviewItem, replaces: string | null): string => {
  if (!replaces) return plainQuantity(item.this);
  return item.in_draft == null ? '' : plainQuantity(item.in_draft);
};

export const MakeInvoice: FC<{ job: Job; replaces: string | null; onBack: () => void }> = ({ job, replaces, onBack }) => {
  const orgRef = useOrgNow();
  const navigate = useNavigate();
  const { busy, run } = useOneWrite();
  const [clientKey] = useState(newClientKey);
  const [round, setRound] = useState(0);
  const [first, setFirst] = useState<First>({ kind: 'loading' });
  const [fields, setFields] = useState<Record<string, Field>>({});
  const [figures, setFigures] = useState<Preview | null>(null);
  const [asking, setAsking] = useState(false);
  const [askFailed, setAskFailed] = useState(false);
  const [date, setDate] = useState('');
  const [dateTouched, setDateTouched] = useState(false);
  const [note, setNote] = useState('');
  const [account, setAccount] = useState('');
  const [accountAsked, setAccountAsked] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [fullOpen, setFullOpen] = useState(false);
  const [quietOpen, setQuietOpen] = useState(false);
  // AM-555 B 2: an item typed into leaves "nothing new reported" when its field
  // is left (never under the typing hand: the field keeps its focus).
  const [typing, setTyping] = useState<ReadonlySet<string>>(() => new Set());
  const [typed, setTyped] = useState<ReadonlySet<string>>(() => new Set());
  const [top, setTop] = useState<string | null>(null);
  const [over, setOver] = useState<{ words: string; items: Record<string, string> } | null>(null);
  const [confirmAsk, setConfirmAsk] = useState(false);
  // AM-556 D: another invoice was made meanwhile: the preview is asked again for what stands typed.
  const [again, setAgain] = useState(0);
  // AM-560 6: that answer then groups the rows (nothing left, nothing new); until then the first one does.
  const [basis, setBasis] = useState<Preview | null>(null);
  const regroup = useRef(false);
  // con7u_review F-6: the draft was deleted in the books meanwhile (404 with `replaces`).
  const [gone, setGone] = useState(false);
  const headRef = useRef<HTMLHeadingElement>(null);
  const lastAsked = useRef<string | null>(null);
  const askSeq = useRef(0);
  const alive = useRef(true);
  const formRef = useRef<HTMLFormElement>(null);
  const titleId = useId();
  useEffect(() => {
    // con7u_review F-7: the page is told: the focus on its heading.
    headRef.current?.focus();
    return () => {
      alive.current = false;
    };
  }, []);

  // ── The first preview: the items and the start values ──
  useEffect(() => {
    let gone = false;
    const org = orgRef.current;
    setFirst({ kind: 'loading' });
    void (async () => {
      let res: Res;
      try {
        res = await askPreview(job.id, replaces ? { replaces } : {});
      } catch {
        res = undefined;
      }
      if (gone || res === null || orgRef.current !== org) return;
      if (res?.status === 200 && isPreview(res.data)) {
        const p = res.data;
        const start: Record<string, Field> = {};
        for (const item of p.items) start[item.job_item_id] = { raw: startOf(item, replaces), error: null };
        setFields(start);
        setDate(p.issue_date);
        // A new invoice: the first answer is already the preview of the start values.
        if (!replaces) {
          setFigures(p);
          lastAsked.current = keyOf(p.items.map((i) => ({ job_item_id: i.job_item_id, quantity: readOk(start[i.job_item_id].raw) ?? '' })), null);
        }
        setBasis(null);
        regroup.current = false;
        setFirst({ kind: 'ready', preview: p });
        return;
      }
      const words = detailOf(res);
      if (replaces && res?.status === 404) setFirst({ kind: 'refused', words: T.T_DRAFT_GONE });
      else if ((res?.status ?? 500) < 500 && words) setFirst({ kind: 'refused', words });
      else setFirst({ kind: 'failed' });
    })();
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id, replaces, round]);

  const items = first.kind === 'ready' ? first.preview.items : [];
  const quantities: Quantity[] | null = useMemo(() => {
    const out: Quantity[] = [];
    for (const item of items) {
      const text = readOk(fields[item.job_item_id]?.raw ?? '');
      if (text === null) return null;
      out.push({ job_item_id: item.job_item_id, quantity: text });
    }
    return out;
  }, [items, fields]);
  const issueDate = dateTouched && date ? date : null;
  const bodyKey = quantities ? keyOf(quantities, issueDate) : null;

  // ── The preview after 400 ms of quiet ──
  useEffect(() => {
    if (first.kind !== 'ready' || !quantities || bodyKey === null || bodyKey === lastAsked.current) return undefined;
    const timer = setTimeout(() => {
      lastAsked.current = bodyKey;
      const seq = ++askSeq.current;
      const org = orgRef.current;
      setAsking(true);
      void (async () => {
        let res: Res;
        try {
          res = await askPreview(job.id, { quantities, ...(replaces ? { replaces } : {}), ...(issueDate ? { issue_date: issueDate } : {}) });
        } catch {
          res = undefined;
        }
        if (!alive.current || seq !== askSeq.current || orgRef.current !== org || res === null) return;
        setAsking(false);
        if (res?.status === 200 && isPreview(res.data)) {
          setFigures(res.data);
          setAskFailed(false);
          if (regroup.current) {
            regroup.current = false;
            setBasis(res.data);
          }
          return;
        }
        if (res?.status === 400 && Array.isArray(res.data?.problems)) {
          showProblems(res.data.problems as Problem[], quantities, detailOf(res));
          return;
        }
        const words = codeOf(res) ? detailOf(res) : null;
        if (words) setTop(words);
        else setAskFailed(true);
      })();
    }, QUIET_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bodyKey, first.kind, again]);

  // The server's words for a body it refused (invalid_invoice), at their field.
  const showProblems = (problems: Problem[], sent: Quantity[], detail: string | null) => {
    const rest: string[] = [];
    const byItem: Record<string, string> = {};
    for (const p of problems) {
      const at = /^quantities (\d+)$/.exec(p.place ?? '');
      if (at && sent[Number(at[1]) - 1]) byItem[sent[Number(at[1]) - 1].job_item_id] = p.detail ?? '';
      else if (p.field === 'account') {
        setAccountAsked(p.detail ?? '');
        setDateOpen(true);
      } else if (p.field === 'issue_date') {
        setDateError(p.detail ?? '');
        setDateOpen(true);
      } else if (p.field === 'notes') {
        setNoteError(p.detail ?? '');
        setDateOpen(true);
      } else if (p.detail) rest.push(p.detail);
    }
    if (Object.keys(byItem).length) setFields((f) => Object.fromEntries(Object.entries(f).map(([id, v]) => [id, byItem[id] ? { ...v, error: byItem[id] } : v])));
    if (rest.length || (!Object.keys(byItem).length && !problems.some((p) => ['account', 'issue_date', 'notes'].includes(p.field ?? '')))) setTop([detail, ...rest].filter(Boolean).join(' '));
  };

  const type = (id: string, raw: string) => {
    if (busy) return; // con7u_review F-2: nothing is typed while the draft is made
    setFields((f) => ({ ...f, [id]: { raw, error: null } }));
    setTyping((t) => (t.has(id) ? t : new Set(t).add(id)));
    setOver(null);
    setConfirmAsk(false);
    setTop(null);
  };
  // Leaving the field: what it shows is what is sent (C 6).
  const leave = (id: string) => {
    if (typing.has(id)) setTyped((t) => new Set(t).add(id));
    setFields((f) => {
      const read = readQuantity(f[id]?.raw ?? '');
      return { ...f, [id]: read.ok ? { raw: read.text, error: null } : { raw: f[id].raw, error: read.error } };
    });
  };

  const focusFirstError = () =>
    setTimeout(() => {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }, 0);

  // AM-555 B 5: "Make the draft" cannot be pressed while the server's work is
  // 0.00: the figures shown are the answer for what is typed (none asked since).
  const workZero = !!figures && isZero(figures.work) && !asking && bodyKey === lastAsked.current;
  const make = async (confirmOver: boolean) => {
    if (busy || first.kind !== 'ready' || workZero) return;
    // Every field read as it is sent; a wrong one stops here.
    let wrong = false;
    const read: Record<string, Field> = {};
    for (const item of items) {
      const r = readQuantity(fields[item.job_item_id]?.raw ?? '');
      read[item.job_item_id] = r.ok ? { raw: r.text, error: null } : { raw: fields[item.job_item_id].raw, error: r.error };
      if (!r.ok) wrong = true;
    }
    setFields(read);
    if (wrong) {
      focusFirstError();
      return;
    }
    const sent = items.map((i) => ({ job_item_id: i.job_item_id, quantity: read[i.job_item_id].raw }));
    const body: InvoiceBody = {
      client_key: clientKey,
      quantities: sent,
      // AM-556 D: always, the billed of each item as the preview on the screen says it.
      seen: (figures ?? first.preview).items.map((i) => ({ job_item_id: i.job_item_id, billed: i.billed })),
      ...(replaces ? { replaces } : {}),
      ...(issueDate ? { issue_date: issueDate } : {}),
      ...(note.trim() ? { notes: note } : {}),
      ...(account ? { account } : {}),
      ...(confirmOver ? { confirm_over: true } : {}),
    };
    setTop(null);
    setOver(null);
    setConfirmAsk(false);
    setDateError(null);
    setNoteError(null);
    const org = orgRef.current;
    const send = async () => (await run(() => makeProgressInvoice(job.id, body))) as Res | 'busy';
    let res = await send();
    if (res === 'busy' || orgRef.current !== org || !alive.current) return;
    // A lost answer: asked again once with the same key (the server makes one invoice of it).
    if (res !== null && lostAnswer(res)) {
      res = await send();
      if (res === 'busy' || orgRef.current !== org || !alive.current) return;
      if (res !== null && lostAnswer(res)) {
        setTop(T.T_MAKE_LOST);
        return;
      }
    }
    // null: cancelled; undefined cannot stay here (a lost answer was handled above).
    if (res == null) return;
    if ((res.status === 201 || res.status === 200) && isMade(res.data) && res.data.id) {
      const state: DraftMade = { progressDraft: { days: res.data.payment_days_without_term ?? null } };
      navigate(invoicePath(res.data.id), { replace: true, state });
      return;
    }
    const code = codeOf(res);
    const words = detailOf(res);
    if (replaces && res.status === 404) {
      setGone(true);
      return;
    }
    if (code === 'over_contract' && Array.isArray(res.data?.items)) {
      const lefts: Record<string, string> = {};
      for (const i of res.data.items as OverItem[]) lefts[i.job_item_id] = plainQuantity(i.left);
      setOver({ words: words ?? '', items: lefts });
      setConfirmAsk(res.data.may_confirm === true);
      focusFirstError();
      return;
    }
    if (code === 'job_moved_on') {
      // Nothing was made: the preview again for what is typed (kept), and the server's words.
      setTop(words ?? T.T_INVOICE_PREVIEW_FAILED);
      lastAsked.current = null;
      regroup.current = true;
      setAgain((n) => n + 1);
      return;
    }
    if (code === 'invalid_invoice' && Array.isArray(res.data?.problems)) {
      showProblems(res.data.problems as Problem[], sent, words);
      focusFirstError();
      return;
    }
    setTop(words ?? T.T_INVOICE_PREVIEW_FAILED);
  };

  // ── The page ──
  const head = (
    <>
      {/* con7u_review F-8: one line, cut at its end, at the left. */}
      <button type="button" className="block min-h-11 max-w-full truncate text-left text-sm font-medium text-[var(--color-primary)] underline underline-offset-2" onClick={onBack}>
        {T.backToJob(job.job_name)}
      </button>
      <h1 id={titleId} ref={headRef} tabIndex={-1} className="mt-2 focus:outline-none break-words text-[26px] font-semibold leading-tight tracking-[-0.025em] text-gray-900">
        {T.invoiceTitle(job.job_name)}
      </h1>
    </>
  );
  if (first.kind === 'loading') {
    return (
      <section aria-labelledby={titleId} className="mt-2">
        {head}
        <p className="mt-4 text-sm text-gray-500">{T.T_LOADING}</p>
      </section>
    );
  }
  if (gone) {
    return (
      <section aria-labelledby={titleId} className="mt-2">
        {head}
        <p role="alert" className="mt-4 text-sm text-red-700">
          {T.T_DRAFT_GONE}
        </p>
      </section>
    );
  }
  if (first.kind !== 'ready') {
    return (
      <section aria-labelledby={titleId} className="mt-2">
        {head}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-red-700">
            {first.kind === 'refused' ? first.words : T.T_INVOICE_PREVIEW_FAILED}
          </p>
          {first.kind === 'failed' && (
            <button type="button" className={button2Cls} onClick={() => setRound((r) => r + 1)}>
              {T.T_TRY_AGAIN}
            </button>
          )}
        </div>
      </section>
    );
  }

  const p0 = first.preview;
  // con7u_review F-3: grey as soon as the figures shown are not the answer for what is typed.
  const stale = asking || bodyKey !== lastAsked.current;
  const shownItem = (id: string) => figures?.items.find((i) => i.job_item_id === id) ?? null;
  // The answer that groups the rows: the first, or the one asked again after job_moved_on (AM-560 6).
  const grouping = (i: PreviewItem) => basis?.items.find((x) => x.job_item_id === i.job_item_id) ?? i;
  // Items with nothing left (the server's `left`), not typed into: closed together.
  const full = items.filter((i) => {
    const g = grouping(i);
    return g.left != null && isZero(g.left) && isZero(readOk(fields[i.job_item_id]?.raw ?? '') ?? '1') && !over?.items[i.job_item_id];
  });
  // AM-555 B 2: nothing to propose (proposed 0, field 0, something left, no
  // refusal, not typed into): closed together under the others; when every
  // other item is such an item, they stand open.
  const quietAll = items.filter(
    (i) =>
      !full.includes(i) &&
      isZero(grouping(i).proposed) &&
      grouping(i).left != null &&
      !isZero(grouping(i).left!) &&
      !typed.has(i.job_item_id) &&
      (typing.has(i.job_item_id) || isZero(readOk(fields[i.job_item_id]?.raw ?? '') ?? '1')) &&
      !fields[i.job_item_id]?.error &&
      !over?.items[i.job_item_id],
  );
  const quiet = quietAll.length === items.length - full.length ? [] : quietAll;
  const open = items.filter((i) => !full.includes(i) && !quiet.includes(i));
  const proposedSome = p0.items.some((i) => !isZero(i.this));

  const itemRow = (item: PreviewItem) => {
    const f = fields[item.job_item_id] ?? { raw: '', error: null };
    // The latest answer's figures (after a refusal of job_moved_on, the preview asked again).
    const now = shownItem(item.job_item_id);
    const latest = now ?? item;
    const overLeft = over?.items[item.job_item_id];
    // AM-556 F: while typing, an item the preview (for what is typed) calls `over` says so at its field.
    const overNow = !stale && now?.over ? T.T_ITEM_OVER : null;
    const error = f.error ?? (overLeft != null ? over!.words : null) ?? overNow;
    const fid = `${titleId}-${item.job_item_id}`;
    return (
      <li key={item.job_item_id} className="rounded-xl border border-gray-200 bg-white px-3 py-3 sm:grid sm:grid-cols-[1fr_auto] sm:gap-x-4">
        <div className="min-w-0">
          <p id={`${fid}-name`} className="break-words text-[15px] font-medium text-gray-900">
            {item.description}
          </p>
          <p id={`${fid}-so-far`} className="mt-0.5 text-sm text-gray-600">
            {T.itemSoFar(plainQuantity(latest.reported), plainQuantity(latest.contract), item.unit, plainQuantity(latest.billed))}
          </p>
          <div className="mt-2">
            <label htmlFor={fid} className="block text-sm font-medium text-gray-800">
              <span className="sr-only">{`${item.description}: `}</span>
              {T.T_THIS_INVOICE}
            </label>
            <div className="mt-1 flex max-w-xs items-center gap-2">
              <input
                id={fid}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                className={`${fieldCls} tabular-nums`}
                value={f.raw}
                readOnly={busy}
                aria-invalid={error ? true : undefined}
                aria-describedby={[`${fid}-so-far`, error ? `${fid}-error` : null].filter(Boolean).join(' ')}
                onChange={(e) => type(item.job_item_id, e.target.value)}
                onBlur={() => leave(item.job_item_id)}
              />
              {item.unit && <span className="shrink-0 text-sm text-gray-600">{item.unit}</span>}
            </div>
            {error && (
              <p id={`${fid}-error`} className="mt-1 text-sm text-red-700">
                {error}
                {/* AM-555 B 4: "Left: 400" only when "All that is left (400)" does not stand under it. */}
                {overLeft != null && !(latest.left != null && !isZero(latest.left)) && ` ${T.leftWords(overLeft)}`}
              </p>
            )}
            {latest.left != null && !isZero(latest.left) && (
              <button type="button" className="mt-1 min-h-11 text-sm font-medium text-[var(--color-primary)] underline underline-offset-2" onClick={() => {
                type(item.job_item_id, plainQuantity(latest.left));
              }}>
                {T.allLeft(plainQuantity(latest.left))}
              </button>
            )}
          </div>
        </div>
        <p className={`mt-2 text-right text-base font-semibold tabular-nums sm:mt-0 ${stale ? 'text-gray-400' : 'text-gray-900'}`} aria-busy={stale || undefined}>
          {now ? money(now.amount) : ''}
        </p>
      </li>
    );
  };

  const fig = (term: string, value: string | null) => (
    <div className="min-w-0 rounded-xl border border-gray-200 bg-white px-3 py-3">
      <dt className="text-xs font-medium text-gray-600 sm:text-sm">{term}</dt>
      <dd className={`mt-1 break-words text-lg font-semibold tabular-nums ${stale ? 'text-gray-400' : 'text-gray-900'}`} aria-busy={stale || undefined}>
        {value != null ? money(value) : ''}
      </dd>
    </div>
  );

  return (
    <section aria-labelledby={titleId} className="mt-2">
      {head}
      {!replaces && <p className="mt-2 text-[15px] text-gray-800">{proposedSome ? T.T_FILLED_IN : T.T_NOTHING_REPORTED}</p>}
      <form
        ref={formRef}
        noValidate
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void make(false);
        }}
      >
        <ul className="space-y-2">{open.map(itemRow)}</ul>
        {quiet.length > 0 && (
          <div className="mt-2 rounded-xl border border-gray-200">
            <button type="button" aria-expanded={quietOpen} className="flex min-h-12 w-full items-center justify-between px-3 text-left text-sm font-medium text-gray-800" onClick={() => setQuietOpen((o) => !o)}>
              {T.nothingNew(quiet.length)}
              <span aria-hidden="true" className={`text-gray-400 ${quietOpen ? 'rotate-90' : ''}`}>
                ›
              </span>
            </button>
            <ul hidden={!quietOpen} className="space-y-2 px-2 pb-2">
              {quiet.map(itemRow)}
            </ul>
          </div>
        )}
        {full.length > 0 && (
          <div className="mt-2 rounded-xl border border-gray-200">
            <button type="button" aria-expanded={fullOpen} className="flex min-h-12 w-full items-center justify-between px-3 text-left text-sm font-medium text-gray-800" onClick={() => setFullOpen((o) => !o)}>
              {T.fullyInvoiced(full.length)}
              <span aria-hidden="true" className={`text-gray-400 ${fullOpen ? 'rotate-90' : ''}`}>
                ›
              </span>
            </button>
            <ul hidden={!fullOpen} className="space-y-2 px-2 pb-2">
              {full.map(itemRow)}
            </ul>
          </div>
        )}

        {figures && (
          <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {fig(T.T_INV_WORK, figures.work)}
            {figures.tax_problem ? null : (
              <>
                {fig(T.invHoldback(T.percentWords(figures.holdback_percent)), figures.holdback)}
                {fig(T.T_INV_GST, figures.tax_now)}
                {fig(T.T_INV_DUE, figures.due_now)}
              </>
            )}
          </dl>
        )}
        {figures?.tax_problem && <p className="mt-2 text-sm text-gray-800">{figures.tax_problem.detail}</p>}
        {askFailed && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {T.T_INVOICE_PREVIEW_FAILED}
          </p>
        )}

        <div className="mt-4 rounded-xl border border-gray-200">
          <button type="button" aria-expanded={dateOpen} className="flex min-h-12 w-full items-center justify-between px-3 text-left text-sm font-medium text-gray-800" onClick={() => setDateOpen((o) => !o)}>
            {T.T_DATE_AND_NOTE}
            <span aria-hidden="true" className={`text-gray-400 ${dateOpen ? 'rotate-90' : ''}`}>
              ›
            </span>
          </button>
          <div hidden={!dateOpen} className="space-y-3 px-3 pb-3">
            <div>
              <label htmlFor={`${titleId}-date`} className="block text-sm font-medium text-gray-800">
                {T.T_INV_DATE}
              </label>
              <input
                id={`${titleId}-date`}
                type="date"
                className={`${fieldCls} mt-1 max-w-xs`}
                value={date}
                readOnly={busy}
                aria-invalid={dateError ? true : undefined}
                onChange={(e) => {
                  if (busy) return;
                  setDate(e.target.value);
                  setDateTouched(true);
                  setDateError(null);
                }}
              />
              {dateError && <p className="mt-1 text-sm text-red-700">{dateError}</p>}
            </div>
            <div>
              <label htmlFor={`${titleId}-note`} className="block text-sm font-medium text-gray-800">
                {T.T_INV_NOTE}
              </label>
              <textarea
                id={`${titleId}-note`}
                rows={2}
                className={`${fieldCls} mt-1`}
                value={note}
                readOnly={busy}
                aria-invalid={noteError ? true : undefined}
                onChange={(e) => {
                  if (busy) return;
                  setNote(e.target.value);
                  setNoteError(null);
                }}
              />
              {noteError && <p className="mt-1 text-sm text-red-700">{noteError}</p>}
            </div>
            {accountAsked !== null && <AccountChoice id={`${titleId}-account`} value={account} error={accountAsked} onChange={(v) => !busy && setAccount(v)} />}
          </div>
        </div>

        {confirmAsk && (
          <div role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3">
            <p className="text-[15px] text-gray-900">{T.T_CREDIT_ASK}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" className={buttonCls} onClick={() => void make(true)}>
                {T.T_YES}
              </button>
              <button type="button" className={button2Cls} onClick={() => setConfirmAsk(false)}>
                {T.T_NO}
              </button>
            </div>
          </div>
        )}
        <Banner text={top} className="mt-4" />
        <div className="mt-4">
          {/* AM-560 3: the press does not take the focus from the field being typed in.
              Leaving that field regroups the rows (AM-555 B 2): taken at the mouse-down,
              the rows above folded and the button moved before the mouse-up, which then
              landed elsewhere, and no click came. make() reads every field as leaving would. */}
          <button type="submit" className={buttonCls} aria-disabled={busy || workZero || undefined} onMouseDown={(e) => e.preventDefault()}>
            {busy ? T.T_MAKING_DRAFT : T.T_MAKE_DRAFT}
          </button>
        </div>
      </form>
    </section>
  );
};

// The revenue account, only when the server asked for one (AM-551 C 4).
const AccountChoice: FC<{ id: string; value: string; error: string; onChange: (v: string) => void }> = ({ id, value, error, onChange }) => {
  const { activeOrgId } = useOrgContext();
  const { accounts } = useAllAccounts('owner', activeOrgId);
  const revenue = accounts.filter((a) => a.type === 'revenue' && a.is_active);
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-800">
        {T.T_INV_ACCOUNT}
      </label>
      <select id={id} className={`${fieldCls} mt-1`} value={value} aria-invalid={error && !value ? true : undefined} onChange={(e) => onChange(e.target.value)}>
        <option value="" />
        {revenue.map((a) => (
          <option key={a.id} value={a.id}>{`${a.code} · ${a.name}`}</option>
        ))}
      </select>
      {error && !value && <p className="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  );
};

// A typed quantity as it is sent, or null when it is not a number.
const readOk = (raw: string): string | null => {
  const r = readQuantity(raw);
  return r.ok ? r.text : null;
};
const keyOf = (q: Quantity[], issueDate: string | null) => JSON.stringify([q, issueDate]);
