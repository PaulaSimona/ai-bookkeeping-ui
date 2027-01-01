// CON-6P — every word of the foreman's page, in one place (AM-542 B). Words in
// quotes in AM-542 B are used as written; the others are listed in the report.

export const W = {
  // The door and my jobs (B 1, B 2)
  noLink: 'Open the link your office sent you.',
  loading: 'Loading…',
  linkGone: 'This link no longer works. Ask your office for a new one.',
  notLoaded: 'Not loaded. Check the signal and try again.',
  tooManyRead: 'Too many tries. Wait a little and try again.',
  tryAgain: 'Try again',
  hi: (firstName: string) => `Hi ${firstName}`,
  myJobs: 'My jobs',
  // AM-552 B 3: one of his jobs no longer opens, his link still does.
  jobNotOnList: 'This job is not on your list any more.',
  back: 'Back',

  // A job (B 3)
  todaysReport: "Today's report",
  yesterdaysReport: "Yesterday's report",
  sent: 'Sent',
  noWork: 'No work',
  missing: 'Missing',
  otherCrew: 'Sent by another crew',
  notSentYet: 'Not sent yet',

  // The report (B 4, B 5)
  reportFor: (day: string) => `This report is for ${day}.`,
  didCrewWork: 'Did the crew work?',
  yes: 'Yes',
  noWorkThatDay: 'No work that day',
  reasons: { weather: 'Weather', waiting: 'Waiting', other: 'Other' } as Record<string, string>,
  why: 'Why',
  sayWhy: 'Say why there was no work.',
  whoWorked: 'Who worked',
  h: 'h',
  eightForAll: '8 h for everybody',
  whatWasDone: 'What was done',
  today: 'Today',
  // AM-545 C 1: the hours at an item and at Other work are everybody's hours on it (the report sent says it).
  // AM-556 A 2: each item and Other work: People and Hours each, the total under them.
  people: 'People',
  hoursEach: 'Hours each',
  total: (hours: string) => `Total ${hours} h`,
  allOnItem: (hours: string) => `All ${hours} h are on this item.`,
  // AM-560 1: one item and other work: the item takes what is left.
  restOnItem: (hours: string) => `The other ${hours} h are on this item.`,
  whoTotal: (n: number, hours: string) => `${n} ${n === 1 ? 'person' : 'people'}, ${hours} h`,
  // AM-556 A 3: the report sent, under an item's work hours.
  peopleTimes: (n: number, hours: string) => `${n} ${n === 1 ? 'person' : 'people'} × ${hours} h`,
  placed: (placedHours: string, total: string) => `${placedHours} of ${total} h placed.`,
  soFar: (toDate: string, total: string, unit: string) => `${toDate} of ${total} ${unit} so far`,
  moreItems: 'More items',
  choose: 'Choose…',
  otherWork: 'Other work (travel, waiting)',
  equipment: 'Equipment',
  addEquipment: 'Add equipment',
  hoursLabel: 'Hours',
  forWhat: 'For',
  wholeJob: 'Whole job',
  remove: 'Remove',
  note: 'Note',
  send: 'Send',
  sending: 'Sending…',
  fillSomething: 'Fill in the people, the work or a note.',
  summaryPeople: (n: number, hours: string) => `${n} ${n === 1 ? 'person' : 'people'}, ${hours} h.`,
  // AM-552 B 5: "1 item, other work." · "Other work." · "2 items."
  summaryWork: (items: number, other: boolean) => (items === 0 ? 'Other work.' : `${items} ${items === 1 ? 'item' : 'items'}${other ? ', other work' : ''}.`),
  summaryAllHours: (total: string) => `1 item, all ${total} h.`,
  summaryEquipment: (hours: string) => `Equipment ${hours} h.`,
  summaryNote: 'A note.',
  summaryNoWork: (reason: string) => `No work that day: ${reason}.`,

  // Numbers as typed (B 4)
  errNumber: 'Type a number, like 7.5.',
  errDecimals2: 'At most 2 decimals.',
  errDecimals3: 'At most 3 decimals.',
  errOver24: 'At most 24 h.',
  errTooLarge: 'Too large.',
  // AM-556 A 1, 2: People is a whole number from 1 to 60; Hours each needs People.
  errPeople: 'Type a whole number from 1 to 60.',
  errPeopleMissing: 'Type how many people.',

  // The answers (B 6, B 7, B 9)
  // AM-590 A 2: no second dot after a name that ends in one ("J.").
  sentThanks: (firstName: string) => `Sent. Thank you, ${firstName}.`.replace(/\.\.$/, '.'),
  quantityOver: 'This is more than the job has. Is it extra work?',
  overLine: (today: string, unit: string, toDate: string, total: string) => `today ${today} ${unit}, ${toDate} of ${total} ${unit} so far`,
  yesSendIt: 'Yes, send it',
  goBack: 'Go back',
  alreadySent: 'This day was already sent.',
  correctWithMine: 'Correct it with my numbers',
  otherCrewSent: 'Another crew already sent this day. Send yours too?',
  tooMany: 'Too many tries. Wait a little and press Send again.',
  officeChanged: 'Something changed at the office. Check the people and send again.',
  notSent: 'Not sent. Your report is saved on this phone.',
  firstArrived: 'Your first numbers arrived.',
  correct: 'Correct',
};
