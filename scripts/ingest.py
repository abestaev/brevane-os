"""Load the Brévane data room (Paris + Lyon) into Postgres for Brévane OS.

Usage: DATABASE_URL=... python scripts/ingest.py
Unifies Sellsy/EBP clients, Sage/EBP invoices, parses Lyon quirks (';', BOM,
French decimals, mixed dates), geocodes the clients of the live Dec 1-5 schedule
(api-adresse.data.gouv.fr) and precomputes the van-kit recommendation from the
real "part to order" history.
"""
import io, os, re, sys, math, json, datetime as dt
from pathlib import Path
from urllib.parse import urlparse
import numpy as np, pandas as pd, requests

D = Path(__file__).resolve().parent.parent / "data"
DB = os.environ["DATABASE_URL"]


def rc(p, **k): return pd.read_csv(D / p, **k)
def ly(p): return pd.read_csv(D / p, sep=";", encoding="utf-8-sig", dtype=str)
def frnum(v):
    if pd.isna(v) or v == "": return np.nan
    return float(str(v).replace(" ", "").replace(" ", "").replace(" ", "").replace(",", "."))
def frdate(s): return pd.to_datetime(s, dayfirst=True, format="mixed", errors="coerce").dt.date
def iso(s): return pd.to_datetime(s, errors="coerce").dt.date

# ---------- clients (Sellsy IDF + EBP Lyon)
ci = rc("crm/clients_idf_sellsy.csv", dtype=str)
cl = ly("crm/clients_lyon_ebp.csv")
clients = pd.concat([
    pd.DataFrame({"client_ref": ci.id_client, "nom": ci.raison_sociale, "enseigne": ci.enseigne_groupe, "segment": ci.segment,
                  "adresse": ci.adresse, "cp": ci.code_postal, "ville": ci.ville, "telephone": ci.telephone, "email": ci.email,
                  "siret": ci.siret.str.replace(" ", ""), "site": "Gennevilliers", "source": "Sellsy"}),
    pd.DataFrame({"client_ref": cl.Code, "nom": cl.Nom, "enseigne": None, "segment": cl["Catégorie"], "adresse": cl["Adresse 1"],
                  "cp": cl.CP, "ville": cl.Ville, "telephone": cl["Tél"], "email": None, "siret": cl.Siret.str.replace(" ", ""),
                  "site": "Vénissieux", "source": "EBP"}),
], ignore_index=True).drop_duplicates("client_ref")
# Lyon clients have no "enseigne": infer the chain from a matching Sellsy brand name prefix
brands = sorted(ci.enseigne_groupe.dropna().unique(), key=len, reverse=True)
def brand_of(n):
    n2 = str(n).lower()
    for b in brands:
        if n2.startswith(b.lower()): return b
    return None
m = clients.enseigne.isna()
clients.loc[m, "enseigne"] = clients.loc[m, "nom"].map(brand_of)

# ---------- equipment, contracts, staff, catalogue, stock
parc = rc("parc/parc_equipements.csv", dtype=str)
parc["charge_kg"] = parc.charge_kg.map(frnum)
for c in ("date_mise_en_service", "dernier_controle_etancheite"): parc[c] = iso(parc[c])
ct = rc("contrats/contrats_maintenance.csv", dtype=str)
for c in ("date_debut", "date_fin", "dernier_renouvellement"): ct[c] = iso(ct[c])
ct["prix_annuel_ht"] = ct.prix_annuel_ht.astype(float); ct["nb_equipements"] = ct.nb_equipements.astype(int)
sal = rc("rh/salaries.csv", dtype=str)
cat = rc("stock/catalogue_pieces.csv")
stv = rc("stock/stock_vehicules.csv")
stm = rc("stock/stock_magasins.csv")
devis = rc("commerce/devis.csv", dtype=str)
for c in ("date_demande", "date_envoi", "date_reponse"): devis[c] = iso(devis[c])
devis["montant_ht"] = devis.montant_ht.astype(float)
plan = rc("interventions/interventions_planifiees.csv", dtype=str)
plan["date_prevue"] = iso(plan.date_prevue)
planning = rc("rh/planning_techniciens.csv", dtype=str)
planning = planning[planning.date >= "2026-12-01"]

