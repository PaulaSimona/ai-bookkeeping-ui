// exportErrors (S98 D16): the sentence for every failed export download. The
// body is read from a blob (what a blob request hands back), and raw JSON is
// never the message.
import { describe, expect, it } from 'vitest';
import {
  EXPORT_BUSY_MESSAGE,
  EXPORT_THROTTLED_MESSAGE,
  exportErrorMessage,
  readExportErrorBody,
  type ExportErrorWording,
} from './exportErrors';

const REPORT: ExportErrorWording = {
  rows: 'lines',
  format: 'pdf',
  pdfAdvice: 'Choose a shorter period or export to Excel.',
  forbidden: 'You do not have access to this report.',
  notFound: 'Account not found.',
  generic: 'The export could not be generated. Please try again.',
};
const BANK: ExportErrorWording = {
  rows: 'transactions',
  format: 'pdf',
  pdfAdvice: 'Narrow the date range.',
  forbidden: 'Only the account owner can manage bank transactions.',
  generic: 'Something went wrong. Please try again.',
};

const blob = (body: unknown) =>
  new Blob([typeof body === 'string' ? body : JSON.stringify(body)], { type: 'application/json' });

describe('exportErrorMessage', () => {
  it('413 for a PDF names the lines and the limit, with thousands separators', async () => {
    const body = { detail: 'export_too_large', lines: 12345, limit: 5000, format: 'pdf' };
    expect(await exportErrorMessage(413, blob(body), REPORT)).toBe(
      'This export has 12,345 lines; a PDF holds at most 5,000. Choose a shorter period or export to Excel.',
    );
  });

  it('413 for Excel has its own sentence', async () => {
    const body = { detail: 'export_too_large', lines: 250001, limit: 200000, format: 'xlsx' };
    expect(await exportErrorMessage(413, blob(body), { ...REPORT, format: 'xlsx' })).toBe(
      'This export has 250,001 lines; an Excel file holds at most 200,000. Choose a shorter period.',
    );
  });

  it('413 for the bank PDF counts transactions', async () => {
    const body = { detail: 'export_too_large', lines: 6200, limit: 5000, format: 'pdf' };
    expect(await exportErrorMessage(413, blob(body), BANK)).toBe(
      'This export has 6,200 transactions; a PDF holds at most 5,000. Narrow the date range.',
    );
  });

  it("the body's format wins over the one asked for; without it the asked format is used", async () => {
    const xlsx = { detail: 'export_too_large', lines: 9, limit: 5, format: 'xlsx' };
    expect(await exportErrorMessage(413, blob(xlsx), REPORT)).toBe(
      'This export has 9 lines; an Excel file holds at most 5. Choose a shorter period.',
    );
    const bare = { detail: 'export_too_large', lines: 9, limit: 5 };
    expect(await exportErrorMessage(413, blob(bare), REPORT)).toBe(
      'This export has 9 lines; a PDF holds at most 5. Choose a shorter period or export to Excel.',
    );
  });

  it.each([
    ['no counts', { detail: 'export_too_large' }],
    ['a count that is not a whole number', { detail: 'export_too_large', lines: '12', limit: 5 }],
    ['another detail', { detail: 'too big', lines: 12, limit: 5 }],
  ])('413 with %s falls back to the generic message', async (_what, body) => {
    expect(await exportErrorMessage(413, blob(body), REPORT)).toBe(REPORT.generic);
  });

  it('429 export_busy reads apart from the per-user throttle', async () => {
    expect(await exportErrorMessage(429, blob({ detail: 'export_busy' }), REPORT)).toBe(
      'Another large export is running. Try again in a minute.',
    );
    expect(EXPORT_BUSY_MESSAGE).toBe('Another large export is running. Try again in a minute.');
  });

  it.each([
    ['the throttle detail', blob({ detail: 'Request was throttled. Expected available in 42 seconds.' })],
    ['an unparseable body', blob('<html>Too Many Requests</html>')],
    ['no body', undefined],
  ])('any other 429 (%s) keeps the throttle sentence', async (_what, data) => {
    expect(await exportErrorMessage(429, data, REPORT)).toBe('Too many exports — please wait a minute.');
    expect(EXPORT_THROTTLED_MESSAGE).toBe('Too many exports — please wait a minute.');
  });

  it('403 keeps the access message, whatever the body says', async () => {
    const data = blob({ detail: 'You do not have permission to perform this action.' });
    expect(await exportErrorMessage(403, data, REPORT)).toBe('You do not have access to this report.');
    expect(await exportErrorMessage(403, data, BANK)).toBe(
      'Only the account owner can manage bank transactions.',
    );
  });

  it("400 shows the server's own sentence", async () => {
    const detail = 'A custom range may cover at most 366 days.';
    expect(await exportErrorMessage(400, blob({ detail }), REPORT)).toBe(detail);
  });

  it('404 reads "Account not found." only where the caller has that wording', async () => {
    expect(await exportErrorMessage(404, blob({ detail: 'Not found.' }), REPORT)).toBe('Account not found.');
    expect(await exportErrorMessage(404, blob({ detail: 'Not found.' }), BANK)).toBe('Not found.');
  });

  it.each([
    ['HTML', blob('<html><body>Bad Gateway</body></html>')],
    ['half a JSON document', blob('{"detail": "export_too_')],
    ['a JSON array', blob('["export_too_large"]')],
    ['a JSON string', blob('"export_too_large"')],
    ['nothing', undefined],
    ['null', null],
  ])('an unparseable body (%s) is the generic message, never the raw text', async (_what, data) => {
    for (const status of [400, 413, 500, undefined]) {
      expect(await exportErrorMessage(status, data, REPORT)).toBe(REPORT.generic);
      expect(await exportErrorMessage(status, data, BANK)).toBe(BANK.generic);
    }
  });

  it('a detail that is not a sentence (an object, an empty string) is the generic message', async () => {
    expect(await exportErrorMessage(400, blob({ detail: { code: 'x' } }), REPORT)).toBe(REPORT.generic);
    expect(await exportErrorMessage(400, blob({ detail: '' }), REPORT)).toBe(REPORT.generic);
  });

  it('never returns raw JSON', async () => {
    const bodies = [
      { detail: 'export_too_large', lines: 12345, limit: 5000, format: 'pdf' },
      { detail: 'export_busy' },
      { detail: 'export_too_large' },
    ];
    for (const body of bodies) {
      for (const status of [413, 429]) {
        const message = await exportErrorMessage(status, blob(body), REPORT);
        expect(message).not.toMatch(/[{}"]/);
        expect(message).not.toContain('export_');
      }
    }
  });
});

describe('readExportErrorBody', () => {
  it('reads a blob, a JSON string and a plain object alike', async () => {
    const body = { detail: 'export_busy' };
    expect(await readExportErrorBody(blob(body))).toEqual(body);
    expect(await readExportErrorBody(JSON.stringify(body))).toEqual(body);
    expect(await readExportErrorBody(body)).toEqual(body);
  });

  it('is null for anything that is not a JSON object', async () => {
    expect(await readExportErrorBody(blob('not json'))).toBeNull();
    expect(await readExportErrorBody('not json')).toBeNull();
    expect(await readExportErrorBody([1, 2])).toBeNull();
    expect(await readExportErrorBody(42)).toBeNull();
    expect(await readExportErrorBody(undefined)).toBeNull();
  });
});
