import get_factions_from_sheets
import process_unit_data
import replace_app_units_with_processed_units
import clean_up

# Centralised script to run all the steps in order.       
if __name__ == "__main__":
    
    # While not public, download sheets to local `raw` and uncomment to process manually
    LOCAL_FILES = {
        # "Horus Heresy Loyal": "raw/Horus Heresy Loyal Legions 3.0 draft.xlsx",
        # "Horus Heresy Traitor": "raw/Horus Heresy Traitor Legions 3.0 draft.xlsx",
        # "Horus Heresy Mechanicum": "raw/Horus Heresy Mechanicum TeCrisis draft.xlsx"
    }

    for k,v in LOCAL_FILES.items():
        clean_up.cleanup_faction(k)
        get_factions_from_sheets.process_sheet(k, v)
        process_unit_data.process_faction(k)
        replace_app_units_with_processed_units.process_faction(k)
        clean_up.cleanup_faction(k)