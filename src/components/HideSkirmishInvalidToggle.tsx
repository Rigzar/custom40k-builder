import { useArmyStore } from '../store/army';
import { useT } from '../i18n';

/** Battle Setup, Skirmish only: keep out of the unit lists the units the Missions bar from the start (2+ armour save, 4+ ward, Toughness above 8, armour value above 34). */
export function HideSkirmishInvalidToggle() {
  const t = useT();
  const on = useArmyStore(s => s.hideSkirmishInvalid);
  const set = useArmyStore(s => s.setHideSkirmishInvalid);
  return (
    <label className="flex items-start gap-2.5 cursor-pointer">
      <input type="checkbox" checked={on} onChange={e => set(e.target.checked)} className="mt-0.5 accent-amber-600" />
      <span>
        <span className="block text-[11px] text-zinc-300">{t('skirmishHideInvalid')}</span>
        <span className="block text-[10px] text-zinc-500 leading-relaxed">{t('skirmishHideInvalidHint')}</span>
      </span>
    </label>
  );
}
