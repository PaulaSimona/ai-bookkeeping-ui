// The construction setup (CON-1 screens; AM-488: it stands in Settings →
// Construction, under the switch, while construction is on). People, crews,
// equipment, work types, areas, overtime and "So a cost is not counted twice".
// Owner only: the tab is drawn for the owner of a business whose settings
// answer says available: true. Nothing is kept outside this component's own
// state, so leaving the tab drops the rates; the caller gives it the active
// business as its key, so a change of business starts everything afresh.
import { useCallback, useMemo, useState, type FC } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { StatusBadge } from '@/components/t2/StatusBadge';
import {
  AREAS_URL,
  companyToday,
  CREWS_URL,
  MACHINES_URL,
  machineRatesUrl,
  PERSONS_URL,
  personRatesUrl,
  useConstructionList,
  useRowCosts,
  WORK_TYPES_URL,
  type Area,
  type ConstructionSettings,
  type Crew,
  type CrewMember,
  type Machine,
  type Person,
  type SettingsPayload,
  type WorkType,
} from '@/hooks/useConstructionSetup';
import { SETTINGS_PROJECTS_PATH } from '@/views/accounting/projects/shared';
import { CrewsSection } from './CrewsSection';
import { AreasSection, WorkTypesSection } from './ListsSections';
import { MachinesSection } from './MachinesSection';
import { OvertimeSection } from './OvertimeSection';
import { goToPart, linkCls } from './parts';
import { PeopleSection, personAnchor } from './PeopleSection';
import { ScheduleSection } from './ScheduleSection';

export const STEPS = [
  { id: 'people', label: 'People' },
  { id: 'crews', label: 'Crews' },
  { id: 'machines', label: 'Equipment' },
  { id: 'work-types', label: 'Work types' },
  { id: 'areas', label: 'Areas' },
  { id: 'overtime', label: 'Overtime' },
];
// CON-8c: only on a server that has the schedule (its settings say plan_by).
const SCHEDULE_STEP = { id: 'schedule', label: 'Schedule' };

export const NOT_COUNTED_TWICE_TITLE = 'So a cost is not counted twice';

const NotCountedTwice: FC = () => (
  <section aria-labelledby="not-twice-title" className="mt-8">
    <Card padding>
      <h2 id="not-twice-title" className="text-lg font-semibold text-gray-900">
        {NOT_COUNTED_TWICE_TITLE}
      </h2>
      <p className="mt-2 text-sm text-gray-700">
        The wages of your people, and the fuel and repairs of your own equipment, are already in the cost per hour. So
        in Settings → Projects, the accounts for wages, fuel and repairs should have no job cost category.
      </p>
      <p className="mt-2 text-sm text-gray-700">
        <Link to={SETTINGS_PROJECTS_PATH} className={linkCls}>
          Open Settings → Projects
        </Link>
      </p>
      <p className="mt-2 text-xs text-gray-600">This card changes nothing by itself.</p>
    </Card>
  </section>
);

export const PROGRESS_TITLE = 'What is done and what is missing';

type Mark = 'done' | 'missing' | 'unknown' | 'checking';
const MARK_WORDS: Record<Mark, string> = { done: 'Done', missing: 'Missing', unknown: 'Not known', checking: 'Checking' };
const MARK_VARIANT = { done: 'success', missing: 'warning', unknown: 'neutral', checking: 'neutral' } as const;
const peopleCount = (n: number) => (n === 1 ? '1 person' : `${n} people`);
const join = (parts: string[]) =>
  parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;

