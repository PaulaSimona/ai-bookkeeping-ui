// /accounting/estimates/<id>/client/<n> (CON-3U commit 4) — a version as the
// client sees it (the frozen page of client/), then "Download the PDF".
// Until the company's words are confirmed the page is not read: the words
// box comes first ("Use these words"), and the page is read after it. The
// font's misses (cannot_print) are named above the button; the PDF is still
// possible. A replaced version says "Replaced by V<n>" before the download.
//
// Calls: GET settings/client-terms/, GET estimates/<id>/ (which version is in
// force), then GET versions/<n>/client/ once the words are confirmed; the PDF:
// one GET client.pdf as a blob (its address released after the download).
import { useEffect, useId, useRef, useState, type FC } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { useOrgNow } from '@/hooks/useOrgNow';
import { downloadClientPdf, readClientPage, readEstimate, type ClientPage as Page, type Estimate, type Res } from '@/hooks/useEstimates';
import { Banner, button2Cls, buttonCls, money } from '@/views/accounting/construction/parts';
import { estimatePath } from './EstimatesListPage';
export { clientPath } from './EstimatesListPage';
import { inForceOf } from './EstimatePage';
import { longDay, plain } from './format';
import { TermsBox, useTerms } from './TermsBox';
import * as T from './texts';

export const ClientPage: FC = () => {
  const { estimateId = '', versionNo = '' } = useParams();
  const no = /^[1-9]\d{0,4}$/.test(versionNo) ? Number(versionNo) : null;
  const orgRef = useOrgNow();
  const terms = useTerms(true);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [page, setPage] = useState<{ value: Page | null; error: string | null; final: boolean } | null>(null);
  const [revision, setRevision] = useState(0);
  const confirmed = terms.terms?.confirmed === true;

  useEffect(() => {
    let cancelled = false;
    void readEstimate(estimateId).then((res: Res) => {
      if (!cancelled && res?.status === 200 && res.data?.id) setEstimate(res.data as Estimate);
    });
    return () => {
      cancelled = true;
    };
  }, [estimateId]);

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
  const replacedBy = row?.status === 'replaced' && standing ? standing.version_no : null;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        {back}
        {no !== null && <h1 className="mt-3 text-2xl font-semibold text-gray-900">{T.clientPageTitle(no)}</h1>}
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
            <TermsBox terms={terms.terms} onConfirmed={(t) => orgRef.current && terms.set(t)} />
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
const Download: FC<{ estimateId: string; no: number; cannotPrint: string[]; replacedBy: number | null; onWordsAgain: () => void }> = ({
  estimateId,
  no,
  cannotPrint,
  replacedBy,
  onWordsAgain,
}) => {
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
      <button type="button" className={buttonCls} aria-disabled={busy} aria-describedby={notes.length ? noteId : undefined} onClick={() => void download()}>
        {busy ? T.T_DOWNLOADING : T.T_DOWNLOAD_PDF}
      </button>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
};

// The page as the client holds it: only what client_page.build copied.
export const ClientSheet: FC<{ page: Page }> = ({ page }) => {
  const c = page.company;
  const address = [c.street_address, [c.city, c.province_state, c.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const t = page.terms;
  const dates: [string, string][] = [
    [T.T_DATE_LABEL, longDay(page.estimate_date)],
    [T.T_VALID_LABEL, longDay(page.price_valid_until)],
    [T.T_START_LABEL, longDay(page.planned_start)],
  ];
  const lines = (...xs: (string | null | undefined)[]) => xs.filter(Boolean) as string[];
  return (
    <Card padding className="mt-4">
      <article aria-label={`${page.number} V${page.version_no}`} className="text-sm text-gray-900">
        <header className="flex flex-wrap justify-between gap-4 border-b border-gray-200 pb-4">
          <div>
            <p className="text-lg font-semibold">{c.name}</p>
            {lines(address, c.phone).map((l) => (
              <p key={l} className="text-gray-700">
                {l}
              </p>
            ))}
          </div>
          <div className="text-right">
            <p className="text-lg font-semibold">
              {T.T_ESTIMATE_LABEL} {page.number} V{page.version_no}
            </p>
            <dl className="mt-1 space-y-0.5">
              {dates
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="flex justify-end gap-2">
                    <dt className="text-gray-600">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>
          </div>
        </header>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>{lines(page.client.name, page.client.contact).map((l) => <p key={l}>{l}</p>)}</div>
          <div>{lines(page.job_name, page.site_address).map((l) => <p key={l}>{l}</p>)}</div>
          <div>{lines(page.estimator.name, page.estimator.phone, page.estimator.email).map((l) => <p key={l}>{l}</p>)}</div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-gray-200 text-left text-xs font-medium text-gray-600">
              <tr>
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
        <dl className="ml-auto mt-4 max-w-xs space-y-1">
          {[
            [T.totalBefore(page.tax_label), page.contract_amount, false],
            [page.tax_label || T.T_TAX, page.tax_amount, false],
            [T.totalWith(page.tax_label), page.total_with_tax, true],
          ].map(([k, v, strong]) => (
            <div key={String(k)} className={`flex justify-between gap-3 ${strong ? 'font-semibold' : ''}`}>
              <dt>{k}</dt>
              <dd className="tabular-nums">{money(String(v))}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 space-y-2 border-t border-gray-200 pt-4 text-gray-800">
          {t.included_text && (
            <p>
              <span className="font-medium">{T.T_INCLUDED}: </span>
              {t.included_text}
            </p>
          )}
          {t.not_included_text && (
            <p>
              <span className="font-medium">{T.T_NOT_INCLUDED}: </span>
              {t.not_included_text}
            </p>
          )}
          {lines(
            t.valid_days ? T.validDays(t.valid_days) : null,
            t.payment_days ? T.paymentDays(t.payment_days) : null,
            t.holdback_percent ? T.holdbackOf(`${plain(t.holdback_percent)}%`) : null,
            t.taxes,
            t.extra_work,
            t.acceptance,
          ).map((l) => (
            <p key={l}>{l}</p>
          ))}
        </div>
      </article>
    </Card>
  );
};
