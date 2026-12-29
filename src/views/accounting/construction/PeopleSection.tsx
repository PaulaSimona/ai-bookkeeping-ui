// Construction setup → People (CON-1 screens; AM-428, AM-422 ruling 10;
// CON-1c, AM-487 B 1–3, B 5). One box and one button for a person, for adding
// and for editing, the same box and the same order: Name, Cost per hour,
// Crew, Role in the crew, Phone, E-mail, the agreement to get texts; under
// "More" the office roles, the role's own word and (adding) the day the first
// cost counts from, or (editing) the older costs and "Remove this person's
// details". The list stands in one frame with a line between rows; a row
// says the name, the role and crew, the cost or the yellow "No cost yet",
// and Edit. The phone and the e-mail only in the box.
//
// One press saves everything: the server has a call for each part, sent in
// the order new crew, person, cost, place in the crew, never one twice. What
// is saved stays saved; after a refusal the box stays open with the refusal
// at its field and one line of what is saved; the next press sends only what
// is missing. A step whose answer never came (a dropped connection) is
// checked by a read before it is sent again, so nothing is ever made twice.
import { useEffect, useId, useRef, useState, type FC, type FormEvent, type ReactNode } from 'react';
import { StatusBadge } from '@/components/t2/StatusBadge';
import { useOrgContext } from '@/context/OrgContext';
import {
  addCrewMember,
  addPersonRate,
  COST_FAILED,
  createCrew,
  createPerson,
  CREWS_URL,
  erasePerson,
  oneYearBefore,
  PERSONS_URL,
  personRatesUrl,
  phoneKey,
  readCostInForce,
  showPhone,
  updateCrewMember,
  updatePerson,
  useRates,
  type Crew,
  type CrewMember,
  type CrewRole,
  type ListState,
  type OfficeRole,
  type Person,
  type PersonPayload,
  type RowCost,
  type RowCosts,
} from '@/hooks/useConstructionSetup';
import api from '@/utils/api';
import { formatIsoDate } from '@/utils/dates';
import {
  addDays,
  Banner,
  button2Cls,
  buttonCls,
  ConfirmDialog,
  Field,
  fieldCls,
  Hidden,
  money,
  readSetupRefusal,
  SetupSection,
  TryAgainList,
  useFocusFirstError,
  useOneWrite,
} from './parts';

export const OFFICE_ROLES: { value: OfficeRole; label: string }[] = [
  { value: 'superintendent', label: 'Superintendent' },
  { value: 'project_manager', label: 'Project manager' },
  { value: 'estimator', label: 'Estimator' },
];
export const officeRoleLabel = (role: string) => OFFICE_ROLES.find((r) => r.value === role)?.label ?? role;

export const CREW_ROLES: { value: CrewRole; label: string }[] = [
  { value: 'foreman', label: 'Foreman' },
  { value: 'operator', label: 'Operator' },
  { value: 'labourer', label: 'Labourer' },
  { value: 'other', label: 'Other' },
];
const crewRoleLabel = (role: string) => CREW_ROLES.find((r) => r.value === role)?.label ?? role;
export const memberRoleWords = (member: Pick<CrewMember, 'role' | 'role_label'>) =>
  member.role_label ? `${crewRoleLabel(member.role)} (${member.role_label})` : crewRoleLabel(member.role);

export const RATE_NOTE =
  'The full cost of an hour: wage, CPP, EI, WorkSafeBC and vacation pay. Only you see this.';
export const CONSENT_LABEL = 'This person agreed to get work texts on this phone';
export const NEW_NUMBER_NOTE =
  'A new number clears the agreement to get work texts. After you save, tick it again only if this person agreed to get work texts on the new number.';
export const FOREMAN_CONTACT = 'Needed for a foreman.';
export const NEW_CREW = 'New crew…';
export const NO_COST_YET = 'No cost yet';
export const FIRST_COST_HINT = 'The first cost counts from one year back, so a past day is never without it.';
export const LAST_DAY_LABEL = 'Last day in this crew';
export const LAST_DAY_TOO_LATE = 'The last day cannot be after today.';
export const ADDED_BY_MISTAKE = 'Added by mistake? Choose yesterday.';

export const personAnchor = (personId: string) => `person-${personId}`;

// Text 53, AM-482 B 8: true on the day it goes out (no hours are recorded
// yet; the rates stay, without the name).
export const REMOVE_KEEPS = 'Their past hourly costs stay in your records, without their name.';
// CON-3U (AM-471): uploaded Excel files and client pages keep what was typed in them.
export const REMOVE_KEEPS_FILES = 'Excel files you uploaded and estimates you gave to a client keep what was typed in them.';
// AM-495 H (L-2): the row the box itself just made, among people of the same name.
export const ADDED_JUST_NOW = 'added just now';

export const costWords = (rate: string) => `${money(rate)} an hour`;
export const twoDecimals = (typed: string) => {
  const m = /^\s*(\d+)(?:\.(\d{1,2}))?\s*$/.exec(typed);
  return m ? `${Number(m[1])}.${(m[2] ?? '').padEnd(2, '0')}` : typed.trim();
};
export const join = (parts: string[]) =>
  parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// AM-491 B 2: after a cost is saved the row takes it only from an answer that
// says it counts today: a cost from today (the newest of the day counts).
// Any other day, the row reads its cost again (one read).
export const afterCostSaved = (costs: RowCosts, id: string, cost: { rate: string; effective_from: string }, today: string) => {
  if (cost.effective_from === today) costs.setKnown(id, cost.rate);
  else costs.reread(id);
};
// A row made by its box's own answer: its only costs are the box's, so the
// answer says which counts today (none when it starts later). Else a read.
export const afterAdded = (
  costs: RowCosts,
  id: string,
  outcome: { cost: { rate: string; effective_from: string } | null; createdHere: boolean; costLost: boolean },
  today: string,
) => {
  if (outcome.createdHere && !outcome.costLost) costs.setKnown(id, outcome.cost && outcome.cost.effective_from <= today ? outcome.cost.rate : null);
  else costs.reread(id);
};
export const countsFrom = (cost: { rate: string; effective_from: string }) => `${money(cost.rate)} counts from ${formatIsoDate(cost.effective_from)}.`;
export const NO_CREW_NOW = 'In no crew now';
// CON-14c (AM-518 B): a person is in one crew at a time; choosing another
// crew says, before the save, which crew he leaves.
export const leavesCrew = (who: string, crew: string) => `${who} leaves ${crew}.`;

