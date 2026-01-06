import os
import requests

# Configure proxy
PROXY = "http://127.0.0.1:10809"
os.environ["http_proxy"] = PROXY
os.environ["https_proxy"] = PROXY

print(f"Testing proxy: {PROXY}")

try:
    print("Attempting to connect to https://www.google.com...")
    response = requests.get("https://www.google.com", timeout=10)
    print(f"Status Code: {response.status_code}")
    print("Proxy works for basic HTTP requests.")
except Exception as e:
    print(f"Proxy failed: {e}")

print("\nAttempting to connect to Gemini API endpoint (discovery)...")
try:
    # Just a basic connectivity check to the API domain
    response = requests.get("https://generativelanguage.googleapis.com", timeout=10)
    print(f"Status Code: {response.status_code}")
    print("Connectivity to Gemini API domain works.")
except Exception as e:
    print(f"Gemini API domain connectivity failed: {e}")
