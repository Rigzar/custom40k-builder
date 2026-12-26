import { t, tpl, useLanguage, type TranslationKey } from '../i18n';
import { slotLabel } from '../utils/slotLabel';

/**
 * A sentence the engine tells the player (why a unit is greyed out, which units take no slot), in the reader's language.
 * validateArmy() has its own T() for the language it is handed; everything else of the engine that writes a sentence uses this one.
 * `scripts/check_validator_messages_translated.cjs` fails on a sentence written straight in the code.
 */
export const say = (key: TranslationKey, vars: Record<string, string | number> = {}): string =>
  tpl(t(useLanguage.getState().language, key), vars);

export const saySlot = (slot: string): string => slotLabel(useLanguage.getState().language, slot);
