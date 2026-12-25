/**
 * Splitting rule text into sentences. No lookbehind in here or anywhere in the app: Safari only learned it in iOS 16.4 and an older iPad shows a
 * white page instead (August 2026, and again until 2026-12-25). scripts/check_no_lookbehind.cjs keeps it out.
 */

/** Sentences as written, cut after a full stop or exclamation mark followed by a space, and at line breaks. */
export function splitSentences(text: string): string[] {
  return text.replace(/([.!])\s+/g, '$1\n').split('\n');
}
