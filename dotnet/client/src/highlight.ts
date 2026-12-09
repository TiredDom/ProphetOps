/**
 * Splits a plain advice sentence into parts so the figures in it (peso amounts, percentages, month
 * names) can be shown in bold. The sentences come from the API as plain strings, so the parts are
 * rendered as text with a <strong>; nothing is ever treated as HTML.
 */
export interface HighlightPart {
  text: string;
  strong: boolean;
}

const MONTHS =
  'January|February|March|April|June|July|August|September|October|November|December';
const SHORT_MONTHS = 'Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec';
const AMOUNT = String.raw`\d[\d,]*(?:\.\d+)?`;
const SUFFIX = String.raw`(?:\s?(?:million|thousand|[MmKk])\b)?`;

const SIGN = '[−-]?';
const PESO = String.raw`${SIGN}₱\s?${AMOUNT}${SUFFIX}(?:\s?(?:–|-|to)\s?${SIGN}(?:₱\s?)?${AMOUNT}${SUFFIX})?`;
const PERCENT = String.raw`\d+(?:\.\d+)?\s?%`;
// "May" is also a verb, so it counts as a month only with a year or after a preposition.
const MONTH = [
  String.raw`\b(?:${MONTHS})\b(?:\s\d{4})?`,
  String.raw`\b(?:${SHORT_MONTHS})\b\s\d{4}`,
  String.raw`\bMay\s\d{4}\b`,
  String.raw`(?<=\b(?:in|of|from|to|by|through|than|above|below|for|since|until)\s)May\b`,
].join('|');

const PATTERN = new RegExp(`${PESO}|${PERCENT}|${MONTH}`, 'g');

export function highlightParts(sentence: string): HighlightPart[] {
  const parts: HighlightPart[] = [];
  let last = 0;
  for (const match of sentence.matchAll(PATTERN)) {
    const start = match.index ?? 0;
    if (match[0].length === 0) continue;
    if (start > last) parts.push({ text: sentence.slice(last, start), strong: false });
    parts.push({ text: match[0], strong: true });
    last = start + match[0].length;
  }
  if (last < sentence.length) parts.push({ text: sentence.slice(last), strong: false });
  return parts;
}