export const ConstructionSetup: FC<{
  settings: ConstructionSettings;
  save: (payload: SettingsPayload) => Promise<{ status?: number; data?: unknown } | null>;
  refetchSettings: () => void;
}> = ({ settings, save, refetchSettings }) => {
  const people = useConstructionList<Person>(PERSONS_URL);
  const crews = useConstructionList<Crew>(CREWS_URL);
  const machines = useConstructionList<Machine>(MACHINES_URL);
  const workTypes = useConstructionList<WorkType>(WORK_TYPES_URL);
  const areas = useConstructionList<Area>(AREAS_URL);
  // D-1: the company's day (the settings answer's `today` when it is there).
  const today = companyToday(settings);
  const [edit, setEditState] = useState<{ id: string | null; focusCost: boolean }>({ id: null, focusCost: false });

  // AM-489 B: the cost of each active person: the list's `rate` when the key
  // is there, else one read per person (at most 4 at a time, never twice).
  const activePeople = useMemo(() => people.items.filter((p) => p.active), [people.items]);
  const costs = useRowCosts(activePeople, personRatesUrl);
  // D-5 / AM-489 B 4: the same for each piece of equipment.
  const machineCosts = useRowCosts(machines.items, machineRatesUrl);

  // Where each person is now (open places of active crews).
  const placeOf = useMemo(() => {
    const map = new Map<string, { crew: Crew; member: CrewMember }>();
    for (const crew of crews.items) {
      if (!crew.active) continue;
      for (const member of crew.members) map.set(member.person_id, { crew, member });
    }
    return map;
  }, [crews.items]);

  const refetchPeopleAndCrews = useCallback(() => {
    people.refetch();
    crews.refetch();
  }, [people, crews]);

  const setEdit = useCallback((id: string | null, focusCost = false) => setEditState({ id, focusCost }), []);
  // "No cost yet: <name>" in a crew opens that person's box at the cost.
  const addCost = useCallback((personId: string) => {
    setEditState({ id: personId, focusCost: true });
    document.getElementById(personAnchor(personId))?.scrollIntoView?.({ block: 'start' });
  }, []);

  // What is done and what is missing (AM-487 B 3).
  const items: { id: string; mark: Mark; words: string }[] = [];
  if (people.error) items.push({ id: 'people', mark: 'unknown', words: 'People: could not load the list' });
  else if (people.isLoading) items.push({ id: 'people', mark: 'checking', words: 'People: checking…' });
  else if (activePeople.length > 0) items.push({ id: 'people', mark: 'done', words: `People: ${activePeople.length} added` });
  else items.push({ id: 'people', mark: 'missing', words: 'People: nobody yet' });

  const states = activePeople.map((p) => costs.costOf(p.id));
  const noCost = states.filter((c) => c.state === 'known' && c.rate === null).length;
  if (people.error) items.push({ id: 'people', mark: 'unknown', words: 'Costs: not known (the list of people could not be loaded)' });
  else if (people.isLoading || states.some((c) => c.state === 'loading')) items.push({ id: 'people', mark: 'checking', words: 'Costs: checking…' });
  else if (activePeople.length === 0) items.push({ id: 'people', mark: 'missing', words: 'Costs: add people first' });
  else if (states.some((c) => c.state === 'error')) items.push({ id: 'people', mark: 'unknown', words: 'Costs: not known for everybody (a cost could not be loaded)' });
  else if (noCost > 0) items.push({ id: 'people', mark: 'missing', words: `Costs: ${peopleCount(noCost)} ${noCost === 1 ? 'has' : 'have'} no cost yet` });
  else items.push({ id: 'people', mark: 'done', words: 'Costs: every person has one' });

  const led = crews.items.filter((c) => c.active && c.members.some((m) => m.role === 'foreman')).map((c) => c.display_name);
  if (crews.error) items.push({ id: 'crews', mark: 'unknown', words: 'Crews: could not load the list' });
  else if (crews.isLoading) items.push({ id: 'crews', mark: 'checking', words: 'Crews: checking…' });
  else if (led.length > 0) items.push({ id: 'crews', mark: 'done', words: `Crews: ${join(led)} ${led.length === 1 ? 'has' : 'have'} a foreman` });
  else items.push({ id: 'crews', mark: 'missing', words: 'Crews: no crew with a foreman yet' });

  if (machines.error) items.push({ id: 'machines', mark: 'unknown', words: 'Equipment: could not load the list' });
  else if (machines.isLoading) items.push({ id: 'machines', mark: 'checking', words: 'Equipment: checking…' });
  else if (machines.items.length > 0) items.push({ id: 'machines', mark: 'done', words: `Equipment: ${machines.items.length} added` });
  else items.push({ id: 'machines', mark: 'missing', words: 'Equipment: none yet' });

  return (
    <>
      <Card padding className="mt-2">
        <h2 className="text-base font-semibold text-gray-900">{PROGRESS_TITLE}</h2>
        <ul className="mt-2 space-y-1.5 text-sm text-gray-700">
          {items.map((item) => (
            <li key={item.words.split(':')[0]} className="flex flex-wrap items-center gap-2">
              <StatusBadge variant={MARK_VARIANT[item.mark]}>{MARK_WORDS[item.mark]}</StatusBadge>
              <button type="button" onClick={() => goToPart(item.id)} className={`${linkCls} text-left`}>
                {item.words}
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-gray-600">
          {'Then: '}
          {[...STEPS.slice(3), ...(settings.plan_by === null ? [] : [SCHEDULE_STEP])].map((step, i) => (
            <span key={step.id}>
              {i > 0 && ' · '}
              <button type="button" onClick={() => goToPart(step.id)} className={linkCls}>
                {step.label}
              </button>
            </span>
          ))}
        </p>
      </Card>

      <PeopleSection
        people={people}
        crews={crews}
        costs={costs}
        placeOf={placeOf}
        today={today}
        editId={edit.id}
        focusCost={edit.focusCost}
        setEdit={setEdit}
        onAddCost={addCost}
        onChanged={refetchPeopleAndCrews}
      />
      <CrewsSection crews={crews} costs={costs} today={today} onChanged={refetchPeopleAndCrews} onAddCost={addCost} />
      <MachinesSection machines={machines} costs={machineCosts} today={today} />
      <WorkTypesSection workTypes={workTypes} />
      <AreasSection areas={areas} />
      <OvertimeSection settings={settings} save={save} refetch={refetchSettings} />
      {settings.plan_by !== null && <ScheduleSection settings={settings} save={save} refetch={refetchSettings} today={today} />}
      <NotCountedTwice />
    </>
  );
};
