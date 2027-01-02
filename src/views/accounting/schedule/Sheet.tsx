// CON-8d — the box of every change: a sheet from the bottom on a phone, a
// small window in the middle from 768 px up (AM-581 2). Escape, "Close" and a
// press beside it close it; the focus goes back to what opened it (when that is
// gone: SchedulePage). `now`: what it is now, under the title, after someone
// changed it (AM-591 A 3). Named by
// its visible title, never by an aria-label (R-4).
import { useEffect, useId, useRef, type FC, type ReactNode } from 'react';
import { Banner, button2Cls, linkCls } from '@/views/accounting/construction/parts';
import * as T from './texts';

export const bigButton = `${button2Cls} min-h-12! w-full bg-white text-left text-base! font-semibold`;
// 44 px to press, small to look at.
export const quietButton = `${linkCls} inline-flex min-h-11 items-center text-sm`;

export const Sheet: FC<{ title: string; sub?: ReactNode; step: string; busy: boolean; error: string | null; now?: string[]; onBack?: () => void; onClose: () => void; children: ReactNode }> = ({
  title,
  sub,
  step,
  busy,
  error,
  now = [],
  onBack,
  onClose,
  children,
}) => {
  const titleId = useId();
  const head = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => {
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  // Each step begins at its title.
  useEffect(() => {
    head.current?.focus();
    if (box.current) box.current.scrollTop = 0;
  }, [step]);
  const close = () => !busy && onClose();
  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/40 md:items-center md:p-4" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={busy}
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 pb-6 shadow-xl md:max-w-md md:rounded-2xl md:p-6"
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
          if (e.key !== 'Tab') return;
          const stops = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button, input')).filter((x) => x.tabIndex >= 0);
          if (!stops.length) return;
          const [first, last] = [stops[0], stops[stops.length - 1]];
          if (e.shiftKey && (document.activeElement === first || document.activeElement === head.current)) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 ref={head} id={titleId} tabIndex={-1} className="break-words text-xl font-semibold text-gray-900 focus:outline-none">
              {title}
            </h2>
            {sub && <div className="mt-0.5 break-words text-base text-gray-600">{sub}</div>}
            {now.map((words) => (
              <p key={words} data-now className="mt-1 break-words text-base font-semibold text-gray-900">
                {words}
              </p>
            ))}
          </div>
          <div className="flex shrink-0 gap-3">
            {onBack && (
              <button type="button" className={quietButton} aria-disabled={busy} onClick={() => !busy && onBack()}>
                {T.S_BACK}
              </button>
            )}
            <button type="button" className={quietButton} aria-disabled={busy} onClick={close}>
              {T.S_CLOSE}
            </button>
          </div>
        </div>
        {error && <Banner text={error} />}
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
};
