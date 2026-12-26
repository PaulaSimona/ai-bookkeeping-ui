// Test fixtures for the Projects report pages (J1c-3a, R-J1C-8), copied from
// the backend at fec4af1: ProjectSerializer (project_serializers.py:57-78),
// project_queries.project_report (:312-375), project_queries.summary
// (:438-502), _history_row (:293-309), and the disclosure texts verbatim
// (REPORT_DISCLOSURES :97-115, SUMMARY_DISCLOSURES :117-135). Money is
// str(Decimal), two decimals.
import { type ProjectReport, type ProjectSummary } from '@/hooks/useProjectReports';

const STORED_SENTENCE =
  'Direct cost is every expense line given to a project, grouped by the ' +
  "job-cost category stored on each line — not by the account's default " +
  'category today.';
const EXCLUSION_SENTENCE = 'Year-end closing entries, and the entries that reverse them, are left out.';

export const REPORT_DISCLOSURES = [
  'Revenue and direct cost are the posted revenue and expense lines given to ' +
    'this project and dated within the window. A reversed entry and its ' +
    'reversal are both counted, on their own dates, and net to zero.',
  STORED_SENTENCE,
  'Amounts held for this job are the balances of the asset, liability and ' +
    'equity lines given to this project, as at the end date of the window; the ' +
    'start date does not apply to them. They are not costs and are not part of ' +
    'the margin.',
  'Inventory is not valued and no percent complete is calculated: materials ' +
    'on hand, work in progress and deposits stay under the held heading until ' +
    'an entry moves them to revenue or expense.',
  'A held balance on the unusual side for its account is flagged: check classification.',
  EXCLUSION_SENTENCE,
  "Reassigned after close counts the changes to a line's project or category " +
    'made after its period was closed, by entry date within the window; the ' +
    'first 50 are listed.',
];

export const SUMMARY_DISCLOSURES = [
  'Every posted revenue and expense line dated within the window is counted ' +
    'once: in one project, in Unassigned, or in Not a job cost. The totals ' +
    'equal the profit and loss for the same window with year-end closing ' +
    'entries, and the entries that reverse them, left out.',
  'Unassigned is the revenue lines, and the expense lines carrying a job-cost ' +
    'category, that have no project and fall on or after the projects tracking ' +
    'date. A reversal follows the date of the entry it reverses.',
  'Not a job cost is every other line with no project: lines marked Not a ' +
    'job cost, expense lines with no category, and lines before the tracking ' +
    'date.',
  STORED_SENTENCE,
  'Amounts held for a job (asset, liability and equity lines) are in no row ' +
    "and no total here; they are shown on the project's own report.",
  'A status filter narrows the rows only; Projects total always covers every project.',
];

export const KITCHEN_ID = '5a1d2f1c-0000-4000-8000-000000000001';
export const DECK_ID = '5a1d2f1c-0000-4000-8000-000000000002';

export const kitchenProject = (over: Partial<ProjectReport['project']> = {}): ProjectReport['project'] => ({
  id: KITCHEN_ID,
  number: 1,
  reference: 'PO-778',
  name: 'Kitchen',
  customer_id: 'c0000000-0000-4000-8000-000000000001',
  customer_name: 'Birch Homes',
  project_type_id: 't0000000-0000-4000-8000-000000000001',
  project_type_name: 'Renovation',
  status: 'active',
  start_date: '2026-03-01',
  end_date: '2026-12-31',
  created_at: '2026-03-01T10:00:00Z',
  updated_at: '2026-03-01T10:00:00Z',
  ...over,
});

// Note the total: the server's own figure is shown, never a browser sum of the rows.
export const report = (over: Partial<ProjectReport> = {}): ProjectReport => ({
  project: kitchenProject(),
  window: { from: '2026-01-01', to: '2026-12-26' },
  revenue: '12500.00',
  direct_cost: {
    rows: [
      { category: 'materials', label: 'Materials', amount: '4200.50' },
      { category: 'labour', label: 'Labour', amount: '3100.00' },
      { category: null, label: 'No category', amount: '80.25' },
    ],
    total: '7380.75',
  },
  gross_margin: '5119.25',
  held_as_at: '2026-12-26',
  held: {
    heading: 'Held for this job (not yet cost)',
    rows: [
      { account_code: '1210', account_name: 'Work in progress', account_type: 'asset', net: '1500.00', flagged: false },
      { account_code: '2400', account_name: 'Customer deposits', account_type: 'liability', net: '250.00', flagged: true },
    ],
  },
  reassigned_after_close: { count: 0, rows: [] },
  disclosures: [...REPORT_DISCLOSURES],
  ...over,
});

export const ZERO_REPORT = (): ProjectReport =>
  report({
    revenue: '0.00',
    direct_cost: { rows: [], total: '0.00' },
    gross_margin: '0.00',
    held: { heading: 'Held for this job (not yet cost)', rows: [] },
  });

export const historyRow = (n: number, over: Partial<ProjectReport['reassigned_after_close']['rows'][number]> = {}) => ({
  id: `h0000000-0000-4000-8000-00000000000${n}`,
  created_at: '2026-11-20T15:00:00+00:00',
  line_id: `l0000000-0000-4000-8000-00000000000${n}`,
  entry_id: `e0000000-0000-4000-8000-00000000000${n}`,
  entry_number: `JE-00${40 + n}`,
  entry_date: '2026-06-30',
  project_before_id: null,
  project_after_id: KITCHEN_ID,
  category_before: null,
  category_after: 'materials',
  actor_lane: 'client',
  reason: 'Late supplier bill',
  ...over,
});

const margin = (revenue: string, cost: string, gm: string) => ({ revenue, direct_cost: cost, gross_margin: gm });
const net = (revenue: string, expense: string, n: string) => ({ revenue, expense, net: n });

export const summaryProjectRow = (n: number, name: string, over: Record<string, unknown> = {}) => ({
  project_id: `5a1d2f1c-0000-4000-8000-00000000000${n}`,
  number: n,
  reference: '',
  name,
  status: 'active',
  customer_name: 'Birch Homes',
  project_type_name: 'Renovation',
  ...margin('1000.00', '400.00', '600.00'),
  ...over,
});

export const summary = (over: Partial<ProjectSummary> = {}): ProjectSummary => ({
  projects_on: true,
  window: { from: '2026-01-01', to: '2026-12-26' },
  group: 'project',
  status: null,
  rows: {
    count: 2,
    next: null,
    previous: null,
    results: [
      summaryProjectRow(1, 'Kitchen', margin('12500.00', '7380.75', '5119.25')),
      summaryProjectRow(2, 'Deck', { status: 'completed', ...margin('800.00', '1300.00', '-500.00') }),
    ],
  },
  projects_total: margin('13300.00', '8680.75', '4619.25'),
  unassigned: { revenue: '2000.00', direct_cost: '350.00', net: '1650.00' },
  not_a_job_cost: {
    ...net('100.00', '5400.00', '-5300.00'),
    parts: {
      marked_not_a_job_cost: net('100.00', '900.00', '-800.00'),
      uncategorized_expense: net('0.00', '4300.00', '-4300.00'),
      before_tracking_date: net('0.00', '200.00', '-200.00'),
    },
  },
  totals: net('15400.00', '14430.75', '969.25'),
  reassigned_after_close_count: 0,
  disclosures: [...SUMMARY_DISCLOSURES],
  ...over,
});
