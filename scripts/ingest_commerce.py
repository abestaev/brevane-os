"""Données de l'app commerciale (Brévane Devis), en complément de scripts/ingest.py.

Usage : DATABASE_URL=... python3 scripts/ingest_commerce.py

Crée deux tables dérivées de la data room, sans toucher aux tables existantes :
- client_commercial : le commercial attitré de chaque client (Sellsy `commercial_id`
  pour l'Île-de-France, initiales du « Représentant » EBP pour Lyon) ;
- client_pannes : nombre de dépannages demandés sur les 12 derniers mois
  (du 01/12/2025 au 30/11/2026, fin de l'historique) et date du dernier.

Python standard uniquement (pas de pandas), via l'endpoint HTTP de Neon (port 443).
"""
import csv, json, os, sys, urllib.request
from collections import Counter
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

D = Path(__file__).resolve().parent.parent / "data"
DB = os.environ["DATABASE_URL"]
HOST = urlparse(DB).hostname
DEBUT = "2025-12-01"  # 12 mois glissants avant la fin de l'historique


def rows(path, **kw):
    with open(D / path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f, **kw))


def sql(query, params=None):
    req = urllib.request.Request(
        f"https://{HOST}/sql",
        data=json.dumps({"query": query, "params": params or []}).encode(),
        headers={"Neon-Connection-String": DB, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)


def insert(table, cols, data, batch=2000):
    n = len(cols)
    for k in range(0, len(data), batch):
        chunk = data[k:k + batch]
        ph = ",".join("(" + ",".join(f"${j * n + c + 1}" for c in range(n)) + ")" for j in range(len(chunk)))
        sql(f"insert into {table} ({','.join(cols)}) values {ph}", [v for r in chunk for v in r])
    print(f"{table:18s} {len(data):>6,d} lignes")


# ---------- commercial attitré
sal = rows("rh/salaries.csv")
# Initiales EBP -> matricule, en ne gardant que le service Commerce (les initiales RGU existent aussi chez un monteur).
par_initiales = {s["initiales"]: s["matricule"] for s in sal if s["service"] == "Commerce"}
attitres = {}
for c in rows("crm/clients_idf_sellsy.csv"):
    if c["commercial_id"]:
        attitres[c["id_client"]] = c["commercial_id"]
inconnus = Counter()
for c in rows("crm/clients_lyon_ebp.csv", delimiter=";"):
    m = par_initiales.get(c["Représentant"])
    if m:
        attitres[c["Code"]] = m
    else:
        inconnus[c["Représentant"]] += 1
if inconnus:
    print("Représentants EBP sans correspondance :", dict(inconnus), file=sys.stderr)

# ---------- dépannages des 12 derniers mois
pannes, derniere = Counter(), {}
def compte(client, jour):
    if jour >= DEBUT:
        pannes[client] += 1
        derniere[client] = max(derniere.get(client, ""), jour)

for i in rows("interventions/interventions_idf.csv"):
    if i["type"] == "depannage":
        compte(i["client_ref"], i["date_demande"][:10])
for i in rows("interventions/interventions_lyon.csv", delimiter=";"):
    if i["Type"] == "DEP":
        try:
            jour = datetime.strptime(i["Date demande"][:10], "%d/%m/%Y").strftime("%Y-%m-%d")
        except ValueError:
            continue
        compte(i["Code client"], jour)

# ---------- chargement
for stmt in [
    "create table if not exists client_commercial(client_ref text primary key, commercial text)",
    "create table if not exists client_pannes(client_ref text primary key, pannes_12m int, derniere_panne date)",
    "create index if not exists client_commercial_idx on client_commercial(commercial)",
    "truncate client_commercial",
    "truncate client_pannes",
]:
    sql(stmt)
insert("client_commercial", ["client_ref", "commercial"], sorted(attitres.items()))
insert("client_pannes", ["client_ref", "pannes_12m", "derniere_panne"],
       [(c, n, derniere[c]) for c, n in sorted(pannes.items())])
print("terminé")
