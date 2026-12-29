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
import { useId, useRef, useState, type FC, type FormEvent } from 'react';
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
  SetupSection,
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

const peopleWord = (n: number) => (n === 1 ? '1 person' : `${n} people`);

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
      <p>No cost per hour for this crew yet: somebody in it has no rate.</p>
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
const MemberRow: FC<{ crew: Crew; member: CrewMember; today: string; onChanged: () => void }> = ({ crew, member, today, onChanged }) => {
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

// ── A crew card ──────────────────────────────────────────────────────────────
const CrewCard: FC<{
  crew: Crew;
  costs: RowCosts;
  today: string;
  onChanged: () => void;
  onAddCost: (personId: string) => void;
}> = ({ crew, costs, today, onChanged, onAddCost }) => {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(crew.name);
  const [nameError, setNameError] = useState<string | undefined>();
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const foreman = crew.members.find((m) => m.role === 'foreman') ?? null;
  const crewNameId = useId();
  const peopleInId = useId();
  const renameId = useId();
  const renameFormId = useId();
  const archiveId = useId();

  const write = async (body: { name?: string; active?: boolean }, fallback: string, done: () => void) => {
    setNameError(undefined);
    setBanner(null);
    const res = await run(() => updateCrew(crew.id, body));
    if (res === 'busy') return;
    if (res?.status === 200) {
      done();
      onChanged();
      return;
    }
    const refusal = readSetupRefusal(res, fallback, 'name' in body ? ['name'] : []);
    setNameError(refusal.fields.name);
    setBanner(refusal.banner);
  };

  return (
    <li className="rounded-lg border border-gray-100 p-4" aria-labelledby={crewNameId}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="flex flex-wrap items-center gap-2 break-words text-base font-semibold text-gray-900">
          <span id={crewNameId}>{crew.display_name}</span>
          {!crew.active && <StatusBadge>Archived</StatusBadge>}
        </h3>
        <p className="text-sm text-gray-600">{peopleWord(crew.people_count)}</p>
      </div>
      <p className="mt-1 text-sm text-gray-700">{foreman ? `Foreman: ${foreman.full_name}` : 'No foreman yet'}</p>

      <Hidden id={peopleInId}>People in</Hidden>
      {crew.members.length > 0 && (
        <ul aria-labelledby={`${peopleInId} ${crewNameId}`} className="mt-2 divide-y divide-gray-50">
          {crew.members.map((member) => (
            <MemberRow key={member.id} crew={crew} member={member} today={today} onChanged={onChanged} />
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
    </li>
  );
};

// ── New crew (CON-14c, AM-518 B) ─────────────────────────────────────────────
// One field, the name, required here. One write at a time; a lost answer is
// checked by a read of the crews before anything is sent again, as the
// person's box does: found by its name, the crew stands; not found, the next
// press sends again; the read failed, the next press reads only.
const NewCrew: FC<{ onCreated: (crew: Crew | null) => void }> = ({ onCreated }) => {
  const [open, setOpen] = useState(false);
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
  // whose read failed).
  const sent = useRef<string | null>(null);
  const checkOnly = useRef(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const formWordsId = useId();

  const close = () => {
    setOpen(false);
    setName('');
    setFieldError(undefined);
    setBanner(null);
    sent.current = null;
    checkOnly.current = false;
    window.setTimeout(() => openRef.current?.focus(), 0);
  };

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
        // Saved. The card stands from the answer; without a crew in it, from the next read.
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
      onCreated(outcome.crew);
      close();
      return;
    }
    setFieldError(outcome.field);
    setBanner(outcome.banner);
  };

  if (!open) {
    return (
      <button
        ref={openRef}
        type="button"
        className={button2Cls}
        onClick={() => {
          setOpen(true);
        }}
      >
        {NEW_CREW_BUTTON}
      </button>
    );
  }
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
      <button type="button" className={button2Cls} onClick={() => !busy && close()}>
        Cancel
      </button>
      <Banner text={banner} className="w-full" />
    </form>
  );
};

// ── The section ──────────────────────────────────────────────────────────────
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
  const onCreated = (crew: Crew | null) => {
    if (crew) setMade((prev) => ({ items: crews.items, crews: [...(prev.items === crews.items ? prev.crews : []), crew] }));
    onChanged();
  };
  return (
    <SetupSection id="crews" title="Crews" intro="A crew is a foreman and the people who work with them on a job.">
      <div className="mb-4">
        <NewCrew onCreated={onCreated} />
      </div>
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
        <ul aria-label="Crews" className="space-y-4">
          {shown.map((crew) => (
            <CrewCard key={crew.id} crew={crew} costs={costs} today={today} onChanged={onChanged} onAddCost={onAddCost} />
          ))}
        </ul>
      )}
    </SetupSection>
  );
};
