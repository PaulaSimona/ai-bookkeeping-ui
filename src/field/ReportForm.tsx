// CON-6P — the report (AM-542 B 4 to B 9; CON-T2 6.2). The typed report is a
// draft: kept on the phone at every change, sent with one client_key at every
// try, taken away only when the server has stored it.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Answer, Caller } from './api';
import { dayWords } from './days';
import { removeDraft, saveDraft, type Draft, type ItemTyped, type PairTyped } from './draft';
import { DAY_HOURS, HOURS_EACH, QUANTITY, parse, shown, unitsText, type Rule } from './numbers';
import {
  OPEN_ITEMS,
  REASONS,
  asStored,
  build,
  machineRow,
  newKey,
  readOldDraft,
  sameAsSent,
  summary,
  type Built,
  type Confirm,
  type JobDetail,
  type StoredReport,
} from './report';
import { W } from './words';

// 'moved': the job is no longer on his list; the page shows My jobs (AM-552 B 3).
export type Reread = () => Promise<'ok' | 'gone' | 'moved' | 'offline'>;

type OverItem = { description: string; unit: string; quantity: string; to_date: string; today: string };
type Panel =
  | null
  | { kind: 'over'; items: OverItem[] }
  | { kind: 'otherCrew' }
  | { kind: 'exists'; report: StoredReport | null }
  | { kind: 'stored'; report: StoredReport }
  | { kind: 'first'; report: StoredReport };
type Message = { text: string; tone?: 'err' | 'ok' } | null;

const NO_CONFIRM: Confirm = { more: false, otherCrew: false };
let fieldSeq = 0;

