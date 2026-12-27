// The cost per hour of a person or a machine (CON-1 screens): today's rate,
// a new rate from a date, and the earlier rates. Read only while the block is
// on screen; held in its own state, so leaving drops it. Money is the
// server's string, right-aligned, never a number. The rate typed is sent as
// typed: the server checks it and its words are shown under the field.
import { useEffect, useId, useRef, useState, type FC, type FormEvent, type ReactNode } from 'react';
import { type Rates, useRates } from '@/hooks/useConstructionSetup';
import { formatIsoDate } from '@/utils/dates';
import { Banner, button2Cls, Field, fieldCls, Hidden, money, readSetupRefusal, useFocusFirstError, useOneWrite } from './parts';

type AddRate = (body: { rate: string; effective_from?: string }) => Promise<unknown>;

export const todayRateText = (rates: Rates | null): string =>
  rates?.inForce ? `${money(rates.inForce.rate)} an hour` : 'No rate yet';

// `subjectId`: the id of the visible name of the person or machine (R-4: the
// form is named by aria-labelledby, never by an aria-label with the name).
// `onSaved`: after a new rate (R-3: the crews are read again). `reveal`: the
// block scrolls into view and its heading takes the focus once (AM-475 4).
export const RatesBlock: FC<{
  url: string;
  subjectId: string;
  addRate: AddRate;
  note: ReactNode;
  onSaved?: () => void;
  reveal?: boolean;
  onRevealed?: () => void;
}> = ({ url, subjectId, addRate, note, onSaved, reveal = false, onRevealed }) => {
  const { rates, error, isLoading, refetch } = useRates(url);
  const [rate, setRate] = useState('');
  const [from, setFrom] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const formRef = useFocusFirstError(fields);
  const wordsId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!reveal) return;
    headingRef.current?.scrollIntoView?.({ block: 'start' });
    headingRef.current?.focus();
    onRevealed?.();
  }, [reveal, onRevealed]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const typed = rate.trim();
    if (!typed) return;
    setFields({});
    setBanner(null);
    setSaved(null);
    const body: { rate: string; effective_from?: string } = { rate: typed };
    if (from) body.effective_from = from;
    const res = (await run(() => addRate(body))) as { status?: number; data?: unknown } | null | 'busy';
    if (res === 'busy') return;
    if (res?.status === 201) {
      setRate('');
      setFrom('');
      setSaved('The new rate is saved.');
      refetch();
      onSaved?.();
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not save the rate.', ['rate', 'effective_from']);
    setFields(refusal.fields);
    setBanner(refusal.banner);
  };

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_16rem]">
      <div className="min-w-0">
        <h4 ref={headingRef} tabIndex={-1} className="scroll-mt-4 text-sm font-semibold text-gray-900">
          Cost per hour
        </h4>
        {isLoading ? (
          <p className="mt-1 text-sm text-gray-500">Loading…</p>
        ) : (
          <p className="mt-1 text-sm text-gray-900">
            <span className="tabular-nums">{todayRateText(rates)}</span>
            {rates?.inForce && (
              <span className="text-gray-500">{` since ${formatIsoDate(rates.inForce.effective_from)}`}</span>
            )}
          </p>
        )}
        <Banner text={error} />

        <form ref={formRef} onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2" aria-labelledby={`${wordsId} ${subjectId}`}>
          <Hidden id={wordsId}>New rate for</Hidden>
          <Field label="New rate (dollars an hour)" error={fields.rate}>
            {(p) => (
              <input
                {...p}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                className={`${fieldCls} text-right tabular-nums`}
                value={rate}
                disabled={busy}
                onChange={(e) => setRate(e.target.value)}
              />
            )}
          </Field>
          <Field label="New rate from" error={fields.effective_from} hint="Leave it empty for today.">
            {(p) => (
              <input
                {...p}
                type="date"
                className={fieldCls}
                value={from}
                disabled={busy}
                onChange={(e) => setFrom(e.target.value)}
              />
            )}
          </Field>
          <div className="sm:col-span-2">
            <Banner text={banner} className="mb-3" />
            <button type="submit" className={button2Cls} disabled={busy || !rate.trim()}>
              Save the rate
            </button>
          </div>
        </form>
        {saved && (
          <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {saved}
          </p>
        )}

        {rates && rates.history.length > 0 && (
          <table className="mt-4 w-full text-sm">
            <caption className="text-left text-sm font-semibold text-gray-900">All rates, newest first</caption>
            <thead>
              <tr className="border-b border-gray-100 text-[11px] uppercase tracking-[0.06em] text-gray-600">
                <th scope="col" className="py-2 text-left font-semibold">
                  From
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  Cost per hour
                </th>
              </tr>
            </thead>
            <tbody>
              {rates.history.map((row) => (
                <tr key={row.id} className="border-b border-gray-50 last:border-0">
                  <td className="py-2 text-gray-700">{formatIsoDate(row.effective_from)}</td>
                  <td className="py-2 text-right tabular-nums text-gray-900">{money(row.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <aside className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-700">{note}</aside>
    </div>
  );
};
