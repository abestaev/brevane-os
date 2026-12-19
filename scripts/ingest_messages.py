"""Courriels des boîtes communes (planche « Messages » de Brévane OS), en complément de scripts/ingest.py.

Usage : python3 scripts/ingest_messages.py   (DATABASE_URL lu dans l'environnement, sinon dans web/.env.local)

Crée UNE table, sans toucher aux autres : `courriels`, les messages de data/messagerie/courriels.jsonl
datés des 60 derniers jours de la data room (du 02/10/2026 au 01/12/2026 inclus).
Chargement idempotent : la table `courriels` est vidée puis rechargée.

Python standard uniquement, via l'endpoint HTTP de Neon (port 443).
"""
import json, os, urllib.request
from pathlib import Path
from urllib.parse import urlparse

RACINE = Path(__file__).resolve().parent.parent
DEBUT, FIN = "2026-10-02", "2026-12-02"  # FIN exclue : 01/12/2026 inclus


def database_url():
    if os.environ.get("DATABASE_URL"):
        return os.environ["DATABASE_URL"]
    for line in (RACINE / "web" / ".env.local").read_text(encoding="utf-8").splitlines():
        if line.strip().startswith("DATABASE_URL="):
            return line.split("=", 1)[1].strip().strip('"').strip("'")
    raise SystemExit("DATABASE_URL introuvable (environnement ou web/.env.local)")


DB = database_url()
HOST = urlparse(DB).hostname


def sql(query, params=None):
    req = urllib.request.Request(
        f"https://{HOST}/sql",
        data=json.dumps({"query": query, "params": params or []}).encode(),
        headers={"Neon-Connection-String": DB, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)


def insert(table, cols, data, batch=500):
    n = len(cols)
    for k in range(0, len(data), batch):
        chunk = data[k:k + batch]
        ph = ",".join("(" + ",".join(f"${j * n + c + 1}" for c in range(n)) + ")" for j in range(len(chunk)))
        sql(f"insert into {table} ({','.join(cols)}) values {ph}", [v for r in chunk for v in r])
    print(f"{table:18s} {len(data):>6,d} lignes")


data = []
with open(RACINE / "data" / "messagerie" / "courriels.jsonl", encoding="utf-8") as f:
    for line in f:
        if not line.strip():
            continue
        m = json.loads(line)
        if DEBUT <= m["date"][:10] < FIN:
            data.append((m["id"], m["thread"], m["boite"], m["date"], m["de"], m["a"], m["objet"], m["corps"],
                         json.dumps(m.get("pieces_jointes") or [], ensure_ascii=False)))

for stmt in [
    """create table if not exists courriels(id text primary key, thread text, boite text, date timestamp,
       de text, a text, objet text, corps text, pieces_jointes text)""",
    "create index if not exists courriels_thread_idx on courriels(thread)",
    "create index if not exists courriels_date_idx on courriels(date)",
    "truncate courriels",
]:
    sql(stmt)
insert("courriels", ["id", "thread", "boite", "date", "de", "a", "objet", "corps", "pieces_jointes"], data)
print("terminé")
