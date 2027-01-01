// AM-590 A 2: a name at the end of a sentence. A name that ends in a dot
// ("Cedar Ridge Homes Ltd.") gets no second one.
export const endDot = (name: string): string => (name.endsWith('.') ? name : `${name}.`);
