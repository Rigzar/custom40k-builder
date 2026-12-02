import json
import re
import os
import army_utils
import unit_options

# Make a list of all the troops that exist in the faction's Index.json file. 
def process_faction_units(faction_path, faction_name):
    ret = {}
    with open(f"raw/{faction_path}/index.json", "r") as f:
        #sheet is a list of lists, where each inner list is a row in the sheet. Data format: NxN
        sheet = json.load(f)
        #Make sure the correct faction is being processed. "join" is a syntax trick for converting strings. If it's correct, remove it.
        if "".join(sheet[0]) != faction_name:
            print(f"{sheet[0]} found, expected {faction_name}. Stopping the program.")
            exit()
        sheet = sheet[1:]
            
        for troop_category in sheet:
            # The first element of each troop_category should be the category name, check if it is valid
            category = "".join(troop_category[0])
            if category not in army_utils.UNIT_CATEGORIES:
                print(f"{category} is not a valid unit category: {army_utils.UNIT_CATEGORIES}. Stopping the program.")
                exit()
                
            ret[category] = troop_category[1:]
                
    return ret

def process_model(model_data, model_format):
    m, M = 1,1
    if "-" in str(model_data[0]):
        m, M = model_data[0].split("-")
    elif "*" in str(model_data[0]):
        m, M = 0, 1
    else:
        m, M = model_data[0], model_data[0]
    
    model_data = [str(x) for x in model_data]
    ret_model = {"stats": dict(zip(model_format[2:-1], model_data[2:-1]))}
    ret_model["name"] = model_data[1]
    ret_model["min"] = int(m)
    ret_model["max"] = int(M)
    ret_model["points"] = int(model_data[-1]) if "-" not in str(model_data[-1]) else 0
    
    # print(ret_model)
    return ret_model


