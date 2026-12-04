import { useT } from '../i18n';

/**
 * Small tag after the name of a weapon that was bought from the Armory (`Weapon.fromArmory`). The Core Rules treat Armory weapons
 * apart from the datasheet's: a model fires all its datasheet weapons OR one Armory weapon, and only one Armory weapon can give
 * it extra attacks. Asked for by Sophtym (Discord 2026-12-03).
 */
export function ArmoryWeaponTag() {
  const t = useT();
  return (
    <span
      title={t('armoryWeaponTip')}
      className="ml-1.5 align-middle inline-block px-1 border border-amber-700/60 text-amber-500/90 text-[8px] leading-[12px] uppercase tracking-wider font-semibold cursor-help"
    >
      {t('armoryWeaponTag')}
    </span>
  );
}
