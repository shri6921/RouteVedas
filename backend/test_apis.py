import os
import requests
from dotenv import load_dotenv

load_dotenv()

print("🔌 Testing API Connections...\n")

# 1. Open-Meteo Elevation (FREE, NO API KEY NEEDED)
print("1. Open-Meteo (Elevation - No Key):")
try:
    # Test with Pune to Mumbai coordinates
    url = "https://api.open-meteo.com/v1/elevation?latitude=18.5204,19.0760&longitude=73.8567,72.8777"
    res = requests.get(url, timeout=5)
    if res.status_code == 200 and "elevation" in res.json():
        print("   ✅ OK (Real elevation data fetched)")
    else:
        print(f"   ❌ FAILED (Status {res.status_code})")
except Exception as e:
    print(f"   ❌ FAILED ({e})")

# 2. TomTom (Traffic)
tomtom_key = os.getenv("TOMTOM_API_KEY")
if tomtom_key:
    res = requests.get(f"https://api.tomtom.com/routing/1/calculateRoute/18.5204,73.8567:19.0760,72.8777/json?key={tomtom_key}&traffic=true")
    print(f"2. TomTom (Live Traffic): {'✅ OK' if res.status_code == 200 else f'❌ FAILED (Status {res.status_code})'}")
else:
    print("2. TomTom: ❌ Key not found in .env")

# 3. OpenChargeMap (Stations)
ocm_key = os.getenv("OPENCHARGEMAP_API_KEY")
if ocm_key:
    res = requests.get(f"https://api.openchargemap.io/v3/poi/?output=json&maxresults=5&latitude=18.5204&longitude=73.8567&key={ocm_key}")
    print(f"3. OpenChargeMap (Stations): {'✅ OK' if res.status_code == 200 else f'❌ FAILED (Status {res.status_code})'}")
else:
    print("3. OpenChargeMap: ❌ Key not found in .env")

# 4. Supabase (Database)
db_url = os.getenv("DATABASE_URL")
if db_url and "postgres" in db_url:
    print("4. Supabase (Database): ✅ OK")
else:
    print("4. Supabase: ❌ DATABASE_URL not found in .env")

print("\n🎉 Test complete!")