// ── The cost in a row ────────────────────────────────────────────────────────
export const CostLine: FC<{ cost: RowCost; nameId: string; onRetry: () => void }> = ({ cost, nameId, onRetry }) => {
  const tryId = useId();
  const wordsId = useId();
  if (cost.state === 'loading') return <span className="text-sm text-gray-500">Loading the cost…</span>;
  if (cost.state === 'error') {
    return (
      <span className="flex flex-wrap items-center gap-2 text-sm text-red-700">
        <span>{COST_FAILED}</span>
        <Hidden id={wordsId}>the cost of</Hidden>
        {/* D-6: the visible words lead the name. */}
        <button id={tryId} type="button" className={button2Cls} aria-labelledby={`${tryId} ${wordsId} ${nameId}`} onClick={onRetry}>
          Try again
        </button>
      </span>
    );
  }
  if (cost.rate === null) {
    return <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">{NO_COST_YET}</span>;
  }
  return <span className="text-sm tabular-nums text-gray-900">{costWords(cost.rate)}</span>;
};

// ── The box ──────────────────────────────────────────────────────────────────
type Step = 'crew' | 'person' | 'cost' | 'end' | 'place' | 'role';
interface Progress {
  crewId: string | null;
  crewName: string;
  saved: Person | null;
  done: Set<Step>;
  // AM-491 B 1: what was sent, as sent (a lost answer is checked by it).
  sentName: string | null;
  sentCrewName: string | null;
  knownCrews: Set<string> | null;
  // The person was made by this box's own answer (not chosen from the list).
  createdHere: boolean;
  // The person chosen from the list already has a cost (the box's cost then
  // counts from today, not as a first cost).
  chosen: boolean;
  chosenHasCost: boolean;
  costLost: boolean;
  costDateChosen: boolean;
  // A lost step whose read failed: the next press (or Try again) reads only.
  check: Step | null;
  costAnswer: { rate: string; effective_from: string } | null;
}
const freshProgress = (): Progress => ({
  crewId: null,
  crewName: '',
  saved: null,
  done: new Set(),
  sentName: null,
  sentCrewName: null,
  knownCrews: null,
  createdHere: false,
  chosen: false,
  chosenHasCost: false,
  costLost: false,
  costDateChosen: false,
  check: null,
  costAnswer: null,
});

const PERSON_FIELDS = ['full_name', 'phone', 'email', 'text_consent', 'office_roles'];
const BOX_FIELD: Record<string, string> = {
  full_name: 'name',
  phone: 'phone',
  email: 'email',
  text_consent: 'consent',
  office_roles: 'officeRoles',
  rate: 'cost',
  role: 'role',
  role_label: 'roleLabel',
};
const MORE_FIELDS = ['officeRoles', 'roleLabel', 'costFrom'];

export type Res = { status?: number; data?: any } | null | undefined;

// AM-491 B 1: an answer that may hide a write the server did: none at all, or
// 500, 502, 503, 504. It stops the chain; the box reads what the server has.
export const lostAnswer = (res: Res) => res === undefined || (typeof res?.status === 'number' && [500, 502, 503, 504].includes(res.status));
// A name as the server keeps it (NFC, control and format characters out,
// white space one space, ends stripped), compared without case.
export const nameKey = (text: string) =>
  text.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/gu, ' ').trim().toLowerCase();
// A name as the server keeps it: white space collapsed (case kept).
const spoken = (t: string) => t.replace(/\s+/gu, ' ').trim();
// AM-495 H (L-1): the way back's answer was lost and his place could not be read.
export const backNotChecked = (who: string, crew: string) => `Could not check whether ${who} is back in ${crew}.`;
export const CHECK_FAILED = 'Could not check what was saved.';
export const COST_MAY_NOT = 'The cost may not be saved.';
export const LOAD_COST_FIRST = 'Load the cost first.';
export const MAX_CREW_PEOPLE = 30;
// The server's own sentences (construction/setup_service.py, f6f4a27).
export const FOREMAN_NEEDS_CONTACT = 'A foreman needs a phone number and an e-mail.';
export const CREW_HAS_FOREMAN = 'This crew already has a foreman.';
export const CREW_FULL = `At most ${MAX_CREW_PEOPLE} people a crew.`;

// Reads a whole list (at most 5 pages of 200).
export const readAll = async <T,>(url: string): Promise<T[] | 'failed'> => {
  const rows: T[] = [];
  for (let page = 1; page <= 5; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const res: Res = await api.get(url, { params: { page, page_size: 200 } });
    if (res?.status !== 200) return 'failed';
    const results: T[] = Array.isArray(res.data?.results) ? res.data.results : [];
    rows.push(...results);
    if (!res.data?.next || results.length === 0) break;
  }
  return rows;
};

type Candidate = { person: Person; place: string; cost: RowCost; fresh: boolean };

