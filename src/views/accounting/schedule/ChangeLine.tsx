// CON-8d (AM-581 5) — the one line after a change, at the bottom, until the
// next change or until he closes it. It says what was done, who is on two jobs
// now with the one press that helps, and "Undo".
import type { FC } from 'react';
import type { LineState, Next } from './changes';
import * as T from './texts';

const press = 'min-h-11 rounded-lg px-4 py-2 text-base font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-white aria-disabled:opacity-60';
export const ChangeLine: FC<{ line: LineState; busy: boolean; onUndo: () => void; onNext: (next: Next) => void; onClose: () => void }> = ({ line, busy, onUndo, onNext, onClose }) => (
  <div
    role={line.bad ? 'alert' : 'status'}
    data-line
    className={`no-print fixed inset-x-3 bottom-3 z-40 mx-auto max-h-[60dvh] max-w-2xl overflow-y-auto rounded-xl px-4 py-3 text-base text-white shadow-lg ${line.bad ? 'bg-red-700' : 'bg-gray-900'}`}
  >
    <p className="break-words font-medium">{line.words}</p>
    {line.clashes.map((c) => (
      <p key={c} className="mt-1 break-words font-semibold text-red-200">
        {c}
      </p>
    ))}
    {line.problem && (
      <p role="alert" className="mt-1 break-words font-semibold text-amber-200">
        {line.problem}
      </p>
    )}
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {line.next.map((n) => (
        <button key={n.words} type="button" className={`${press} bg-white text-gray-900`} aria-disabled={busy} onClick={() => !busy && onNext(n)}>
          {n.words}
        </button>
      ))}
      {line.undo && (
        <button type="button" className={`${press} border border-white`} aria-disabled={busy} onClick={() => !busy && onUndo()}>
          {T.S_UNDO}
        </button>
      )}
      <button type="button" className={`${press} ml-auto px-2! underline`} onClick={onClose}>
        {T.S_CLOSE}
      </button>
    </div>
  </div>
);
