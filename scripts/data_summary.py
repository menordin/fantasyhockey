#!/usr/bin/env python3
"""Print a short sanity summary of data/, comparing finished seasons with the copy committed in git."""
import json
import os
import subprocess
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
load = lambda n: json.load(open(os.path.join(ROOT, "data", n)))
meta, new = load("meta.json"), {p["id"]: p for p in load("players.json")}
old = {p["id"]: p for p in json.loads(subprocess.check_output(["git", "show", "HEAD:data/players.json"], cwd=ROOT))}

cur = [p for p in new.values() if p.get("cur")]
print(f"generated {meta['generated']}, {len(new)} players, {sum(1 for p in new.values() if p.get('proj'))} projections, "
      f"{len(cur)} with {meta['season']} stats, most games played {max((p['cur']['gp'] for p in cur), default=0)}")
for goalie, key, cols in ((False, "p", "gp g a p ppp shp pm sog toi"), (True, "w", "gp w l otl svp gaa so")):
    for p in sorted((p for p in cur if (p["pos"] == "G") == goalie), key=lambda p: -(p["cur"].get(key) or 0))[:3]:
        print(f"  {p['name']} {p['team']}: " + ", ".join(f"{c} {p['cur'].get(c)}" for c in cols.split()))

diff, example, n = Counter(), {}, 0
for pid in old.keys() & new.keys():
    for y, a in (old[pid].get("seasons") or {}).items():
        b = (new[pid].get("seasons") or {}).get(y) or {}
        n += 1
        for k, v in a.items():
            if b.get(k) != v:
                diff[k] += 1
                example.setdefault(k, f"{new[pid]['name']} {y}: {v} -> {b.get(k)}")
print(f"{n} finished player-seasons compared with the committed data: {'no differences' if not diff else ''}")
for k, c in diff.most_common():
    print(f"  {k}: {c} differ, e.g. {example[k]}")

# recent form comes from ESPN: windows should never hold more games than the season
for k in ("l30", "l15"):
    ps = [p for p in cur if p.get(k)]
    odd = [p["name"] for p in ps if p[k]["gp"] > p["cur"]["gp"]]
    print(f"{k}: {len(ps)} players, fewest games {min((p[k]['gp'] for p in ps), default=0)}, {len(odd)} with more games than their season total {odd[:5]}")
print(f"hat tricks this season: {sum(p['cur'].get('ht', 0) for p in cur)}, listed for {sum(1 for p in cur if 'ht' in p['cur'])} players")
for p in sorted((p for p in cur if p.get("l15") and p["pos"] != "G"), key=lambda p: -p["l15"]["p"])[:3]:
    print(f"  hot: {p['name']} {p['l15']}, ownership {p.get('own')}% ({p.get('ownChg')})")
