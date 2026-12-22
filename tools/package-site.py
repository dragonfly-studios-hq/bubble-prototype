"""Build a share-ready static site, excluding local tooling, git and design files."""
from pathlib import Path
import argparse
import json
import os
import re
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", type=Path, default=root / "dist")
output = parser.parse_args().output
site = output / "site"
files = [
    "bubble.css", "bubble.js", "art.js", "demo.js", "smart.js", "store.js", "account.js",
    "assets/bubble-wordmark.svg", "assets/favicon.svg", "assets/coast.svg",
    "assets/stoop.svg", "assets/stoop.webm", "assets/run-loop.svg", "assets/pancakes.svg",
    "assets/bubble-192.png", "assets/bubble-512.png", "assets/bubble-touch.png",
]
url = os.environ.get("BUBBLE_SUPABASE_URL", "").rstrip("/")
key = os.environ.get("BUBBLE_SUPABASE_PUBLISHABLE_KEY", "")
content = {name: (root / name).read_bytes() for name in files}
account = (root / "account.html").read_text()
if url or key:
    if not re.fullmatch(r"https://[A-Za-z0-9.-]+(:\d+)?|http://(localhost|127\.0\.0\.1)(:\d+)?", url):
        parser.error("Set BUBBLE_SUPABASE_URL to the project's HTTPS origin (HTTP only for localhost).")
    if not re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+", key):
        parser.error("Use only a Supabase sb_publishable_ key. Never provide a secret or service-role key.")
    sdk = root / "node_modules/@supabase/supabase-js"
    if not (sdk / "dist/umd/supabase.js").is_file():
        parser.error("Run npm ci before packaging real accounts.")
    content["vendor/supabase.js"] = (sdk / "dist/umd/supabase.js").read_bytes()
    content["vendor/SUPABASE-LICENSE.txt"] = (sdk / "LICENSE").read_bytes()
    account = account.replace('type="application/json">{}</script>',
                              'type="application/json">' + json.dumps({"url": url, "key": key}) + '</script>')
    account = account.replace("<!-- ACCOUNT_SDK -->", '<script defer src="vendor/supabase.js"></script>')
content["account.html"] = account.encode()
content["demo.html"] = (root / "index.html").read_bytes()
content["index.html"] = content["account.html"] if url else content["demo.html"]
# An installed demo must still launch the demo when the site's root is the account portal.
manifest = json.loads((root / "app.webmanifest").read_text())
demo_url = "./demo.html#/home"
content["app-preview.html"] = (root / "app-preview.html").read_text().replace(manifest["start_url"], demo_url).encode()
manifest["start_url"] = demo_url
content["app.webmanifest"] = json.dumps(manifest, indent=2).encode()
site.mkdir(parents=True, exist_ok=True)
with ZipFile(output / "bubble-demo.zip", "w", ZIP_DEFLATED) as archive:
    for name, data in content.items():
        path = site / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        archive.writestr(name, data)
print(f"Ready to host ({'real accounts + demo' if url else 'demo only'}): {site}")