# Intermediary step. Take the formatted data and format it into the app's unit data format. Save it to the processed folder.
def main():

    # For debugging, add entries for each FACTION and UNIT you want to test, ex.
    FACTIONS = []
    UNITS = []

    if not len(FACTIONS) > 0:
        with open("factions.csv", "r") as f:
            FACTIONS = [line.split(",")[0] for line in f.readlines() if line.strip()]
    
    skipped_option = {}
    with open("skipped_options.txt", "w") as skipped_options_out:
        print(f"Factions found:{FACTIONS}")
        for faction in FACTIONS:
            
            faction_path = army_utils.sanitise_name(faction)
            print(f"Processing {faction}...")
            faction_units = process_faction_units(faction_path, faction)
            print(f"Faction troops: {faction_units}")
            
            processed_faction_units = {}
            for category, units in faction_units.items():
                for unit in units:
                    unit_name = "".join(unit)
                    if UNITS and not unit_name in UNITS:
                        continue
                    unit_lowercase_name = army_utils.sanitise_name(unit_name)
                    raw_unit_path = f"raw/{faction_path}/{unit_lowercase_name}"
                    
                    app_unit_json = {"name" : unit_name, "models": []}
                    with open(f"{raw_unit_path}.json", "r") as f:
                        unit_sheet = json.load(f)
                        print(f"\nProcessing {unit} at {raw_unit_path}.json")
                        
                        # Make sure the models are in the correct format, then discard it.
                        if unit_sheet[0] != army_utils.CREATURE_FORMAT:
                            if unit_sheet[0] != army_utils.VEHICLE_FORMAT:
                                print(f"Model format mismatch for {unit}. Expected {army_utils.CREATURE_FORMAT}, got {unit_sheet[0]}. Stopping the program.")
                                exit()
                            else:
                                model_format = army_utils.VEHICLE_FORMAT
                        else:
                            model_format = army_utils.CREATURE_FORMAT
                        
                        unit_sheet = unit_sheet[1:]
                        
                        ### MODELS
                        # Process all models in the unit sheet until we reach the weapons section.
                        while("equipped with" not in "".join(str(unit_sheet[0]))):
                            # print(f"raw data: {unit_sheet[0]}")
                            model = process_model(unit_sheet[0], model_format)
                            if "*" in str(unit_sheet[0][0]):
                                if "variant_models" not in app_unit_json:
                                    app_unit_json["variant_models"] = [model]
                                else:
                                    app_unit_json["variant_models"].append(model)
                            else:
                                app_unit_json["models"].append(model)
                            
                            # Make sure there is a variant_models field
                            if "variant_models" not in app_unit_json:
                                app_unit_json["variant_models"] = []
                            
                            unit_sheet = unit_sheet[1:]
                        
                        # calculate the min_cost of the unit based on the models and their points values
                        app_unit_json["min_cost"] = max(1, sum([(m["points"] * m["min"]) for m in app_unit_json["models"]]))
                        # make sure the min_cost isnt zero, if it is, set it to 1. 
                        # set the default size of the unit
                        app_unit_json["default_size"] = sum([m["min"] for m in app_unit_json["models"]])
                        
                        ### WEAPONS
                        app_unit_json["equipped_with"] = ""
                        while "equipped with" in "".join(unit_sheet[0]):
                            app_unit_json["equipped_with"] = (app_unit_json["equipped_with"] + " " + "".join(unit_sheet[0])).strip()
                            unit_sheet = unit_sheet[1:]
                        
                        # Make sure the weapons are in the correct format, then discard it.
                        if unit_sheet[0] != army_utils.WEAPON_FORMAT:
                            print(f"Weapon format mismatch for {unit}. Expected {army_utils.WEAPON_FORMAT}, got {unit_sheet[0]}. Stopping the program.")
                            exit()
                        unit_sheet = unit_sheet[1:]
                    
                        # Process all weapons in the unit sheet until we reach the options section.
                        app_unit_json["weapons"] = []
                        while "OPTIONS" not in unit_sheet[0]:
                            # print(f"{unit_sheet[0]}")
                            #check for no weapons
                            if "-" == "".join(unit_sheet[0][0]):
                                unit_sheet = unit_sheet[1:]
                                continue
                            #check for variant weapons. HILARIOUS - this accidentally handles the case where a unit has "* Choose one of the following profiles" at the end by deleting it.
                            if "*" in unit_sheet[0][0]:
                                temp_weapon_name = unit_sheet[0][0].replace("*", "")
                                unit_sheet = unit_sheet[1:]
                                while "- " in unit_sheet[0][0]:
                                    unit_sheet[0][0] = temp_weapon_name + unit_sheet[0][0]
                                    app_unit_json["weapons"].append(unit_options.process_weapon(unit_sheet[0]))
                                    unit_sheet = unit_sheet[1:]
                            else:
                                app_unit_json["weapons"].append(unit_options.process_weapon(unit_sheet[0]))
                                unit_sheet = unit_sheet[1:]
                        
                        ### OPTIONS           
                        unit_sheet = unit_sheet[1:]
                        option_groups = []

                        while "ABILITIES" not in unit_sheet[0]:
                            header = " ".join(unit_sheet[0])
                            header = re.sub(r"^[•]", "", header.strip()).strip()
                            if (unit_options.process_armory_access(header, app_unit_json)):
                                unit_sheet = unit_sheet[1:]
                            elif(unit_options.process_unit_promotion(header, app_unit_json)):
                                unit_sheet = unit_sheet[1:]
                            # may swap X for Y 
                            # elif re.search(r"\b(may|can)\b swap", header, re.IGNORECASE):
                                # option_groups.append(unit_options.process_swap_option(header, unit_sheet, unit))
                                # unit_sheet = unit_sheet[1:]
                            else:
                                # Unsupported options, these won't be overridden on update
                                option_groups.append({"header": header})
                                unit_sheet = unit_sheet[1:]
                                skipped_option[header] = unit_name
                                
                        ### ABILITIES
                        unit_sheet = unit_sheet[1:]
                        app_unit_json["abilities"] = []
                        # Process all abilities in the unit sheet until we reach the UNIT TYPE section.
                        while "UNIT TYPE" not in unit_sheet[0]:
                            # ignore the "Upgrades:" row, as it is not needed in the app.
                            if "Upgrades:" in unit_sheet[0]:
                                unit_sheet = unit_sheet[1:]
                                continue
                            app_unit_json["abilities"] = app_unit_json["abilities"] + (unit_sheet[0])
                            unit_sheet = unit_sheet[1:]
                        
                        unit_sheet = unit_sheet[1:]
                        
                        ### UNIT TYPE
                        # Add the unit type, switch to the next row, which should be the KEYWORDS section.
                        app_unit_json["unit_type"] = "".join(unit_sheet[0])
                        app_unit_json["is_monster"] = "Monstrous Creature" in app_unit_json["unit_type"]
                        app_unit_json["is_character"] = "Character" in app_unit_json["unit_type"]
                        app_unit_json["is_vehicle"] = ("Vehicle" in app_unit_json["unit_type"]) | ("Walker" in app_unit_json["unit_type"]) | ("Flyer" in app_unit_json["unit_type"] and not "Monstrous Creature" in app_unit_json["unit_type"])
                        unit_sheet = unit_sheet[1:]
                        
                        ### KEYWORDS  
                        #if there are no keywords this will be the last row, so we check for that and set keywords to an empty list if so.
                        if len(unit_sheet) == 0:
                            app_unit_json["keywords"] = []
                        elif unit_sheet[0] != ["KEYWORDS"]:
                            print(f"Keywords format mismatch for {unit}. Expected ['KEYWORDS'], got {unit_sheet[0]}. Stopping the program.")
                            exit()
                        else:
                            unit_sheet = unit_sheet[1:]
                            app_unit_json["keywords"] = unit_sheet[0]
            
                    # Save the processed unit data to its respective path.
                    processed_unit_dir = f"processed/{faction_path}/{army_utils.UNIT_PATH[category]}"
                    processed_unit_path = f"{processed_unit_dir}/{unit_lowercase_name}.json"
                    os.makedirs(processed_unit_dir, exist_ok=True)
                    with open(processed_unit_path, "w") as f:
                        json.dump(app_unit_json, f, indent=4)
        for k,v in skipped_option.items():
            skipped_options_out.write(f"{k} >> {v}\n")

if __name__ == "__main__":
    main()