export function ReportForm(props: {
  job: JobDetail;
  firstName: string;
  initial: Draft;
  call: Caller;
  reread: Reread;
  linkGone: boolean;
  onBack: () => void;
}) {
  const { job, firstName, call, reread, onBack } = props;
  // AM-556 A 2: a draft of the old kind is read as a report sent before.
  const [draft, setDraft] = useState<Draft>(() => readOldDraft(props.initial, job));
  const [confirm, setConfirm] = useState<Confirm>(NO_CONFIRM);
  const [sending, setSending] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [message, setMessage] = useState<Message>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [goneHere, setGoneHere] = useState(false);
  const [focusFirstError, setFocusFirstError] = useState(0);
  const [tried, setTried] = useState(false);
  const sendingRef = useRef(false);
  const changed = useRef(false);
  const alive = useRef(true);
  const jobRef = useRef(job);
  jobRef.current = job;
  const ids = useRef(`f${++fieldSeq}`).current;
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  // Saved at every change (B 8); a form only opened is not a draft.
  useEffect(() => {
    if (changed.current) saveDraft(draft);
  }, [draft]);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (focusFirstError) root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [focusFirstError]);

  const gone = props.linkGone || goneHere;
  // Found cancelled on a read of the job (B 10): said here, once.
  const said: Message = props.linkGone ? { text: W.linkGone, tone: 'err' } : message;
  const built = build(draft, job, confirm);

  const change = (fn: (d: Draft) => Draft) => {
    if (gone || sendingRef.current) return;
    changed.current = true;
    setDraft((d) => ({ ...fn(d), saved: Date.now() }));
    setConfirm(NO_CONFIRM);
    setServerErrors({});
    setPanel((p) => (p && (p.kind === 'over' || p.kind === 'otherCrew' || p.kind === 'exists') ? null : p));
  };

  const send = async (conf: Confirm, d: Draft = draft) => {
    if (sendingRef.current || gone) return;
    const b = build(d, jobRef.current, conf);
    setTried(true);
    if (Object.keys(b.errors).length) {
      setFocusFirstError((n) => n + 1);
      return;
    }
    if (b.empty) {
      setMessage({ text: W.fillSomething, tone: 'err' });
      return;
    }
    sendingRef.current = true;
    setSending(true);
    setPanel(null);
    setServerErrors({});
    setMessage(null);
    setConfirm(conf);
    const a = await call('POST', '/api/field/reports/', b.body);
    sendingRef.current = false;
    if (!alive.current) return;
    setSending(false);
    await answer(a, b, d);
  };

  const answer = async (a: Answer, b: Built, d: Draft) => {
    if (a.kind === 'ok') {
      const stored = asStored(a.body);
      if (!stored) {
        setMessage({ text: W.notSent, tone: 'err' });
        return;
      }
      removeDraft(d.link, d.job, d.day);
      changed.current = false;
      if (a.status === 201 || sameAsSent(stored, b.body)) {
        setPanel({ kind: 'stored', report: stored });
        setMessage({ text: W.sentThanks(firstName), tone: 'ok' });
      } else {
        setPanel({ kind: 'first', report: stored });
        setMessage({ text: W.firstArrived, tone: 'err' });
      }
      return;
    }
    if (a.kind === 'refused') {
      const body = (a.body ?? {}) as Record<string, any>;
      const code = body.code;
      if (code === 'quantity_over' && Array.isArray(body.items)) {
        setPanel({ kind: 'over', items: body.items as OverItem[] });
        setMessage({ text: W.quantityOver, tone: 'err' });
      } else if (code === 'other_crew_sent') {
        setPanel({ kind: 'otherCrew' });
        setMessage({ text: W.otherCrewSent, tone: 'err' });
      } else if (code === 'report_exists' || code === 'report_changed') {
        const stored = asStored(body.report);
        // AM-552 B 4 (N-P2): a report he may not correct (the office's): his draft can never be sent, it is taken away.
        if (stored && !stored.may_correct) {
          removeDraft(d.link, d.job, d.day);
          changed.current = false;
        }
        setPanel({ kind: 'exists', report: stored });
        setMessage({ text: W.alreadySent, tone: 'err' });
      } else if (code === 'invalid_report' && Array.isArray(body.problems)) {
        const atPlaces: Record<string, string> = {};
        const general: string[] = [];
        for (const p of body.problems as { place?: string; field?: string; detail?: string }[]) {
          const place = p.place ? b.places[p.place] : undefined;
          const detail = String(p.detail ?? '');
          if (place) {
            const key = (p.field && place.byField[p.field]) || place.main;
            atPlaces[key] = atPlaces[key] ? `${atPlaces[key]} ${detail}` : detail;
          } else if (p.field === 'no_work_reason' && d.worked === 'no') {
            atPlaces.reason = detail;
          } else if (detail && !general.includes(detail)) {
            general.push(detail);
          }
        }
        setServerErrors(atPlaces);
        setMessage({ text: general.length ? general.join(' ') : String(body.detail ?? W.notSent), tone: 'err' });
        setFocusFirstError((n) => n + 1);
      } else if (typeof body.detail === 'string' && body.detail) {
        // report_locked, day_too_old, day_out_of_range, job_has_no_crew …: the server's words.
        setMessage({ text: body.detail, tone: 'err' });
      } else {
        setMessage({ text: W.notSent, tone: 'err' });
      }
      return;
    }
    if (a.kind === 'gone') {
      // The one answer at Send (B 6): read the job once more.
      const r = await reread();
      if (!alive.current || r === 'moved') return;
      if (r === 'ok') setMessage({ text: W.officeChanged, tone: 'err' });
      else if (r === 'gone') {
        setGoneHere(true);
        setMessage({ text: W.linkGone, tone: 'err' });
      } else setMessage({ text: W.notSent, tone: 'err' });
      return;
    }
    setMessage({ text: a.kind === 'tooMany' ? W.tooMany : W.notSent, tone: 'err' });
  };

  const correctWithMine = (report: StoredReport) => {
    const next: Draft = { ...draft, replaces: report.id, key: newKey(), saved: Date.now() };
    changed.current = true;
    setDraft(next);
    void send(NO_CONFIRM, next);
  };

  // A wrong number is said as it is typed; a missing reason only once Send was pressed.
  const errorOf = (key: string): string | undefined => {
    if (serverErrors[key]) return serverErrors[key];
    if (key === 'reason' && !tried) return undefined;
    return built.errors[key];
  };
  const line = draft.worked !== null ? summary(built, draft) : '';

  if (panel && (panel.kind === 'stored' || panel.kind === 'first')) {
    return (
      <section ref={root}>
        <h2>{dayWords(draft.day)}</h2>
        <p className="fp-sub">
          {job.job_number} · {job.job_name}
        </p>
        <MessageLine message={message} />
        <ReportView report={panel.report} job={job} />
        <div className="fp-actions">
          {panel.kind === 'first' && panel.report.may_correct && (
            <button type="button" className="fp-primary" onClick={() => correctWithMine(panel.report)}>
              {W.correctWithMine}
            </button>
          )}
          <button type="button" onClick={onBack}>
            {W.back}
          </button>
        </div>
      </section>
    );
  }

  const field = (key: string, raw: string, rule: Rule, set: (v: string) => void, labelledBy: string, suffix: string, placeholder?: string, errBelow = false) => {
    const err = errorOf(key);
    const id = `${ids}-${key.replace(/[^\w-]/g, '_')}`;
    // A quantity, on leaving the field: the number as it is read, "1,234" → "1234" (AM-552 B 1). Hours: as typed.
    const asRead = () => {
      const p = parse(raw, rule);
      if (p.kind === 'ok' && p.text !== raw) set(p.text);
    };
    return (
      <span className="fp-num">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="next"
          value={raw}
          placeholder={placeholder}
          readOnly={gone}
          aria-labelledby={`${labelledBy} ${id}-u`}
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `${id}-e` : undefined}
          onChange={(e) => set(e.target.value)}
          onBlur={rule.thousands ? asRead : undefined}
        />
        <span id={`${id}-u`} className="fp-unit">
          {suffix}
        </span>
        {err && !errBelow && (
          <span id={`${id}-e`} className="fp-err">
            {err}
          </span>
        )}
      </span>
    );
  };

  // AM-556 A 2: "People" follows "Who worked" until he types into it (then it is his).
  const peopleField = (key: string, row: string, set: (v: string) => void, labelledBy: string) => {
    const err = errorOf(key);
    const id = `${ids}-${key.replace(/[^\w-]/g, '_')}`;
    const r = built.rows[row];
    return (
      <span className="fp-num fp-num-small">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="next"
          value={r?.people ?? ''}
          readOnly={gone}
          aria-labelledby={labelledBy}
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `${id}-e` : undefined}
          onFocus={(e) => r?.following && r.people && e.currentTarget.select()}
          onChange={(e) => set(e.target.value)}
        />
      </span>
    );
  };
  // Typing into People or Hours each: the pair is his, a total kept goes (AM-556 A 2).
  const setPair = (row: string, part: 'w' | 'e') => (v: string) =>
    change((d) => {
      if (row === 'other') return { ...d, other: '', otherPair: { ...(d.otherPair ?? {}), [part]: v } };
      const was: ItemTyped = d.items[row] ?? { q: '', h: '' };
      return { ...d, items: { ...d.items, [row]: { ...was, h: '', [part]: v } } };
    });
  // AM-557 2: the two fields stay level; a mistake's words stand under both.
  const pairCells = (row: string, typed: PairTyped, nameId: string) => {
    const errs = (['iw', 'ie'] as const).map((k) => [`${ids}-${k}_${row.replace(/[^\w-]/g, '_')}-e`, errorOf(`${k}:${row}`)] as const);
    return (
      <>
        <span className="fp-pair fp-together">
          <span className="fp-cell">
            <span id={`${ids}-iwl-${row}`} className="fp-label">
              {W.people}
            </span>
            {peopleField(`iw:${row}`, row, setPair(row, 'w'), `${nameId} ${ids}-iwl-${row}`)}
          </span>
          <span className="fp-cell">
            <span id={`${ids}-iel-${row}`} className="fp-label">
              {W.hoursEach}
            </span>
            {field(`ie:${row}`, typed.e ?? '', HOURS_EACH, setPair(row, 'e'), `${nameId} ${ids}-iel-${row}`, W.h, undefined, true)}
          </span>
        </span>
        {errs.map(([id, err]) =>
          err ? (
            <span key={id} id={id} className="fp-err">
              {err}
            </span>
          ) : null,
        )}
      </>
    );
  };
  // Under a row: "Total 28 h" (the pair, or a total kept); one item alone: "All 33 h are on this item.";
  // one item and other work: "The other 31 h are on this item." (AM-560 1), nothing when nothing is left.
  const rowLine = (row: string) => {
    const r = built.rows[row];
    if (built.allHours === row) return <p className="fp-sub fp-total">{W.allOnItem(unitsText(built.peopleUnits, 2))}</p>;
    if (built.restOn === row) return built.restUnits > 0 ? <p className="fp-sub fp-total">{W.restOnItem(unitsText(built.restUnits, 2))}</p> : null;
    return r && r.total !== null ? <p className="fp-sub fp-total">{W.total(unitsText(r.total, 2))}</p> : null;
  };

  const opened = new Set([...job.items.slice(0, OPEN_ITEMS).map((i) => i.id), ...draft.opened]);
  const closed = job.items.filter((i) => !opened.has(i.id));
  const reasonErr = errorOf('reason');

  return (
    <section ref={root} className={gone ? 'fp-form fp-gone' : 'fp-form'}>
      <button type="button" className="fp-back" onClick={onBack}>
        {W.back}
      </button>
      <h2>{dayWords(draft.day)}</h2>
      <p className="fp-sub">
        {job.job_number} · {job.job_name}
      </p>
      {draft.day !== job.offer_day && <p className="fp-day">{W.reportFor(dayWords(draft.day))}</p>}

      <fieldset className="fp-set">
        <legend>{W.didCrewWork}</legend>
        <div className="fp-two">
          {(['yes', 'no'] as const).map((w) => (
            <button
              key={w}
              type="button"
              className={draft.worked === w ? 'fp-primary' : undefined}
              aria-pressed={draft.worked === w}
              disabled={gone}
              onClick={() => change((d) => ({ ...d, worked: w }))}
            >
              {w === 'yes' ? W.yes : W.noWorkThatDay}
            </button>
          ))}
        </div>
      </fieldset>

      {draft.worked === 'no' && (
        <fieldset className="fp-set" aria-describedby={reasonErr ? `${ids}-reason-e` : undefined}>
          <legend>{W.noWorkThatDay}</legend>
          <div className="fp-three">
            {REASONS.map((r) => (
              <label key={r} className="fp-choice">
                <input
                  type="radio"
                  name={`${ids}-reason`}
                  value={r}
                  checked={draft.reason === r}
                  disabled={gone}
                  aria-invalid={reasonErr && r === REASONS[0] ? true : undefined}
                  onChange={() => change((d) => ({ ...d, reason: r }))}
                />
                {W.reasons[r]}
              </label>
            ))}
          </div>
          {reasonErr && (
            <p id={`${ids}-reason-e`} className="fp-err">
              {reasonErr}
            </p>
          )}
          <label className="fp-label" htmlFor={`${ids}-why`}>
            {W.why}
          </label>
          <textarea
            id={`${ids}-why`}
            rows={3}
            maxLength={200}
            value={draft.why}
            readOnly={gone}
            onChange={(e) => {
              const v = e.target.value;
              change((d) => ({ ...d, why: v }));
            }}
          />
        </fieldset>
      )}

      {draft.worked === 'yes' && (
        <>
          <Block title={W.whoWorked} id={`${ids}-who`}>
            <button
              type="button"
              disabled={gone}
              onClick={() =>
                change((d) => {
                  const people = { ...d.people };
                  for (const p of job.people) if (!(people[p.id] ?? '').trim()) people[p.id] = '8';
                  return { ...d, people };
                })
              }
            >
              {W.eightForAll}
            </button>
            {job.people.map((p) => (
              <div className="fp-line" key={p.id}>
                <span id={`${ids}-pn-${p.id}`} className="fp-name">
                  {p.name}
                </span>
                {field(`p:${p.id}`, draft.people[p.id] ?? '', DAY_HOURS, (v) => change((d) => ({ ...d, people: { ...d.people, [p.id]: v } })), `${ids}-pn-${p.id}`, W.h)}
              </div>
            ))}
            {/* AM-556 A 2: under "Who worked", the total. */}
            {built.people > 0 && <p className="fp-sub fp-total">{W.whoTotal(built.people, unitsText(built.peopleUnits, 2))}</p>}
          </Block>

          <Block title={W.whatWasDone} id={`${ids}-what`}>
            {job.items
              .filter((i) => opened.has(i.id))
              .map((i) => {
                const typed: ItemTyped = draft.items[i.id] ?? { q: '', h: '' };
                const setQ = (v: string) => change((d) => ({ ...d, items: { ...d.items, [i.id]: { ...(d.items[i.id] ?? { q: '', h: '' }), q: v } } }));
                return (
                  <div className="fp-item" key={i.id}>
                    <p id={`${ids}-it-${i.id}`} className="fp-name">
                      {i.description}
                    </p>
                    <p className="fp-sub">{W.soFar(shown(i.reported_to_date), shown(i.quantity), i.unit)}</p>
                    <div className="fp-pair">
                      <span className="fp-cell">
                        <span id={`${ids}-iql-${i.id}`} className="fp-label">
                          {W.today}
                        </span>
                        {field(`iq:${i.id}`, typed.q, QUANTITY, setQ, `${ids}-it-${i.id} ${ids}-iql-${i.id}`, i.unit)}
                      </span>
                      {pairCells(i.id, typed, `${ids}-it-${i.id}`)}
                    </div>
                    {rowLine(i.id)}
                  </div>
                );
              })}
            {closed.length > 0 && (
              <div className="fp-add">
                <label className="fp-label" htmlFor={`${ids}-more`}>
                  {W.moreItems}
                </label>
                <select
                  id={`${ids}-more`}
                  value=""
                  disabled={gone}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v) change((d) => ({ ...d, opened: [...d.opened, v] }));
                  }}
                >
                  <option value="">{W.choose}</option>
                  {closed.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.description}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="fp-item">
              <p id={`${ids}-other`} className="fp-name">
                {W.otherWork}
              </p>
              <div className="fp-pair">{pairCells('other', draft.otherPair ?? {}, `${ids}-other`)}</div>
              {rowLine('other')}
            </div>
            {built.peopleUnits > 0 && built.items > 0 && (
              <p className="fp-sub fp-placed">{W.placed(unitsText(built.placedUnits, 2), unitsText(built.peopleUnits, 2))}</p>
            )}
          </Block>

          <Block title={W.equipment} id={`${ids}-eq`}>
            {draft.machines.map((m) => {
              const machine = job.equipment.find((e) => e.id === m.id);
              if (!machine) return null;
              const itemErr = errorOf(`mi:${m.row}`);
              return (
                <div className="fp-item" key={m.row}>
                  <p id={`${ids}-mn-${m.row}`} className="fp-name">
                    {machine.name}
                  </p>
                  <div className="fp-pair">
                    <span className="fp-cell">
                      <span id={`${ids}-mhl-${m.row}`} className="fp-label">
                        {W.hoursLabel}
                      </span>
                      {field(
                        `mh:${m.row}`,
                        m.h,
                        DAY_HOURS,
                        (v) => change((d) => ({ ...d, machines: d.machines.map((x) => (x.row === m.row ? { ...x, h: v } : x)) })),
                        `${ids}-mn-${m.row} ${ids}-mhl-${m.row}`,
                        W.h,
                      )}
                    </span>
                    <span className="fp-cell">
                      <label className="fp-label" htmlFor={`${ids}-mi-${m.row}`}>
                        {W.forWhat}
                      </label>
                      <select
                        id={`${ids}-mi-${m.row}`}
                        value={m.item ?? ''}
                        disabled={gone}
                        aria-invalid={itemErr ? true : undefined}
                        aria-describedby={itemErr ? `${ids}-mi-${m.row}-e` : undefined}
                        onChange={(e) => {
                          const v = e.target.value || null;
                          change((d) => ({ ...d, machines: d.machines.map((x) => (x.row === m.row ? { ...x, item: v } : x)) }));
                        }}
                      >
                        <option value="">{W.wholeJob}</option>
                        {job.items.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.description}
                          </option>
                        ))}
                      </select>
                      {itemErr && (
                        <span id={`${ids}-mi-${m.row}-e`} className="fp-err">
                          {itemErr}
                        </span>
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={gone}
                    aria-describedby={`${ids}-mn-${m.row}`}
                    onClick={() => change((d) => ({ ...d, machines: d.machines.filter((x) => x.row !== m.row) }))}
                  >
                    {W.remove}
                  </button>
                </div>
              );
            })}
            {job.equipment.length > 0 && (
              <div className="fp-add">
                <label className="fp-label" htmlFor={`${ids}-addeq`}>
                  {W.addEquipment}
                </label>
                <select
                  id={`${ids}-addeq`}
                  value=""
                  disabled={gone}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v) change((d) => ({ ...d, machines: [...d.machines, machineRow(v, Date.now() + d.machines.length)] }));
                  }}
                >
                  <option value="">{W.choose}</option>
                  {job.equipment.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </Block>
        </>
      )}

      {draft.worked === 'yes' && (
        <>
          {/* AM-544 3: the note is for a day with work; typed before "No work that day", it stays in the draft. */}
          <label className="fp-label fp-note-label" htmlFor={`${ids}-note`}>
            {W.note}
          </label>
          <textarea
            id={`${ids}-note`}
            maxLength={500}
            rows={3}
            value={draft.note}
            readOnly={gone}
            onChange={(e) => {
              const v = e.target.value;
              change((d) => ({ ...d, note: v }));
            }}
          />
        </>
      )}
      {draft.worked !== null && line !== said?.text && <p className="fp-sum">{line}</p>}

      <MessageLine message={said} id={`${ids}-msg`} />

      {panel?.kind === 'over' && (
        <div className="fp-panel">
          <ul className="fp-plain">
            {panel.items.map((i, n) => (
              <li key={n}>
                <strong>{i.description}</strong>: {W.overLine(shown(i.today), i.unit, shown(i.to_date), shown(i.quantity))}
              </li>
            ))}
          </ul>
          <div className="fp-actions">
            <button type="button" className="fp-primary" aria-describedby={`${ids}-msg`} onClick={() => void send({ ...confirm, more: true })}>
              {W.yesSendIt}
            </button>
            <button type="button" onClick={() => setPanel(null)}>
              {W.goBack}
            </button>
          </div>
        </div>
      )}
      {panel?.kind === 'otherCrew' && (
        <div className="fp-panel fp-actions">
          <button type="button" className="fp-primary" aria-describedby={`${ids}-msg`} onClick={() => void send({ ...confirm, otherCrew: true })}>
            {W.yes}
          </button>
          <button type="button" onClick={() => setPanel(null)}>
            {W.goBack}
          </button>
        </div>
      )}
      {panel?.kind === 'exists' && (
        <div className="fp-panel">
          {panel.report && <ReportView report={panel.report} job={job} />}
          <div className="fp-actions">
            {panel.report?.may_correct && (
              <button type="button" className="fp-primary" onClick={() => correctWithMine(panel.report!)}>
                {W.correctWithMine}
              </button>
            )}
            <button type="button" onClick={() => setPanel(null)}>
              {W.goBack}
            </button>
          </div>
        </div>
      )}

      {draft.worked !== null && !gone && panel === null && (
        <button type="button" className="fp-primary fp-send" disabled={sending} onClick={() => void send(confirm)}>
          {sending ? W.sending : W.send}
        </button>
      )}
    </section>
  );
}

