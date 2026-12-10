import type { ArmoryAccess, Unit } from "../types/data";

// Determines whether to show the armory access at the bottom of the unit card
export function unitHasArmoryAccess(unit: Unit): boolean {
    return hasDirectArmoryAccess(unit) || 
        (hasDirectArmoryAccess(unit.models[0]) && /\bCharacter\b/.test(unit.unit_type)) || 
        (unit.models.filter(model => hasDirectArmoryAccess(model)).length > 1 && unit.models.some(model => hasDirectArmoryAccess(model) && model.max > 1))
}

// Determines if an armory contains a specific category, or if no category is specified, whether it has any categories at all
export function armoryHasCategory(armory: ArmoryAccess[], category?: string): boolean {
    if (!armory || armory.length == 0) return false
    return (!category || armory.some(arm => (arm.categories.length > 0 && arm.categories.some(c => category?.toLowerCase().trim() == c.toLowerCase().trim()))))
}

// Determines if a model/unit has direct access to the armory (via its own armory property)
export function hasDirectArmoryAccess(accessor: {armory?: ArmoryAccess[]}, category?: string): boolean {
    return !!accessor.armory && armoryHasCategory(accessor.armory, category)
}

// Determines if a squad leader or champion has access to the armory, either directly or via a variant
export function championHasArmoryAccess(unit: Unit, category?: string): boolean {
    return variantHasArmoryAccess(unit, category) || squadLeaderHasArmoryAccess(unit, category)
}

export function squadLeaderHasArmoryAccess(unit: Unit, category?: string): boolean {
    return unit.models.length > 1 && unit.models.filter(m => m.min == m.max && m.min == 1 && hasDirectArmoryAccess(m, category)).length > 0
}

export function variantHasArmoryAccess(unit: Unit, category?: string): boolean {
    return unit.option_groups.some(o => !!o.variant_link && unit.variant_models.some(v => v.name == o.variant_link && hasDirectArmoryAccess(v, category)))
}
