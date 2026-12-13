"""Snapshot the sim's own power engine for one design into wiring/design-garage.json.

Attaches to a headless Chrome already running with --remote-debugging-port (CDP, default 9341) and a local
server of this repo (default http://127.0.0.1:8817/index.html); opens one page, runs export-design.js
(enter the garage, 150 mm dots, cove + wall wash + floor glow: Lloyd's 00:17 screenshot design), writes the
JSON and closes the page. Starts no process of its own.

    python wiring/export-design.py [url] [cdp]
Exit 0 written, 1 the engine's output lacks a field the drawing needs (old snapshot kept).
"""
import json, sys, time, os, datetime, subprocess
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8817/index.html?nocache=" + str(int(time.time()))
CDP = sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:9341"
NEED = ["room", "eq", "E", "nb", "chains", "nodes", "psus", "bins", "steps", "hidden", "doors"]

with sync_playwright() as p:
    b = p.chromium.connect_over_cdp(CDP)
    ctx = b.contexts[0] if b.contexts else b.new_context()
    pg = ctx.new_page()
    try:
        pg.goto(URL, wait_until="load", timeout=60000)
        pg.wait_for_function("typeof window.__power==='function'", timeout=60000)
        time.sleep(2)
        d = pg.evaluate(open(os.path.join(HERE, "export-design.js"), encoding="utf-8").read())
    finally:
        pg.close()
miss = [k for k in NEED if k not in d]
if miss:
    print("export: engine output lacks", miss, "- snapshot not written")
    sys.exit(1)
head = subprocess.run(["git", "-C", HERE, "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()
d["src"] = f"window.__power() of lotron-garage index.html @{head}, read {datetime.datetime.now().isoformat(timespec='minutes')}"
d["design"] = {"from": "Lloyd's screenshots 2026-12-14 00:17 (Screenshot_20261214_001713..001753_Chrome.jpg)",
               "garage": "Double 7.5 x 8.5 x 3 m", "ceiling": "Plaster", "dots": "150 mm", "hidden": "Cove, Wall wash, Floor glow"}
OUT = os.environ.get("EXPORT_OUT") or os.path.join(HERE, "design-garage.json")   # EXPORT_OUT: write elsewhere (red/green proofs)
json.dump(d, open(OUT, "w", encoding="utf-8"), indent=1)
print("export: wrote", OUT + ",", len(d["chains"]), "chains,", d["dots"], "dots")
