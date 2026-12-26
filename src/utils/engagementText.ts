import type { useT } from '../i18n';

type T = ReturnType<typeof useT>;

/** The engagement's name and rules line in the reader's language. */
export function engName(t: T, e: string): string {
  return e === 'skirmish' ? t('prefsEngSkirmish') : e === 'pitched' ? t('prefsEngPitched') : e === 'epic' ? t('prefsEngEpic') : e;
}
export function engNotes(t: T, e: string): string {
  return e === 'skirmish' ? t('engNoteSkirmish') : e === 'pitched' ? t('engNotePitched') : e === 'epic' ? t('engNoteEpic') : '';
}
