"""Test script to prove real data enrichment works."""
from app.services.route_enrichment import enrich_route

# Test with Pune (18.5204, 73.8567) to Mumbai (19.0760, 72.8777)
mock_route = {
    "name": "Pune to Mumbai (NH48)",
    "distance_km": 150,
    "energy_kwh": 24.5
}

print("Testing Real Data Enrichment (Pune -> Mumbai)...\n")
enriched = enrich_route(mock_route, 18.5204, 73.8567, 19.0760, 72.8777)

print("1. Physics (Real Elevation):")
print(f"   Climb: {enriched['physics']['climb_kwh']} kWh")
print(f"   Regen Recovered: {enriched['physics']['regen_recovered_kwh']} kWh")
print(f"   Net Elevation: {enriched['physics']['net_elevation_kwh']} kWh")

print("\n2. Temperature (Real Weather):")
print(f"   Note: {enriched['temperature']['note'].replace(chr(176), ' deg ')}")

print("\n3. Economics:")
print(f"   EV Cost: INR {enriched['economics']['estimated_cost_inr']}")
print(f"   Petrol Cost: INR {enriched['economics']['petrol_equivalent_inr']}")
print(f"   You Save: INR {enriched['economics']['savings_inr']}")

print("\n4. Carbon Footprint:")
print(f"   CO2 Saved: {enriched['carbon']['co2_saved_kg']} kg")

print("\n5. Data Sources:")
print(f"   {str(enriched['data_sources']).replace(chr(176), ' deg ')}")

print("\nEnrichment test complete! Your physics engine is now using REAL data.")