// ExportBar (S98 D16): the two optional props the Ledger pages use — hidePrint
// and disabledHint — and the bar every other caller keeps getting.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { ExportBar } from './ExportBar';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn() } }));
const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;

const buttonNames = () => screen.getAllByRole('button').map((b) => b.textContent);

beforeEach(() => {
  get.mockReset();
});

describe('ExportBar', () => {
  it('by default shows Export PDF, Export Excel and Print, all enabled, and no hint', () => {
    const { container } = render(<ExportBar kind="pnl" period={{ period: 'ytd' }} />);
    expect(buttonNames()).toEqual(['Export PDF', 'Export Excel', 'Print']);
    for (const button of screen.getAllByRole('button')) expect(button).toBeEnabled();
    expect(container.querySelectorAll('span')).toHaveLength(0);
  });

  it('hidePrint leaves Print out and nothing else', () => {
    render(<ExportBar kind="general_ledger" period={{ period: 'ytd' }} hidePrint />);
    expect(buttonNames()).toEqual(['Export PDF', 'Export Excel']);
    for (const button of screen.getAllByRole('button')) expect(button).toBeEnabled();
  });

  it('disabledHint disables both exports, shows the reason and sends nothing', async () => {
    render(
      <ExportBar
        kind="general_ledger"
        period={{ period: 'ytd' }}
        hidePrint
        disabledHint="Set both dates, or clear both for year to date."
      />,
    );
    const pdf = screen.getByRole('button', { name: 'Export PDF' });
    const excel = screen.getByRole('button', { name: 'Export Excel' });
    expect(pdf).toBeDisabled();
    expect(excel).toBeDisabled();
    expect(screen.getByText('Set both dates, or clear both for year to date.')).toBeInTheDocument();

    await userEvent.click(pdf);
    await userEvent.click(excel);
    expect(get).not.toHaveBeenCalled();
  });

  it('shows a failed export as its sentence, under the buttons', async () => {
    get.mockResolvedValue({
      status: 429,
      data: new Blob([JSON.stringify({ detail: 'export_busy' })]),
      headers: {},
    });
    render(<ExportBar kind="general_ledger" period={{ period: 'ytd' }} hidePrint />);
    await userEvent.click(screen.getByRole('button', { name: 'Export Excel' }));

    expect(
      await screen.findByText('Another large export is running. Try again in a minute.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/export_busy/)).not.toBeInTheDocument();
  });
});
