import re
import army_utils

# Takes a weapon column from the unit sheet and formats it into the app's weapon data format. Returns a dictionary with the weapon data.
def process_weapon(weapon_data):
    APP_FORMAT = "name", "range","type", "s", "ap", "d", "abilities"
    weapon_data = [str(x) for x in weapon_data]
    return dict(zip(APP_FORMAT, weapon_data))

def process_swap_option(header, option_data, unit):
    ret_option = {}
    print(f"------- SWAP --------")
    if (re.search(r"\b(may|can)\b swap \b(their|the|each|its)\b", header, re.IGNORECASE)):
        # Single model with swap each
        swappable = re.findall(r"swap \b(their|the|each|its)\b \b(.+?):{0,1}$", header, re.IGNORECASE)
        print(f"Found swappable {swappable} for {unit}")
        ret_option["replaces"] = [swappable[0][1]]
        ret_option["constraint"] = {"type":"one"}
        pass
    elif (re.search(r"\b(may|can)\b swap \b(both|one|a|an|any|\d+)\b", header, re.IGNORECASE)):
            # Single model with swap a number of
            
            pass
    elif (re.search(fr"\b(.+)\b \b{unit}\b may swap", header, re.IGNORECASE)):
        # Number of swappable units
        pass
    else:
        print(f"{unit} with {option_data} didn't match anything")

    print(ret_option)

    
# OPTION MAPPING -- Copied over from original process_unit_data.py
# "For every <n> models, <n> <model_name> may swap <number> <weapon/gear> for <number> <weapon/gear>."
# "For every <n> models, <n> <model_name> may be equipped with <number> <weapon/gear>."
# def proccess_option(option_data):
    
#     header = "".join(option_data[0])
    
#     ret_option = {"header": header, "inline_pts": None, "variant_link": None, "is_unique_per_army": False}
#     constraint = {}
    
#     ### How many models can take this option - per_n / fixed_max / every
#     if re.search(r"For every .* models?, ", header):  
#         constraint["type"] = "per_n"
            
#         number = re.findall(r"For every (.*) models?, ", header)[0]
#         constraint["per_n"]: convert_to_int(number)
    
#     elif re.search(r"up to .* models?, ", header):
#         constraint["type"] = "fixed_max"
            
#         number = re.findall(r"up to (.*) models?, ", header)[0]
#         constraint["max"]: convert_to_int(number)
    
#     elif re.search(r"The unit may ", header):
#         constraint["type"] = "every"
        
#     else:
#         logging.error(f"NO VALID CONSTRAINT FOUND FOR OPTION HEADER: {header}. Stopping the program.")
#         exit()
    
#     ### REPLACEMENTS
#     if re.search(r"[Mm]ay swap", header):
#         number = re.split(r", (.*) [Mm]ay swap", header)[1].split(" ")[0]
#         constraint["count_per_n"]: convert_to_int(number)
            
    
#     #swaps
#     if re.search(r" swap ", header):
#         choices = []
        
#         print(f"Processing option: {header}")
        
#         ### X model(s) may swap its/their <weapon/gear> for <weapon/gear>
        
            
#         ### "may swap its/their <weapon/gear>:"
#         print("\n\n\n")
#         print(re.split(r"[Mm]ay swap their ", header))
#         print("\n\n\n")
#         swapped_weapon = re.split(r"[Mm]ay swap their ", header)[1].split(":")[0]
#         ret_option["replaces"] = swapped_weapon
    
#         option_data = option_data[1:]
        
#         ### Get the list of {name: <weapon/gear>, points: <points>} for the swapped weapons/gear.
#         while "- " in option_data[0][0]:
#             replacment_name = "".join(option_data[0][0]).replace("- ", "")
            
#             #drop the + and points from the end of the name
#             replacement_points = "".join(option_data[0][1])
#             replacement_points = int(replacement_points.replace("+", "").replace("pts", "").replace("points", "").strip())
            
#             choices.append({"name": replacment_name, "points": replacement_points})
            
#             option_data = option_data[1:]
            
#         ret_option["choices"] = choices
    
#     #may be equipped with
#     elif re.search(r"may be equipped with:", header):
#         pass
#         ### TODO: Implement the "may be equipped with" header processing.
        
#     option_data = option_data[1:]
#     ret_option["constraint"]: constraint
#     return ret_option, option_data

def add_armory_to_models(armory, models):
    for m in models:
        append_armory(armory, m)

