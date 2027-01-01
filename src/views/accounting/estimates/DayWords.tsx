// CON-T (AM-585 B 5) — a day in words, and "Check this date." beside it when it
// is before the estimate's date or more than a year after it.
import type { FC } from 'react';
import { fullDay, oddDay } from './format';
import { T_CHECK_DATE } from './texts';

export const DayWords: FC<{ day: string; estimateDate: string | null | undefined; words?: (day: string) => string }> = ({ day, estimateDate, words = (d) => d }) => (
  <>
    {words(fullDay(day))}
    {oddDay(day, estimateDate) && (
      <>
        {' '}
        <span className="font-medium text-amber-800">{T_CHECK_DATE}</span>
      </>
    )}
  </>
);