# ---------- invoices (Sage IDF + EBP Lyon)
fi = rc("finance/factures_idf_sage.csv", dtype=str)
fl = ly("finance/factures_lyon_ebp.csv")
fact = pd.concat([
    pd.DataFrame({"numero": fi.numero, "site": "Gennevilliers", "date_facture": iso(fi.date_facture), "client_ref": fi.client_ref,
                  "nature": fi.nature, "intervention_id": fi.intervention_id, "montant_ht": fi.montant_ht.astype(float),
                  "montant_ttc": fi.montant_ttc.astype(float), "date_echeance": iso(fi.date_echeance),
                  "date_reglement": iso(fi.date_reglement), "nb_relances": fi.nb_relances.fillna("0").astype(float).astype(int)}),
    pd.DataFrame({"numero": fl["N° pièce"], "site": "Vénissieux", "date_facture": frdate(fl["Date"]), "client_ref": fl["Code client"],
                  "nature": fl.Nature.str.lower(), "intervention_id": fl["Réf. bon"], "montant_ht": fl["Total HT"].map(frnum),
                  "montant_ttc": fl["Total TTC"].map(frnum), "date_echeance": frdate(fl["Echéance"]),
                  "date_reglement": frdate(fl["Réglée le"]), "nb_relances": fl.Relances.fillna("0").replace("", "0").astype(float).astype(int)}),
], ignore_index=True)

# ---------- van kit recommendation from real "part to order" history
i = rc("interventions/interventions_idf.csv", dtype=str)
l = ly("interventions/interventions_lyon.csv")
REF = r"([A-Z]{4,5}-[A-Z]{3}-\d{3})"
miss = pd.concat([
    pd.DataFrame({"site": "Gennevilliers", "tech": i.technicien, "date": iso(i.date_demande),
                  "ref": i.compte_rendu.where(i.resultat == "piece_a_commander").str.extract(REF)[0]}),
    pd.DataFrame({"site": "Vénissieux", "tech": l.Tech, "date": frdate(l["Date demande"]),
                  "ref": l.Observations.where(l["Résultat"] == "piece a commander").str.extract(REF)[0]}),
]).dropna(subset=["ref"])
miss = miss[pd.to_datetime(miss.date) >= pd.Timestamp("2025-12-01")]
kit2019 = set(stv.ref)
reco = miss.groupby(["site", "ref"]).size().rename("manques_12m").reset_index()
reco = reco.merge(cat.rename(columns={"ref": "ref"}), on="ref", how="left")
reco["dans_kit_2019"] = reco.ref.isin(kit2019)
techs_site = sal[sal.poste.str.contains("echnicien", na=False) & sal.date_sortie.isna()].groupby("site").size()
reco["nb_vans"] = reco.site.map(techs_site).fillna(0).astype(int)
reco = reco.sort_values(["site", "manques_12m"], ascending=[True, False])
# per-van view: Lyon sheets carry 3-letter initials -> map to employee IDs of the Lyon site
ini = sal[sal.site == "Vénissieux"].drop_duplicates("initiales").set_index("initiales").matricule
miss["matricule"] = np.where(miss.site == "Vénissieux", miss.tech.map(ini), miss.tech)
kit_tech = miss.dropna(subset=["matricule"]).groupby(["site", "matricule", "ref"]).size().rename("manques_12m").reset_index()

# ---------- geocode clients of the live schedule
need = clients[clients.client_ref.isin(plan.client_ref)][["client_ref", "adresse", "cp", "ville"]].fillna("")
buf = io.StringIO(); need.to_csv(buf, index=False)
try:
    r = requests.post("https://api-adresse.data.gouv.fr/search/csv/", files={"data": ("a.csv", buf.getvalue())},
                      data={"columns": ["adresse", "ville"], "postcode": "cp"}, timeout=120)
    g = pd.read_csv(io.StringIO(r.content.decode("utf-8")), dtype=str)
    geo = g[["client_ref", "latitude", "longitude", "result_score"]]
    geo = geo[geo.result_score.astype(float) > 0.4]
    clients = clients.merge(geo[["client_ref", "latitude", "longitude"]], on="client_ref", how="left")
    clients = clients.rename(columns={"latitude": "lat", "longitude": "lon"})
    print("geocoded", clients.lat.notna().sum(), "/", len(need))
except Exception as e:
    print("geocoding failed:", e); clients["lat"] = None; clients["lon"] = None

