// S98 G61c (AM-483): what the error reports may carry.
//
// A click or key record keeps where it happened (the tags and class names of
// the element and its parents) and loses every text a page wrote there: Sentry
// 10.53 copies aria-label, title, alt and name into it, and those hold the
// names of people and businesses. It is rebuilt from the event's element, never
// cut out of Sentry's finished text (a name may hold quotes, brackets or " > ").
//
// Every address in a record or in the report itself (requests, moves between
// pages, the page's own address, the referrer) ends before "?" and before "#":
// a search word or a link's token never leaves the browser. A path keeps its ids.
//
// A console line is never a record (AM-485): what a page prints may hold a
// token, a file's name or a server's answer.
//
// If one of these functions fails, the record is dropped (or the part of the
// report it was cleaning is removed); the report is never dropped and nothing
// is ever sent as it was. Errors, stacks, release and sampling are untouched.
import type { Breadcrumb, BreadcrumbHint, ErrorEvent } from '@sentry/react';

// Sentry's own limits for a click record: five elements, about 80 characters.
const MAX_ELEMENTS = 5;
const MAX_LENGTH = 80;
const SEPARATOR = ' > ';

/** The address up to, not including, its first "?" or "#". Anything that is not text is returned as it is. */
export function cutAddress<T>(value: T): T {
  if (typeof value !== 'string') return value;
  const end = value.search(/[?#]/);
  return (end === -1 ? value : value.slice(0, end)) as T;
}

// One element as `tag.class.class`: no id, no attribute, no text.
function elementPlace(el: Element): string {
  let out = el.tagName.toLowerCase();
  const className = (el as HTMLElement).className;
  if (typeof className === 'string') {
    for (const c of className.split(/\s+/)) {
      if (c) out += `.${c}`;
    }
  }
  return out;
}

/** Where a click or key press happened: the element and up to four parents, tags and class names only. */
export function placeOfElement(target: unknown): string {
  const parts: string[] = [];
  let length = 0;
  let current = target as Element | null;
  while (current && typeof current.tagName === 'string' && parts.length < MAX_ELEMENTS) {
    const part = elementPlace(current);
    if (part === 'html') break;
    if (parts.length > 0 && length + parts.length * SEPARATOR.length + part.length >= MAX_LENGTH) break;
    parts.push(part);
    length += part.length;
    current = current.parentNode as Element | null;
  }
  return parts.reverse().join(SEPARATOR);
}

const ADDRESS_KEYS: Record<string, readonly string[]> = {
  fetch: ['url'],
  xhr: ['url'],
  navigation: ['from', 'to'],
};

/** Sentry's beforeBreadcrumb: console records dropped; click and key records rebuilt; addresses cut; any failure drops the record. */
export function privateBreadcrumb(breadcrumb: Breadcrumb, hint?: BreadcrumbHint): Breadcrumb | null {
  try {
    const category = breadcrumb.category ?? '';
    if (category === 'console') return null;
    if (category.startsWith('ui.')) {
      const event = hint?.event as { target?: unknown } | undefined;
      const element = event && event.target ? event.target : event;
      const place = placeOfElement(element);
      if (!place) return null;
      return { ...breadcrumb, message: place };
    }
    const keys = ADDRESS_KEYS[category];
    if (keys && breadcrumb.data) {
      const data = { ...breadcrumb.data };
      for (const key of keys) data[key] = cutAddress(data[key]);
      return { ...breadcrumb, data };
    }
    return breadcrumb;
  } catch {
    return null;
  }
}

/**
 * Sentry's beforeSend: the page's own address and the referrer cut; the copy of a
 * thrown or rejected object (extra.__serialized__) removed; each part that cannot
 * be cleaned is removed.
 */
export function privateEvent(event: ErrorEvent): ErrorEvent {
  try {
    if (event.request) {
      const request = { ...event.request };
      if ('url' in request) request.url = cutAddress(request.url);
      if (request.headers) {
        const headers = { ...request.headers };
        if ('Referer' in headers) headers.Referer = cutAddress(headers.Referer);
        request.headers = headers;
      }
      event.request = request;
    }
  } catch {
    try { delete event.request; } catch { /* nothing more can be done for this part */ }
  }
  // An error without a stack gets the page's own address as its one frame
  // (Sentry's global handler): that address is cut too.
  try {
    for (const exception of event.exception?.values ?? []) {
      try {
        for (const frame of exception.stacktrace?.frames ?? []) {
          if ('filename' in frame) frame.filename = cutAddress(frame.filename);
          if ('abs_path' in frame) frame.abs_path = cutAddress(frame.abs_path);
        }
      } catch {
        try { delete exception.stacktrace; } catch { /* nothing more can be done for this part */ }
      }
    }
  } catch {
    try { delete event.exception; } catch { /* nothing more can be done for this part */ }
  }
  // A plain object or an Event thrown or rejected arrives as a copy of its fields
  // (for an Event, its target as Sentry's element text with aria-label, title, alt
  // and name). The message "Object captured ... with keys: ..." stays (R-3).
  try {
    if (event.extra && '__serialized__' in event.extra) {
      const extra = { ...event.extra };
      delete extra.__serialized__;
      event.extra = extra;
    }
  } catch {
    try { delete event.extra; } catch { /* nothing more can be done for this part */ }
  }
  return event;
}
