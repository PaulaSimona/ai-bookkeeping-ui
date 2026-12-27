// Construction setup → Crews (CON-1 screens; AM-428 ruling 3). A card per
// crew: its name (or the foreman's), the foreman, the people with their
// roles, how many, and what an hour of the crew costs. When the server's crew
// rate is null: which person has no rate yet, with a link to that person;
// never a partial sum, never 0.00. Add a person (only people in no crew; the
// others are listed with the reason), a role and its own word; take a person
// out of the crew with their last day; archive.
import { useEffect, useId, useRef, useState, type FC, type FormEvent } from 'react';
import { StatusBadge } from '@/components/t2/StatusBadge';
import {
  addCrewMember,
  createCrew,
  readPeopleWithoutRate,
  updateCrew,
  updateCrewMember,
  type Crew,
  type CrewMember,
  type CrewRole,
  type ListState,
  type Person,
} from '@/hooks/useConstructionSetup';
import { formatIsoDate } from '@/utils/dates';
import {
  addDays,
  Banner,
  button2Cls,
  buttonCls,
  Field,
  fieldCls,
  Hidden,
  localToday,
  money,
  readSetupRefusal,
  SetupSection,
  useFocusFirstError,
  useOneWrite,
} from './parts';
import { PersonLink } from './PeopleSection';

export const CREW_ROLES: { value: CrewRole; label: string }[] = [
  { value: 'foreman', label: 'Foreman' },
  { value: 'operator', label: 'Operator' },
  { value: 'labourer', label: 'Labourer' },
  { value: 'other', label: 'Other' },
];
const crewRoleLabel = (role: string) => CREW_ROLES.find((r) => r.value === role)?.label ?? role;
export const memberRoleWords = (member: CrewMember) =>
  member.role_label ? `${crewRoleLabel(member.role)} (${member.role_label})` : crewRoleLabel(member.role);

const peopleWord = (n: number) => (n === 1 ? '1 person' : `${n} people`);

// "Who?" (R-11): the answer for one crew, valid for the crew object it was
// asked for (the next crews read makes it stale).
export interface WhoAnswer {
  crew: Crew;
  missing: string[] | null;
  error: string | null;
}

// ── What an hour of the crew costs ───────────────────────────────────────────
// The cost is the crews list's `rate`. When it is null, a crew of one says
// who at once; a larger crew reads its members' rates only when the owner
// presses "Who?" (R-11, AM-482 B 3): no rate read when the page opens.
const CrewCost: FC<{
  crew: Crew;
  crewNameId: string;
  answer: WhoAnswer | undefined;
  onWho: (answer: WhoAnswer) => void;
  onOpenPerson: (personId: string) => void;
}> = ({ crew, crewNameId, answer, onWho, onOpenPerson }) => {
  const [asking, setAsking] = useState(false);
  const alive = useRef(true);
  const whoId = useId();
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  if (crew.members.length === 0) return <p className="text-sm text-gray-600">Nobody in this crew yet.</p>;
  if (crew.rate !== null && crew.rate !== undefined) {
    return (
      <p className="flex flex-wrap justify-between gap-2 text-sm text-gray-900">
        <span>An hour of this crew costs</span>
        <span className="ml-auto text-right font-semibold tabular-nums">{money(crew.rate)}</span>
      </p>
    );
  }
  const known = answer?.crew === crew ? answer : undefined;
  const missing = crew.members.length === 1 ? [crew.members[0].person_id] : known?.missing ?? null;
  const names = crew.members.filter((m) => missing?.includes(m.person_id));

  const ask = async () => {
    setAsking(true);
    const result = await readPeopleWithoutRate(
      crew.members.map((m) => m.person_id),
      () => !alive.current,
    );
    if (!alive.current || result === null) return;
    setAsking(false);
    onWho({ crew, missing: 'missing' in result ? result.missing : null, error: 'error' in result ? result.error : null });
  };

  return (
    <div className="text-sm text-gray-700">
      <p>No cost per hour for this crew yet: somebody in it has no rate.</p>
      {missing === null && (
        <>
          {known?.error && <p className="mt-1 text-red-700">{known.error}</p>}
          {asking ? (
            <p className="mt-1 text-gray-500">Checking who has no rate…</p>
          ) : (
            <>
              <Hidden id={whoId}>Who has no rate in</Hidden>
              <button type="button" className={`${button2Cls} mt-2`} aria-labelledby={`${whoId} ${crewNameId}`} onClick={() => void ask()}>
                {known?.error ? 'Try again' : 'Who?'}
              </button>
            </>
          )}
        </>
      )}
      {names.length > 0 && (
        <p className="mt-1">
          {'No rate yet: '}
          {names.map((m, i) => (
            <span key={m.id}>
              {i > 0 && ', '}
              <PersonLink person={{ id: m.person_id, name: m.full_name }} onOpen={onOpenPerson} />
            </span>
          ))}
        </p>
      )}
    </div>
  );
};

