// CON-4U commit 1 — the project's page right after the acceptance: "Job
// 27-001 is open.", then the note about an expired price if the server sent
// it, then the e-mail's answer in the server's words. The acceptance's answer
// is handed over in memory (useJobs.handJobOver) for this business and this
// project, taken once: a reload shows the page without these lines.
import { useEffect, useRef, type FC } from 'react';
import type { Handed } from '@/hooks/useJobs';
import * as T from './texts';

export const JobOpened: FC<{ handed: Handed }> = ({ handed }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div ref={ref} role="status" tabIndex={-1} className="mb-4 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-900 focus:outline-none">
      <p className="font-medium">
        {handed.afterLost ? `${T.T_ACCEPT_SAVED_LOST} ` : ''}
        {T.jobOpened(handed.job.job_number)}
      </p>
      {handed.notes.map((n) => (
        <p key={n.code} className="mt-1">
          {n.detail}
        </p>
      ))}
      {handed.email && <p className="mt-1">{handed.email.detail}</p>}
    </div>
  );
};
