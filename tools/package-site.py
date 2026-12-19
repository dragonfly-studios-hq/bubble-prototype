"""Build a share-ready static site, excluding local tooling, git and design files."""
from pathlib import Path
from shutil import copyfile
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
site = root / "dist" / "site"
files = [
    "index.html", "bubble.css", "bubble.js", "art.js", "demo.js", "store.js",
    "assets/bubble-wordmark.svg", "assets/favicon.svg", "assets/coast.svg",
    "assets/stoop.svg", "assets/stoop.webm", "assets/run-loop.svg", "assets/pancakes.svg",
]
site.mkdir(parents=True, exist_ok=True)
(site / "assets").mkdir(exist_ok=True)
with ZipFile(root / "dist" / "bubble-demo.zip", "w", ZIP_DEFLATED) as archive:
    for name in files:
        copyfile(root / name, site / name)
        archive.write(site / name, name)
print("Ready to host: dist/site/ or dist/bubble-demo.zip")
