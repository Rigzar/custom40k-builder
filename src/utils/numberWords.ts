/**
 * Numbers as the sheets write them ("two", "a", "3"). The ONE reader: ten places had their own list of words, each stopping at a different number.
 */
const WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

/** The value of a written number ("two", "2"), or undefined when the word is not a number. */
export function numberOf(word: string): number | undefined {
  return /^\d+$/.test(word) ? Number(word) : WORDS[word.toLowerCase()];
}

const LEADING = /^(?:a pair of|a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+/i;

/** "two Heavy bolters" -> "Heavy bolters". */
export const withoutCount = (text: string): string => text.replace(LEADING, '');

/** How many of the thing a text starts by naming: "2 Heavy flamers" -> 2, "Heavy flamer" -> 1. */
export function leadingCount(text: string): number {
  const m = text.match(LEADING)?.[0].trim();
  if (!m) return 1;
  return /^a pair of$/i.test(m) ? 2 : numberOf(m) ?? 1;
}
