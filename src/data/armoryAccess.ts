import type { ArmoryAccess, Unit } from "../types/data";

export function armoryHasCategory(armory: ArmoryAccess[], category?: string) {
    if (!armory || armory.length == 0) return false
    return (!category || armory.some(arm => (arm.categories.length > 0 && arm.categories.some(c => category?.toLowerCase().trim() == c.toLowerCase().trim()))))
}

export function hasArmoryAccess(accessor: {armory?: ArmoryAccess[]}, category?: string) {
    return !!accessor.armory && armoryHasCategory(accessor.armory, category)
}

export function championHasArmoryAccess(unit: Unit, category?: string) {
    return variantHasArmoryAccess(unit, category) || squadLeaderHasArmoryAccess(unit, category)
}

export function squadLeaderHasArmoryAccess(unit: Unit, category?: string) {
    return unit.models.length > 1 && unit.models.filter(m => m.min == m.max && m.min == 1 && hasArmoryAccess(m, category)).length > 0
}

export function variantHasArmoryAccess(unit: Unit, category?: string) {
    return unit.option_groups.some(o => !!o.variant_link && unit.variant_models.some(v => v.name == o.variant_link && hasArmoryAccess(v, category)))
}