// Construction setup → Crews (CON-1 screens; AM-428 ruling 3; CON-1c,
// AM-487 B 3). A card per crew: its name (or the foreman's), the foreman,
// the people with their roles, how many, and what an hour of the crew costs,
// large. When the server's crew rate is null: who has no cost yet, from the
// people's costs (AM-489 B), each with a button that opens that person's box
// at "Cost per hour"; never a partial sum, never 0.00. Take a person out of
// the crew with their last day; rename; archive. A person is put in a crew
// in the person's box; a crew is made there or (CON-14c, AM-518 B) by
// "New crew" here, with a name, since a crew with nobody in it has no
// foreman to be called by.
// CON-1D (AM-549): a crew is one row, closed when the page opens: the name,
// the foreman, how many, what an hour costs, and an arrow; the whole row
// opens and closes it, and the box above stands in it when open. "New crew"
// is the card's blue main button, at the right of its heading.
import { useId, useRef, useState, type FC, type FormEvent } from 'react';
import { Card } from '@/components/t2/Card';
import { StatusBadge } from '@/components/t2/StatusBadge';
import {
  createCrew,
  CREWS_URL,
  updateCrew,
  updateCrewMember,
  type Crew,
  type CrewMember,
  type ListState,
  type RowCosts,
} from '@/hooks/useConstructionSetup';
import { formatIsoDate } from '@/utils/dates';
import {
  addDays,
  Banner,
  button2Cls,
  buttonCls,
  Field,
  fieldCls,
  goToPart,
  Hidden,
  linkCls,
  money,
  readSetupRefusal,
  TryAgainList,
  useFocusFirstError,
  useOneWrite,
} from './parts';
import {
  ADDED_BY_MISTAKE,
  CHECK_FAILED,
  LAST_DAY_LABEL,
  LAST_DAY_TOO_LATE,
  lostAnswer,
  memberRoleWords,
  nameKey,
  NEW_CREW,
  NO_COST_YET,
  readAll,
  type Res,
} from './PeopleSection';

export { ADDED_BY_MISTAKE, CREW_ROLES, LAST_DAY_LABEL, LAST_DAY_TOO_LATE, memberRoleWords } from './PeopleSection';
export const COSTS_OF_CREW_FAILED = 'Could not load the cost of everybody in this crew.';
// CON-14c (AM-518 B): "New crew" in the Crews card.
export const NEW_CREW_BUTTON = 'New crew';
export const CREW_NAME_LABEL = 'Crew name';
export const CREW_NAME_NEEDED = 'A crew with nobody in it needs a name.';
export const CREW_NOT_SAVED = 'The crew is not saved.';
export const EMPTY_CREW = 'Nobody in this crew yet.';
export const EMPTY_CREW_HOW = "To add people, choose this crew in a person's box.";
export const GO_TO_PEOPLE = 'Go to People';

// CON-1D (AM-549 B): the words of the closed row.
export const NO_FOREMAN_YET = 'No foreman yet';
export const foremanWords = (fullName: string) => `Foreman: ${fullName}`;
export const AN_HOUR = 'an hour';
// The words used today in the box when the hour has no sum.
export const NO_CREW_COST_YET = 'No cost per hour for this crew yet: somebody in it has no rate.';

export const peopleWord = (n: number) => (n === 1 ? '1 person' : `${n} people`);

