// The dashboard "Needs attention" card (J1c-2, D-J1C-3, R-J1B-7): the
// counterparty row says what it counts — "entries with no client or
// supplier" — and "lines with no project" appears only when the count is a
// number above zero. The server sends null while Projects is off
// (dashboard_service.py:269-273).
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { type DashboardAttention } from '@/hooks/useDashboardSummary';
import { NeedsAttentionCard } from './analytics';

const attention = (over: Partial<DashboardAttention> = {}): DashboardAttention => ({
  entries_needs_review: 0,
  documents_processing: 0,
  entries_unassigned: 0,
  project_lines_unassigned: null,
  ...over,
});

const renderCard = (a: DashboardAttention) =>
  render(
    <MemoryRouter>
      <NeedsAttentionCard attention={a} />
    </MemoryRouter>,
  );

describe('Needs attention', () => {
  it('names the counterparty row "entries with no client or supplier", linked to the ledger', () => {
    renderCard(attention({ entries_unassigned: 4 }));

    const link = screen.getByRole('link', { name: /entries with no client or supplier/ });
    expect(link).toHaveAttribute('href', '/accounting/ledger');
    expect(link).toHaveTextContent('4');
    expect(screen.queryByText('unassigned entries')).not.toBeInTheDocument();
  });

  it('shows "lines with no project", linked to the Unassigned page, when the count is above zero', () => {
    renderCard(attention({ project_lines_unassigned: 7 }));

    const link = screen.getByRole('link', { name: /lines with no project/ });
    expect(link).toHaveAttribute('href', '/accounting/projects/unassigned');
    expect(link).toHaveTextContent('7');
  });

  it('hides the row at zero and while Projects is off (null)', () => {
    const view = renderCard(attention({ project_lines_unassigned: 0 }));
    expect(screen.queryByText('lines with no project')).not.toBeInTheDocument();
    expect(screen.getByText('Nothing needs your attention.')).toBeInTheDocument();

    view.unmount();
    renderCard(attention({ project_lines_unassigned: null, entries_needs_review: 2 }));
    expect(screen.queryByText('lines with no project')).not.toBeInTheDocument();
    expect(screen.getByText('entries need review')).toBeInTheDocument();
  });

  it('hides the row when the key is missing (an older server)', () => {
    const old = attention();
    delete (old as Partial<DashboardAttention>).project_lines_unassigned;
    renderCard(old);
    expect(screen.queryByText('lines with no project')).not.toBeInTheDocument();
  });
});
