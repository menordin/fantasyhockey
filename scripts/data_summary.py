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

# ESPN splits: which are present, and which ESPN stat id matches which of our season stats
feed = os.path.join(ROOT, "scripts", ".cache", "espn_players.json")
if os.path.exists(feed):
    raw = {q["player"]["id"]: q["player"] for q in json.load(open(feed))["players"]}
    splits = Counter(s["id"] for q in raw.values() for s in q.get("stats") or [])
    print("ESPN splits:", splits.most_common(12))
    print("ESPN ownership keys:", sorted(next(iter(raw.values())).get("ownership") or {}))
    year = int(meta["season"][:4]) + 1
    for goalie in (False, True):
        hits = Counter()
        ps = [p for p in cur if (p["pos"] == "G") == goalie and p["cur"]["gp"] >= 10 and p.get("espnId") in raw]
        for p in ps:
            st = next((s["stats"] for s in raw[p["espnId"]].get("stats") or [] if s["id"] == f"00{year}"), {})
            for k, v in p["cur"].items():
                for i, x in st.items():
                    if isinstance(v, (int, float)) and v and abs(x - v) < 0.01:
                        hits[(k, i)] += 1
        print(f"  {'goalie' if goalie else 'skater'} stat ids ({len(ps)} players):", [(k, i, n) for (k, i), n in hits.most_common(45) if n > len(ps) * 0.4])
    for name in ("Connor McDavid", "Kaapo Kakko", "Lukas Dostal"):
        q = next((q for q in raw.values() if q["fullName"] == name), None)
        for s in (q or {}).get("stats") or []:
            print("  ", name, s["id"], json.dumps(s.get("stats"))[:420])
        print("  ", name, (q or {}).get("ownership"))
