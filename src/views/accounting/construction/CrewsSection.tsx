// Construction setup → Crews (CON-1 screens; AM-428 ruling 3). A card per
// crew: its name (or the foreman's), the foreman, the people with their
// roles, how many, and what an hour of the crew costs. When the server's crew
// rate is null: which person has no rate yet, with a link to that person;
// never a partial sum, never 0.00. Add a person (only people in no crew; the
// others are listed with the reason), a role and its own word; end a place
// with a date; archive.
import { useState, type FC, type FormEvent } from 'react';
import { StatusBadge } from '@/components/t2/StatusBadge';
import {
  addCrewMember,
  createCrew,
  updateCrew,
  updateCrewMember,
  usePeopleWithoutRate,
  type Crew,
  type CrewMember,
  type CrewRole,
  type ListState,
  type Person,
} from '@/hooks/useConstructionSetup';
import { formatIsoDate } from '@/utils/dates';
import {
  Banner,
  button2Cls,
  buttonCls,
  Field,
  fieldCls,
  money,
  readSetupRefusal,
  SetupSection,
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

// ── What an hour of the crew costs ───────────────────────────────────────────
const CrewCost: FC<{ crew: Crew; onOpenPerson: (personId: string) => void }> = ({ crew, onOpenPerson }) => {
  const rateIsNull = crew.rate === null || crew.rate === undefined;
  const ids = crew.members.map((m) => m.person_id);
  const { missing, error } = usePeopleWithoutRate(ids, rateIsNull && ids.length > 0);
  if (crew.members.length === 0) return <p className="text-sm text-gray-600">Nobody in this crew yet.</p>;
  if (!rateIsNull) {
    return (
      <p className="flex flex-wrap justify-between gap-2 text-sm text-gray-900">
        <span>An hour of this crew costs</span>
        <span className="ml-auto text-right font-semibold tabular-nums">{money(crew.rate)}</span>
      </p>
    );
  }
  const names = crew.members.filter((m) => missing?.includes(m.person_id));
  return (
    <div className="text-sm text-gray-700">
      <p>No cost per hour for this crew yet: somebody in it has no rate.</p>
      {error && <p className="mt-1 text-red-700">{error}</p>}
      {missing === null && !error && <p className="mt-1 text-gray-500">Checking who has no rate…</p>}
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

// ── One member: end the place with a date ────────────────────────────────────
const MemberRow: FC<{ crew: Crew; member: CrewMember; onChanged: () => void }> = ({ crew, member, onChanged }) => {
  const [ending, setEnding] = useState(false);
  const [lastDay, setLastDay] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!lastDay) return;
    setFieldError(undefined);
    setBanner(null);
    const res = await run(() => updateCrewMember(crew.id, member.id, { active_to: lastDay }));
    if (res === 'busy') return;
    if (res?.status === 200) {
      setEnding(false);
      onChanged();
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not end this place.', ['active_to']);
    setFieldError(refusal.fields.active_to);
    setBanner(refusal.banner);
  };

  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-sm text-gray-900">{member.full_name}</p>
          <p className="text-xs text-gray-600">{`${memberRoleWords(member)} · since ${formatIsoDate(member.active_from)}`}</p>
        </div>
        {crew.active && !ending && (
          <button type="button" className={button2Cls} aria-label={`End the place of ${member.full_name}`} onClick={() => setEnding(true)}>
            End the place
          </button>
        )}
      </div>
      {ending && (
        <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2" aria-label={`End the place of ${member.full_name}`}>
          <Field label="Last day in this crew" error={fieldError}>
            {(p) => <input {...p} type="date" className={fieldCls} value={lastDay} disabled={busy} onChange={(e) => setLastDay(e.target.value)} />}
          </Field>
          <button type="submit" className={buttonCls} disabled={busy || !lastDay}>
            End the place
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
  people: Person[];
  crewOf: Map<string, string>;
  onChanged: () => void;
}> = ({ crew, people, crewOf, onChanged }) => {
  const [personId, setPersonId] = useState('');
  const [role, setRole] = useState<CrewRole>('labourer');
  const [word, setWord] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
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
      setPersonId('');
      setWord('');
      onChanged();
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not add this person to the crew.', ['person_id', 'role', 'role_label']);
    setFields(refusal.fields);
    setBanner(refusal.banner);
  };

  return (
    <form onSubmit={submit} aria-label={`Add a person to ${crew.display_name}`} className="grid gap-3 sm:grid-cols-3">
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
  onChanged: () => void;
  onOpenPerson: (personId: string) => void;
}> = ({ crew, people, crewOf, onChanged, onOpenPerson }) => {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(crew.name);
  const [nameError, setNameError] = useState<string | undefined>();
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const foreman = crew.members.find((m) => m.role === 'foreman') ?? null;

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
    <li className="rounded-lg border border-gray-100 p-4" aria-label={crew.display_name}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="flex flex-wrap items-center gap-2 break-words text-base font-semibold text-gray-900">
          {crew.display_name}
          {!crew.active && <StatusBadge>Archived</StatusBadge>}
        </h3>
        <p className="text-sm text-gray-600">{peopleWord(crew.people_count)}</p>
      </div>
      <p className="mt-1 text-sm text-gray-700">{foreman ? `Foreman: ${foreman.full_name}` : 'No foreman yet'}</p>

      {crew.members.length > 0 && (
        <ul aria-label={`People in ${crew.display_name}`} className="mt-2 divide-y divide-gray-50">
          {crew.members.map((member) => (
            <MemberRow key={member.id} crew={crew} member={member} onChanged={onChanged} />
          ))}
        </ul>
      )}

      <div className="mt-3 rounded-lg bg-gray-50 px-4 py-3">
        <CrewCost crew={crew} onOpenPerson={onOpenPerson} />
      </div>

      <Banner text={banner} />

      {crew.active && (
        <div className="mt-4 space-y-4">
          <AddMember crew={crew} people={people} crewOf={crewOf} onChanged={onChanged} />
          {renaming ? (
            <form
              className="flex flex-wrap items-end gap-2"
              aria-label={`Rename ${crew.display_name}`}
              onSubmit={(e) => {
                e.preventDefault();
                void write({ name: name.trim() }, 'Could not rename this crew.', () => setRenaming(false));
              }}
            >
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
              <button type="button" className={button2Cls} aria-label={`Rename ${crew.display_name}`} onClick={() => setRenaming(true)}>
                Rename
              </button>
              <button
                type="button"
                className={button2Cls}
                aria-label={`Archive ${crew.display_name}`}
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
  onChanged: () => void;
  onOpenPerson: (personId: string) => void;
}> = ({ crews, people, crewOf, onChanged, onOpenPerson }) => {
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
