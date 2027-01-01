// CON-4U commit 1 — "Client accepted, open the job": the acceptance on the
// estimate's own page (/accounting/estimates/<id>?accept=1), three parts in
// one form with one button (AM-481; AM-519).
//
//   1. What the client gave: signed estimate or purchase order (no default),
//      the PO number, the day (the company's today by default, never later),
//      the paper (sent when chosen, named in the acceptance; optional).
//   2. The amount: the version's contract amount before tax, filled in; the
//      holdback and the days to pay shown. Another amount: the server's
//      amount_differs, both figures large, and "Yes, the client accepted $X"
//      (confirm_amount) — never confirmed by itself.
//   3. The job: who it will be for ("The job and its invoices go to …"), the
//      client (a customer of the books as it is; a typed name, also beside a
//      link, is looked for among the customers, added as one, or another is
//      chosen: client_differs asks, confirm_client answers; AM-585 B), the area when the company
//      has areas, the dates, the crew and the people; role and province
//      under "More"; a note.
//
// Under the button, before the press: what happens, and who gets the e-mail
// (or that none is sent, and why). Refusals at their field (the first one in
// focus); reference_taken, projects_off, version_not_current and
// estimate_accepted as sentences above the button with the way on. A lost
// answer reads the estimate: accepted → its project's page, saying so; never
// a second press by itself. Two presses in one moment make one call.
//
// Calls when it opens: crews, people, areas (every page); the customers
// when the client is a typed name (to find it among them, AM-520 A F-7) or
// a customer is to be chosen. The press: one POST accept/ (F-8: tracked in
// memory, so the estimate's page keeps its button off until the answer).
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FC, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { useOrgContext } from '@/context/OrgContext';
import { useOrgNow } from '@/hooks/useOrgNow';
import { useConstructionList } from '@/hooks/useConstructionSetup';
import { createCounterparty } from '@/hooks/useCounterparties';
import { CLIENTS_URL, readEstimate, type Counterparty, type Estimate, type Res } from '@/hooks/useEstimates';
import {
  PROVINCES,
  CLIENTS_PATH,
  PROJECTS_PATH,
  acceptEstimate,
  acceptPending,
  acceptTracked,
  watchAccept,
  codeOf,
  detailOf,
  findEstimateJob,
  findInBooks,
  handJobOver,
  handedOf,
  isJob,
  lostAnswer,
  problemsOf,
  projectPath,
  type AcceptBody,
  type AcceptanceKind,
  type InBooks,
  type ContractRole,
  type Job,
  type VersionTerms,
} from '@/hooks/useJobs';
import { Banner, Field, button2Cls, buttonCls, fieldCls, labelCls, linkCls, money, useFocusFirstError, useOneWrite } from '@/views/accounting/construction/parts';
import { PeopleFields, emailWords, useJobLists, type PeopleValues } from './PeopleFields';
import { PaperPicker, keptOf, usePaper } from './PaperParts';
import * as T from './texts';

// The fields the form has; a problem of another field goes to the banner.
const FORM_FIELDS = [
  'acceptance_kind', 'client_po', 'acceptance_date', 'acceptance_file_id', 'contract_amount', 'client_id', 'area_id',
  'start_date', 'finish_date', 'crew_id', 'foreman_id', 'superintendent_id', 'project_manager_id',
  'contract_role', 'province', 'note',
];
const MORE_FIELDS = ['contract_role', 'province'];
// The refusals said as a sentence above the button, each with its way on.
const WAY_CODES = ['reference_taken', 'projects_off', 'version_not_current', 'estimate_accepted'] as const;
type WayCode = (typeof WAY_CODES)[number];

// "80,452.00", "$80452", " 80452.5 " → "80452.00"-like text the server reads;
// anything else goes as typed and the server answers in its words.
// CON-14e (AM-539 B 2, B 3): spaces of every kind and "$" are taken off. One
// comma, no dot, and one or two digits after it: the comma is the decimal
// mark ("54 510,50" → 54510.50, "54510,5" → 54510.5). Any other comma is a
// thousands mark, as before ("54,510" → 54510, "1,2,3" → 123). A dot at the
// end is taken off ("54510." → 54510).
export const amountOf = (typed: string): string => {
  const plain = typed.replace(/[\s$]/gu, '');
  const dotted = /^[^.,]*,\d{1,2}$/u.test(plain) ? plain.replace(',', '.') : plain.replace(/,/gu, '');
  return dotted.replace(/\.$/u, '');
};

// CON-14d (AM-533 A, AM-534 A): "The client accepted" is a money field. It
// shows the amount as every amount on the page ($54,510.00), also while it has
// the focus; typed text stands as typed, and on leaving the field a right
// amount is shown as money again. Only digits, one decimal point, and the
// comma, dollar sign and spaces of a pasted amount go in (a minus too, so that
// it is said); any other character leaves the field as it was. What is sent is
// still the plain decimal text (amountOf).
export const AMOUNT_CHARS = /^[\d.,$\s-]*$/u;
// What may stand in the field while typed: those characters, at most one dot,
// and no comma after the dot ("1.234,56" does not go in).
export const amountTakes = (typed: string): boolean =>
  AMOUNT_CHARS.test(typed) && (typed.match(/\./g) ?? []).length <= 1 && !/\.[^.]*,/u.test(typed);
