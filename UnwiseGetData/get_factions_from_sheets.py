import datetime
import openpyxl
import pandas as pd
import requests
import simplejson as json
from math import isnan
from io import BytesIO
import logging
import multiprocessing as mp
import os
import army_utils

# Checks if a value is NaN or null, returns True if it is, False otherwise
def check_nan(value):
    value = str(value).lower()
    return value == 'nan' or value == 'null'

#really silly workaround, but it's not worth the effort doing it in a cleaner way.
SHEET_NAME_OVERRIDES = {
    "venerable_contemptor_dreadnough" : "venerable_contemptor_dreadnought",
    "dogmata_on_throne_of_condemnati" : "dogmata_on_throne_of_condemnation",
    "barracuda_air_superiority_fight" : "barracuda_air_superiority_fighter",
    "legion_terminator_cataphractii_" : "legion_terminator_cataphractii_squad",
    "prosperine_arcana_psychic_disci" : "prosperine_arcana_psychic_disciplines"
    }

SKIPPED_SHEETS = ["Henchman Warband", "Legendary Retinue", "Changelog"]
SKIPPED_SHEETS_LOWERCASE = [army_utils.sanitise_name(s) for s in SKIPPED_SHEETS]

def download_sheet(faction, sheet_id):
    res = requests.get("https://docs.google.com/spreadsheets/export?exportFormat=xlsx&id=" + sheet_id)
    
    data = BytesIO(res.content)
    process_sheet(faction, data)

def first_match(row):
    res = row.astype(str).str.strip().eq("Legion units")
    if (res.any()):
        return res.argmax()

    return None

def process_sheet(faction, data):
    print(f"Converting {faction} sheet to raw")
    xlsx = openpyxl.load_workbook(filename=data)
    for sheet_name in xlsx.sheetnames:
        values = pd.read_excel(data, sheet_name=sheet_name)
        values = values.dropna(how='all')
        sheet_name = army_utils.sanitise_name(sheet_name)
        backup_sheet_name = army_utils.sanitise_name(values.iloc[0].index[0])

        if sheet_name in SHEET_NAME_OVERRIDES:
            sheet_name = SHEET_NAME_OVERRIDES[sheet_name]
        elif len(sheet_name) >= 30:
            print(f"Checking for name via sheet {sheet_name} and first value {backup_sheet_name}")
            if backup_sheet_name.startswith(sheet_name):
                sheet_name = backup_sheet_name
            else:
                print(f"Could not confirm {sheet_name} is full name")
                continue

        if sheet_name in SKIPPED_SHEETS_LOWERCASE:
            logging.debug(f"\n\n\nSkipping sheet {sheet_name} because it is in the skipped sheets list.\n\n\n")
            continue
                    
        if sheet_name == "index":

            # Everything under the "Special rules" row is rules text, not units. It can run over more than one column (Knight Households
            # puts a D6 damage table in B:C), and after the transpose those cells sat in the Troops list as units named "Result",
            # "Nothing happens"... so the whole update stopped on a missing raw/knight_households/result.json (2026-10-30).
            marker = values.apply(lambda row: row.astype(str).str.strip().eq("Special rules").any(), axis=1)
            if marker.any():
                # Removed + 1 as that was including Special rules in the HQ column
                values = values.iloc[: int(marker.values.argmax())]
            values = values.transpose()

            # Horus Heresy Legiones Astartes (Loyal/Traitor)
            marker = values.apply(first_match, axis=1)
            if (marker.any()):
                for col, row in enumerate(marker): 
                    if not check_nan(row):
                        values.iloc[int(col), int(row):] = None
                        break
        
        values = values.to_dict(orient="records")
        
        for i in range(len(values)):
            formatted_values = [v for k, v in values[i].items() if not check_nan(v)]
            values[i] = formatted_values
        
        # Remove the skipped sheets from the index
        if sheet_name == "index":
            for array in values:
                for element in array:
                    if element in SKIPPED_SHEETS:
                        array.remove(element)
                        logging.debug(f"\n\n\nRemoved {element} from index because it is in the skipped sheets list.\n\n\n")
                        logging.debug(f"New index: {values}\n\n\n")

        if sheet_name in SKIPPED_SHEETS_LOWERCASE:
            logging.debug(f"\n\n\nSkipping sheet {sheet_name} because it is in the skipped sheets list.\n\n\n")
            continue
                    
        logging.debug(f"Sheet: {sheet_name}")
        logging.debug(values)
        
        # Create the directory if it doesn't exist and write the JSON file. If that fails, log the error and exit the program.
        try:
            faction = army_utils.sanitise_name(faction)
            os.makedirs(f"raw/{faction}", exist_ok=True)
            json.dump(values, open(f"raw/{faction}/{sheet_name}.json", "w"), indent=4, default=str)
        except Exception as e:
            logging.error(f"Error writing {sheet_name}.json for {faction}: {e}")
            exit()

# First step. Get the raw text from the google sheets and remove all empty rows and columns, leaving only useful raw data. 
def main():
    
    FACTIONS = {}
    with open("factions.csv", "r") as f:
        FACTIONS = {line.split(",")[0]: line.split(",")[1].strip() for line in f.readlines() if line.strip()}
        logging.debug(FACTIONS)
    
    FACTIONS = list(FACTIONS.items())
    with mp.Pool(processes=len(FACTIONS)) as pool:
        pool.starmap(download_sheet, FACTIONS)

            
if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    main()