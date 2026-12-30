// CON-7U commit 3 — the books' page of a draft made from a job (AM-551 C 5, D, F).
//
// DraftReady: after "Make the draft" the books' page says the draft is ready
// and, when the job's days have no term in the books, the days (the state the
// job's page opened it with).
//
// ProgressDraftParts: for a draft with a project, the owner, construction on:
// the job of that project (its reference), then the preview's earlier list;
// when it names this invoice, the project and the holdback stand with the
// lines and the client, with "Change the quantities on the job's page."
// While it is read, or when it cannot be read, nothing is added: the page is
// as today, and the server's 409 (progress_invoice) still speaks at an edit.
import { useEffect, useState, type FC } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { useOrgContext } from '@/context/OrgContext';
import { useConstructionSettings } from '@/hooks/useConstructionSetup';
import { useOrgNow } from '@/hooks/useOrgNow';
import { findProjectJob } from '@/hooks/useJobs';
import type { Res } from '@/hooks/useEstimates';
import { askPreview, isPreview, readProject } from '@/hooks/useProgressInvoice';
import type { SalesInvoice } from '@/types/salesInvoice';
import type { DraftMade } from '@/views/accounting/jobs/MakeInvoice';
import * as T from '@/views/accounting/jobs/texts';

export const DraftReady: FC<{ isDraft: boolean }> = ({ isDraft }) => {
  const made = (useLocation().state as DraftMade | null)?.progressDraft ?? null;
  if (!made || !isDraft) return null;
  return (
    <div role="status" className="mt-4 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-900">
      <p>{T.T_DRAFT_READY}</p>
      {made.days != null && <p className="mt-1">{T.daysWithoutTerm(made.days)}</p>}
    </div>
  );
};

// The job's page of the project, with its invoices open.
export const jobPagePath = (projectId: string) => `/accounting/projects/${encodeURIComponent(projectId)}?row=invoices`;

const useMadeFromJob = (invoice: SalesInvoice & { project_id: string }): boolean => {
  const { activeRole } = useOrgContext();
  const owner = activeRole === 'owner';
  const construction = useConstructionSettings(owner);
  const on = owner && !!construction.settings?.available && !!construction.settings?.enabled;
  const orgRef = useOrgNow();
  const key = on ? `${invoice.id}|${invoice.project_id}` : null;
  const [found, setFound] = useState<string | null>(null);
  useEffect(() => {
    if (!key) return undefined;
    let gone = false;
    const org = orgRef.current;
    const keep = () => !gone && orgRef.current === org;
    void (async () => {
      let project: Res;
      try {
        project = await readProject(invoice.project_id);
      } catch {
        project = undefined;
      }
      if (!keep() || project?.status !== 200 || typeof project.data?.reference !== 'string') return;
      const job = await findProjectJob(project.data.reference, invoice.project_id, keep);
      if (!job || !('job' in job) || !keep()) return;
      let preview: Res;
      try {
        preview = await askPreview(job.job.id, {});
      } catch {
        preview = undefined;
      }
      if (!keep() || preview?.status !== 200 || !isPreview(preview.data)) return;
      if (preview.data.earlier.some((e) => e.invoice_id === invoice.id)) setFound(key);
    })();
    return () => {
      gone = true;
    };
    // `key` carries the invoice and its project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return found !== null && found === key;
};

export const ProgressDraftParts: FC<{ invoice: SalesInvoice & { project_id: string } }> = ({ invoice }) => {
  if (!useMadeFromJob(invoice)) return null;
  return (
    <Card padding className="mt-4">
      <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
        <div>
          <div className="text-xs font-medium text-gray-400">{T.T_BOOKS_PROJECT}</div>
          <div className="mt-0.5 break-words text-gray-800">{invoice.project_name ?? '—'}</div>
        </div>
        <div>
          <div className="text-xs font-medium text-gray-400">{T.T_HOLDBACK}</div>
          <div className="mt-0.5 text-gray-800">{T.percentWords(invoice.holdback_percent ?? '0')}</div>
        </div>
      </div>
      <p className="mt-3 text-sm">
        <Link to={jobPagePath(invoice.project_id)} className="font-medium text-[var(--color-primary)] underline underline-offset-2">
          {T.T_CHANGE_ON_JOB}
        </Link>
      </p>
    </Card>
  );
};