export const amountProblem = (typed: string): string | null => {
  const raw = amountOf(typed);
  if (!raw) return T.T_AMOUNT_NEEDED;
  if (raw.includes('-')) return /^-\d*\.?\d*$/.test(raw) && /\d/.test(raw) ? T.T_AMOUNT_MIN : T.T_AMOUNT_INVALID;
  if (!/^\d*\.?\d*$/.test(raw) || !/\d/.test(raw)) return T.T_AMOUNT_INVALID;
  if (/\.\d{3,}$/.test(raw)) return T.T_AMOUNT_PLACES;
  if (!/[1-9]/.test(raw)) return T.T_AMOUNT_MIN;
  return null;
};
// A right amount as money; anything else as typed.
const asMoney = (typed: string): string => (amountProblem(typed) ? typed : money(amountOf(typed).replace(/^\./, '0.')));
const sameAmount = (a: string, b: string) => {
  const n = (x: string) => {
    const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amountOf(x));
    return m ? `${m[1].replace(/^0+(?=\d)/, '')}.${(m[2] ?? '').padEnd(2, '0')}` : null;
  };
  return n(a) !== null && n(a) === n(b);
};

type Sent =
  | { kind: 'none' }
  | { kind: 'checking' }
  | { kind: 'notSaved' }
  | { kind: 'checkFailed' }
  | { kind: 'way'; code: WayCode; words: string; job?: Job | null };

// The estimate's customer, as the page found it in the customers' list
// (AM-520 A F-1): its name, still loading, not there any more, or not read.
export type ClientShown = { state: 'loading' } | { state: 'name'; name: string } | { state: 'missing' } | { state: 'failed' };

// A typed name and a customer's name are one name when capitals and spaces
// do not count (AM-520 A F-7; the books refuse a second one, iexact).
const sameName = (a: string, b: string) => a.replace(/\s+/gu, ' ').trim().toLowerCase() === b.replace(/\s+/gu, ' ').trim().toLowerCase();

// AM-588 B 2: a question of the server comes into sight, its whole box, and
// its sentence takes the focus.
const intoSight = (sentence: HTMLElement | null) => {
  if (!sentence) return;
  sentence.parentElement?.scrollIntoView?.({ block: 'center' });
  // A box higher than the window: its sentence is what has to be seen.
  sentence.scrollIntoView?.({ block: 'nearest' });
  sentence.focus({ preventScroll: true });
};

// F-8: an acceptance of this estimate on its way (from this form or one that
// is gone): the page and the form keep the button off until the answer.
export const useAcceptPending = (orgId: string | null, estimateId: string): boolean =>
  useSyncExternalStore(
    (changed) => watchAccept(() => changed()),
    () => acceptPending(orgId, estimateId),
  );