// ── What an hour of the crew costs ───────────────────────────────────────────
// The cost is the crews list's `rate`. When it is null, the people's costs
// (read once per person for the people list, AM-489 B) say who has none: no
// press, and no read of its own.
const CrewCost: FC<{
  crew: Crew;
  costs: RowCosts;
  onAddCost: (personId: string) => void;
}> = ({ crew, costs, onAddCost }) => {
  const tryId = useId();
  const wordsId = useId();
  const nameId = useId();
  if (crew.members.length === 0) {
    // AM-520 B F-1: no person's box offers an archived crew, so an archived
    // empty crew says only that nobody is in it.
    if (!crew.active) return <p className="text-sm text-gray-600">{EMPTY_CREW}</p>;
    return (
      <p className="text-sm text-gray-600">
        <span>{EMPTY_CREW}</span> <span>{EMPTY_CREW_HOW}</span>{' '}
        <button type="button" className={`${linkCls} min-h-11 text-left`} onClick={() => goToPart('people')}>
          {GO_TO_PEOPLE}
        </button>
      </p>
    );
  }
  if (crew.rate !== null && crew.rate !== undefined) {
    return (
      <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-gray-700">
        <span>An hour of this crew costs</span>
        <span className="ml-auto text-right text-2xl font-semibold tabular-nums text-gray-900">{money(crew.rate)}</span>
      </p>
    );
  }
  const states = crew.members.map((m) => ({ member: m, cost: costs.costOf(m.person_id) }));
  const missing = states.filter((x) => x.cost.state === 'known' && x.cost.rate === null).map((x) => x.member);
  const failed = states.filter((x) => x.cost.state === 'error').map((x) => x.member);
  const checking = states.some((x) => x.cost.state === 'loading');
  return (
    <div className="text-sm text-gray-700">
      <p>{NO_CREW_COST_YET}</p>
      {missing.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span>{`${NO_COST_YET}:`}</span>
          {missing.map((m) => (
            <AddCostButton key={m.id} member={m} onAddCost={onAddCost} />
          ))}
        </div>
      )}
      {failed.length > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-red-700">
          <span id={nameId}>{COSTS_OF_CREW_FAILED}</span>
          <Hidden id={wordsId}>the costs of this crew</Hidden>
          <button
            id={tryId}
            type="button"
            className={button2Cls}
            aria-labelledby={`${tryId} ${wordsId}`}
            onClick={() => failed.forEach((m) => costs.retry(m.person_id))}
          >
            Try again
          </button>
        </p>
      )}
      {checking && failed.length === 0 && missing.length === 0 && <p className="mt-1 text-gray-500">Checking who has no cost…</p>}
    </div>
  );
};

const AddCostButton: FC<{ member: CrewMember; onAddCost: (personId: string) => void }> = ({ member, onAddCost }) => {
  const id = useId();
  const wordsId = useId();
  const nameId = useId();
  return (
    <>
      <Hidden id={wordsId}>Add the cost of</Hidden>
      <button id={id} type="button" className={button2Cls} aria-labelledby={`${wordsId} ${nameId}`} onClick={() => onAddCost(member.person_id)}>
        <span id={nameId}>{member.full_name}</span>
      </button>
    </>
  );
};

