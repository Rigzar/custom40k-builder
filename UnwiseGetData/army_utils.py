
UNIT_CATEGORIES = ["HQ","Troops","Elite","Fast Attack","Heavy Support", "Transports", "Fortifications", "Flyers"]
UNIT_PATH = {
    "HQ":"hq",
    "Troops":"troops",
    "Elite":"elites",
    "Fast Attack":"fast_attack",
    "Heavy Support":"heavy_support",
    "Transports":"dedicated_transport",
    "Fortifications":"fortifications",
    "Flyers":"flyers"
}
CREATURE_FORMAT = ["No.","NAME","M","WS","BS","S","T","W","I","A","LD","SV","POINTS"]
VEHICLE_FORMAT = ["No.","NAME","M","WS","BS","S","FRONT", "SIDE", "REAR", "I","A","HP", "POINTS"]
WEAPON_FORMAT = ["WEAPON", "RANGE", "TYPE", "S", "AP", "D", "ABILITIES"]

# None == all, any, each, every (entire unit)
NUMBERS_DICT: dict[str, int|None] = {"a": 1, "an": 1, "the": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "all": None, "every": None, "each": None, "any": None}
def convert_to_int(s) -> (int | None):
    return NUMBERS_DICT[s.lower()] if s.lower() in NUMBERS_DICT else int(s)

# Sanitises a name
def sanitise_name(value):
    return str(value).lower().replace("'", "").replace(" ", "_").replace("\u00b4", "")