export const PersonBox: FC<{
  mode: 'add' | 'edit';
  person: Person | null;
  place: { crew: Crew; member: CrewMember } | null;
  cost: RowCost | null;
  crews: Crew[];
  today: string;
  nameId?: string;
  focusCost?: boolean;
  onRetryCost?: () => void;
  onAddCost?: (personId: string) => void;
  onNoCrew?: (personId: string) => void;
  // AM-495 H (L-2): the people the page listed before the press (null: the
  // list is not known). A person of the same name who is in neither this
  // list nor this box's earlier answers is the one the box just made.
  knownPeople?: string[] | null;
  // person is null only when a step before the person was saved (a new crew).
  onSaved: (outcome: {
    person: Person | null;
    cost: { rate: string; effective_from: string } | null;
    complete: boolean;
    createdHere: boolean;
    costLost: boolean;
    costDateChosen: boolean;
  }) => void;
  onCancel?: () => void;
}> = ({ mode, person, place, cost, crews, today, nameId, focusCost = false, onRetryCost, onAddCost, onNoCrew, knownPeople = null, onSaved, onCancel }) => {
  const { activeOrgId } = useOrgContext();
  // AM-491 B 2: a cost is known only from the server's answer; while it loads
  // or after its read failed, the box takes no cost.
  const costKnown = cost?.state === 'known';
  const knownRate = cost?.state === 'known' ? cost.rate : null;
  const costClosed = mode === 'edit' && !costKnown;
  const [name, setName] = useState(person?.full_name ?? '');
  const [rate, setRate] = useState(knownRate ?? '');
  const [crewChoice, setCrewChoice] = useState(place?.crew.id ?? '');
  const [newCrewName, setNewCrewName] = useState('');
  const [role, setRole] = useState<CrewRole>(place?.member.role ?? 'labourer');
  const [roleLabel, setRoleLabel] = useState(place?.member.role_label ?? '');
  const [phone, setPhone] = useState(showPhone(person?.phone ?? ''));
  const [email, setEmail] = useState(person?.email ?? '');
  const [consent, setConsent] = useState(person?.text_consent ?? false);
  const [roles, setRoles] = useState<OfficeRole[]>(person?.office_roles ?? []);
  const [costFrom, setCostFrom] = useState(oneYearBefore(today));
  const [costWhen, setCostWhen] = useState<'today' | 'date'>('today');
  const [costDate, setCostDate] = useState(today);
  const [lastDay, setLastDay] = useState(today);
  const [more, setMore] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [added, setAdded] = useState<{ words: string; noCostOf: string | null } | null>(null);
  const [candidates, setCandidatesState] = useState<Candidate[] | null>(null);
  const asking = useRef(false);
  // L-2: the people this box made in its earlier presses (they are not "just now").
  const madeEarlier = useRef<Set<string>>(new Set());
  const setCandidates = (next: Candidate[] | null | ((now: Candidate[] | null) => Candidate[] | null)) =>
    setCandidatesState((now) => {
      const value = typeof next === 'function' ? next(now) : next;
      asking.current = value !== null;
      return value;
    });
  const [keptCrew, setKeptCrew] = useState<{ id: string; name: string } | null>(null);
  const progress = useRef<Progress>(freshProgress());
  const alive = useRef(true);
  const orgRef = useRef(activeOrgId);
  orgRef.current = activeOrgId;
  const { busy, run } = useOneWrite();
  const formRef = useFocusFirstError(fields);
  const nameRef = useRef<HTMLInputElement>(null);
  const costRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const wordsId = useId();
  const moreId = useId();
  const costTryId = useId();
  const costWordsId = useId();
  const askId = useId();

  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  useEffect(() => {
    if (focusCost) costRef.current?.focus();
    else if (mode === 'edit') nameRef.current?.focus();
  }, [focusCost, mode]);
  // F-9: the box is keyed by the person; a cost that arrives fills the field.
  const costWasKnown = useRef(costKnown);
  useEffect(() => {
    if (costKnown && !costWasKnown.current) setRate(knownRate ?? '');
    costWasKnown.current = costKnown;
  }, [costKnown, knownRate]);
  // A refusal under "More" opens it, so its field (and the focus) is there.
  useEffect(() => {
    if (Object.keys(fields).some((f) => MORE_FIELDS.includes(f))) setMore(true);
  }, [fields]);
  useEffect(() => {
    if ((banner || checkFailed) && Object.keys(fields).length === 0) bannerRef.current?.focus();
  }, [banner, checkFailed, fields]);

  const base = progress.current.saved ?? person;
  const newNumber = base !== null && phoneKey(phone) !== phoneKey(base.phone);
  const consentShown = newNumber ? false : consent;
  const consentLocked = !phone.trim() || newNumber;
  const crewOptions = [...crews.filter((c) => c.active)];
  for (const extra of [keptCrew, progress.current.crewId ? { id: progress.current.crewId, name: progress.current.crewName } : null]) {
    if (extra && !crewOptions.some((c) => c.id === extra.id)) crewOptions.push({ id: extra.id, display_name: extra.name } as Crew);
  }
  // Read when used: a new crew's id is known only once its step is saved.
  const targetCrew = () => (crewChoice === 'new' ? progress.current.crewId : crewChoice || null);
  const crewLabel = (id: string | null) =>
    crewChoice === 'new' && (!id || id === progress.current.crewId)
      ? newCrewName.trim() || 'the new crew'
      : crewOptions.find((c) => c.id === id)?.display_name ?? 'the crew';
  const costChanged = !costClosed && rate.trim() !== '' && (knownRate === null || twoDecimals(rate) !== twoDecimals(knownRate));
  const leaving = mode === 'edit' && place !== null && crewChoice === '';
  const moving = mode === 'edit' && place !== null && crewChoice !== '' && crewChoice !== place.crew.id;

  // Read when used, never from the last render: a lost answer or "Yes, this
  // one" sets the saved person in the middle of a press.
  const personBody = (): PersonPayload => {
    const base = progress.current.saved ?? person;
    const newNumber = base !== null && phoneKey(phone) !== phoneKey(base.phone);
    const consentShown = newNumber ? false : consent;
    if (base === null) {
      const body: PersonPayload = { full_name: name.trim() };
      if (phone.trim()) body.phone = phone.trim();
      if (email.trim()) body.email = email.trim();
      if (roles.length) body.office_roles = roles;
      if (consentShown && phone.trim()) body.text_consent = true;
      return body;
    }
    const body: PersonPayload = {};
    if (name.trim() !== base.full_name) body.full_name = name.trim();
    if (newNumber) body.phone = phone.trim();
    if (email.trim() !== base.email) body.email = email.trim();
    const sortedRoles = [...roles].sort();
    if (sortedRoles.join() !== [...base.office_roles].sort().join()) body.office_roles = sortedRoles;
    if (consentShown !== base.text_consent) body.text_consent = consentShown;
    return body;
  };

  // What one press sends, in order (what is saved already is left out).
  const plan = (): Step[] => {
    const p = progress.current;
    const steps: Step[] = [];
    if (crewChoice === 'new') steps.push('crew');
    if (mode === 'add' ? !p.saved || Object.keys(personBody()).length > 0 : Object.keys(personBody()).length > 0) steps.push('person');
    if (mode === 'add' ? rate.trim() !== '' : costChanged) steps.push('cost');
    if (mode === 'add') {
      if (crewChoice) steps.push('place');
    } else if (place) {
      if (leaving || moving) steps.push('end');
      if (moving) steps.push('place');
      if (!leaving && !moving && (role !== place.member.role || roleLabel.trim() !== place.member.role_label)) steps.push('role');
    } else if (crewChoice) {
      steps.push('place');
    }
    // A person chosen with "Yes, this one" takes only the cost, crew and role of the box.
    return steps.filter(
      (s) => !p.done.has(s) || (s === 'person' && !p.chosen && Object.keys(personBody()).length > 0 && p.saved !== null && mode === 'add'),
    );
  };
  const pending = plan();

  const pieceOf = (step: Step, who: string): string => {
    switch (step) {
      case 'crew':
        return newCrewName.trim() ? `the crew ${newCrewName.trim()}` : 'the new crew';
      case 'person':
        return mode === 'add' ? who : `${who}'s details`;
      case 'cost':
        return 'the cost';
      case 'end':
        return `the end of the place in ${place?.crew.display_name ?? 'the crew'}`;
      case 'place':
        return `the place in ${crewLabel(targetCrew())}`;
      default:
        return 'the role in the crew';
    }
  };
  // What is saved, what the read of a lost answer found, what is not sent yet.
  const savedLine = (steps: Step[], who: string, lost: Step | null, said: string | null): string | null => {
    const p = progress.current;
    const others = steps.filter((s) => !(said && s === lost && !p.done.has(s)));
    const saved = others.filter((s) => p.done.has(s)).map((s) => pieceOf(s, who));
    const missing = others.filter((s) => !p.done.has(s)).map((s) => pieceOf(s, who));
    if (saved.length === 0 && !said) return null;
    return [
      saved.length ? `${capital(join(saved))} ${saved.length > 1 ? 'are' : 'is'} saved.` : '',
      said ?? '',
      missing.length ? `${capital(join(missing))} ${missing.length > 1 ? 'are' : 'is'} not saved yet.` : '',
    ]
      .filter(Boolean)
      .join(' ');
  };

  // Sets the refusal at its fields and returns the words of the banner.
  const refused = (res: Res, fallback: string, known: string[], dateField?: string): string | null => {
    const refusal = readSetupRefusal(res, fallback, known);
    const boxFields: Record<string, string> = {};
    const words: string[] = refusal.banner ? [refusal.banner] : [];
    for (const [key, message] of Object.entries(refusal.fields)) {
      if (key === 'name') boxFields.newCrewName = message;
      else if (key === 'effective_from' && dateField) boxFields[dateField] = message;
      else if (key === 'active_to' && leaving) boxFields.lastDay = message;
      else if (BOX_FIELD[key]) boxFields[BOX_FIELD[key]] = message;
      else words.push(message);
    }
    setFields(boxFields);
    const text = words.length ? words.join(' ') : null;
    setBanner(text);
    return text;
  };

  // AM-491 B 3: a move refuses, before anything is sent, what the screen knows.
  const moveRefusal = (): Record<string, string> | null => {
    if (!moving) return null;
    const target = crews.find((c) => c.id === crewChoice) ?? null;
    const out: Record<string, string> = {};
    if (role === 'foreman' && (!phone.trim() || !email.trim())) out.role = FOREMAN_NEEDS_CONTACT;
    else if (role === 'foreman' && target?.members.some((m) => m.role === 'foreman')) out.role = CREW_HAS_FOREMAN;
    if (target && target.members.length >= MAX_CREW_PEOPLE) out.crew = CREW_FULL;
    return Object.keys(out).length ? out : null;
  };

  // Where the person is now (his open place in an active crew).
  const placeNow = async (pid: string): Promise<{ crew: Crew; member: CrewMember } | null | 'failed'> => {
    const rows = await readAll<Crew>(CREWS_URL);
    if (rows === 'failed') return 'failed';
    for (const crew of rows) {
      if (!crew.active) continue;
      const member = crew.members.find((m) => m.person_id === pid);
      if (member) return { crew, member };
    }
    return null;
  };
  const choosePlace = (where: { crew: Crew; member: CrewMember } | null) => {
    if (where) {
      setCrewChoice(where.crew.id);
      setRole(where.member.role);
      setRoleLabel(where.member.role_label);
    } else {
      setCrewChoice('');
    }
  };

  // The box asks: a person of the name as sent is on the list.
  const ask = (same: Person[]) => {
    const placeWords = (id: string) => {
      for (const crew of crews) {
        const member = crew.active ? crew.members.find((m) => m.person_id === id) : undefined;
        if (member) return `${memberRoleWords(member)}, ${crew.display_name}`;
      }
      return 'No crew';
    };
    // L-2: marked only when exactly one of them is new to the page and the box.
    const unknown = knownPeople
      ? same.filter((x) => !knownPeople.includes(x.id) && !madeEarlier.current.has(x.id)).map((x) => x.id)
      : [];
    const freshId = unknown.length === 1 ? unknown[0] : null;
    setCandidates(same.map((x) => ({ person: x, place: placeWords(x.id), cost: { state: 'loading' }, fresh: x.id === freshId })));
    for (const x of same) readCandidateCost(x.id);
  };
  const readCandidateCost = (id: string) => {
    setCandidates((now) => now && now.map((c) => (c.person.id === id ? { ...c, cost: { state: 'loading' } } : c)));
    void readCostInForce(personRatesUrl(id), () => !alive.current).then((answer) => {
      if (!alive.current || answer === null) return;
      const value: RowCost = 'rate' in answer ? { state: 'known', rate: answer.rate } : { state: 'error' };
      setCandidates((now) => now && now.map((c) => (c.person.id === id ? { ...c, cost: value } : c)));
    });
  };

  // AM-491 B 1: a lost answer. The box reads what the server has and says it.
  const resolveLost = async (step: Step, who: string): Promise<{ said: string | null } | 'failed' | 'ask'> => {
    const p = progress.current;
    if (step === 'crew') {
      const rows = await readAll<Crew>(CREWS_URL);
      if (rows === 'failed') return 'failed';
      const sent = p.sentCrewName ?? '';
      let found: Crew | undefined;
      if (sent) {
        found = rows.find((c) => !!c.name && nameKey(c.name) === nameKey(sent));
      } else {
        const empty = rows.filter((c) => c.active && !c.name && c.members.length === 0);
        found = empty.find((c) => !p.knownCrews?.has(c.id)) ?? empty[0];
      }
      if (!found) return { said: 'The crew is not saved.' };
      p.done.add('crew');
      p.crewId = found.id;
      p.crewName = found.display_name;
      setCrewChoice(found.id);
      return { said: null };
    }
    if (step === 'person' && mode === 'add' && !p.saved) {
      const rows = await readAll<Person>(PERSONS_URL);
      if (rows === 'failed') return 'failed';
      const sent = (p.sentName ?? who).replace(/\s+/gu, ' ').trim();
      const same = rows.filter((x) => x.active && nameKey(x.full_name) === nameKey(sent));
      if (same.length === 0) return { said: `${sent} is not saved.` };
      ask(same);
      return 'ask';
    }
    if (step === 'person') return { said: `${who}'s details may not be saved.` };
    if (step === 'cost') {
      p.costLost = true;
      return { said: COST_MAY_NOT };
    }
    const pid = p.saved?.id ?? person?.id;
    if (!pid) return 'failed';
    const where = await placeNow(pid);
    if (where === 'failed') return 'failed';
    const wanted =
      step === 'place'
        ? where !== null && where.crew.id === targetCrew()
        : step === 'role'
          ? where !== null && where.crew.id === place?.crew.id && where.member.role === role && where.member.role_label === roleLabel.trim()
          : where === null || where.crew.id !== place?.crew.id;
    if (wanted) {
      p.done.add(step);
      return { said: null };
    }
    // Where he is now is chosen in the box; in no crew after a lost place, the
    // crew he was to join stays chosen, so the next press sends the place.
    if (where || step !== 'place') choosePlace(where);
    return { said: where ? `${who} is in ${where.crew.display_name}.` : `${who} is in no crew.` };
  };

  const resetForNext = (crewKept: { id: string; name: string } | null) => {
    setName('');
    setRate('');
    setPhone('');
    setEmail('');
    setConsent(false);
    setRoles([]);
    setRoleLabel('');
    setCostFrom(oneYearBefore(today));
    setNewCrewName('');
    // The crew is kept (a new one is chosen now); a role is never kept (R-10).
    setRole('labourer');
    if (crewKept) {
      setKeptCrew(crewKept);
      setCrewChoice(crewKept.id);
    }
    setMore(false);
    progress.current = freshProgress();
  };

  const go = async () => {
    if (busy || !name.trim() || asking.current) return;
    if (leaving && lastDay > today) {
      setFields({ lastDay: LAST_DAY_TOO_LATE });
      return;
    }
    const p = progress.current;
    const checkOnly = p.check;
    if (!checkOnly) {
      const pre = moveRefusal();
      if (pre) {
        setFields(pre);
        setBanner(null);
        return;
      }
    }
    const steps = checkOnly ? [checkOnly] : plan();
    if (steps.length === 0) return;
    if (!p.knownCrews) p.knownCrews = new Set(crews.map((x) => x.id));
    const org = orgRef.current;
    const here = () => alive.current && orgRef.current === org;
    setFields({});
    setBanner(null);
    setCheckFailed(false);
    setLine(null);
    setAdded(null);
    const who = name.trim();
    const all = [...steps, ...[...p.done].filter((s) => !steps.includes(s))];
    let lost: Step | null = null;
    let said: string | null = null;
    let lineNow: string | null = null;

    const afterLost = async (step: Step): Promise<'done' | 'stopped' | 'asked' | 'gone'> => {
      lost = step;
      const found = await resolveLost(step, who);
      if (!here()) return 'gone';
      if (found === 'failed') {
        p.check = step;
        setCheckFailed(true);
        return 'stopped';
      }
      p.check = null;
      if (found === 'ask') return 'asked';
      said = found.said;
      // Read as done and nothing was to follow it: the press is complete.
      return p.done.has(step) && plan().length === 0 ? 'done' : 'stopped';
    };

    const outcome = await run(async () => {
      if (checkOnly) return afterLost(checkOnly);
      for (const step of steps) {
        if (!here()) return 'gone';
        let res: Res;
        const personId = p.saved?.id ?? person?.id ?? '';
        // The person as the server has him at this step (never the last render's).
        const sentTo = p.saved ?? person;
        if (step === 'crew') {
          p.sentCrewName = newCrewName.trim();
          // eslint-disable-next-line no-await-in-loop
          res = await createCrew(p.sentCrewName ? { name: p.sentCrewName } : {});
        } else if (step === 'person') {
          const body = personBody();
          if (sentTo === null) p.sentName = body.full_name ?? who;
          // eslint-disable-next-line no-await-in-loop
          res = await (sentTo === null ? createPerson(body) : updatePerson(sentTo.id, body));
        } else if (step === 'cost') {
          const body: { rate: string; effective_from?: string } = { rate: rate.trim() };
          if (mode === 'add') {
            // A person chosen from the list who has a cost: the new one counts from today.
            if (!p.chosenHasCost) body.effective_from = costFrom;
          } else if (knownRate === null) body.effective_from = oneYearBefore(today);
          else if (costWhen === 'date') body.effective_from = costDate;
          p.costDateChosen = mode === 'edit' && knownRate !== null && costWhen === 'date';
          // eslint-disable-next-line no-await-in-loop
          res = await addPersonRate(personId, body);
        } else if (step === 'end') {
          // R-2: active_to is the first day out. Moving: out from today.
          const activeTo = leaving ? addDays(lastDay, 1) : today;
          // eslint-disable-next-line no-await-in-loop
          res = await updateCrewMember(place!.crew.id, place!.member.id, { active_to: activeTo });
        } else if (step === 'role') {
          const body: { role?: CrewRole; role_label?: string } = {};
          if (role !== place!.member.role) body.role = role;
          if (roleLabel.trim() !== place!.member.role_label) body.role_label = roleLabel.trim();
          // eslint-disable-next-line no-await-in-loop
          res = await updateCrewMember(place!.crew.id, place!.member.id, body);
        } else {
          const body: { person_id: string; role: CrewRole; role_label?: string } = { person_id: personId, role };
          if (roleLabel.trim()) body.role_label = roleLabel.trim();
          // eslint-disable-next-line no-await-in-loop
          res = await addCrewMember(targetCrew()!, body);
        }
        if (!here() || res === null) return 'gone';
        // eslint-disable-next-line no-await-in-loop
        if (lostAnswer(res)) return afterLost(step);
        const ok = step === 'person' && sentTo !== null ? 200 : step === 'end' || step === 'role' ? 200 : 201;
        if (res?.status !== ok) {
          const dateField = mode === 'add' ? 'costFrom' : 'costDate';
          const fallback = {
            crew: 'Could not add the crew.',
            person: 'Could not save this person.',
            cost: 'Could not save the cost.',
            end: 'Could not take this person out of the crew.',
            place: 'Could not add this person to the crew.',
            role: 'Could not change the role.',
          }[step];
          const known = {
            crew: ['name'],
            person: PERSON_FIELDS,
            cost: ['rate', 'effective_from'],
            end: ['active_to'],
            place: ['person_id', 'role', 'role_label'],
            role: ['role', 'role_label'],
          }[step];
          const words = refused(res, fallback, known, dateField);
          // AM-491 B 3: the new place refused after the old one ended: he goes
          // back at once to his old crew, with his role and his own word.
          if (step === 'place' && moving && p.done.has('end') && place) {
            const old = place;
            const back: { person_id: string; role: CrewRole; role_label?: string } = { person_id: personId, role: old.member.role };
            if (old.member.role_label) back.role_label = old.member.role_label;
            // eslint-disable-next-line no-await-in-loop
            const again: Res = await addCrewMember(old.crew.id, back);
            if (!here()) return 'gone';
            p.done.delete('end');
            if (again?.status === 201) {
              setBanner([words, `${who} stays in ${old.crew.display_name}.`].filter(Boolean).join(' '));
              choosePlace({ crew: old.crew, member: { ...old.member, ...(again.data as CrewMember) } });
              return 'back';
            }
            // AM-495 H (L-1): the answer of the way back was lost: his place is
            // read, never guessed (an ordinary Save must not end a real place).
            if (lostAnswer(again)) {
              // eslint-disable-next-line no-await-in-loop
              const where = await placeNow(personId);
              if (!here()) return 'gone';
              if (where === 'failed') {
                setBanner(words);
                lineNow = backNotChecked(who, old.crew.display_name);
                return 'back';
              }
              if (where !== null) {
                setBanner(
                  [words, where.crew.id === old.crew.id ? `${who} stays in ${old.crew.display_name}.` : `${who} is in ${where.crew.display_name}.`]
                    .filter(Boolean)
                    .join(' '),
                );
                choosePlace(where);
                return 'back';
              }
            }
            setBanner(words);
            lineNow = `${who} is in no crew now.`;
            setCrewChoice('');
            onNoCrew?.(personId);
            return 'back';
          }
          return 'stopped';
        }
        p.done.add(step);
        if (step === 'crew') {
          p.crewId = res.data?.id ?? null;
          p.crewName = res.data?.display_name ?? newCrewName.trim();
          // The box names the saved crew: it is no longer a new one.
          if (p.crewId) setCrewChoice(p.crewId);
        }
        if (step === 'person' && sentTo === null) {
          p.saved = res.data as Person;
          p.createdHere = true;
          if (p.saved?.id) madeEarlier.current.add(p.saved.id);
        } else if (step === 'person') {
          p.saved = res.data as Person;
        }
        if (step === 'cost') p.costAnswer = { rate: res.data?.rate, effective_from: res.data?.effective_from };
      }
      return 'done';
    });

    if (outcome === 'gone' || outcome === 'busy' || !alive.current) return;
    const savedPerson = p.saved ?? person;
    const anySaved = all.some((s) => p.done.has(s)) || outcome === 'back';
    const report = { createdHere: p.createdHere, costLost: p.costLost, costDateChosen: p.costDateChosen };
    if (outcome === 'done') {
      const kept = targetCrew();
      const crewKept = kept ? { id: kept, name: crewLabel(kept) } : null;
      const answer = savedPerson as Person;
      const costNow = p.costAnswer !== null && p.costAnswer.effective_from <= today;
      onSaved({ person: answer, cost: p.costAnswer, complete: true, ...report });
      if (mode === 'add') {
        resetForNext(crewKept);
        // AM-491 B 5 (F-8): a person added without a cost says so, with a way to add it.
        // AM-495 H (L-3): a person chosen with "Yes, this one" is named as the server holds him.
        const shown = p.chosen && answer ? spoken(answer.full_name) : who;
        setAdded(costNow || !answer ? { words: `${shown} is added.`, noCostOf: null } : { words: `${shown} is added. No cost yet.`, noCostOf: answer.id });
        nameRef.current?.focus();
      }
      return;
    }
    if (outcome === 'back') {
      progress.current = { ...freshProgress(), saved: p.saved, createdHere: p.createdHere };
      if (lineNow) setLine(lineNow);
    } else {
      setLine(savedLine(all, who, lost, said));
    }
    if (anySaved) onSaved({ person: savedPerson ?? null, cost: p.costAnswer, complete: false, ...report });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void go();
  };

  // The box's answer to its own question.
  const choose = (c: Candidate) => {
    const p = progress.current;
    p.saved = c.person;
    p.done.add('person');
    p.createdHere = false;
    p.chosen = true;
    p.chosenHasCost = c.cost.state === 'known' && c.cost.rate !== null;
    asking.current = false;
    setCandidates(null);
    void go();
  };
  const addAnother = () => {
    asking.current = false;
    setCandidates(null);
    void go();
  };

  const toggleRole = (r: OfficeRole, on: boolean) =>
    setRoles((current) => (on ? [...current.filter((x) => x !== r), r] : current.filter((x) => x !== r)));
  const ro = busy;
  const nothingToSend = !name.trim() || pending.length === 0;

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      {...(mode === 'edit' && nameId ? { 'aria-labelledby': `${wordsId} ${nameId}` } : { 'aria-label': 'Add a person' })}
      className="grid gap-3 rounded-lg border-2 border-[var(--color-primary)] bg-white p-4 sm:grid-cols-2"
    >
      {mode === 'edit' && <Hidden id={wordsId}>Edit</Hidden>}
      {mode === 'add' && <h3 className="text-sm font-semibold text-gray-900 sm:col-span-2">Add a person</h3>}
      <Field label="Name" error={fields.name}>
        {(p) => (
          <input {...p} ref={nameRef} type="text" autoComplete="off" className={fieldCls} value={name} readOnly={ro} onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <Field label="Cost per hour" error={fields.cost} hint={costClosed ? LOAD_COST_FIRST : RATE_NOTE}>
        {(p) => (
          <>
            <input
              {...p}
              ref={costRef}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className={`${fieldCls} text-right tabular-nums`}
              value={costClosed ? '' : rate}
              readOnly={ro || costClosed}
              onChange={(e) => !costClosed && setRate(e.target.value)}
            />
            {costClosed && cost?.state === 'error' && onRetryCost && (
              <span className="mt-1 flex items-center gap-2">
                <Hidden id={costWordsId}>the cost of</Hidden>
                <button id={costTryId} type="button" className={button2Cls} aria-labelledby={`${costTryId} ${costWordsId}${nameId ? ` ${nameId}` : ''}`} onClick={onRetryCost}>
                  Try again
                </button>
              </span>
            )}
          </>
        )}
      </Field>
      {mode === 'edit' && knownRate !== null && costChanged && (
        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-medium text-gray-700">The new cost counts from</legend>
          <div className="mt-1 flex flex-wrap items-center gap-x-4">
            <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
              <input type="radio" name={`${moreId}-when`} checked={costWhen === 'today'} onChange={() => !ro && setCostWhen('today')} />
              From today
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
              <input type="radio" name={`${moreId}-when`} checked={costWhen === 'date'} onChange={() => !ro && setCostWhen('date')} />
              Another date
            </label>
            {costWhen === 'date' && (
              <Field label="Date" error={fields.costDate}>
                {(p) => <input {...p} type="date" className={fieldCls} value={costDate} readOnly={ro} onChange={(e) => setCostDate(e.target.value)} />}
              </Field>
            )}
          </div>
        </fieldset>
      )}
      <Field
        label="Crew"
        error={fields.crew}
        hint={moving && place ? leavesCrew(spoken(base?.full_name ?? person?.full_name ?? name), place.crew.display_name) : undefined}
      >
        {(p) => (
          <select {...p} className={fieldCls} value={crewChoice} onChange={(e) => !ro && setCrewChoice(e.target.value)}>
            <option value="">No crew</option>
            {crewOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.display_name}
              </option>
            ))}
            <option value="new">{NEW_CREW}</option>
          </select>
        )}
      </Field>
      {crewChoice === 'new' && !progress.current.crewId && (
        <Field label="Name of the new crew" error={fields.newCrewName} hint="Leave it empty to use the foreman's name.">
          {(p) => <input {...p} type="text" className={fieldCls} value={newCrewName} readOnly={ro} onChange={(e) => setNewCrewName(e.target.value)} />}
        </Field>
      )}
      {crewChoice !== '' ? (
        <Field label="Role in the crew" error={fields.role}>
          {(p) => (
            <select {...p} className={fieldCls} value={role} onChange={(e) => !ro && setRole(e.target.value as CrewRole)}>
              {CREW_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          )}
        </Field>
      ) : (
        <div className="hidden sm:block" />
      )}
      {leaving && place && (
        <Field label={LAST_DAY_LABEL} error={fields.lastDay} hint={place.member.active_from === today ? ADDED_BY_MISTAKE : undefined}>
          {(p) => (
            <input
              {...p}
              type="date"
              className={fieldCls}
              value={lastDay}
              min={addDays(place.member.active_from, -1)}
              max={today}
              readOnly={ro}
              onChange={(e) => setLastDay(e.target.value)}
            />
          )}
        </Field>
      )}
      <Field label="Phone" error={fields.phone} hint={FOREMAN_CONTACT}>
        {(p) => <input {...p} type="tel" autoComplete="off" className={fieldCls} value={phone} readOnly={ro} onChange={(e) => setPhone(e.target.value)} />}
      </Field>
      <Field label="E-mail" error={fields.email} hint={FOREMAN_CONTACT}>
        {(p) => <input {...p} type="email" autoComplete="off" className={fieldCls} value={email} readOnly={ro} onChange={(e) => setEmail(e.target.value)} />}
      </Field>
      <div className="sm:col-span-2">
        <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            className="h-5 w-5 rounded border-gray-300"
            checked={consentShown}
            disabled={consentLocked}
            aria-invalid={fields.consent ? true : undefined}
            onChange={(e) => !ro && setConsent(e.target.checked)}
          />
          {CONSENT_LABEL}
        </label>
        {!phone.trim() && <p className="text-xs text-gray-600">Add a phone number first.</p>}
        {newNumber && base?.text_consent && <p className="text-xs text-amber-800">{NEW_NUMBER_NOTE}</p>}
        {fields.consent && <p className="mt-1 text-xs text-red-600">{fields.consent}</p>}
      </div>

      <div className="sm:col-span-2">
        <button type="button" className={button2Cls} aria-expanded={more} aria-controls={moreId} onClick={() => setMore(!more)}>
          More
        </button>
        {more && (
          <div id={moreId} className="mt-3 grid gap-3 sm:grid-cols-2">
            <fieldset className="min-w-0">
              <legend className="text-sm font-medium text-gray-700">Office roles</legend>
              <div className="mt-1 flex flex-wrap gap-x-4">
                {OFFICE_ROLES.map((r) => (
                  <label key={r.value} className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      className="h-5 w-5 rounded border-gray-300"
                      checked={roles.includes(r.value)}
                      aria-invalid={fields.officeRoles ? true : undefined}
                      onChange={(e) => !ro && toggleRole(r.value, e.target.checked)}
                    />
                    {r.label}
                  </label>
                ))}
              </div>
              {fields.officeRoles && <p className="mt-1 text-xs text-red-600">{fields.officeRoles}</p>}
            </fieldset>
            {crewChoice !== '' && (
              <Field label="Your own word for the role" error={fields.roleLabel} hint="For example: Paver operator. You can leave it empty.">
                {(p) => <input {...p} type="text" className={fieldCls} value={roleLabel} readOnly={ro} onChange={(e) => setRoleLabel(e.target.value)} />}
              </Field>
            )}
            {mode === 'add' && (
              <Field label="The cost counts from" error={fields.costFrom} hint={FIRST_COST_HINT}>
                {(p) => <input {...p} type="date" className={fieldCls} value={costFrom} readOnly={ro} onChange={(e) => setCostFrom(e.target.value)} />}
              </Field>
            )}
            {mode === 'edit' && person && <CostHistory url={personRatesUrl(person.id)} />}
            {mode === 'edit' && person && person.active && (
              <div className="sm:col-span-2">
                <RemoveDetails person={person} onRemoved={() => onSaved({ person: { ...person, active: false }, cost: null, complete: true, createdHere: false, costLost: false, costDateChosen: false })} />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="sm:col-span-2">
        <div ref={bannerRef} tabIndex={-1}>
          <Banner text={banner} className="mb-3" />
          {checkFailed && (
            <div className="mb-3">
              <Banner text={CHECK_FAILED} className="" />
              <TryAgainList words="the check of what was saved" onRetry={() => void go()} />
            </div>
          )}
        </div>
        {line && (
          <p role="status" className="mb-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {line}
          </p>
        )}
        {candidates && (
          <div role="group" aria-labelledby={askId} className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <p id={askId} className="text-sm font-medium text-amber-900">
              {`${spoken(progress.current.sentName ?? name)} is on the list. Is this the person you just added?`}
            </p>
            <ul className="mt-2 space-y-2">
              {candidates.map((c) => (
                <CandidateRow key={c.person.id} candidate={c} onYes={() => choose(c)} onRetry={() => readCandidateCost(c.person.id)} />
              ))}
            </ul>
            <button type="button" className={`${button2Cls} mt-2`} onClick={addAnother}>
              {`No, add another ${spoken(progress.current.sentName ?? name)}`}
            </button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {/* R-14: never `disabled` while sending, so the focus stays. */}
          <button type="submit" className={buttonCls} aria-disabled={busy || nothingToSend || candidates !== null}>
            {mode === 'add' ? 'Add the person' : 'Save'}
          </button>
          {onCancel && (
            <button type="button" className={button2Cls} onClick={() => !busy && onCancel()}>
              Cancel
            </button>
          )}
        </div>
        {added && (
          <p role="status" className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {added.words}
            {added.noCostOf && onAddCost && (
              <button type="button" className={button2Cls} onClick={() => onAddCost(added.noCostOf!)}>
                Add the cost
              </button>
            )}
          </p>
        )}
      </div>
    </form>
  );
};

// ── One person of the same name (the box's question, AM-491 B 1) ─────────────
const CandidateRow: FC<{ candidate: Candidate; onYes: () => void; onRetry: () => void }> = ({ candidate, onYes, onRetry }) => {
  const nameId = useId();
  const placeId = useId();
  const yesId = useId();
  const freshId = useId();
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
      <p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-700">
        <span id={nameId} className="font-medium text-gray-900">
          {candidate.person.full_name}
        </span>
        <span id={placeId}>{candidate.place}</span>
        <CostLine cost={candidate.cost} nameId={nameId} onRetry={onRetry} />
        {candidate.fresh && (
          <span id={freshId} className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
            {ADDED_JUST_NOW}
          </span>
        )}
      </p>
      {candidate.cost.state === 'known' && (
        <button id={yesId} type="button" className={button2Cls} aria-labelledby={`${yesId} ${nameId} ${placeId}${candidate.fresh ? ` ${freshId}` : ''}`} onClick={onYes}>
          Yes, this one
        </button>
      )}
    </li>
  );
};

// ── The older costs (under "More", read when it opens) ───────────────────────
export const CostHistory: FC<{ url: string }> = ({ url }) => {
  const { rates, error, isLoading, refetch } = useRates(url);
  return (
    <div className="sm:col-span-2">
      {isLoading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : error && !rates ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-red-700">
          {error}
          <button type="button" className={button2Cls} onClick={refetch}>
            Try again
          </button>
        </p>
      ) : rates && rates.history.length > 0 ? (
        <table className="w-full text-sm">
          <caption className="text-left text-sm font-semibold text-gray-900">All costs, newest first</caption>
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
      ) : (
        <p className="text-sm text-gray-600">No cost saved yet.</p>
      )}
    </div>
  );
};

// ── "Remove this person's details" ───────────────────────────────────────────
const RemoveDetails: FC<{ person: Person; onRemoved: () => void }> = ({ person, onRemoved }) => {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const { busy, run } = useOneWrite();

  const confirm = async () => {
    setError(null);
    const res = await run(() => erasePerson(person.id));
    if (res === 'busy') return;
    if (res?.status === 200) {
      setOpen(false);
      onRemoved();
      return;
    }
    setError(readSetupRefusal(res, "Could not remove this person's details.").banner);
  };

  return (
    <>
      <button
        ref={opener}
        type="button"
        className={button2Cls}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        Remove this person's details
      </button>
      {open && (
        <ConfirmDialog
          title={`Remove the details of ${person.full_name}?`}
          confirmLabel="Remove the details"
          busy={busy}
          error={error}
          onConfirm={confirm}
          onClose={() => setOpen(false)}
          returnFocusTo={opener}
        >
          <p>Their name, phone number and e-mail address are removed. This cannot be undone.</p>
          <p>{REMOVE_KEEPS}</p>
          <p>{REMOVE_KEEPS_FILES}</p>
        </ConfirmDialog>
      )}
    </>
  );
};

// ── A row ────────────────────────────────────────────────────────────────────
const PersonRow: FC<{
  person: Person;
  place: { crew: Crew; member: CrewMember } | null;
  cost: RowCost;
  editing: boolean;
  focusCost: boolean;
  saved: string | null;
  noCrewNow: boolean;
  onRetry: () => void;
  onEdit: () => void;
  renderBox: (nameId: string) => ReactNode;
}> = ({ person, place, cost, editing, saved, noCrewNow, onRetry, onEdit, renderBox }) => {
  const nameId = useId();
  const editId = useId();
  return (
    <li id={personAnchor(person.id)} className="scroll-mt-4 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 break-words font-medium text-gray-900">
            <span id={nameId}>{person.full_name}</span>
            {!person.active && <StatusBadge>Archived</StatusBadge>}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
            <span>{place ? `${memberRoleWords(place.member)}, ${place.crew.display_name}` : 'No crew'}</span>
            {noCrewNow && !place && (
              <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">{NO_CREW_NOW}</span>
            )}
            <CostLine cost={cost} nameId={nameId} onRetry={onRetry} />
          </p>
          {!person.active && <p className="mt-0.5 text-sm text-gray-600">This person's details were removed.</p>}
        </div>
        {person.active && !editing && (
          <button id={editId} type="button" className={button2Cls} aria-expanded={false} aria-labelledby={`${editId} ${nameId}`} onClick={onEdit} data-edit={person.id}>
            Edit
          </button>
        )}
      </div>
      {saved && !editing && (
        <p role="status" className="mt-2 text-sm text-emerald-700">
          {saved}
        </p>
      )}
      {editing && <div className="mt-3">{renderBox(nameId)}</div>}
    </li>
  );
};

// ── The section ──────────────────────────────────────────────────────────────
export const PeopleSection: FC<{
  people: ListState<Person>;
  crews: ListState<Crew>;
  costs: RowCosts;
  placeOf: Map<string, { crew: Crew; member: CrewMember }>;
  today: string;
  editId: string | null;
  focusCost: boolean;
  setEdit: (personId: string | null, focusCost?: boolean) => void;
  onAddCost: (personId: string) => void;
  onChanged: () => void;
}> = ({ people, crews, costs, placeOf, today, editId, focusCost, setEdit, onAddCost, onChanged }) => {
  const [saved, setSaved] = useState<{ id: string; words: string } | null>(null);
  // AM-491 B 3: a person whose put-back failed: a yellow tag until a read
  // shows him in a crew.
  const [noCrew, setNoCrew] = useState<Set<string>>(new Set());
  const markNoCrew = (id: string) => setNoCrew((now) => new Set(now).add(id));
  // The server's answer for a person just saved stands until the list is
  // read again, so a box opened meanwhile never shows (or resends) the old.
  const [fresh, setFresh] = useState<{ items: Person[]; map: Record<string, Person> }>({ items: people.items, map: {} });
  const freshMap = fresh.items === people.items ? fresh.map : {};
  const keep = (answer: Person) =>
    setFresh((prev) => ({ items: people.items, map: { ...(prev.items === people.items ? prev.map : {}), [answer.id]: answer } }));
  const focusRow = (personId: string) => {
    // R-14: after a save the focus goes to the row (its Edit button).
    window.setTimeout(() => document.querySelector<HTMLButtonElement>(`[data-edit="${personId}"]`)?.focus(), 0);
  };
  return (
    <SetupSection id="people" title="People" intro="Everyone who works for you: crew members and office staff.">
      {people.error ? (
        <div className="mb-3">
          <Banner text={people.error} className="" />
          {/* D-4: no "Nobody yet", no count, and a way to read again. */}
          <TryAgainList words="the list of people" onRetry={people.refetch} />
        </div>
      ) : people.isLoading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : people.items.length === 0 ? (
        <p className="text-sm text-gray-600">Nobody yet. Add the first person below.</p>
      ) : (
        <ul aria-label="People" className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
          {people.items.map((listed) => freshMap[listed.id] ?? listed).map((person) => (
            <PersonRow
              key={person.id}
              person={person}
              place={placeOf.get(person.id) ?? null}
              cost={costs.costOf(person.id)}
              editing={editId === person.id}
              focusCost={focusCost}
              saved={saved?.id === person.id ? saved.words : null}
              noCrewNow={noCrew.has(person.id)}
              onRetry={() => costs.retry(person.id)}
              onEdit={() => {
                setSaved(null);
                setEdit(person.id);
              }}
              renderBox={(nameId) => (
                <PersonBox
                  // F-9: keyed by the person only; the cost state is a prop.
                  key={person.id}
                  mode="edit"
                  person={person}
                  place={placeOf.get(person.id) ?? null}
                  cost={costs.costOf(person.id)}
                  crews={crews.items}
                  today={today}
                  nameId={nameId}
                  focusCost={focusCost}
                  onRetryCost={() => costs.retry(person.id)}
                  onNoCrew={markNoCrew}
                  onSaved={({ person: answer, cost, complete, costDateChosen }) => {
                    if (answer) keep(answer);
                    if (cost) afterCostSaved(costs, person.id, cost, today);
                    onChanged();
                    if (complete) {
                      setEdit(null);
                      const words =
                        answer?.active === false
                          ? "The person's details are removed."
                          : `${answer?.full_name ?? person.full_name} is saved.${cost && costDateChosen ? ` ${countsFrom(cost)}` : ''}`;
                      setSaved({ id: person.id, words });
                      focusRow(person.id);
                    }
                  }}
                  onCancel={() => {
                    setEdit(null);
                    focusRow(person.id);
                  }}
                />
              )}
            />
          ))}
        </ul>
      )}
      {!people.error && people.count > people.items.length && (
        <p className="mt-3 text-sm text-amber-800">
          {`Only the first ${people.items.length.toLocaleString('en-CA')} of ${people.count.toLocaleString('en-CA')} people are listed here.`}
        </p>
      )}
      <div className="mt-4">
        <PersonBox
          mode="add"
          person={null}
          place={null}
          cost={null}
          crews={crews.items}
          today={today}
          onAddCost={onAddCost}
          onNoCrew={markNoCrew}
          knownPeople={people.error || people.isLoading ? null : people.items.map((x) => x.id)}
          onSaved={(outcome) => {
            if (outcome.person) afterAdded(costs, outcome.person.id, outcome, today);
            onChanged();
          }}
        />
      </div>
    </SetupSection>
  );
};
