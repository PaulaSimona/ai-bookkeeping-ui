// Construction setup → Crews (CON-1 screens; AM-428 ruling 3; CON-1c,
// AM-487 B 3). A card per crew: its name (or the foreman's), the foreman,
// the people with their roles, how many, and what an hour of the crew costs,
// large. When the server's crew rate is null: who has no cost yet, from the
// people's costs (AM-489 B), each with a button that opens that person's box
// at "Cost per hour"; never a partial sum, never 0.00. Take a person out of
// the crew with their last day; rename; archive. A crew is made, and a
// person put in it, in the person's box.
import { useId, useState, type FC, type FormEvent } from 'react';
import { StatusBadge } from '@/components/t2/StatusBadge';
import { updateCrew, updateCrewMember, type Crew, type CrewMember, type ListState, type RowCosts } from '@/hooks/useConstructionSetup';
import { formatIsoDate } from '@/utils/dates';
import {
  addDays,
  Banner,
  button2Cls,
  buttonCls,
  Field,
  fieldCls,
  Hidden,
  money,
  readSetupRefusal,
  SetupSection,
  TryAgainList,
  useOneWrite,
} from './parts';
import { ADDED_BY_MISTAKE, LAST_DAY_LABEL, LAST_DAY_TOO_LATE, memberRoleWords, NEW_CREW, NO_COST_YET } from './PeopleSection';

export { ADDED_BY_MISTAKE, CREW_ROLES, LAST_DAY_LABEL, LAST_DAY_TOO_LATE, memberRoleWords } from './PeopleSection';
export const COSTS_OF_CREW_FAILED = 'Could not load the cost of everybody in this crew.';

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
  if (crew.members.length === 0) return <p className="text-sm text-gray-600">Nobody in this crew yet.</p>;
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

// ── The section ──────────────────────────────────────────────────────────────
export const CrewsSection: FC<{
  crews: ListState<Crew>;
  costs: RowCosts;
  today: string;
  onChanged: () => void;
  onAddCost: (personId: string) => void;
}> = ({ crews, costs, today, onChanged, onAddCost }) => {
  const shown = [...crews.items].sort((a, b) => Number(b.active) - Number(a.active));
  return (
    <SetupSection id="crews" title="Crews" intro="A crew is a foreman and the people who work with them on a job.">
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
