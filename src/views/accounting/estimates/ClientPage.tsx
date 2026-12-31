// /accounting/estimates/<id>/client/<n> (CON-3U commit 4) — a version as the
// client sees it (the frozen page of client/), then "Download the PDF".
// Until the company's words are confirmed the page is not read: the words
// box comes first ("Use these words"), and the page is read after it. The
// font's misses (cannot_print) are named above the button; the PDF is still
// possible. A replaced version says "Replaced by V<n>" before the download.
//
// CON-3EU (AM-567 B): the version in force has "E-mail to the client" first,
// blue, and the PDF second; under them what was sent, to whom and when. An
// older server (no client_email, no emails): only the PDF, as before.
//
// Calls: GET settings/client-terms/, GET estimates/<id>/ (which version is in
// force), then GET versions/<n>/client/ once the words are confirmed; the PDF:
// one GET client.pdf as a blob (its address released after the download). The
// e-mail: the estimate read again when the window opens, one POST
// versions/<n>/email/, and the quiet reads after it (useQuietReads; at once too
// when no answer came, and before the next press after that; CON-3EV).
import { useCallback, useEffect, useId, useRef, useState, type FC, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { useOrgNow } from '@/hooks/useOrgNow';
import { companyToday, useConstructionSettings } from '@/hooks/useConstructionSetup';
import { downloadClientPdf, readClientPage, readEstimate, rereadEstimate, type ClientPage as Page, type Estimate, type EstimateEmail, type Res } from '@/hooks/useEstimates';
import { Banner, button2Cls, buttonCls, money } from '@/views/accounting/construction/parts';
import { estimatePath } from './EstimatesListPage';
export { clientPath } from './EstimatesListPage';
import { inForceOf } from './EstimatePage';
import { EmailLine, EmailWindow, lineOf, useQuietReads, wasSent, withNew, type LostPress } from './EmailParts';
import { before, longDay, plain } from './format';
import { TermsBox, useTerms } from './TermsBox';
import * as T from './texts';

export const ClientPage: FC = () => {
  const { estimateId = '', versionNo = '' } = useParams();
  const no = /^[1-9]\d{0,4}$/.test(versionNo) ? Number(versionNo) : null;
  const orgRef = useOrgNow();
  const terms = useTerms(true);
  const { settings } = useConstructionSettings(true);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [page, setPage] = useState<{ value: Page | null; error: string | null; final: boolean } | null>(null);
  const [revision, setRevision] = useState(0);
  const confirmed = terms.terms?.confirmed === true;
  // F-10: after "Use these words" the box gives way to the page: the focus goes to its heading.
  const heading = useRef<HTMLHeadingElement>(null);
  // "Open V2" (AM-570 5): the page of another version, the same: to its heading.
  const shownNo = useRef(no);
  useEffect(() => {
    if (shownNo.current !== no) heading.current?.focus();
    shownNo.current = no;
  }, [no]);

  // When the last read (answered or failed) went out.
  const [readAt, setReadAt] = useState(0);
  // The reads are numbered: an older one that answers late changes nothing.
  const asked = useRef(0);
  const newest = useRef(0);
  useEffect(() => {
    let cancelled = false;
    const mine = (asked.current += 1);
    const started = Date.now();
    void readEstimate(estimateId).then((res: Res) => {
      if (cancelled || mine < newest.current || res?.status !== 200 || !res.data?.id) return;
      newest.current = mine;
      setEstimate(res.data as Estimate);
      setReadAt(started);
    });
    return () => {
      cancelled = true;
    };
  }, [estimateId]);

  // Quietly: the page keeps what it shows until a good answer comes.
  const reread = useCallback(async (): Promise<Estimate | null> => {
    const org = orgRef.current;
    if (!org) return null;
    const mine = (asked.current += 1);
    const started = Date.now();
    const res: Res = await Promise.resolve(rereadEstimate(estimateId)).catch(() => undefined);
    if (orgRef.current !== org) return null;
    setReadAt((at) => Math.max(at, started));
    if (res?.status !== 200 || res.data?.id !== estimateId) return null;
    if (mine > newest.current) {
      newest.current = mine;
      setEstimate(res.data as Estimate);
    }
    return res.data as Estimate;
  }, [estimateId, orgRef]);
  // A press without an answer: kept here, for the next press (AM-570 4).
  const [lost, setLost] = useState<LostPress | null>(null);
  useQuietReads(
    estimate?.emails,
    readAt,
    () => {
      void reread();
      return true;
    },
    lost && !wasSent(lost, estimate?.emails ?? []) ? `${lost.at} ${lost.tries}` : '',
  );
  const taken = useCallback((email: EstimateEmail) => {
    // A read that went out before the server took it does not know it.
    newest.current = asked.current;
    setEstimate((now) => (now ? { ...now, emails: withNew(now.emails, email) } : now));
  }, []);

  // The page is read only once the words are confirmed, and again after each confirmation.
  const confirmedAt = terms.terms?.confirmed_at ?? null;
  useEffect(() => {
    if (!confirmed || no === null) return;
    let cancelled = false;
    setPage(null);
    void readClientPage(estimateId, no).then((res: Res) => {
      if (cancelled || res === null) return;
      if (res?.status === 200 && res.data?.number) setPage({ value: res.data as Page, error: null, final: false });
      else {
        const words = typeof res?.data?.detail === 'string' && res?.status !== undefined && res.status < 500 ? res.data.detail : T.T_CLIENT_PAGE_FAILED;
        setPage({ value: null, error: words, final: res?.status === 404 || res?.status === 409 });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [confirmed, confirmedAt, estimateId, no, revision]);

  const back = (
    <Link to={estimatePath(estimateId)} className="text-sm font-medium text-[var(--color-primary)] underline-offset-2 hover:underline">
      {T.T_BACK_TO_ESTIMATE}
    </Link>
  );
  const row = estimate?.versions.find((v) => v.version_no === no) ?? null;
  const standing = estimate ? inForceOf(estimate.versions) : null;
  const mail = estimate && row && typeof estimate.client_email === 'string' && Array.isArray(estimate.emails) ? { clientEmail: estimate.client_email, emails: estimate.emails } : null;
  const until = page?.value?.price_valid_until ?? null;
  const replacedBy = row?.status === 'replaced' && standing ? standing.version_no : null;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        {back}
        {no !== null && (
          <h1 ref={heading} tabIndex={-1} className="mt-3 text-2xl font-semibold text-gray-900 outline-none">
            {T.clientPageTitle(no)}
          </h1>
        )}
        {no === null ? (
          <Banner text="Not found." />
        ) : !terms.terms ? (
          terms.error ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Banner text={terms.error} className="" />
              <button type="button" className={button2Cls} onClick={terms.reload}>
                {T.T_TRY_AGAIN}
              </button>
            </div>
          ) : (
            <p className="mt-4 text-sm text-gray-500">Loading…</p>
          )
        ) : !confirmed ? (
          <div className="mt-4">
            <TermsBox
              terms={terms.terms}
              onConfirmed={(t) => {
                if (!orgRef.current) return;
                terms.set(t);
                heading.current?.focus();
              }}
            />
          </div>
        ) : !page ? (
          <p className="mt-4 text-sm text-gray-500">Loading…</p>
        ) : page.value ? (
          <>
            <Download
              estimateId={estimateId}
              no={no}
              cannotPrint={page.value.cannot_print}
              replacedBy={replacedBy}
              onWordsAgain={() => terms.reload()}
              canEmail={!!mail && row?.status !== 'replaced'}
              line={mail && row ? lineOf(mail.emails, no, row.status) : null}
              readAt={readAt}
              window={(close) =>
                mail && (
                  <EmailWindow
                    estimateId={estimateId}
                    no={no}
                    emails={mail.emails}
                    clientEmail={mail.clientEmail}
                    note={until && before(until, companyToday(settings)) ? T.estimateWasValid(longDay(until)) : null}
                    replacedBy={replacedBy}
                    lost={lost}
                    onLost={setLost}
                    onClose={close}
                    onTaken={taken}
                    onWordsAgain={() => terms.reload()}
                    reread={reread}
                  />
                )
              }
            />
            <ClientSheet page={page.value} />
          </>
        ) : (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Banner text={page.error} className="" />
            {!page.final && (
              <button type="button" className={button2Cls} onClick={() => setRevision((r) => r + 1)}>
                {T.T_TRY_AGAIN}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// "Download the PDF": the server's words when it says no. Not confirmed after
// all (the words changed meanwhile): the words are read again, so the box
// comes back in place of the page.
//
// "E-mail to the client" (AM-567 B 1) before it, while the version is in force;
// the open window stays when a read says the version was replaced meanwhile:
// the server's words stand in it. The focus comes back to its button, or to
// the PDF's when it is gone.
const Download: FC<{
  estimateId: string;
  no: number;
  cannotPrint: string[];
  replacedBy: number | null;
  onWordsAgain: () => void;
  canEmail: boolean;
  line: EstimateEmail | null;
  readAt: number;
  window: (close: () => void) => ReactNode;
}> = ({
  estimateId,
  no,
  cannotPrint,
  replacedBy,
  onWordsAgain,
  canEmail,
  line,
  readAt,
  window: emailWindow,
}) => {
  const [emailing, setEmailing] = useState(false);
  const emailRef = useRef<HTMLButtonElement>(null);
  const pdfRef = useRef<HTMLButtonElement>(null);
  const wasEmailing = useRef(false);
  useEffect(() => {
    if (wasEmailing.current && !emailing) (emailRef.current ?? pdfRef.current)?.focus();
    wasEmailing.current = emailing;
  }, [emailing]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const orgRef = useOrgNow();
  const noteId = useId();
  const download = async () => {
    if (inFlight.current) return;
    const org = orgRef.current;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const file = await downloadClientPdf(estimateId, no, () => !!org && orgRef.current === org);
      if (!file || file.ok) return;
      if (file.code === 'client_terms_not_confirmed') onWordsAgain();
      setError(file.detail ?? T.T_FILE_FAILED);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const notes = [replacedBy !== null ? T.replacedBy(replacedBy) : null, cannotPrint.length ? T.cannotPrint(cannotPrint) : null].filter(Boolean) as string[];
  return (
    <div className="mt-4 rounded-xl border border-gray-200 bg-white p-4 print:hidden">
      {notes.length > 0 && (
        <div id={noteId} className="mb-3 space-y-1">
          {notes.map((n) => (
            <p key={n} className="text-sm font-medium text-amber-900">
              {n}
            </p>
          ))}
        </div>
      )}
      <div className={canEmail ? 'flex flex-col gap-2 sm:flex-row' : undefined}>
        {canEmail && (
          <button key="email" ref={emailRef} type="button" className={buttonCls} aria-describedby={notes.length ? noteId : undefined} onClick={() => setEmailing(true)}>
            {T.T_EMAIL_CLIENT}
          </button>
        )}
        <button
          key="pdf"
          ref={pdfRef}
          type="button"
          className={canEmail ? button2Cls : buttonCls}
          aria-disabled={busy}
          aria-describedby={notes.length ? noteId : undefined}
          onClick={() => void download()}
        >
          {busy ? T.T_DOWNLOADING : T.T_DOWNLOAD_PDF}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      <div role="status">{line && <EmailLine email={line} readAt={readAt} className="mt-3 text-sm" />}</div>
      {emailing && emailWindow(() => setEmailing(false))}
    </div>
  );
};

// The page as the client holds it: only what client_page.build copied, in
// the order and the words the PDF prints them (estimate_pdf.build_flowables;
// AM-510 A): the company, "ESTIMATE — <number> V<n>", the client and the
// estimator, the items, the totals, "Included in the price" and "Not
// included", "Terms" (the payment sentence, the taxes, the extra work), and
// "Client acceptance" with its sentence and the eight lines to fill in on
// paper. A fact the server left empty is not shown (the PDF's empty "Phone"
// is CON-3b's). The lines are drawn for the eye only: each word is read once.
export const ClientSheet: FC<{ page: Page }> = ({ page }) => {
  const c = page.company;
  const locality = [c.city, c.province_state, c.postal_code].filter(Boolean).join(' ');
  const t = page.terms;
  const facts = (pairs: [string, string | null | undefined][]) => pairs.filter(([, v]) => v) as [string, string][];
  const left = facts([
    [T.T_PDF_CLIENT, page.client.name],
    [T.T_PDF_CONTACT, page.client.contact],
    [T.T_PDF_JOB, page.job_name],
    [T.T_PDF_SITE, page.site_address],
    [T.T_PDF_START, longDay(page.planned_start)],
  ]);
  const right = facts([
    [T.T_PDF_ESTIMATOR, page.estimator.name],
    [T.T_PDF_PHONE, page.estimator.phone],
    [T.T_PDF_EMAIL, page.estimator.email],
    [T.T_PDF_DATE, longDay(page.estimate_date)],
    [T.T_PDF_VALID, longDay(page.price_valid_until)],
  ]);
  const totals: [string, string, boolean][] = page.tax_label
    ? [
        [T.totalBefore(page.tax_label), page.contract_amount, false],
        [page.tax_label, page.tax_amount, false],
        [T.totalWith(page.tax_label), page.total_with_tax, true],
      ]
    : [[T.T_TOTAL, page.total_with_tax, true]];
  const heading = 'text-base font-semibold text-gray-900';
  return (
    <Card padding className="mt-4">
      <article aria-label={`${page.number} V${page.version_no}`} className="text-sm text-gray-900">
        <p className="text-xl font-semibold">{c.name}</p>
        {[c.street_address, locality, c.phone].filter(Boolean).map((l) => (
          <p key={l} className="text-gray-700">
            {l}
          </p>
        ))}
        <h2 className="mt-4 text-lg font-semibold">{T.pdfHeading(page.number, page.version_no)}</h2>
        <div className="mt-3 grid gap-x-8 gap-y-1 sm:grid-cols-2">
          {[left, right].map((pairs, n) => (
            <dl key={n} className="space-y-1">
              {pairs.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[7rem_1fr] gap-2">
                  <dt className="text-gray-600">{k}</dt>
                  <dd className="break-words">{v}</dd>
                </div>
              ))}
            </dl>
          ))}
        </div>
        {/* From 640 px: the table as the PDF prints it. A phone is too narrow for its six
            columns: there each item is one block with the same words and numbers (below). */}
        <div className="mt-4 hidden overflow-x-auto sm:block">
          <table className="w-full">
            <thead className="border-b border-gray-900 text-left text-xs font-semibold text-gray-700">
              <tr>
                <th scope="col" className="py-2 pr-3">
                  {T.T_PDF_ITEM}
                </th>
                <th scope="col" className="py-2 pr-3">
                  {T.T_DESCRIPTION}
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  {T.T_QUANTITY}
                </th>
                <th scope="col" className="py-2 pr-3">
                  {T.T_UNIT}
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  {T.T_COL_UNIT_PRICE}
                </th>
                <th scope="col" className="py-2 text-right">
                  {T.T_TOTAL}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {page.items.map((i, n) => (
                <tr key={n}>
                  <th scope="row" className="py-2 pr-3 text-left font-normal tabular-nums">
                    {n + 1}
                  </th>
                  <td className="py-2 pr-3">{i.description}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{plain(i.quantity)}</td>
                  <td className="py-2 pr-3">{i.unit}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{money(i.unit_price)}</td>
                  <td className="py-2 text-right tabular-nums">{money(i.item_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ol className="mt-4 divide-y divide-gray-100 border-t border-gray-900 sm:hidden">
          {page.items.map((i, n) => (
            <li key={n} className="py-2">
              <div className="flex justify-between gap-3">
                <span>
                  <span className="mr-1 text-gray-500">
                    {T.T_PDF_ITEM} {n + 1}
                  </span>
                  {i.description}
                </span>
                <span className="shrink-0 tabular-nums">{money(i.item_total)}</span>
              </div>
              <p className="mt-0.5 text-xs tabular-nums text-gray-600">
                {T.T_QUANTITY} {plain(i.quantity)} {i.unit} · {T.T_COL_UNIT_PRICE} {money(i.unit_price)}
              </p>
            </li>
          ))}
        </ol>
        <dl className="ml-auto mt-4 max-w-xs space-y-1">
          {totals.map(([k, v, strong]) => (
            <div key={k} className={`flex justify-between gap-3 ${strong ? 'border-t border-gray-900 pt-1 font-semibold' : ''}`}>
              <dt>{k}</dt>
              <dd className="tabular-nums">{money(v)}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <section>
            <h3 className={heading}>{T.T_INCLUDED}</h3>
            <p className="mt-1 whitespace-pre-line text-gray-800">{t.included_text}</p>
          </section>
          <section>
            <h3 className={heading}>{T.T_NOT_INCLUDED}</h3>
            <p className="mt-1 whitespace-pre-line text-gray-800">{t.not_included_text}</p>
          </section>
        </div>
        <section className="mt-5">
          <h3 className={heading}>{T.T_PDF_TERMS}</h3>
          <div className="mt-1 space-y-1 text-gray-800">
            {[T.paymentSentence(t.payment_days, t.holdback_percent), t.taxes, t.extra_work].map((l, n) => (
              <p key={n}>{l}</p>
            ))}
          </div>
        </section>
        <section className="mt-5 break-inside-avoid">
          <h3 className={heading}>{T.T_PDF_ACCEPTANCE}</h3>
          <p className="mt-1 text-gray-800">{t.acceptance}</p>
          <div className="mt-3 grid gap-6 sm:grid-cols-2">
            {(
              [
                [T.T_SIGN_BY, T.SIGN_LINES],
                [T.T_PO_BY, T.PO_LINES],
              ] as const
            ).map(([title, words]) => (
              <div key={title}>
                <p className="font-semibold">{title}</p>
                <ul className="mt-2 space-y-4">
                  {words.map((word) => (
                    <li key={word} className="flex items-end gap-3">
                      <span className="w-28 shrink-0">{word}</span>
                      <span aria-hidden="true" className="h-5 flex-1 border-b border-gray-500" />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </article>
    </Card>
  );
};
