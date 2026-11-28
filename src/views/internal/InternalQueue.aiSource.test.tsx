// The "AI" label (S98 D16, R12) on the staff review queue: the detail pane's
// Source goes through the one label map (entrySourceLabel, staff lane) — it
// used to be title-cased on its own and read "Ai".
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { InternalQueue } from './InternalQueue';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;

const ORG = '11111111-1111-4111-8111-111111111111';

const draft = (id: string, description: string, source: string | null) => ({
  id,
  entry_number: null,
  entry_date: '2026-09-30',
  description,
  status: 'draft',
  source,
  org_id: ORG,
  org_name: 'Invented Acme Ltd',
  confidence: '0.61',
  agent_rationale: null,
  needs_review: true,
  routing_reason: 'low_confidence',
  source_document_id: null,
  source_document_name: null,
  source_document_url: null,
  total_debits: '50.00',
  total_credits: '50.00',
  lines: [],
  created_at: '2026-10-01T10:00:00Z',
  updated_at: '2026-10-01T10:00:00Z',
});

const QUEUE = [
  draft('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Invented AI draft', 'ai'),
  draft('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Invented bank draft', 'bank_feed'),
  draft('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Invented sourceless draft', null),
];

const page = (results: unknown[]) => ({
  status: 200,
  data: { count: results.length, next: null, previous: null, results },
});

// The value under the pane's "Source" heading.
const sourceValue = (): string =>
  screen.getByText('Source').nextElementSibling?.textContent ?? '';

const open = async (description: string) => {
  await userEvent.click((await screen.findAllByText(description))[0]);
};

beforeEach(() => {
  get.mockReset();
  get.mockImplementation((url) =>
    Promise.resolve(url === '/api/accounting/review/' ? page(QUEUE) : page([])),
  );
});

describe('InternalQueue — the Source of a queued entry', () => {
  it('an AI draft reads "AI"', async () => {
    render(<InternalQueue />);
    await open('Invented AI draft');
    expect(sourceValue()).toBe('AI');
    expect(screen.queryByText('Ai')).not.toBeInTheDocument();
  });

  it('another source reads through the same map', async () => {
    render(<InternalQueue />);
    await open('Invented bank draft');
    expect(sourceValue()).toBe('Bank feed');
  });

  it('no source still reads as a dash', async () => {
    render(<InternalQueue />);
    await open('Invented sourceless draft');
    expect(sourceValue()).toBe('—');
  });
});
