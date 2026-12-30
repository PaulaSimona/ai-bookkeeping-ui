// CON-6P — test kit only: the server's bodies. The job, the list and the
// stored report are the real answers printed in con6_report.md (174–380); the
// refusals are built the way report_service.ReportRefusal.response() builds
// them, with the words of report_service.WORDS (con6_report.md 722–745).

export const JOB_ID = 'ff45e002-1f58-4339-87ad-ec397c8167be';
export const JOB2_ID = 'a1b2c3d4-0000-4000-8000-000000000002';
export const P = {
  ben: '078ebf2f-bb9a-4b25-8779-ed784267770c',
  dave: 'e0e0d5c3-cb8d-4b00-bb0d-0e7c66fe6465',
  ivan: '03d54bfc-3bb6-48d6-bc7a-781245eeb7ef',
  tomas: '895e5253-3f2e-4c9b-b589-bb6c2485747f',
};
export const I = {
  slab: '593c3e53-3a78-4511-8571-da1c36cb6230',
  paint: '6709368c-3224-4bec-ad19-772efc81255a',
  clean: '88e5070c-1f61-4abd-a4c8-0ed82e7e5501',
};
export const M = {
  loader: 'b765e3f9-8a5e-4d95-9545-309857165654',
  excavator: '58089473-f58f-4dd1-af3a-ac399e784c15',
};

export const ME = { first_name: 'Dave', company: 'Lakeside Concrete Ltd', open_jobs: 1 };

export const JOBS_ONE = {
  today: '2026-12-29',
  offer_day: '2026-12-29',
  jobs: [
    {
      id: JOB_ID,
      job_number: '26-001',
      job_name: 'Maple St',
      site_address: '12 Maple St, Vancouver',
      start_date: '2026-12-09',
    },
  ],
};

export const JOBS_TWO = {
  ...JOBS_ONE,
  jobs: [
    ...JOBS_ONE.jobs,
    {
      id: JOB2_ID,
      job_number: '26-002',
      job_name: 'Cedar Ave',
      site_address: '40 Cedar Ave, Burnaby',
      start_date: '2026-12-15',
    },
  ],
};

export type Day = { day: string; state: string | null; reports: string[] };

export function job(over: Record<string, unknown> = {}) {
  return {
    today: '2026-12-29',
    offer_day: '2026-12-29',
    id: JOB_ID,
    job_number: '26-001',
    job_name: 'Maple St',
    site_address: '12 Maple St, Vancouver',
    start_date: '2026-12-09',
    note: '',
    people: [
      { id: P.ben, name: 'Ben Clarke' },
      { id: P.dave, name: 'Dave Miller' },
      { id: P.ivan, name: 'Ivan Petrov' },
      { id: P.tomas, name: 'Tomas Reyes' },
    ],
    items: [
      { id: I.slab, position: 1, description: 'Slab on grade', unit: 'm2', quantity: '400.000', reported_to_date: '10.000' },
      { id: I.paint, position: 2, description: 'Paint', unit: 'm2', quantity: '900.000', reported_to_date: '0.000' },
      { id: I.clean, position: 3, description: 'Cleaning', unit: 'm2', quantity: '900.000', reported_to_date: '0.000' },
    ],
    equipment: [
      { id: M.loader, name: 'Canary loader' },
      { id: M.excavator, name: 'Excavator' },
      { id: 'a3be45cd-b5a7-457b-8c1b-7abd02105bbf', name: 'Pump truck' },
      { id: '054f1b48-a871-4366-bac6-5734a767424c', name: 'Sprayer' },
    ],
    days: [
      { day: '2026-12-29', state: 'missing', reports: [] },
      { day: '2026-12-28', state: 'missing', reports: [] },
      { day: '2026-12-27', state: null, reports: [] },
      { day: '2026-12-26', state: null, reports: [] },
      { day: '2026-12-25', state: 'missing', reports: [] },
      { day: '2026-12-24', state: 'missing', reports: [] },
      { day: '2026-12-23', state: 'missing', reports: [] },
      { day: '2026-12-22', state: 'missing', reports: [] },
    ] as Day[],
    ...over,
  };
}

export const REPORT_ID = 'cabf0256-9b42-40fa-a548-e692ff08afda';

export function stored(over: Record<string, unknown> = {}) {
  return {
    id: REPORT_ID,
    job_id: JOB_ID,
    day: '2026-12-29',
    no_work: false,
    no_work_reason: null,
    no_work_note: '',
    note: '',
    more_than_job: false,
    replaces: null,
    current: true,
    may_correct: true,
    filled_by_kind: 'foreman_link',
    filled_by_person: 'Dave Miller',
    for_person: 'Dave Miller',
    sent_at: '2026-12-29T21:51:57.178308+00:00',
    items: [{ job_item_id: I.slab, description: 'Slab on grade', quantity: '10.000', crew_hours: '8.00' }],
    people: [
      { person_id: P.dave, name: 'Dave Miller', hours: '8.00' },
      { person_id: P.tomas, name: 'Tomas Reyes', hours: '8.00' },
    ],
    machines: [{ machine_id: M.loader, name: 'Canary loader', job_item_id: I.slab, hours: '4.00' }],
    ...over,
  };
}

export const WORDS = {
  job_has_no_crew: 'Choose a crew for this job first.',
  day_out_of_range: "A report is for a day from the job's start to today.",
  day_too_old: 'Days more than a week ago are filled in by your office.',
  report_exists: 'A report for this crew, job and day was already sent. You can correct it with your numbers.',
  report_changed: 'This report was corrected in the meantime. Check the report that counts now.',
  report_locked: 'Ask your office to correct it.',
  quantity_over: 'This is more than the job has. Is it extra work?',
  invalid_report: 'The report has problems. Nothing was stored.',
  other_crew_sent: 'Another crew already sent this day. Send yours too?',
};

export const LINK_NOT_FOUND = { status: 404, body: { code: 'link_not_found' } };
