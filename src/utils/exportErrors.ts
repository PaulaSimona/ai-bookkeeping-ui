// exportErrors (S98 ledger exports, D16) — the one place a failed export
// download becomes a sentence. Shared by useReportExport (report, account
// ledger and general ledger exports) and by the bank-transactions PDF hook
// (useExportPdf). Both fetch the file as a BLOB, so an error body arrives as a
// blob too: it is read and parsed here, and only ever a sentence is shown —
// never the raw JSON.
//
// The server's error bodies:
//   413 {"detail": "export_too_large", "lines": N, "limit": L, "format": "pdf" | "xlsx"}
//   429 {"detail": "export_busy"}   — the platform-wide heavy-export slot
//   429 (any other detail)          — the per-user throttle
//   400 {"detail": "<a sentence>"}  — e.g. a custom range over 366 days
// `lines` and `limit` are ROW COUNTS. Nothing here reads or computes money.

export type ExportFileFormat = 'pdf' | 'xlsx';

export const EXPORT_BUSY_MESSAGE = 'Another large export is running. Try again in a minute.';
export const EXPORT_THROTTLED_MESSAGE = 'Too many exports — please wait a minute.';

export interface ExportErrorWording {
  // What one counted row is called in the 413 sentence.
  rows: 'lines' | 'transactions';
  // The format that was asked for; the body's own `format` wins when present.
  format: ExportFileFormat;
  // The closing advice of the PDF 413 sentence.
  pdfAdvice: string;
  forbidden: string;
  generic: string;
  notFound?: string;
}

type ErrorBody = Record<string, unknown>;

const isRecord = (v: unknown): v is ErrorBody =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

// Blob.text() where the browser has it; FileReader where it does not (older
// Safari, and the jsdom the tests run in).
const blobText = (blob: Blob): Promise<string> =>
  typeof blob.text === 'function'
    ? blob.text()
    : new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
      });

/** The JSON object of an error response, or null when there is none to read. */
export const readExportErrorBody = async (data: unknown): Promise<ErrorBody | null> => {
  try {
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      const parsed: unknown = JSON.parse(await blobText(data));
      return isRecord(parsed) ? parsed : null;
    }
    if (typeof data === 'string') {
      const parsed: unknown = JSON.parse(data);
      return isRecord(parsed) ? parsed : null;
    }
    return isRecord(data) ? data : null;
  } catch {
    return null;
  }
};

const COUNT = new Intl.NumberFormat('en-CA');
const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0;

const tooLargeMessage = (body: ErrorBody, wording: ExportErrorWording): string | null => {
  if (body.detail !== 'export_too_large' || !isCount(body.lines) || !isCount(body.limit)) {
    return null;
  }
  const format: ExportFileFormat =
    body.format === 'pdf' || body.format === 'xlsx' ? body.format : wording.format;
  const has = `This export has ${COUNT.format(body.lines)} ${wording.rows}`;
  return format === 'pdf'
    ? `${has}; a PDF holds at most ${COUNT.format(body.limit)}. ${wording.pdfAdvice}`
    : `${has}; an Excel file holds at most ${COUNT.format(body.limit)}. Choose a shorter period.`;
};

/** The sentence for a failed export download. `data` is the response body as
 *  the api client handed it over (a Blob for a blob request). */
export const exportErrorMessage = async (
  status: number | undefined,
  data: unknown,
  wording: ExportErrorWording,
): Promise<string> => {
  if (status === 403) return wording.forbidden;
  if (status === 404 && wording.notFound) return wording.notFound;
  const body = await readExportErrorBody(data);
  if (status === 429) {
    return body?.detail === 'export_busy' ? EXPORT_BUSY_MESSAGE : EXPORT_THROTTLED_MESSAGE;
  }
  if (body === null) return wording.generic;
  if (status === 413) return tooLargeMessage(body, wording) ?? wording.generic;
  // 400 and the rest: the server's own sentence (e.g. the 366-day message).
  return typeof body.detail === 'string' && body.detail ? body.detail : wording.generic;
};