def append_armory(armory, json):
    if not "armory" in json:
        json.update({"armory": [armory]})
    else:
        json["armory"].append(armory)

def add_armory_to_model_if_match(armory, check_name, model):
    if check_name == army_utils.sanitise_name(model["name"]) or (check_name in ALTERNATIVE_NAME_MAP and army_utils.sanitise_name(model["name"]) in ALTERNATIVE_NAME_MAP[check_name]):
        append_armory(armory, model)
        return True
    return False


ARMORY_CATEGORIES = ["melee weapons", "ranged weapons", "gear", "vehicle equipment", "weapons"]
def get_armory_category(raw):
    cleaned = re.sub(r"\band\b", ",", raw, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bfrom\b", "", cleaned, flags=re.IGNORECASE)
    csv_cats = cleaned.split(",")
    # default access is weapons and gear
    if len(csv_cats) == 0 or len(csv_cats[0]) == 0:
        return ["weapons", "gear"]

    # Warn about missing categories
    unknown_entries = [c for c in list(map(lambda x: x.strip(), csv_cats)) if c not in ARMORY_CATEGORIES]
    if len(unknown_entries) > 0:
        print(f"Unknown armory categories: {unknown_entries}")

    # Map categories
    return [c for c in list(map(lambda x: x.strip(), csv_cats)) if c in ARMORY_CATEGORIES]

BIOMORPH_CATEGORIES = ["basic", "advanced", "special"]
def get_biomorph_categories(raw):
    cleaned = re.sub(r"\b(and|or)\b", ",", raw.lower(), flags=re.IGNORECASE)
    csv_cats = cleaned.split(",")
    # default access is basic and advanced
    if len(csv_cats) == 0 or len(csv_cats[0]) == 0:
        return ["basic", "advanced"]
    
    # Warn about missing categories
    unknown_entries = [c for c in list(map(lambda x: x.strip(), csv_cats)) if c not in BIOMORPH_CATEGORIES]
    if len(unknown_entries) > 0:
        print(f"Unknown biomorph categories: {unknown_entries}")

    # Map categories
    return [c for c in list(map(lambda x: x.strip(), csv_cats)) if c in BIOMORPH_CATEGORIES]

# When a different name is used, we need to map to the expected name
# All names are army_utils.sanitise_name() return format
ALTERNATIVE_NAME_MAP = {
    "infiltrator_princeps": ["ruststalker_princeps"],
    "terminator_champion": ["deathshroud_terminator_champion"],
    "aspiring_chaos_space_marine_champion": ["aspiring_champion"],
    "palantine_prefector": ["palatine_prefector"],
    "justicar": ["interceptor_justicar", "purgator_justicar", "terminator_justicar"],
    "stormtropper_veteran": ["stormtrooper_veteran"],
    "spannas": ["spanna"],
    "ravenwing_huntsmaster": ["huntsmaster"],
    "shasui": ["pathfinder_shasui", "fire_warrior_shasui"]
}

def promotion_constraint(num: int | None):
    if num is None:
        return {"type": "every"}
    if (num == 1):
        return {"type": "one"}
    else:
        return {"max": str(num)}

def process_armory_access(header, app_unit_json: dict[str, any]):
    # Checks first for generic "model has access to armory" line
    # If multi-sentence, splits on period and uses first portion to check for promotion and second part for armory
    # Falls back to check for one-line "and gains access" variant for promotions
    # Applies promotion as option group
    # Applies armory access to models instead of entire unit if not all/each/every

    # Typo in Custodes --> acces == access
    has_access = re.findall(r"(.*?)\b(has|have|got)\b \baccess?\b to\b (.*?)\bthe Armou?ry\b(.*)", header, re.IGNORECASE)
    check_name = None
    promo_part = None
    print(header)
    print(has_access)
    if (has_access):
        # match[0][0] = unit names or conditions
        model_or_condition = has_access[0][0]
        if not model_or_condition or model_or_condition.strip() == "-":
            model_or_condition = ""
        armory = {
            "name": "-", # General armory
            "categories": get_armory_category(has_access[0][2]),
            "conditions": re.sub(r"^\.?", "", re.sub(r"\.?$", "", has_access[0][3].strip())).strip() # clear ending or leading periods
        }    

        # if no model or condition, it applies to the whole unit
        # all/each/every, applies to the whole unit
        if (len(model_or_condition) == 0 or re.search(r"\b(all|every|each)\b model", header, re.IGNORECASE)):
            append_armory(armory, app_unit_json)
            app_unit_json["has_armory_access"] = True
            return True

        # Some entries use split upgrade/promoted. This causes the model_or_condition to be <promotion>. The <name> ..., so we split on the last period
        check_name = model_or_condition.split(".")[-1].strip()
        promo_part = model_or_condition.split(".")[0].strip()

    champion_has_access = re.findall(r"(one|a|an|any|\d+)?(.*?)\b(may|can) be\b \b(upgraded|promoted)\b \bto\b \ban?\b (.*?) (\bfor \+(.*)(pts|points)\b)? \band gains\b \baccess?\b to\b (.*?)\bthe Armou?ry\b(.*)", header, re.IGNORECASE)
    if (champion_has_access):
        print(f"CHAMP --> {champion_has_access}")
        champion_model = champion_has_access[0][4]
        armory = {
            "name": "-", # General armory
            "categories": get_armory_category(champion_has_access[0][8]),
            "conditions": re.sub(r"\.$", "", champion_has_access[0][9].strip())
        }

        # Check for exact model in unit and apply armory to it instead
        check_name = champion_model
        promo_part = header.split("and gains")[0]

    # Using the predetermined promo_part (if any), we set the variant upgrade option group
    # Note that we ONLY do this if the model has armory access (otherwise we defer the check)
    if (promo_part):
        process_unit_promotion(header, app_unit_json, promo_part)

    if (check_name):
        check_name = army_utils.sanitise_name(re.sub(r"^The\b", "", check_name, flags=re.IGNORECASE).strip())
        print(f"Checking for {check_name}")
        found_model = False
        for m in app_unit_json["models"]:
            if add_armory_to_model_if_match(armory, check_name, m):
                found_model = True
                if m["min"] and m["max"] and m["min"] == m["max"] == 1:
                    app_unit_json["champion_has_armory"] = app_unit_json["models"][0] != m
                    app_unit_json["has_armory_access"] = app_unit_json["models"][0] == m
        for m in app_unit_json["variant_models"]:
            if add_armory_to_model_if_match(armory, check_name, m):
                found_model = True
                app_unit_json["champion_has_armory"] = True
        if found_model:
            return True

    
    additional_armory = re.findall(r"^May additionally select items from the\b (.*) \bArmory", header, re.IGNORECASE)
    print(f"select items? {additional_armory}")
    if (additional_armory):
        armory = {
            "name": additional_armory[0].strip(),
            "categories": ["weapons", "gear"],
            "conditions": ""
        }
        append_armory(armory, app_unit_json)
        app_unit_json["has_armory_access"] = True
        return True
    
    biomorphs = re.findall(r"^May additionally select any number of\b (.*) \bBiomorphs \(see Armory\)", header, re.IGNORECASE)
    print(f"biomorphs? {biomorphs}")
    if (biomorphs):
        armory = {
            "name": "-",
            "categories": get_biomorph_categories(biomorphs[0]),
            "conditions": ""
        }
        append_armory(armory, app_unit_json)
        app_unit_json["has_armory_access"] = True
        return True

    # no matches found
    return False

def process_unit_promotion(header, app_unit_json, portion_to_check = None):
    if not portion_to_check:
        portion_to_check = header

    promo_check = re.findall(r"\b(the|one|any|all|every|each|\d+)\b (.*) \b(may|can) be\b \b(upgraded|promoted)\b \bto\b \ban?\b (.*?) \bfor (\+(.*)(pts|points)\b)", portion_to_check, re.IGNORECASE)
    if not promo_check:
        return False

    # None (unlimited/entire unit) or int
    num_upgrade = army_utils.convert_to_int(promo_check[0][0].strip())
    upgrade_from = promo_check[0][1].strip()
    if (len(upgrade_from) == 0 or upgrade_from == 'model' or upgrade_from == 'models'):
        upgrade_from = None
    upgrade_to = promo_check[0][4].strip()
    upgrade_pts = army_utils.convert_to_int(promo_check[0][6].strip())
    if "option_groups" not in app_unit_json:
        app_unit_json.update({"option_groups":[]})
    
    # TODO : VERIFY EACH PARAMETER?
    variant_upgrade = {
        "header": header, 
        "constraint": promotion_constraint(num_upgrade),
        "choices":[],
        "applies_to_model": upgrade_from,
        "inline_pts": upgrade_pts,
        "variant_link": upgrade_to,
        "is_unique_per_army": False
    }
    app_unit_json["option_groups"].append(variant_upgrade)
    return True