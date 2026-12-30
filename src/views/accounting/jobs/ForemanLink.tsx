// CON-6O commit 2 — the foreman's link at the foreman's name (AM-542 D 5):
// "Copy link", on a phone also "Text the link" (the messages app with his
// number and "Hi <first name>, here is your link for daily reports: <link>"),
// and behind "More": "New link" ("<First name>'s old link will stop working.")
// and "Stop this link", each asked first. Nothing is asked of the server
// before a press; no link yet: "Copy link" makes one. When the clipboard
// refuses, the link stands in a field to copy by hand. 503
// links_not_configured: "The foreman's link is not switched on yet."
//
// CON-6R (AM-556 C 2): "E-mail the link" first when he has an address (the
// server sends it; "E-mailed to Dave."); after Copy link: "Link copied. Paste
// it into a message to Dave."
//
// The link is never kept, logged or put into an address of ours (see
// useForemanLink). No aria-label carries a name (Sentry keeps aria-label).
import { useEffect, useId, useRef, useState, type FC } from 'react';
import type { JobPerson } from '@/hooks/useJobs';
import { useOrgNow } from '@/hooks/useOrgNow';
import { cancelLink, copyAtPress, fetchLink, mailLink, smsDoor, smsUrl, type EmailResult, type LinkResult, type StopResult } from '@/hooks/useForemanLink';
import { ConfirmDialog, button2Cls, fieldCls, useOneWrite } from '@/views/accounting/construction/parts';
import * as L from './reportTexts';

type Said = { words: string; bad: boolean } | null;

export const ForemanLink: FC<{ person: JobPerson }> = ({ person }) => {
  const orgRef = useOrgNow();
  const { busy, run } = useOneWrite();
  const [said, setSaid] = useState<Said>(null);
  // Only when the clipboard refused it: the link, to copy by hand.
  const [byHand, setByHand] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState<'new' | 'stop' | null>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  const first = L.firstName(person.full_name);
  const labelId = useId();

  useEffect(() => {
    if (!byHand) return;
    fieldRef.current?.focus();
    fieldRef.current?.select();
  }, [byHand]);

  const wordsOf = (r: Exclude<LinkResult | StopResult | EmailResult, null>): Said => {
    if (r.kind === 'off') return { words: L.T_LINKS_OFF, bad: true };
    if (r.kind === 'lost') return { words: L.T_LINK_LOST, bad: true };
    if (r.kind === 'refused') return { words: r.words ?? L.T_LINK_FAILED, bad: true };
    return null;
  };

  // Copy (or, with `fresh`, a new link copied). The clipboard write starts here, in the press.
  const copy = async (fresh: boolean) => {
    if (busy) return;
    const org = orgRef.current;
    const keep = () => orgRef.current === org && org !== null;
    const clip = copyAtPress();
    setSaid(null);
    setByHand(null);
    const got = (await run(() => fetchLink(person.id, fresh, keep))) as LinkResult | 'busy';
    if (got === 'busy') return clip.give(null);
    if (!got || got.kind !== 'link') {
      clip.give(null);
      if (got) {
        setAsking(null);
        setSaid(wordsOf(got));
      }
      return;
    }
    clip.give(got.link);
    const copied = await clip.done;
    if (!keep()) return;
    setAsking(null);
    if (copied) setSaid({ words: [fresh ? L.T_NEW_COPIED : L.copiedFor(first), got.note].filter(Boolean).join(' '), bad: false });
    else {
      setByHand(got.link);
      setSaid({ words: [L.T_COPY_BY_HAND, got.note].filter(Boolean).join(' '), bad: false });
    }
  };

  const email = async () => {
    if (busy) return;
    const org = orgRef.current;
    const keep = () => orgRef.current === org && org !== null;
    setSaid(null);
    setByHand(null);
    const got = (await run(() => mailLink(person.id, keep))) as EmailResult | 'busy';
    if (got === 'busy' || !got) return;
    setSaid(got.kind === 'sent' ? { words: L.emailed(first), bad: false } : wordsOf(got));
  };

  const text = async () => {
    if (busy) return;
    const org = orgRef.current;
    const keep = () => orgRef.current === org && org !== null;
    setSaid(null);
    setByHand(null);
    const got = (await run(() => fetchLink(person.id, false, keep))) as LinkResult | 'busy';
    if (got === 'busy' || !got) return;
    if (got.kind !== 'link') return setSaid(wordsOf(got));
    smsDoor.open(smsUrl(person.phone, L.smsBody(first, got.link)));
  };

  const stop = async () => {
    if (busy) return;
    const org = orgRef.current;
    const keep = () => orgRef.current === org && org !== null;
    setByHand(null);
    const got = (await run(() => cancelLink(person.id, keep))) as StopResult | 'busy';
    if (got === 'busy' || !got) return;
    setAsking(null);
    setSaid(got.kind === 'stopped' ? { words: L.T_STOPPED, bad: false } : wordsOf(got));
  };

  return (
    <div className="mt-2">
      <p id={labelId} className="text-xs text-gray-600">
        {L.T_LINK_LABEL}
      </p>
      <div role="group" aria-labelledby={labelId} className="mt-1 flex flex-wrap gap-2">
        {person.email && (
          <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => void email()}>
            {L.T_EMAIL_LINK}
          </button>
        )}
        <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => void copy(false)}>
          {L.T_COPY_LINK}
        </button>
        <button type="button" className={`${button2Cls} md:hidden`} aria-disabled={busy} onClick={() => void text()}>
          {L.T_TEXT_LINK}
        </button>
        <button ref={moreRef} type="button" className={button2Cls} aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          {L.T_MORE}
        </button>
      </div>
      {menu && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => !busy && setAsking('new')}>
            {L.T_NEW_LINK}
          </button>
          <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => !busy && setAsking('stop')}>
            {L.T_STOP_LINK}
          </button>
        </div>
      )}
      {said && (
        <p role={said.bad ? 'alert' : 'status'} className={`mt-2 text-sm ${said.bad ? 'text-red-700' : 'text-green-800'}`}>
          {said.words}
        </p>
      )}
      {byHand && (
        <input
          ref={fieldRef}
          type="text"
          readOnly
          className={`${fieldCls} mt-2 font-mono text-sm`}
          aria-label={L.T_LINK_FIELD}
          value={byHand}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
      {asking === 'new' && (
        <ConfirmDialog
          title={L.T_NEW_TITLE}
          confirmLabel={L.T_NEW_LINK}
          busy={busy}
          error={null}
          onConfirm={() => void copy(true)}
          onClose={() => setAsking(null)}
          returnFocusTo={moreRef}
        >
          <p>{L.oldStops(first)}</p>
        </ConfirmDialog>
      )}
      {asking === 'stop' && (
        <ConfirmDialog
          title={L.T_STOP_TITLE}
          confirmLabel={L.T_STOP_LINK}
          busy={busy}
          error={null}
          onConfirm={() => void stop()}
          onClose={() => setAsking(null)}
          returnFocusTo={moreRef}
        >
          <p>{L.linkStops(first)}</p>
        </ConfirmDialog>
      )}
    </div>
  );
};