// ── One member: take out of the crew ─────────────────────────────────────────
// R-2 (AM-482 B 1): the field is the LAST day the person works in this crew.
// The server counts `active_to` as the first day out (CON-2 rates_of_a_day:
// in the crew on a day when active_to > day), so the day AFTER the date
// chosen is sent. Default: today. Not later than today (R-13). For a person
// who joined today, yesterday gives a place of no day (active_to =
// active_from), and a line under the field says so.
export const LAST_DAY_LABEL = 'Last day in this crew';
export const LAST_DAY_TOO_LATE = 'The last day cannot be after today.';
export const ADDED_BY_MISTAKE = 'Added by mistake? Choose yesterday.';

const MemberRow: FC<{ crew: Crew; member: CrewMember; onChanged: () => void }> = ({ crew, member, onChanged }) => {
  const [ending, setEnding] = useState(false);
  const [lastDay, setLastDay] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const nameId = useId();
  const takeId = useId();
  const formWordsId = useId();
  const today = localToday();
  const joinedToday = member.active_from === today;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!lastDay) return;
    setFieldError(undefined);
    setBanner(null);
    if (lastDay > localToday()) {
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
              setLastDay(localToday());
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
                disabled={busy}
                onChange={(e) => setLastDay(e.target.value)}
              />
            )}
          </Field>
          <button type="submit" className={buttonCls} disabled={busy || !lastDay}>
            Take out of the crew
          </button>
          <button type="button" className={button2Cls} disabled={busy} onClick={() => setEnding(false)}>
            Cancel
          </button>
          <Banner text={banner} className="w-full" />
        </form>
      )}
    </li>
  );
};