SCHEMA = """
drop table if exists clients, equipements, contrats, salaries, catalogue, stock_vehicules, stock_magasins, planif, planning,
  factures, kit_reco, devis_hist, kit_tech cascade;
create table kit_tech(site text, matricule text, ref text, manques_12m int);
create table devis_hist(devis_id text primary key, agence text, client_ref text, date_demande date, date_envoi date, origine text,
  objet text, montant_ht double precision, statut text, date_reponse date, redige_par text, intervention_liee text);
create table clients(client_ref text primary key, nom text, enseigne text, segment text, adresse text, cp text, ville text,
  telephone text, email text, siret text, site text, source text, lat double precision, lon double precision);
create table equipements(equipement_id text primary key, client_ref text, agence text, type text, marque text, modele text,
  numero_serie text, date_mise_en_service date, vendu_par_brevane text, fluide text, charge_kg double precision, contrat_id text,
  dernier_controle_etancheite date, localisation text);
create table contrats(contrat_id text primary key, client_ref text, formule text, date_debut date, reconduction text,
  prix_annuel_ht double precision, nb_equipements int, date_fin date, statut text, dernier_renouvellement date);
create table salaries(matricule text primary key, prenom text, nom text, initiales text, poste text, service text, site text,
  manager text, date_entree text, date_sortie text, contrat text, temps_travail_pct text, niveau_technique text,
  cout_annuel_charge_tranche text, email text);
create table catalogue(ref text primary key, libelle text, famille text, marque text, prix_achat_ht double precision,
  prix_vente_ht double precision);
create table stock_vehicules(technicien text, ref text, quantite int, quantite_cible_kit int);
create table stock_magasins(ref text, stock_gennevilliers int, stock_venissieux int, seuil_reappro int);
create table planif(planif_id text primary key, date_prevue date, creneau_prevu text, agence text, client_ref text, client_nom text,
  equipement_id text, type text, priorite text, technicien text, statut text, piece_attendue text, intervention_origine text,
  notes_dispatch text);
create table planning(date text, matricule text, statut text, astreinte text);
create table factures(numero text primary key, site text, date_facture date, client_ref text, nature text, intervention_id text,
  montant_ht double precision, montant_ttc double precision, date_echeance date, date_reglement date, nb_relances int);
create table kit_reco(site text, ref text, manques_12m int, libelle text, famille text, marque text, prix_achat_ht double precision,
  prix_vente_ht double precision, dans_kit_2019 boolean, nb_vans int);
create index on factures(client_ref); create index on factures(date_reglement); create index on planif(technicien, date_prevue);
create table if not exists app_factures(numero text primary key, created_at timestamptz default now(), planif_id text,
  technicien text, client_ref text, transcript text, total_ht double precision, total_ttc double precision, payload jsonb);
create table if not exists app_devis(devis_id text primary key, created_at timestamptz default now(), planif_id text,
  technicien text, client_ref text, transcript text, objet text, total_ht double precision, payload jsonb);
create table if not exists relances(id serial primary key, created_at timestamptz default now(), client_ref text,
  factures text[], montant_ttc double precision, canal text, message text);
create sequence if not exists app_factures_seq; create sequence if not exists app_devis_seq;
create table if not exists app_actions(cle text primary key, etat text not null, note text, created_at timestamptz default now());
"""

TABLES = {
    "clients": clients[["client_ref", "nom", "enseigne", "segment", "adresse", "cp", "ville", "telephone", "email", "siret", "site", "source", "lat", "lon"]],
    "equipements": parc, "contrats": ct, "salaries": sal, "catalogue": cat, "stock_vehicules": stv, "stock_magasins": stm,
    "planif": plan, "devis_hist": devis, "kit_tech": kit_tech, "planning": planning, "factures": fact.drop_duplicates("numero"),
    "kit_reco": reco[["site", "ref", "manques_12m", "libelle", "famille", "marque", "prix_achat_ht", "prix_vente_ht", "dans_kit_2019", "nb_vans"]],
}

# Neon serverless HTTP endpoint (port 443: works on networks that block 5432)
HOST = urlparse(DB).hostname
def sql(q, params=None):
    r = requests.post(f"https://{HOST}/sql", headers={"Neon-Connection-String": DB, "Content-Type": "application/json"},
                      data=json.dumps({"query": q, "params": params or []}, default=str), timeout=120)
    if r.status_code != 200: raise RuntimeError(r.text[:500])
    return r.json()
def clean(v):
    if v is None or v is pd.NaT: return None
    if isinstance(v, float) and math.isnan(v): return None
    if isinstance(v, (np.integer,)): return int(v)
    if isinstance(v, (np.floating,)): return float(v)
    if isinstance(v, (np.bool_,)): return bool(v)
    if isinstance(v, (dt.date,)): return v.isoformat()
    return v
for stmt in [x.strip() for x in SCHEMA.split(";") if x.strip()]:
    sql(stmt)
for name, df in TABLES.items():
    cols = list(df.columns); n = len(cols); B = max(1, min(1000, 30000 // n))
    rows = [[clean(v) for v in r] for r in df.itertuples(index=False)]
    for k in range(0, len(rows), B):
        chunk = rows[k:k + B]
        ph = ",".join("(" + ",".join(f"${j*n+c+1}" for c in range(n)) + ")" for j in range(len(chunk)))
        sql(f"insert into {name} ({','.join(cols)}) values {ph}", [v for r in chunk for v in r])
    print(f"{name:16s} {len(df):>7,d} rows")
print("done")
