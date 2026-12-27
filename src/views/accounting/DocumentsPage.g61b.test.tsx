// S98 G61b, commit 3 (G61 review R-3): on a phone the Bookkeeping Service's
// document list was 0 px high (MEASURED at 375×812, 375×667, 767×900, 768×900
// and 1280×600; 77 px at 1280×900): every box from the page down to the list's
// frame was flex-1 min-h-0 in a column of the screen's height, so the cards
// above took the height and the list got what was left.
// Wanted: under 1024 px the page scrolls as a whole and the list has its
// natural height; from 1024 px up the list fills the room it has, with a floor
// of 24rem; where there is more room, nothing changes. jsdom has no layout:
// the class contract of each box is pinned here, the heights were measured in
// a real browser for the report.
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { type DocumentRow } from '@/hooks/useDocumentList';
import { DocumentsPage } from './DocumentsPage';
import { DocumentStatusList } from './documents/DocumentStatusList';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/hooks/useAccounts', () => ({ useOrgMe: () => ({ role: 'owner', isLoading: false }) }));
vi.mock('./documents/Tier2UploadZone', () => ({ Tier2UploadZone: () => <p>upload zone</p> }));

const get = api.get as unknown as Mock<(url: string) => Promise<unknown>>;

const ROW: DocumentRow = {
  document_id: 41,
  name: 'IMG_0042.jpg',
  created_at: '2026-05-05T10:00:00Z',
  extraction_status: 'done',
  accounting_status: 'posted',
  routing_reason: null,
  display_name: 'Costco Wholesale',
  display_name_source: 'supplier',
  document_date: '2026-05-04',
  uploaded_at: '2026-05-05T10:00:01Z',
  counterparty: { id: 'c0c0c0c0-0000-4000-8000-000000000001', name: 'Costco Wholesale' },
  read_as: 'COSTCO WHOLESALE',
  total: '113.00',
  currency: 'CAD',
  document_type: 'receipt',
  duplicate_of: null,
};

const renderPage = async () => {
  get.mockImplementation((url) =>
    Promise.resolve(
      url === '/api/accounting/documents/status/'
        ? { status: 200, data: { count: 1, next: null, previous: null, results: [ROW] } }
        : { status: 404, data: {} },
    ),
  );
  render(
    <MemoryRouter initialEntries={['/accounting/documents']}>
      <Routes>
        <Route path="/accounting/documents" element={<DocumentsPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByTitle('Costco Wholesale');
};

const classes = (el: Element) => Array.from(el.classList);
// The classes a box has at every width (no width prefix), and the ones it has from 1024 px up / under 1024 px.
const plain = (el: Element) => classes(el).filter((c) => !/^(max-)?(sm|md|lg|xl):|^md:max-lg:/.test(c));
const wide = (el: Element) => classes(el).filter((c) => c.startsWith('lg:'));
const narrow = (el: Element) => classes(el).filter((c) => c.startsWith('max-lg:'));

const boxes = () => {
  const frame = screen.getByTestId('document-table-frame');
  const card = frame.parentElement as HTMLElement;
  const section = frame.closest('section') as HTMLElement;
  const page = screen.getByTestId('documents-page');
  const column = page.parentElement as HTMLElement;
  return { frame, card, section, page, column };
};

beforeEach(() => {
  get.mockReset();
});

describe('G61b R-3: the document list on a phone and on a low screen', () => {
  it('under 1024 px the page scrolls as a whole: the column takes its content’s height, at least the screen', async () => {
    await renderPage();
    const { column } = boxes();
    expect(narrow(column)).toEqual(['max-lg:h-auto', 'max-lg:min-h-full']);
    // From 1024 px up it keeps the screen's height as before.
    expect(plain(column)).toEqual(['flex', 'h-full', 'min-h-0', 'flex-col', 'bg-gray-50', 'text-gray-900']);
  });

  it('from 1024 px up the list never gets less than 24rem: the floor on the frame, a 0-px basis so it counts as 24rem', async () => {
    await renderPage();
    const { frame } = boxes();
    expect(wide(frame)).toEqual(['lg:basis-0', 'lg:min-h-96']);
    // Otherwise the one frame of before: it fills the room and scrolls both ways.
    expect(plain(frame)).toEqual(['min-h-0', 'flex-1', 'overflow-auto']);
    expect(narrow(frame)).toEqual([]);
  });

  it('from 1024 px up the floor reaches the page: card, section and page keep their automatic minimum there, the column grows to it', async () => {
    await renderPage();
    const { card, section, page, column } = boxes();
    for (const box of [card, section, page]) {
      expect(wide(box)).toEqual(['lg:min-h-auto']);
      expect(box).toHaveClass('flex', 'flex-col', 'min-h-0', 'flex-1');
    }
    expect(wide(column)).toEqual(['lg:min-h-min']);
  });

  it('under 1024 px the box chain adds no height of its own: only the column changes there', async () => {
    await renderPage();
    const { frame, card, section, page } = boxes();
    for (const box of [frame, card, section, page]) expect(narrow(box)).toEqual([]);
  });
});

describe('G61b R-3: the empty and the error row can be read on a phone', () => {
  const base = { count: 0, page: 1, setPage: vi.fn(), pageSize: 50, isLoading: false, error: null as string | null };

  for (const [name, props, text] of [
    ['the empty row', { items: [] as DocumentRow[] }, 'No documents yet — upload your first receipt above.'],
    ['the error row', { items: [] as DocumentRow[], error: 'boom' }, "Couldn't load document status — retrying shortly."],
  ] as const) {
    it(`${name}: starts at the left and wraps inside the visible frame under 1024 px; centred from 1024 px up`, () => {
      render(<DocumentStatusList {...base} {...props} />);
      const textBox = screen.getByText(text);
      const cell = textBox.closest('td') as HTMLElement;
      expect(cell).toHaveAttribute('colspan', '6');
      expect(textBox.parentElement).toBe(cell);
      expect(classes(cell)).toEqual(['px-6', 'py-12', 'text-center', 'text-sm', 'text-gray-500', 'max-lg:text-left']);
      expect(classes(textBox)).toEqual(['max-md:max-w-[calc(100vw-7.5rem)]', 'md:max-lg:max-w-[calc(100vw-23rem)]']);
      expect(within(cell).getByText(text)).toBe(textBox);
    });
  }
});
