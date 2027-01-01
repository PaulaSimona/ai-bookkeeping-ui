// CON-T (AM-585 B 5) — a day in words, and "Check this date." beside it when it
// is before the estimate's date or more than a year after it. AM-588 B 6: also
// when the day and the month look changed over, with the day that was meant.
import type { FC } from 'react';
import { fullDay, meantDay, oddDay } from './format';
import { T_CHECK_DATE, didYouMean } from './texts';

export const DayWords: FC<{ day: string; estimateDate: string | null | undefined; words?: (day: string) => string }> = ({ day, estimateDate, words = (d) => d }) => {
  const meant = meantDay(day, estimateDate);
  return (
    <>
      {words(fullDay(day))}
      {(meant || oddDay(day, estimateDate)) && (
        <>
          {' '}
          <span className="font-medium text-amber-800">{meant ? `${T_CHECK_DATE} ${didYouMean(fullDay(meant))}` : T_CHECK_DATE}</span>
        </>
      )}
    </>
  );
};