function Block({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section className="fp-block" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  );
}

/** The one live line of the form: each message is said once, here. */
export function MessageLine({ message, id }: { message: Message; id?: string }) {
  return (
    <p role="status" id={id} className={message?.tone ? `fp-msg fp-msg-${message.tone}` : 'fp-msg'}>
      {message?.text ?? ''}
    </p>
  );
}

export function ReportView({ report, job }: { report: StoredReport; job: JobDetail }) {
  const unitOf = (id: string | null) => job.items.find((i) => i.id === id)?.unit ?? '';
  const itemName = (id: string | null) => job.items.find((i) => i.id === id)?.description ?? '';
  if (report.no_work) {
    return (
      <div className="fp-report">
        <p>
          {W.noWorkThatDay}: {W.reasons[report.no_work_reason ?? ''] ?? report.no_work_reason}
        </p>
        {report.no_work_note && <p>{report.no_work_note}</p>}
        {report.note && (
          <>
            <h3>{W.note}</h3>
            <p>{report.note}</p>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="fp-report">
      {report.people.length > 0 && (
        <>
          <h3>{W.whoWorked}</h3>
          <ul className="fp-plain">
            {report.people.map((p) => (
              <li key={p.person_id}>
                {p.name} · {shown(p.hours)} {W.h}
              </li>
            ))}
          </ul>
        </>
      )}
      {report.items.length > 0 && (
        <>
          <h3>{W.whatWasDone}</h3>
          <ul className="fp-plain">
            {report.items.map((i, n) => (
              <li key={n}>
                <span className="fp-block-line">
                  {i.job_item_id === null
                    ? `${W.otherWork} · ${W.total(shown(i.crew_hours))}`
                    : `${i.description} · ${shown(i.quantity)} ${unitOf(i.job_item_id)} · ${W.total(shown(i.crew_hours))}`}
                </span>
                {/* AM-556 A 3: under the item's total, "4 people × 7 h" (the server's two numbers). AM-557 6: "Total", as the form says it. */}
                {i.workers !== null && i.hours_each !== null && <span className="fp-block-line fp-sub">{W.peopleTimes(i.workers, shown(i.hours_each))}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {report.machines.length > 0 && (
        <>
          <h3>{W.equipment}</h3>
          <ul className="fp-plain">
            {report.machines.map((m, n) => (
              <li key={n}>
                {m.name} · {shown(m.hours)} {W.h} · {m.job_item_id ? itemName(m.job_item_id) : W.wholeJob}
              </li>
            ))}
          </ul>
        </>
      )}
      {report.note && (
        <>
          <h3>{W.note}</h3>
          <p>{report.note}</p>
        </>
      )}
    </div>
  );
}