// ── Add a person to a crew ───────────────────────────────────────────────────
const AddMember: FC<{
  crew: Crew;
  crewNameId: string;
  people: Person[];
  crewOf: Map<string, string>;
  onChanged: () => void;
}> = ({ crew, crewNameId, people, crewOf, onChanged }) => {
  const [personId, setPersonId] = useState('');
  const [role, setRole] = useState<CrewRole>('labourer');
  const [word, setWord] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const formRef = useFocusFirstError(fields);
  const wordsId = useId();
  const active = people.filter((p) => p.active);
  const free = active.filter((p) => !crewOf.has(p.id));
  const taken = active.filter((p) => crewOf.has(p.id));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!personId) return;
    setFields({});
    setBanner(null);
    const body: { person_id: string; role: CrewRole; role_label?: string } = { person_id: personId, role };
    if (word.trim()) body.role_label = word.trim();
    const res = await run(() => addCrewMember(crew.id, body));
    if (res === 'busy') return;
    if (res?.status === 201) {
      // R-10 (AM-482 B 2): the form is empty after an add: person, role and
      // the word, so the next person never inherits the last one's role.
      setPersonId('');
      setRole('labourer');
      setWord('');
      onChanged();
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not add this person to the crew.', ['person_id', 'role', 'role_label']);
    setFields(refusal.fields);
    setBanner(refusal.banner);
  };

  return (
    <form ref={formRef} onSubmit={submit} aria-labelledby={`${wordsId} ${crewNameId}`} className="grid gap-3 sm:grid-cols-3">
      <Hidden id={wordsId}>Add a person to</Hidden>
      <Field label="Person" error={fields.person_id}>
        {(p) => (
          <select {...p} className={fieldCls} value={personId} disabled={busy} onChange={(e) => setPersonId(e.target.value)}>
            <option value="">Choose a person</option>
            {free.map((person) => (
              <option key={person.id} value={person.id}>
                {person.full_name}
              </option>
            ))}
            {taken.map((person) => (
              <option key={person.id} value={person.id} disabled>
                {`${person.full_name} (already in ${crewOf.get(person.id)})`}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Role" error={fields.role}>
        {(p) => (
          <select {...p} className={fieldCls} value={role} disabled={busy} onChange={(e) => setRole(e.target.value as CrewRole)}>
            {CREW_ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Your own word for the role" error={fields.role_label} hint="For example: Paver operator. You can leave it empty.">
        {(p) => <input {...p} type="text" className={fieldCls} value={word} disabled={busy} onChange={(e) => setWord(e.target.value)} />}
      </Field>
      <div className="sm:col-span-3">
        {role === 'foreman' && <p className="mb-2 text-xs text-gray-600">A foreman needs a phone number and an e-mail.</p>}
        <Banner text={banner} className="mb-2" />
        <button type="submit" className={button2Cls} disabled={busy || !personId}>
          Add to the crew
        </button>
      </div>
    </form>
  );
};

// ── A crew card ──────────────────────────────────────────────────────────────
const CrewCard: FC<{
  crew: Crew;
  people: Person[];
  crewOf: Map<string, string>;
  answer: WhoAnswer | undefined;
  onWho: (answer: WhoAnswer) => void;
  onChanged: () => void;
  onOpenPerson: (personId: string) => void;
}> = ({ crew, people, crewOf, answer, onWho, onChanged, onOpenPerson }) => {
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
            <MemberRow key={member.id} crew={crew} member={member} onChanged={onChanged} />
          ))}
        </ul>
      )}

      <div className="mt-3 rounded-lg bg-gray-50 px-4 py-3">
        <CrewCost crew={crew} crewNameId={crewNameId} answer={answer} onWho={onWho} onOpenPerson={onOpenPerson} />
      </div>

      <Banner text={banner} />

      {crew.active && (
        <div className="mt-4 space-y-4">
          <AddMember crew={crew} crewNameId={crewNameId} people={people} crewOf={crewOf} onChanged={onChanged} />
          {renaming ? (
            <form
              className="flex flex-wrap items-end gap-2"
              aria-labelledby={`${renameFormId} ${crewNameId}`}
              onSubmit={(e) => {
                e.preventDefault();
                void write({ name: name.trim() }, 'Could not rename this crew.', () => setRenaming(false));
              }}
            >
              <Hidden id={renameFormId}>Rename</Hidden>
              <Field label="Crew name" error={nameError} hint="Leave it empty to use the foreman's name.">
                {(p) => <input {...p} type="text" className={fieldCls} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />}
              </Field>
              <button type="submit" className={buttonCls} disabled={busy || name.trim() === crew.name}>
                Save the name
              </button>
              <button type="button" className={button2Cls} disabled={busy} onClick={() => setRenaming(false)}>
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
                disabled={busy}
                onClick={() => void write({ active: false }, 'Could not archive this crew.', () => {})}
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

// ── The section ──────────────────────────────────────────────────────────────
export const CrewsSection: FC<{
  crews: ListState<Crew>;
  people: ListState<Person>;
  crewOf: Map<string, string>;
  who: Record<string, WhoAnswer>;
  onWho: (answer: WhoAnswer) => void;
  onChanged: () => void;
  onOpenPerson: (personId: string) => void;
}> = ({ crews, people, crewOf, who, onWho, onChanged, onOpenPerson }) => {
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | undefined>();
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const shown = [...crews.items].sort((a, b) => Number(b.active) - Number(a.active));

  const add = async (event: FormEvent) => {
    event.preventDefault();
    setNameError(undefined);
    setBanner(null);
    const res = await run(() => createCrew(name.trim() ? { name: name.trim() } : {}));
    if (res === 'busy') return;
    if (res?.status === 201) {
      setName('');
      onChanged();
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not add the crew.', ['name']);
    setNameError(refusal.fields.name);
    setBanner(refusal.banner);
  };

  return (
    <SetupSection id="crews" title="Crews" intro="A crew is a foreman and the people who work with them on a job.">
      <Banner text={crews.error} className="mb-3" />
      {crews.isLoading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-gray-600">No crew yet. Add the people first, then a crew.</p>
      ) : (
        <ul aria-label="Crews" className="space-y-4">
          {shown.map((crew) => (
            <CrewCard
              key={crew.id}
              crew={crew}
              people={people.items}
              crewOf={crewOf}
              answer={who[crew.id]}
              onWho={onWho}
              onChanged={onChanged}
              onOpenPerson={onOpenPerson}
            />
          ))}
        </ul>
      )}
      <form onSubmit={add} aria-label="Add a crew" className="mt-4 flex flex-wrap items-end gap-2">
        <Field label="New crew name" error={nameError} hint="Leave it empty to use the foreman's name.">
          {(p) => <input {...p} type="text" className={fieldCls} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <button type="submit" className={buttonCls} disabled={busy}>
          Add a crew
        </button>
        <Banner text={banner} className="w-full" />
      </form>
    </SetupSection>
  );
};
