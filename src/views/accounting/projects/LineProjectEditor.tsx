// The change control of one ledger line's project and job cost category
// (J1c-2, R-J1C-7; shared by the client ledger and, J1c-3a F9, the
// accountant's ledger). The picker is AssignControls in line mode; this box
// adds its Close button. `categories` false hides the six cost categories
// (an income line, F8). Client lane only.
import { type FC } from 'react';
import { type AssignResult } from '@/hooks/useUnassignedLines';
import { AssignControls } from './AssignControls';

export interface EditableLine {
  id: string;
  account_code: string | null;
  account_name: string | null;
  project_id?: string | null;
  project_name?: string | null;
  job_cost_category?: string | null;
}

export const lineName = (line: Pick<EditableLine, 'account_code' | 'account_name'>): string =>
  `${line.account_code ?? ''} ${line.account_name ?? ''}`.replace(/\s+/g, ' ').trim();

interface Props {
  line: EditableLine;
  categories: boolean;
  onDone: (result: AssignResult) => void;
  onGone: () => void;
  onClose: () => void;
  className?: string;
}

export const LineProjectEditor: FC<Props> = ({ line, categories, onDone, onGone, onClose, className = '' }) => (
  <div className={`rounded-lg border border-gray-200 bg-white p-3 ${className}`}>
    <AssignControls
      key={line.id}
      mode="line"
      label={`Project and category of ${lineName(line)}`}
      lineIds={[line.id]}
      current={{
        project_id: line.project_id ?? null,
        project_name: line.project_name ?? null,
        job_cost_category: line.job_cost_category ?? null,
      }}
      categories={categories}
      onDone={onDone}
      onGone={onGone}
    />
    <button type="button" className="mt-2 text-xs font-medium text-gray-500 hover:underline" onClick={onClose}>
      Close
    </button>
  </div>
);