export const AcceptForm: FC<{
  estimate: Estimate;
  version: VersionTerms;
  client: ClientShown;
  onClientRetry: () => void;
  today: string | null;
  onCancel: () => void;
  // The estimate changed under the form (accepted elsewhere, a new version):
  // the page reads it again and shows what is in force.
  onReread: () => void;
}> = ({ estimate, version, client, onClientRetry, today, onCancel, onReread }) => {
  const navigate = useNavigate();
  const orgRef = useOrgNow();
  const titleId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lists = useJobLists(true);
  const { busy, run } = useOneWrite();
  const { activeOrgId } = useOrgContext();
  // Another press of this estimate is still out (a form left with Back): never a second one.
  const pendingElsewhere = useAcceptPending(activeOrgId, estimate.id) && !busy;

  // 1. What the client gave
  const [kind, setKind] = useState<AcceptanceKind | ''>('');
  const [po, setPo] = useState('');
  const [day, setDay] = useState(today ?? '');
  const { paper, choose, takeOff } = usePaper(null);
  // 2. The amount
  const [amount, setAmount] = useState(() => asMoney(version.contract_amount));
  const [differs, setDiffers] = useState<{ version: string; accepted: string; words: string } | null>(null);
  // 3. The job
  // AM-585 B 1: a typed name is the client the page shows, also when a link is there.
  const typedClient = !!estimate.client_name;
  const linkedId = typedClient ? null : estimate.client_id;
  // "Choose again" for the linked customer: it is not taken any more.
  const [dropped, setDropped] = useState<string | null>(null);
  const isDropped = !!linkedId && dropped === linkedId;
  const knownClient = linkedId && !isDropped && client.state !== 'missing' ? linkedId : null;
  const [clientId, setClientId] = useState('');
  const [choosing, setChoosing] = useState(!linkedId && !typedClient);
  const [added, setAdded] = useState<{ id: string; name: string } | null>(null);
  const [addWords, setAddWords] = useState<string | null>(null);
  const addedRef = useRef<HTMLParagraphElement>(null);
  const adder = useOneWrite();
  // client_differs: the customer it was asked for, and the server's sentence.
  const [other, setOther] = useState<{ id: string; name: string; words: string } | null>(null);
  const otherRef = useRef<HTMLParagraphElement>(null);
  const differsRef = useRef<HTMLParagraphElement>(null);
  // AM-588 B 2: when a question is asked (not when it is shown again) it comes
  // into sight; by an effect, so its sentence stands on the page by then.
  useEffect(() => {
    if (other) intoSight(otherRef.current);
  }, [other]);
  useEffect(() => {
    if (differs) intoSight(differsRef.current);
  }, [differs]);
  const pickerRef = useRef<HTMLSelectElement>(null);
  // Pressed without a client: the sentence that stands there turns red and takes the focus.
  const [clientAsked, setClientAsked] = useState(false);
  const missingRef = useRef<HTMLParagraphElement>(null);
  // What was answered with "Yes" since the last plain press: that customer, that amount.
  const answered = useRef<{ client: string | null; amount: string | null }>({ client: null, amount: null });
  // A typed client: the customers are read at once, to find the same name (F-7).
  const customers = useConstructionList<Counterparty>(CLIENTS_URL, choosing || typedClient);
  const listed = typedClient && !customers.isLoading && !customers.error ? customers.items.filter((c) => sameName(c.name, estimate.client_name)) : null;
  const matched = listed && listed.length === 1 ? listed[0] : null;
  // After "Choose again" nobody is chosen for him.
  const emptied = useRef(false);
  useEffect(() => {
    if (matched && !clientId && !added && !emptied.current) setClientId(matched.id);
    // Chosen once, when the list shows the one customer of that name.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matched?.id]);
  // AM-588 B 3: no customer has the typed name: is it in the books all the same,
  // archived or not marked as a customer? Asked before "Add" is offered, and
  // again when the books refuse the name. Not read: "Add", and the books answer.
  const unlisted = listed !== null && listed.length === 0 && !added;
  const [inBooks, setInBooks] = useState<InBooks | null>(null);
  const [booksRound, setBooksRound] = useState(0);
  useEffect(() => {
    if (!unlisted) return;
    let cancelled = false;
    void findInBooks(estimate.client_name, sameName, () => !cancelled)
      .catch((): InBooks => ({ failed: true }))
      .then((found) => {
        if (!cancelled && found !== null) setInBooks(found);
      });
    return () => {
      cancelled = true;
    };
  }, [unlisted, estimate.client_name, booksRound]);
  const looking = unlisted && inBooks === null;
  const away = unlisted && inBooks && 'away' in inBooks ? inBooks : null;
  // AM-590 A 1: no customer has the typed name, but the estimate is linked to
  // one of the customers (renamed in the books after the Excel file was
  // uploaded): the page asks who it is, until one is chosen.
  const linkedToo = unlisted && !looking && !away ? (customers.items.find((c) => c.id === estimate.client_id) ?? null) : null;
  // The list was not read: a linked one may be in it, so "Add" has to wait.
  const linkUnread = typedClient && !!estimate.client_id && !added && !!customers.error;
  const [areaId, setAreaId] = useState('');
  const [people, setPeople] = useState<PeopleValues>({
    start: version.planned_start ?? '', finish: '', crewId: '', foremanId: '', superId: '', pmId: '',
  });
  const [moreOpen, setMoreOpen] = useState(false);
  const [role, setRole] = useState<ContractRole>('not_said');
  const [province, setProvince] = useState('');
  const [note, setNote] = useState('');
  // What the server said to the last press.
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent>({ kind: 'none' });
  // CON-14e (AM-539 B 1): the first field with an error takes the focus at
  // the press only. Leaving a field changes `fields`, never `pressed`, so it
  // never moves the focus.
  const [pressed, setPressed] = useState<Record<string, string>>({});
  const formRef = useFocusFirstError(pressed);
  const refuse = (at: Record<string, string>) => {
    setFields(at);
    setPressed(at);
  };
  // CON-14e (AM-539 B 4): a refused character leaves the caret where it was.
  const amountRef = useRef<HTMLInputElement>(null);
  const [caret, setCaret] = useState<{ at: number; n: number } | null>(null);
  useLayoutEffect(() => {
    if (caret) amountRef.current?.setSelectionRange(caret.at, caret.at);
  }, [caret]);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const crew = lists.crews.find((c) => c.id === people.crewId);
  const email = useMemo(
    () =>
      emailWords(people.foremanId, lists.persons, crew?.members ?? [], [
        lists.persons.find((p) => p.id === people.superId),
        lists.persons.find((p) => p.id === people.pmId),
      ]),
    [people.foremanId, people.superId, people.pmId, lists.persons, crew],
  );
  const hasAreas = lists.areas.length > 0;
  // AM-588 B 1: who the page names is who is sent, a linked client too.
  const chosenClient = added?.id || clientId || knownClient || '';
  // AM-585 B 3: the customer the job gets, by name (null: nobody yet, or not known).
  const customerName = added?.name ?? customers.items.find((c) => c.id === clientId)?.name ?? (!clientId && knownClient && client.state === 'name' ? client.name : null);
  const missing = ((): string | null => {
    if (chosenClient) return null;
    if (isDropped) return T.T_CLIENT_CHOOSE;
    if (linkedId) return T.T_CLIENT_GONE;
    if (!typedClient) return T.T_CLIENT_NOBODY;
    if (customers.isLoading || looking) return T.T_CLIENT_WAIT;
    if (listed && listed.length > 1) return T.sameNames(listed.length, estimate.client_name);
    if (matched) return T.T_CLIENT_CHOOSE;
    if (linkUnread) return choosing ? T.T_CLIENT_CHOOSE : T.T_CUSTOMERS_FAILED;
    if (linkedToo) return T.whoIsClient(linkedToo.name, estimate.client_name);
    return away ? T.inBooks(away.name, away.away) : T.T_CLIENT_ADD_OR_CHOOSE;
  })();

  const change = <V,>(set: (v: V) => void) => (value: V) => {
    if (busy) return;
    set(value);
  };

  // "Add as a customer": the books' own call (counterparties/), then its id.
  const addCustomer = async () => {
    const name = estimate.client_name;
    const org = orgRef.current;
    setAddWords(null);
    const res = (await adder.run(() => createCounterparty({ name, is_client: true }))) as Res | 'busy';
    if (res === 'busy' || res === null || orgRef.current !== org) return;
    if (res?.status === 201 && typeof res.data?.id === 'string') {
      setAdded({ id: res.data.id, name: typeof res.data.name === 'string' ? res.data.name : name });
      setFields(({ client_id: _drop, ...rest }) => rest);
      // F-12: the focus goes to the sentence that says what happened.
      window.setTimeout(() => addedRef.current?.focus(), 0);
      return;
    }
    if (lostAnswer(res)) {
      setChoosing(true);
      customers.refetch();
      setAddWords(T.T_ADD_LOST);
      return;
    }
    setAddWords(detailOf(res) ?? firstFieldWords(res) ?? T.T_ADD_FAILED);
    setBooksRound((n) => n + 1);
  };

  // "Choose again" after client_differs: the choice is emptied, the list opens.
  const chooseAgain = () => {
    if (busy) return;
    setOther(null);
    emptied.current = true;
    if (added) {
      setAdded(null);
      customers.refetch();
    }
    setDropped(linkedId);
    setClientId('');
    setChoosing(true);
    window.setTimeout(() => pickerRef.current?.focus(), 0);
  };
  // AM-590 A 1: the linked customer, chosen as if in the list.
  const chooseLinked = (id: string) => {
    if (busy) return;
    setChoosing(true);
    setClientId(id);
    window.setTimeout(() => pickerRef.current?.focus(), 0);
  };
  // The server refused the customer: the list opens, also after "Add … as a customer".
  const refusedClient = () => {
    setChoosing(true);
    if (added) {
      setAdded(null);
      customers.refetch();
    }
  };

  const bodyOf = (shown: string): AcceptBody => {
    const body: AcceptBody = { version_no: version.version_no, acceptance_kind: kind || undefined, acceptance_date: day || undefined };
    if (kind === 'po' && po.trim()) body.client_po = po.trim();
    const kept = keptOf(paper);
    if (kept) body.acceptance_file_id = kept.id;
    body.contract_amount = amountOf(shown);
    if (answered.current.amount !== null && sameAmount(shown, answered.current.amount)) body.confirm_amount = true;
    if (chosenClient) body.client_id = chosenClient;
    if (chosenClient && answered.current.client === chosenClient) body.confirm_client = true;
    if (hasAreas && areaId) body.area_id = areaId;
    if (people.start) body.start_date = people.start;
    if (people.finish) body.finish_date = people.finish;
    if (people.crewId) body.crew_id = people.crewId;
    if (people.crewId && people.foremanId) body.foreman_id = people.foremanId;
    if (people.superId) body.superintendent_id = people.superId;
    if (people.pmId) body.project_manager_id = people.pmId;
    if (role !== 'not_said') body.contract_role = role;
    if (province) body.province = province;
    if (note.trim()) body.note = note;
    return body;
  };

  // After the job opened (or was found open after a lost answer): its
  // project's page, which says so.
  const opened = (job: Job, extra: Pick<ReturnType<typeof handedOf>, 'notes' | 'email' | 'afterLost'>) => {
    const org = orgRef.current;
    if (!org) return;
    handJobOver(org, { job, ...extra });
    navigate(projectPath(job.project_id));
  };

  // A lost answer: the estimate is read; accepted → its job is found and
  // its project opened; not accepted → it says so; nothing is sent again.
  const check = async () => {
    const org = orgRef.current;
    setSent({ kind: 'checking' });
    const now: Res = await readEstimate(estimate.id);
    if (now === null || orgRef.current !== org) return;
    if (now?.status !== 200 || !Array.isArray(now.data?.versions)) {
      setSent({ kind: 'checkFailed' });
      return;
    }
    const accepted = (now.data as Estimate).versions.some((v) => v.status === 'accepted');
    if (!accepted) {
      setSent({ kind: 'notSaved' });
      return;
    }
    const found = await findEstimateJob(estimate.id, (now.data as Estimate).job_name, () => orgRef.current === org);
    if (found === null) return;
    if ('job' in found) {
      opened(found.job, { notes: [], email: null, afterLost: true });
      return;
    }
    if ('failed' in found) {
      setSent({ kind: 'checkFailed' });
      return;
    }
    onReread();
  };

  const submit = async (event: FormEvent, yes: 'client' | 'amount' | null = null) => {
    event.preventDefault();
    if (busy || sent.kind === 'checking' || pendingElsewhere) return;
    if (paper.state === 'sending') {
      setBanner(T.T_PAPER_WAIT);
      return;
    }
    // CON-14e (AM-539 B 2): at the press the amount takes the same step as on
    // leaving the field; what stands in the field is what is sent.
    const shown = asMoney(amount);
    if (shown !== amount) setAmount(shown);
    if (!kind) {
      refuse({ acceptance_kind: T.T_KIND_NEEDED });
      setBanner(null);
      return;
    }
    const wrongAmount = amountProblem(shown);
    if (wrongAmount) {
      refuse({ contract_amount: wrongAmount });
      setBanner(null);
      return;
    }
    // AM-585 B 1: without a client nothing is sent; the part "Client" says why.
    if (missing) {
      setFields({});
      setBanner(null);
      setClientAsked(true);
      window.setTimeout(() => missingRef.current?.focus(), 0);
      return;
    }
    // AM-527 E 3: an emptied Start is said at the field before anything is
    // sent, with the words of the job's "Change".
    if (!people.start) {
      refuse({ start_date: T.T_START_NEEDED });
      setBanner(null);
      return;
    }
    const org = orgRef.current;
    if (!org) return;
    setFields({});
    setBanner(null);
    setSent({ kind: 'none' });
    if (yes !== 'amount') setDiffers(null);
    if (yes !== 'client') setOther(null);
    if (yes === null) answered.current = { client: null, amount: null };
    if (yes === 'client') answered.current.client = chosenClient;
    if (yes === 'amount') answered.current.amount = amountOf(shown);
    const body = bodyOf(shown);
    const res = (await run(() => acceptTracked(org, estimate.id, () => orgRef.current === org, () => acceptEstimate(estimate.id, body)))) as Res | 'busy';
    if (res === 'busy' || res === null || orgRef.current !== org) return;
    if (res?.status === 201 && isJob(res.data)) {
      const { job, notes, email: mail } = handedOf(res.data as never);
      opened(job, { notes, email: mail, afterLost: false });
      return;
    }
    if (lostAnswer(res)) {
      await check();
      return;
    }
    const code = codeOf(res);
    if (code === 'client_differs') {
      const customer = typeof res?.data?.customer === 'string' ? res.data.customer : customerName ?? '';
      setDiffers(null);
      setOther({ id: chosenClient, name: customer, words: detailOf(res) ?? '' });
      return;
    }
    if (code === 'amount_differs') {
      setOther(null);
      const accepted = String(res?.data?.accepted_amount ?? '');
      setDiffers({ version: String(res?.data?.version_amount ?? ''), accepted, words: detailOf(res) ?? '' });
      // CON-14e (AM-539 B 3): never silent. When the panel cannot be shown
      // (the server names another amount than the field's), the field says so.
      if (!sameAmount(shown, accepted)) refuse({ contract_amount: T.T_AMOUNT_CHECK });
      return;
    }
    if (code && (WAY_CODES as readonly string[]).includes(code)) {
      const words = detailOf(res) ?? T.T_ACCEPT_FAILED;
      setSent({ kind: 'way', code: code as WayCode, words, job: null });
      if (code === 'estimate_accepted') {
        const found = await findEstimateJob(estimate.id, estimate.job_name, () => orgRef.current === org);
        if (found && 'job' in found) setSent({ kind: 'way', code: 'estimate_accepted', words, job: found.job });
      }
      return;
    }
    if (code === 'client_required') {
      refusedClient();
      refuse({ client_id: detailOf(res) ?? T.T_ACCEPT_FAILED });
      return;
    }
    // invalid_job / invalid: each problem at its field, the rest in one banner.
    const problems = problemsOf(res);
    if (problems.length) {
      const at: Record<string, string> = {};
      const rest: string[] = [];
      for (const p of problems) {
        if (typeof p.detail !== 'string') continue;
        if (p.field && FORM_FIELDS.includes(p.field) && !at[p.field]) at[p.field] = p.detail;
        else rest.push(p.detail);
      }
      if (MORE_FIELDS.some((f) => at[f])) setMoreOpen(true);
      if (at.client_id) refusedClient();
      refuse(at);
      setBanner(rest.length || !Object.keys(at).length ? [detailOf(res), ...rest].filter(Boolean).join(' ') : detailOf(res));
      return;
    }
    setBanner(detailOf(res) ?? firstFieldWords(res) ?? T.T_ACCEPT_FAILED);
  };

  const differsNow = differs && sameAmount(amount, differs.accepted) ? differs : null;

  const otherNow = other && other.id === chosenClient ? other : null;

  // AM-590 A 3: the customers are asked for again; the form stays as it is.
  const customersAgain = (
    <button type="button" className={button2Cls} onClick={customers.refetch}>
      {T.T_TRY_AGAIN}
    </button>
  );
  const picker = (
    <div className="space-y-2">
      <Field label={T.T_CUSTOMER} error={fields.client_id}>
        {(p) => (
          <select {...p} ref={pickerRef} className={fieldCls} value={clientId} aria-disabled={busy} onChange={(e) => change(setClientId)(e.target.value)}>
            <option value="">{T.T_CHOOSE}</option>
            {customers.items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      {customers.error && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-red-700">
            {T.T_CUSTOMERS_FAILED}
          </p>
          {customersAgain}
        </div>
      )}
    </div>
  );
  const chooseWith = (words: string) =>
    !choosing && (
      <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => !busy && setChoosing(true)}>
        {words}
      </button>
    );
  const chooseButton = chooseWith(T.T_CHOOSE_CUSTOMER);
  // AM-585 B 1: that a client is missing stands in its place before the press.
  const missingLine = missing && (clientAsked || missing !== T.T_CLIENT_WAIT) && (
    <p ref={missingRef} tabIndex={-1} role={clientAsked ? 'alert' : undefined} className={`text-sm focus:outline-none ${clientAsked ? 'font-medium text-red-700' : 'text-gray-900'}`}>
      {missing}
    </p>
  );

  // A customer of the books (F-1): its name from the customers' list; not
  // there any more: say so and let one be chosen (client_id in the body).
  const knownPart: ReactNode = (
    <div className="space-y-2">
      <p className={labelCls}>{T.T_CLIENT}</p>
      {client.state === 'loading' && <p className="text-sm text-gray-500">{T.T_LOADING}</p>}
      {client.state === 'name' && !isDropped && <p className="text-sm text-gray-900">{client.name}</p>}
      {isDropped && missingLine}
      {client.state === 'failed' && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-red-700">
            {T.T_CLIENT_FAILED}
          </p>
          <button type="button" className={button2Cls} onClick={onClientRetry}>
            {T.T_TRY_AGAIN}
          </button>
        </div>
      )}
      {client.state === 'missing' && (
        <>
          {!isDropped && (missingLine || <p className="text-sm text-gray-900">{T.T_CLIENT_GONE}</p>)}
          {chooseButton}
        </>
      )}
      {choosing && picker}
      {!choosing && fields.client_id && <p className="text-xs text-red-600">{fields.client_id}</p>}
    </div>
  );

  // A typed client (F-7): the same name among the customers is that customer;
  // two of that name: one is chosen; none: added, or one is chosen.
  const typedLine: ReactNode = (() => {
    if (added) {
      return (
        <p ref={addedRef} tabIndex={-1} className="text-sm font-medium text-green-800 focus:outline-none">
          {T.addedCustomer(added.name)}
        </p>
      );
    }
    if (!estimate.client_name) return missingLine;
    if (customers.isLoading || looking) {
      return (
        <div className="flex flex-wrap items-center gap-2">
          {missingLine || <p className="text-sm text-gray-500">{T.T_LOADING}</p>}
          {looking && chooseWith(T.T_CHOOSE_ANOTHER)}
        </div>
      );
    }
    if (linkUnread) {
      // With the list open, its own "Try again" stands there.
      return choosing ? (
        missingLine
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {missingLine}
          {customersAgain}
        </div>
      );
    }
    if (matched && !choosing) {
      return (
        <>
          <p className="text-sm text-gray-900">{T.isCustomer(matched.name)}</p>
          <div className="flex flex-wrap gap-2">{chooseButton}</div>
        </>
      );
    }
    if (listed && listed.length > 1) {
      return (
        <>
          {missingLine}
          {chooseButton && <div className="flex flex-wrap gap-2">{chooseButton}</div>}
        </>
      );
    }
    if (matched) return missingLine;
    if (away) {
      return (
        <>
          {missingLine || <p className="text-sm text-gray-900">{T.inBooks(away.name, away.away)}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Link to={CLIENTS_PATH} className={linkCls}>
              {T.T_OPEN_CLIENTS}
            </Link>
            {chooseWith(T.T_CHOOSE_ANOTHER)}
          </div>
        </>
      );
    }
    if (linkedToo) {
      // One is chosen: answered. Taken away again, it is asked again.
      if (clientId) return null;
      return (
        <>
          {missingLine}
          {/* None is blue: the file can be right, or the link. */}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button2Cls} aria-disabled={busy || adder.busy} onClick={() => !adder.busy && chooseLinked(linkedToo.id)}>
              {linkedToo.name}
            </button>
            <button type="button" className={button2Cls} aria-disabled={busy || adder.busy} onClick={() => !busy && void addCustomer()}>
              {T.addAsCustomer(estimate.client_name)}
            </button>
            {chooseWith(T.T_CHOOSE_ANOTHER)}
          </div>
        </>
      );
    }
    return (
      <>
        {!customers.error && <p className="text-sm text-gray-900">{T.notCustomer(estimate.client_name)}</p>}
        {missingLine}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonCls} aria-disabled={busy || adder.busy} onClick={() => !busy && void addCustomer()}>
            {T.addAsCustomer(estimate.client_name)}
          </button>
          {chooseWith(T.T_CHOOSE_ANOTHER)}
        </div>
      </>
    );
  })();

  const clientPart: ReactNode = linkedId ? (
    knownPart
  ) : (
    <div className="space-y-2">
      <p className={labelCls}>{T.T_CLIENT}</p>
      {typedLine}
      {addWords && (
        <p role="alert" className="text-sm text-red-700">
          {addWords}
        </p>
      )}
      {choosing && !added && picker}
      {!choosing && fields.client_id && <p className="text-xs text-red-600">{fields.client_id}</p>}
    </div>
  );

  const way = sent.kind === 'way' ? sent : null;
  const wayLink: Record<WayCode, ReactNode> = {
    reference_taken: (
      <Link to={PROJECTS_PATH} className={linkCls}>
        {T.T_OPEN_PROJECTS}
      </Link>
    ),
    projects_off: (
      <Link to="/settings?tab=projects" className={linkCls}>
        {T.T_OPEN_PROJECTS_SETTINGS}
      </Link>
    ),
    version_not_current: (
      <button type="button" className={`${linkCls} min-h-11`} onClick={onReread}>
        {T.T_SHOW_CURRENT}
      </button>
    ),
    estimate_accepted: way?.job ? (
      <Link to={projectPath(way.job.project_id)} className={linkCls}>
        {T.openJob(way.job.job_number)}
      </Link>
    ) : (
      <button type="button" className={`${linkCls} min-h-11`} onClick={onReread}>
        {T.T_CHECK_AGAIN}
      </button>
    ),
  };

  return (
    <section aria-labelledby={titleId} className="mt-6">
      <Card padding>
        <h2 id={titleId} ref={headingRef} tabIndex={-1} className="text-lg font-semibold text-gray-900">
          {T.acceptTitle(version.version_no)}
        </h2>
        <form ref={formRef} noValidate className="mt-4 space-y-6" onSubmit={(e) => void submit(e)}>
          <fieldset className="space-y-4">
            <legend className="text-base font-semibold text-gray-900">{T.T_PART_GIVEN}</legend>
            {/* F-5: the radios carry the error, so the first one takes the focus. */}
            <div role="radiogroup" aria-labelledby={`${titleId}-kind`}>
              <span id={`${titleId}-kind`} className="sr-only">
                {T.T_PART_GIVEN}
              </span>
              <div className="flex flex-wrap gap-2">
                {T.KINDS.map((k) => (
                  <label key={k} className="flex min-h-11 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900">
                    <input
                      type="radio"
                      name={`${titleId}-kind`}
                      value={k}
                      checked={kind === k}
                      aria-invalid={fields.acceptance_kind ? true : undefined}
                      aria-describedby={fields.acceptance_kind ? `${titleId}-kind-error` : undefined}
                      onChange={() => change(setKind)(k)}
                    />
                    {T.KIND_WORDS[k]}
                  </label>
                ))}
              </div>
              {fields.acceptance_kind && (
                <p id={`${titleId}-kind-error`} className="mt-1 text-xs text-red-600">
                  {fields.acceptance_kind}
                </p>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {kind === 'po' && (
                <Field label={T.T_PO_NUMBER} error={fields.client_po}>
                  {(p) => <input {...p} type="text" maxLength={64} className={fieldCls} value={po} aria-disabled={busy} onChange={(e) => change(setPo)(e.target.value)} />}
                </Field>
              )}
              <Field label={T.T_ACCEPT_DAY} error={fields.acceptance_date}>
                {(p) => <input {...p} type="date" className={fieldCls} value={day} max={today ?? undefined} aria-disabled={busy} onChange={(e) => change(setDay)(e.target.value)} />}
              </Field>
            </div>
            <div>
              <p className={labelCls}>{T.T_PAPER}</p>
              <div className="mt-1">
                <PaperPicker label={T.T_CHOOSE_FILE} paper={paper} onChoose={(f) => !busy && void choose(f)} onTakeOff={busy ? undefined : takeOff} error={fields.acceptance_file_id} hint={T.T_PAPER_HINT} />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="text-base font-semibold text-gray-900">{T.T_PART_AMOUNT}</legend>
            <Field label={T.T_AMOUNT} error={fields.contract_amount} hint={T.T_AMOUNT_HINT}>
              {(p) => (
                <input
                  {...p}
                  ref={amountRef}
                  type="text"
                  inputMode="decimal"
                  className={`${fieldCls} sm:max-w-xs`}
                  value={amount}
                  aria-disabled={busy}
                  onChange={(e) => {
                    const el = e.target;
                    if (amountTakes(el.value) && !busy) {
                      setAmount(el.value);
                      return;
                    }
                    // Refused: the text stays as it was, and the caret where it
                    // was before the character (after a selection: its end).
                    const at = Math.max(0, Math.min(amount.length, (el.selectionStart ?? amount.length) - (el.value.length - amount.length)));
                    setCaret((c) => ({ at, n: (c?.n ?? 0) + 1 }));
                  }}
                  onBlur={() => {
                    const wrong = amountProblem(amount);
                    setFields(({ contract_amount: _drop, ...rest }) => (wrong ? { ...rest, contract_amount: wrong } : rest));
                    if (!wrong) setAmount(asMoney(amount));
                  }}
                />
              )}
            </Field>
            <p className="text-sm text-gray-700">
              {T.holdbackWords(version.holdback_percent)} · {T.daysToPay(version.payment_days ?? 0)}
            </p>
            {differsNow && (
              <div className="rounded-lg bg-amber-50 p-3">
                <p ref={differsRef} tabIndex={-1} role="alert" className="text-sm text-amber-900 focus:outline-none">
                  {differsNow.words}
                </p>
                <dl className="mt-2 space-y-1">
                  <div>
                    <dt className="text-xs text-gray-700">{T.T_THE_ESTIMATE}</dt>
                    <dd className="text-2xl font-semibold tabular-nums text-gray-900">{money(differsNow.version)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gray-700">{T.T_AMOUNT}</dt>
                    <dd className="text-2xl font-semibold tabular-nums text-gray-900">{money(differsNow.accepted)}</dd>
                  </div>
                </dl>
                <button type="button" className={`${buttonCls} mt-3`} aria-disabled={busy} onClick={(e) => void submit(e as unknown as FormEvent, 'amount')}>
                  {T.yesAccepted(differsNow.accepted)}
                </button>
              </div>
            )}
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="text-base font-semibold text-gray-900">{T.T_PART_JOB}</legend>
            {customerName && <p className="text-sm font-medium text-gray-900">{T.goesTo(customerName)}</p>}
            {clientPart}
            {otherNow && (
              <div className="rounded-lg bg-amber-50 p-3">
                <p ref={otherRef} tabIndex={-1} role="alert" className="text-sm text-amber-900 focus:outline-none">
                  {otherNow.words}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {/* AM-588 B 4: the strong button is the way back, not the one that sends the invoices to another customer. */}
                  <button type="button" className={button2Cls} aria-disabled={busy} onClick={(e) => void submit(e as unknown as FormEvent, 'client')}>
                    {T.yesClient(otherNow.name)}
                  </button>
                  <button type="button" className={buttonCls} aria-disabled={busy} onClick={chooseAgain}>
                    {T.T_CHOOSE_AGAIN}
                  </button>
                </div>
              </div>
            )}
            {hasAreas && (
              <Field label={T.T_AREA} error={fields.area_id}>
                {(p) => (
                  <select {...p} required className={`${fieldCls} sm:max-w-xs`} value={areaId} aria-disabled={busy} onChange={(e) => change(setAreaId)(e.target.value)}>
                    <option value="">{T.T_CHOOSE}</option>
                    {lists.areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {`${a.code} · ${a.name}`}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            {lists.error && <Banner text={T.T_LISTS_FAILED} />}
            <PeopleFields
              v={people}
              onChange={(next) => !busy && setPeople((prev) => ({ ...prev, ...next }))}
              lists={lists}
              fields={fields}
              busy={busy}
              crewBrings="foreman"
              startRequired
              estimateDate={version.estimate_date}
            />
            <div>
              <button type="button" className={`${linkCls} min-h-11`} aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
                {T.T_MORE}
              </button>
              {moreOpen && (
                <div className="mt-2 grid gap-4 sm:grid-cols-2">
                  <Field label={T.T_ROLE} error={fields.contract_role}>
                    {(p) => (
                      <select {...p} className={fieldCls} value={role} aria-disabled={busy} onChange={(e) => change(setRole)(e.target.value as ContractRole)}>
                        {T.ROLES.map((r) => (
                          <option key={r} value={r}>
                            {T.ROLE_WORDS[r]}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <Field label={T.T_PROVINCE} error={fields.province}>
                    {(p) => (
                      <select {...p} className={fieldCls} value={province} aria-disabled={busy} onChange={(e) => change(setProvince)(e.target.value)}>
                        <option value="">{T.T_PROVINCE_COMPANY}</option>
                        {PROVINCES.map((x) => (
                          <option key={x} value={x}>
                            {x}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                </div>
              )}
            </div>
            <Field label={T.T_NOTE} error={fields.note} hint={email.sends ? T.T_NOTE_HINT : undefined}>
              {(p) => <textarea {...p} rows={3} maxLength={1000} className={fieldCls} value={note} aria-disabled={busy} onChange={(e) => change(setNote)(e.target.value)} />}
            </Field>
          </fieldset>

          <div className="space-y-3 border-t border-gray-200 pt-4">
            {/* F-5: every sentence here is announced. */}
            {way && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                {way.words} {wayLink[way.code]}
              </p>
            )}
            {sent.kind === 'checking' && (
              <p role="alert" className="text-sm text-gray-800">
                {T.T_ACCEPT_LOST}
              </p>
            )}
            {sent.kind === 'notSaved' && (
              <p role="alert" className="text-sm text-red-700">
                {T.T_ACCEPT_NOT_SAVED}
              </p>
            )}
            {sent.kind === 'checkFailed' && (
              <div className="flex flex-wrap items-center gap-2">
                <p role="alert" className="text-sm text-red-700">
                  {T.T_ACCEPT_CHECK_FAILED}
                </p>
                <button type="button" className={button2Cls} onClick={() => void check()}>
                  {T.T_CHECK_AGAIN}
                </button>
              </div>
            )}
            <Banner text={banner} className="" />
            <div className="space-y-1 text-sm text-gray-700">
              <p>{T.T_WHAT_HAPPENS}</p>
              {email.words.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={buttonCls} aria-disabled={busy || pendingElsewhere || sent.kind === 'checking'}>
                {busy || pendingElsewhere ? T.T_OPENING : T.T_OPEN_JOB}
              </button>
              <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => !busy && onCancel()}>
                {T.T_CANCEL}
              </button>
            </div>
          </div>
        </form>
      </Card>
    </section>
  );
};

const firstFieldWords = (res: Res): string | null => {
  const data = res?.data;
  if (!data || typeof data !== 'object') return null;
  for (const value of Object.values(data as Record<string, unknown>)) {
    if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  }
  return null;
};

