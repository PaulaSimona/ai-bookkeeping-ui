// CON-6P — test kit only: the page against the server's real answers, captured
// from my local server (con/con6-daily-report 4f08043) through the page's own
// origin (server.testkit.json; see con6p_report.md).
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FieldApp } from './FieldApp';
import type { FakeServer, Reply } from './fake.testkit';
import bodies from './server.testkit.json';
import { W } from './words';

export const SECRET = 'CANARYcanary0123456789';
export const S = bodies as unknown as Record<string, { status: number; body: any; sent: any }>;
export const JOB = S.job.body;
export const JOB_ID: string = JOB.id;
export const ID = {
  ben: JOB.people[0].id as string,
  dave: JOB.people[1].id as string,
  ivan: JOB.people[2].id as string,
  tomas: JOB.people[3].id as string,
  slab: JOB.items[0].id as string,
  paint: JOB.items[1].id as string,
  clean: JOB.items[2].id as string,
  loader: JOB.equipment[0].id as string,
  excavator: JOB.equipment[1].id as string,
};

export const reply = (name: string): Reply => ({ status: S[name].status, body: S[name].body });

export function world(server: FakeServer, job: unknown = JOB) {
  server
    .on('GET', '/api/field/me/', reply('me'))
    .on('GET', '/api/field/jobs/', reply('jobs'))
    .on('GET', `/api/field/jobs/${JOB_ID}/`, { status: 200, body: job });
  return server;
}

export function setHash(hash: string) {
  window.history.replaceState(null, '', `/f${hash}`);
}

export async function openPage() {
  setHash(`#${SECRET}`);
  const user = userEvent.setup();
  const view = render(<FieldApp />);
  await screen.findByText('12 Maple St, Vancouver');
  return { user, ...view };
}

export async function openToday(user: ReturnType<typeof userEvent.setup>, worked: 'yes' | 'no' = 'yes') {
  await user.click(screen.getByRole('button', { name: /Today's report|Yesterday's report/ }));
  await screen.findByText(W.didCrewWork);
  await user.click(screen.getByRole('button', { name: worked === 'yes' ? W.yes : W.noWorkThatDay }));
}

export const person = (name: string) => screen.getByRole('textbox', { name: `${name} ${W.h}` });
export const quantity = (item: string, unit = 'm2') => screen.getByRole('textbox', { name: `${item} ${W.today} ${unit}` });
/** AM-556 A 2: an item's (or Other work's) "People" and "Hours each". */
export const peopleOf = (item: string) => screen.getByRole('textbox', { name: `${item} ${W.people}` });
export const hoursEach = (item: string) => screen.getByRole('textbox', { name: `${item} ${W.hoursEach} ${W.h}` });
export const status = () => screen.getAllByRole('status').map((s) => s.textContent).join(' | ');

export function posts(server: FakeServer): any[] {
  return server.calls.filter((c) => c.method === 'POST').map((c) => JSON.parse(c.body ?? 'null'));
}

/**
 * Dave 8, Tomas 7.5; Slab on grade 10 m2, 2 people × 4 h (8 work hours, as
 * S.stored_201: CON-6R sends the pair, AM-556 A 1); the Canary loader 4 h on the slab.
 */
export async function typeFirstReport(user: ReturnType<typeof userEvent.setup>) {
  await user.type(person('Dave Miller'), '8');
  await user.type(person('Tomas Reyes'), '7,5');
  await user.type(quantity('Slab on grade'), '10');
  await user.type(hoursEach('Slab on grade'), '4');
  await user.selectOptions(screen.getByLabelText(W.addEquipment), 'Canary loader');
  await user.type(screen.getByRole('textbox', { name: `Canary loader Hours ${W.h}` }), '4');
  await user.selectOptions(screen.getByLabelText(W.forWhat), 'Slab on grade');
}

export const sendButton = () => screen.getByRole('button', { name: W.send });
export const drafts = () => {
  const out: Record<string, string> = {};
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i)!;
    if (k.startsWith('con6p.draft.')) out[k] = window.localStorage.getItem(k)!;
  }
  return out;
};
