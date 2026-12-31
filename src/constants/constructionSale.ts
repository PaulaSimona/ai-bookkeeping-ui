// CON-14d (AM-526, AM-527 B): the one switch of the construction sale. It
// lives in this file, which imports nothing, so the public pages (the landing
// page and /pricing) read it without loading any of the signed-in app.
// ConstructionCard.tsx passes it on, so every existing import stays.
//
// true since the release of January 3, 2027 (CON-REL): construction is for
// sale. The card and the locked Construction tab are shown, and the "*" with
// its note on the landing page, /pricing and the plans page. Tests choose the
// state by a parameter of each page, never by editing the constant.
export const CONSTRUCTION_FOR_SALE = true;

// AM-527 B: the note under each list or table whose promise of review carries
// a "*", and the sentence that ends the answer to "Is a human involved?".
export const REVIEW_SENTENCE = 'With the construction module, review is arranged separately.';
export const REVIEW_NOTE = `* ${REVIEW_SENTENCE}`;