// ── One member: take out of the crew ─────────────────────────────────────────
// R-2 (AM-482 B 1): the field is the LAST day the person works in this crew.
// The server counts `active_to` as the first day out (CON-2 rates_of_a_day:
// in the crew on a day when active_to > day), so the day AFTER the date
// chosen is sent. Default: today. Not later than today (R-13). For a person
// who joined today, yesterday gives a place of no day (active_to =
// active_from), and a line under the field says so. "Today" is the
// company's day (D-1).
// CON-1D (AM-549 E): every answer to a take-out opens the crew's row, if it
// was closed while the write was out.
const MemberRow: FC<{ crew: Crew; member: CrewMember; today: string; onChanged: () => void; reveal: () => void }> = ({
  crew,
  member,
  today,
  onChanged,
  reveal,
}) => {
  const [ending, setEnding] = useState(false);
  const [lastDay, setLastDay] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const nameId = useId();
  const takeId = useId();
  const formWordsId = useId();
  const joinedToday = member.active_from === today;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!lastDay) return;
    setFieldError(undefined);
    setBanner(null);
    if (lastDay > today) {
      setFieldError(LAST_DAY_TOO_LATE);
      return;
    }
    const res = await run(() => updateCrewMember(crew.id, member.id, { active_to: addDays(lastDay, 1) }));
    if (res === 'busy') return;
    reveal();
    if (res?.status === 200) {
      setEnding(false);
      onChanged();
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not take this person out of the crew.', ['active_to']);
    setFieldError(refusal.fields.active_to);
    setBanner(refusal.banner);
  };

  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p id={nameId} className="break-words text-sm text-gray-900">
            {member.full_name}
          </p>
          <p className="text-xs text-gray-600">{`${memberRoleWords(member)} · since ${formatIsoDate(member.active_from)}`}</p>
        </div>
        {crew.active && !ending && (
          <button
            id={takeId}
            type="button"
            className={button2Cls}
            aria-labelledby={`${takeId} ${nameId}`}
            onClick={() => {
              setLastDay(today);
              setFieldError(undefined);
              setBanner(null);
              setEnding(true);
            }}
          >
            Take out of the crew
          </button>
        )}
      </div>
      {ending && (
        <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2" aria-labelledby={`${formWordsId} ${nameId}`}>
          <Hidden id={formWordsId}>Take out of the crew</Hidden>
          <Field label={LAST_DAY_LABEL} error={fieldError} hint={joinedToday ? ADDED_BY_MISTAKE : undefined}>
            {(p) => (
              <input
                {...p}
                type="date"
                className={fieldCls}
                value={lastDay}
                min={addDays(member.active_from, -1)}
                max={today}
                readOnly={busy}
                onChange={(e) => setLastDay(e.target.value)}
              />
            )}
          </Field>
          <button type="submit" className={buttonCls} aria-disabled={busy || !lastDay}>
            Take out of the crew
          </button>
          <button type="button" className={button2Cls} onClick={() => !busy && setEnding(false)}>
            Cancel
          </button>
          <Banner text={banner} className="w-full" />
        </form>
      )}
    </li>
  );
};

// ── A crew: one row that opens (CON-1D, AM-549 B, C, E) ──────────────────────
// Closed: the name, "Foreman: <name>" or "No foreman yet", how many, what an
// hour costs (or, in amber, the words of the box when it has no sum), and an
// arrow. The whole row is the button; its name is said from the visible
// parts (R-4: no aria-label). Open: the box of today, unchanged. On a phone
// the row takes two lines: the name with how many, then the foreman with the
// hour; a long name wraps onto more lines, never cut.
// The box is drawn the first time the row opens and is kept (hidden) when it
// closes, so a write under way, a form being filled or a message are not
// lost; an answer that comes while it is closed opens it again.
const CrewRow: FC<{
  crew: Crew;
  costs: RowCosts;
  today: string;
  open: boolean;
  onToggle: () => void;
  reveal: () => void;
  onChanged: () => void;
  onAddCost: (personId: string) => void;
}> = ({ crew, costs, today, open, onToggle, reveal, onChanged, onAddCost }) => {
  const [kept, setKept] = useState(open);
  if (open && !kept) setKept(true);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(crew.name);
  const [nameError, setNameError] = useState<string | undefined>();
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const foreman = crew.members.find((m) => m.role === 'foreman') ?? null;
  const crewNameId = useId();
  const archivedId = useId();
  const foremanId = useId();
  const countId = useId();
  const costId = useId();
  const bodyId = useId();
  const peopleInId = useId();
  const renameId = useId();
  const renameFormId = useId();
  const archiveId = useId();

  const write = async (body: { name?: string; active?: boolean }, fallback: string, done: () => void) => {
    setNameError(undefined);
    setBanner(null);
    const res = await run(() => updateCrew(crew.id, body));
    if (res === 'busy') return;
    reveal();
    if (res?.status === 200) {
      done();
      onChanged();
      return;
    }
    const refusal = readSetupRefusal(res, fallback, 'name' in body ? ['name'] : []);
    setNameError(refusal.fields.name);
    setBanner(refusal.banner);
  };

  const hasRate = crew.rate !== null && crew.rate !== undefined;
  const noSum = !hasRate && crew.members.length > 0;
  const labelledBy = [crewNameId, crew.active ? null : archivedId, foremanId, countId, hasRate || noSum ? costId : null]
    .filter(Boolean)
    .join(' ');

  return (
    <li className="rounded-lg border border-gray-100" aria-labelledby={crewNameId}>
      <h3 className="text-base">
        {/* A phone (a narrow list), two lines: the name, how many and the
            arrow; then, the whole width, the foreman and the hour (or the
            amber words), which wrap when they must. A wide list: one line,
            the name, the foreman, how many, the hour, the arrow. */}
        <button
          type="button"
          className="grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 rounded-lg px-4 py-3 text-left hover:bg-gray-50 @xl:flex @xl:gap-4"
          aria-expanded={open}
          aria-controls={bodyId}
          aria-labelledby={labelledBy}
          onClick={onToggle}
        >
          <span className="flex min-w-0 flex-wrap items-center gap-2 @xl:order-1 @xl:flex-1">
            <span id={crewNameId} className="min-w-0 font-semibold text-gray-900 [overflow-wrap:anywhere]">
              {crew.display_name}
            </span>
            {!crew.active && (
              <span id={archivedId}>
                <StatusBadge>Archived</StatusBadge>
              </span>
            )}
          </span>
          <span id={countId} className="whitespace-nowrap text-sm text-gray-700 @xl:order-3">
            {peopleWord(crew.people_count)}
          </span>
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className={`h-5 w-5 shrink-0 text-gray-500 transition-transform @xl:order-5 ${open ? 'rotate-180' : ''}`}
          >
            <path
              fillRule="evenodd"
              d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 111.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z"
              clipRule="evenodd"
            />
          </svg>
          <span className="col-span-3 flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm text-gray-700 @xl:contents">
            <span id={foremanId} className="min-w-0 [overflow-wrap:anywhere] @xl:order-2">
              {foreman ? foremanWords(foreman.full_name) : NO_FOREMAN_YET}
            </span>
            {hasRate && (
              <span id={costId} className="whitespace-nowrap font-semibold tabular-nums text-gray-900 @xl:order-4">
                {`${money(crew.rate)} ${AN_HOUR}`}
              </span>
            )}
            {noSum && (
              <span id={costId} className="min-w-0 text-amber-700 [overflow-wrap:anywhere] @xl:order-4">
                {NO_CREW_COST_YET}
              </span>
            )}
          </span>
        </button>
      </h3>

      <div id={bodyId} hidden={!open} className="border-t border-gray-100 px-4 pb-4">
        {kept && (
          <>
            <Hidden id={peopleInId}>People in</Hidden>
            {crew.members.length > 0 && (
              <ul aria-labelledby={`${peopleInId} ${crewNameId}`} className="mt-2 divide-y divide-gray-50">
                {crew.members.map((member) => (
                  <MemberRow key={member.id} crew={crew} member={member} today={today} onChanged={onChanged} reveal={reveal} />
                ))}
              </ul>
            )}

            <div className="mt-3 rounded-lg bg-gray-50 px-4 py-3">
              <CrewCost crew={crew} costs={costs} onAddCost={onAddCost} />
            </div>

            <Banner text={banner} />

            {crew.active && (
              <div className="mt-4 space-y-4">
                {renaming ? (
                  <form
                    className="flex flex-wrap items-end gap-2"
                    aria-labelledby={`${renameFormId} ${crewNameId}`}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (busy || name.trim() === crew.name) return;
                      void write({ name: name.trim() }, 'Could not rename this crew.', () => setRenaming(false));
                    }}
                  >
                    <Hidden id={renameFormId}>Rename</Hidden>
                    <Field label="Crew name" error={nameError} hint="Leave it empty to use the foreman's name.">
                      {(p) => <input {...p} type="text" className={fieldCls} value={name} readOnly={busy} onChange={(e) => setName(e.target.value)} />}
                    </Field>
                    <button type="submit" className={buttonCls} aria-disabled={busy || name.trim() === crew.name}>
                      Save the name
                    </button>
                    <button type="button" className={button2Cls} onClick={() => !busy && setRenaming(false)}>
                      Cancel
                    </button>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button id={renameId} type="button" className={button2Cls} aria-labelledby={`${renameId} ${crewNameId}`} onClick={() => setRenaming(true)}>
                      Rename
                    </button>
                    <button
                      id={archiveId}
                      type="button"
                      className={button2Cls}
                      aria-labelledby={`${archiveId} ${crewNameId}`}
                      aria-disabled={busy}
                      onClick={() => !busy && void write({ active: false }, 'Could not archive this crew.', () => {})}
                    >
                      Archive
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </li>
  );
};

// ── New crew (CON-14c, AM-518 B) ─────────────────────────────────────────────
// One field, the name, required here. One write at a time; a lost answer is
// checked by a read of the crews before anything is sent again, as the
// person's box does: found by its name, the crew stands; not found, the next
// press sends again; the read failed, the next press reads only.
// CON-1D (AM-549 D): the button stands at the right of the card's heading;
// the form opens under the heading. `onCreated` gets the name as sent too,
// so a crew saved without one in the answer is opened when it is read.
const NewCrewForm: FC<{ onCreated: (crew: Crew | null, sentName: string) => void; onClose: () => void }> = ({
  onCreated,
  onClose,
}) => {
  const [name, setName] = useState('');
  // AM-520 B F-2: a new object at each refusal, so the field in error takes the
  // focus each time (useFocusFirstError, as the other setup forms).
  const [fields, setFields] = useState<{ name?: string }>({});
  const fieldError = fields.name;
  const setFieldError = (words: string | undefined) => setFields({ name: words });
  const formRef = useFocusFirstError(fields);
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  // The name as sent, and whether the next press only reads (a lost answer
  // whose read failed). Both go with the form when it closes.
  const sent = useRef<string | null>(null);
  const checkOnly = useRef(false);
  const formWordsId = useId();

  // The crew of the name as sent, if the server has it.
  const findSent = async (): Promise<Crew | null | 'failed'> => {
    const rows = await readAll<Crew>(CREWS_URL);
    if (rows === 'failed') return 'failed';
    const key = nameKey(sent.current ?? '');
    return rows.find((c) => !!c.name && nameKey(c.name) === key) ?? null;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const typed = name.trim();
    if (!checkOnly.current && !typed) {
      setFieldError(CREW_NAME_NEEDED);
      setBanner(null);
      return;
    }
    const outcome = await run(async (): Promise<{ crew: Crew | null } | { field?: string; banner: string | null } | null> => {
      if (!checkOnly.current) {
        sent.current = typed;
        const res: Res = await createCrew({ name: typed });
        if (res === null) return null;
        // Saved. The row stands from the answer; without a crew in it, from the next read.
        if (res?.status === 201) return { crew: res.data && typeof res.data.id === 'string' ? (res.data as Crew) : null };
        if (!lostAnswer(res)) {
          const refusal = readSetupRefusal(res, 'Could not add the crew.', ['name']);
          return { field: refusal.fields.name, banner: refusal.banner };
        }
      }
      // A lost answer (or a press that only reads): what does the server have?
      const found = await findSent();
      if (found === 'failed') {
        checkOnly.current = true;
        return { banner: CHECK_FAILED };
      }
      checkOnly.current = false;
      if (found) return { crew: found };
      return { banner: CREW_NOT_SAVED };
    });
    if (outcome === 'busy' || outcome === null) return;
    if ('crew' in outcome) {
      onCreated(outcome.crew, sent.current ?? typed);
      onClose();
      return;
    }
    setFieldError(outcome.field);
    setBanner(outcome.banner);
  };

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-wrap items-end gap-2" aria-labelledby={formWordsId}>
      <Hidden id={formWordsId}>{NEW_CREW_BUTTON}</Hidden>
      <Field label={CREW_NAME_LABEL} error={fieldError}>
        {(p) => (
          <input
            {...p}
            type="text"
            className={fieldCls}
            value={name}
            readOnly={busy}
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            // A lost answer whose read failed: the next press still reads first,
            // for the name as sent, whatever is typed meanwhile.
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
      <button type="submit" className={buttonCls} aria-disabled={busy}>
        Save
      </button>
      <button type="button" className={button2Cls} onClick={() => !busy && onClose()}>
        Cancel
      </button>
      <Banner text={banner} className="w-full" />
    </form>
  );
};

// ── The section ──────────────────────────────────────────────────────────────
// The card is drawn here, not by SetupSection, for the button in its heading;
// the same id, heading id and focus target, so the progress links still land
// on its heading.
export const CrewsSection: FC<{
  crews: ListState<Crew>;
  costs: RowCosts;
  today: string;
  onChanged: () => void;
  onAddCost: (personId: string) => void;
}> = ({ crews, costs, today, onChanged, onAddCost }) => {
  // CON-14c: a crew made here stands at once, from the server's answer, until
  // the next read of the list (which has it).
  const [made, setMade] = useState<{ items: Crew[]; crews: Crew[] }>({ items: crews.items, crews: [] });
  const madeNow = made.items === crews.items ? made.crews : [];
  const listed = [...crews.items, ...madeNow.filter((m) => !crews.items.some((c) => c.id === m.id))];
  const shown = listed.sort((a, b) => Number(b.active) - Number(a.active));

  // CON-1D (AM-549 B, E): which rows stand open, by crew id. Kept here, so a
  // row stays open when the list is read again (or read again after a failed
  // read). A crew saved with no crew in the answer is opened by its name when
  // the list has it.
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set());
  const [openByName, setOpenByName] = useState<string | null>(null);
  if (openByName !== null) {
    const found = shown.find((c) => !!c.name && nameKey(c.name) === openByName);
    if (found) {
      setOpenByName(null);
      if (!openIds.has(found.id)) setOpenIds(new Set(openIds).add(found.id));
    }
  }
  const reveal = (id: string) => setOpenIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  const toggle = (id: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const [newOpen, setNewOpen] = useState(false);
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const closeNew = () => {
    setNewOpen(false);
    window.setTimeout(() => newButtonRef.current?.focus(), 0);
  };
  const onCreated = (crew: Crew | null, sentName: string) => {
    if (crew) {
      setMade((prev) => ({ items: crews.items, crews: [...(prev.items === crews.items ? prev.crews : []), crew] }));
      reveal(crew.id);
    } else {
      setOpenByName(nameKey(sentName));
    }
    onChanged();
  };

  return (
    <section id="crews" aria-labelledby="crews-title" className="mt-8 scroll-mt-4">
      <Card padding>
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="crews-title" tabIndex={-1} className="text-lg font-semibold text-gray-900">
            Crews
          </h2>
          {!newOpen && (
            <button ref={newButtonRef} type="button" className={`${buttonCls} shrink-0`} onClick={() => setNewOpen(true)}>
              {NEW_CREW_BUTTON}
            </button>
          )}
        </div>
        <div className="mt-3 text-sm text-gray-600 sm:mt-1">A crew is a foreman and the people who work with them on a job.</div>
        {newOpen && (
          <div className="mt-4">
            <NewCrewForm onCreated={onCreated} onClose={closeNew} />
          </div>
        )}
        <div className="mt-4">
          {crews.error ? (
            <div>
              <Banner text={crews.error} className="" />
              {/* D-4: no "No crew yet", no count, and a way to read again. */}
              <TryAgainList words="the list of crews" onRetry={crews.refetch} />
            </div>
          ) : crews.isLoading ? (
            <p className="text-sm text-gray-500">Loading…</p>
          ) : shown.length === 0 ? (
            <p className="text-sm text-gray-600">{`No crew yet. To make one, choose "${NEW_CREW}" as the crew in a person's box.`}</p>
          ) : (
            <ul aria-label="Crews" className="@container space-y-3">
              {shown.map((crew) => (
                <CrewRow
                  key={crew.id}
                  crew={crew}
                  costs={costs}
                  today={today}
                  open={openIds.has(crew.id)}
                  onToggle={() => toggle(crew.id)}
                  reveal={() => reveal(crew.id)}
                  onChanged={onChanged}
                  onAddCost={onAddCost}
                />
              ))}
            </ul>
          )}
        </div>
      </Card>
    </section>
  );
};
