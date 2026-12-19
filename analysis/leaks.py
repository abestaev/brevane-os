# Diagnostic des fuites financières de Brévane (data room complet). Usage : python analysis/leaks.py data
import pandas as pd, numpy as np, re, math, sys
D = sys.argv[1]
def rc(p, **k): return pd.read_csv(f"{D}/{p}", **k)
def ly(p): return pd.read_csv(f"{D}/{p}", sep=";", encoding="utf-8-sig", dtype=str)
def frnum(v):
    if pd.isna(v) or v == "": return np.nan
    return float(str(v).replace(" ", "").replace(" ", "").replace(" ", "").replace(",", "."))
def frdate(s): return pd.to_datetime(s, dayfirst=True, format="mixed", errors="coerce")
def dur(v):
    if pd.isna(v): return np.nan
    v = str(v).strip()
    m = re.match(r"(\d+)h(\d+)", v)
    return int(m[1]) * 60 + int(m[2]) if m else float(v)
def labor_h(mins):  # per half-hour started, 1h min
    if pd.isna(mins): return 1.0
    return max(1.0, math.ceil(mins / 30) / 2)
eur = lambda x: f"{x:,.0f} €".replace(",", " ")
R = {}

# ---------- reference data
cat = rc("stock/catalogue_pieces.csv").set_index("ref")
parc = rc("parc/parc_equipements.csv"); parc["date_mise_en_service"]=pd.to_datetime(parc.date_mise_en_service,errors="coerce"); parc["dernier_controle_etancheite"]=pd.to_datetime(parc.dernier_controle_etancheite,errors="coerce")
ct = rc("contrats/contrats_maintenance.csv", parse_dates=["date_debut", "date_fin", "dernier_renouvellement"])
pieces = rc("interventions/pieces_utilisees.csv")
pieces["pv"] = pieces.ref_piece.map(cat.prix_vente_ht) * pieces.quantite
pieces["pa"] = pieces.ref_piece.map(cat.prix_achat_ht) * pieces.quantite
pv_by_int = pieces.groupby("intervention_id").pv.sum()

# contract active on date for client
ctx = ct.copy(); ctx["date_fin"] = ctx.date_fin.fillna(pd.Timestamp("2099-01-01"))
ct_by_id = ct.set_index("contrat_id")
def formule_for(contrat_id, client, date):
    if isinstance(contrat_id, str) and contrat_id in ct_by_id.index:
        r = ct_by_id.loc[contrat_id]
        fin = r.date_fin if pd.notna(r.date_fin) else pd.Timestamp("2099")
        if r.date_debut <= date <= fin: return r.formule
        return None
    return None
eq_ct = parc.set_index("equipement_id").contrat_id

# ---------- IDF interventions
i = rc("interventions/interventions_idf.csv", parse_dates=["date_demande", "debut_intervention"])
i["ct"] = i.contrat_id.where(i.contrat_id.notna(), i.equipement_id.map(eq_ct))
i["formule"] = [formule_for(c, cl, d) for c, cl, d in zip(i.ct, i.client_ref, i.date_demande)]
i["site"] = "IDF"; i["travel"], i["rate"], i["fgas"] = 79, 92, 145
i["mins"] = i.duree_sur_site_min
# ---------- Lyon interventions
l = ly("interventions/interventions_lyon.csv")
l = l.rename(columns={"N° bon": "intervention_id", "Code client": "client_ref", "Matériel": "equipement_id", "Etat": "statut", "Résultat": "resultat"})
l["date_demande"] = frdate(l["Date demande"]); l["date_interv"] = frdate(l["Date interv"]); l["saisi"] = frdate(l["Saisi le"])
l["type"] = l.Type.map({"DEP": "depannage", "RETOUR": "revisite", "CTRL FLUIDE": "controle_etancheite", "PREV": "preventive", "INSTAL": "installation", "VISITE": "visite_devis"})
l["statut"] = l.statut.str.lower().str.replace(" ", "_")
l["ct"] = l.equipement_id.map(eq_ct)
# fallback: client's active contract
cl_ct = ct.sort_values("date_debut").groupby("client_ref").contrat_id.last()
l["ct"] = l.ct.where(l.ct.notna(), l.client_ref.map(cl_ct))
l["formule"] = [formule_for(c, cl, d) for c, cl, d in zip(l.ct, l.client_ref, l.date_demande)]
l["site"] = "LYON"; l["travel"], l["rate"], l["fgas"] = 69, 86, 135
l["mins"] = l["Durée"].map(dur)

cols = ["intervention_id", "site", "date_demande", "client_ref", "type", "statut", "resultat", "formule", "travel", "rate", "fgas", "mins"]
A = pd.concat([i[cols], l[cols]], ignore_index=True)
A["parts"] = A.intervention_id.map(pv_by_int).fillna(0)

def expected(r):
    f = r.formule if isinstance(r.formule, str) else None
    if r.statut == "annulee": return 0.0
    if r.statut == "client_absent": return 0.0 if f else r.travel
    if r.type in ("visite_devis", "installation"): return 0.0  # installation billed separately / quote
    if r.type == "preventive": return 0.0  # included in contract
    if r.type == "controle_etancheite": return 0.0 if f else r.fgas
    travel = 0 if (f or r.type == "revisite") else r.travel
    lab = labor_h(r.mins) * r.rate
    if f in ("Confort", "Premium") or (r.type == "revisite" and f): lab = 0
    parts = 0 if f == "Premium" else r.parts
    return travel + lab + parts
A["expected"] = A.apply(expected, axis=1)

# invoices
fi = rc("finance/factures_idf_sage.csv", parse_dates=["date_facture", "date_echeance", "date_reglement"])
fl = ly("finance/factures_lyon_ebp.csv")
fl = pd.DataFrame({"numero": fl["N° pièce"], "date_facture": frdate(fl["Date"]), "client_ref": fl["Code client"],
                   "nature": fl.Nature.str.lower(), "intervention_id": fl["Réf. bon"], "montant_ht": fl["Total HT"].map(frnum),
                   "montant_ttc": fl["Total TTC"].map(frnum), "date_echeance": frdate(fl["Echéance"]), "date_reglement": frdate(fl["Réglée le"]),
                   "site": "LYON"})
fi["site"] = "IDF"
F = pd.concat([fi[fl.columns], fl], ignore_index=True)
inv_by_int = F[F.intervention_id.notna()].groupby("intervention_id").montant_ht.sum()
A["billed"] = A.intervention_id.map(inv_by_int)
A["is_billed"] = A.billed.notna()

# 1. Unbilled billable work
cutoff = pd.Timestamp("2026-10-15")  # leave 6 weeks for the last ones
ub = A[(A.expected > 0) & (~A.is_billed) & (A.date_demande < cutoff)]
R["1_non_facture"] = ub.groupby("site").expected.agg(["count", "sum"])
print("=== 1. Interventions facturables jamais facturées (24 mois)")
print(R["1_non_facture"]); print("taux non facturé par site:", (ub.groupby("site").size() / A[(A.expected > 0) & (A.date_demande < cutoff)].groupby("site").size()).round(3).to_dict())
print("par type:", ub.groupby(["site", "type"]).expected.sum().round().to_dict())
print("par statut:", ub.groupby(["site", "statut"]).expected.sum().round().to_dict())

# 1b. under-billing (billed less than expected)
b = A[A.is_billed & (A.expected > 0)]
under = (b.expected - b.billed).clip(lower=0)
print("sous-facturation (facturé < attendu, écart >5€):", eur(under[under > 5].sum()), "sur", (under > 5).sum(), "interventions")

# 2. Billed in error to contract clients (covered → disputes)
over = A[A.is_billed]
over = over.assign(excess=(over.billed - over.expected))
err = over[(over.excess > 5) & over.formule.notna()]
print("=== 2. Surfacturation clients sous contrat (litiges):", len(err), eur(err.excess.sum()), err.groupby("site").excess.sum().round().to_dict())
err_nc = over[(over.excess > 5) & over.formule.isna()]
print("   surfacturation hors contrat:", len(err_nc), eur(err_nc.excess.sum()))

# Lyon billing delay
lb = l.merge(fl[["intervention_id", "date_facture"]], on="intervention_id", how="left")
lb["delay"] = (lb.date_facture - lb.date_interv).dt.days
ib = i.merge(fi[["intervention_id", "date_facture"]], on="intervention_id", how="left")
ib["delay"] = (ib.date_facture - ib.debut_intervention).dt.days
print("délai facturation médian Lyon", lb.delay.median(), "IDF app", ib[i.rapport == "app"].delay.median(), "IDF papier", ib[i.rapport == "papier"].delay.median())
print("délai saisie Lyon médian (jours)", (l.saisi - l.date_interv).dt.days.median())
# unbilled by IDF rapport
ia = A[A.site == "IDF"].merge(i[["intervention_id", "rapport"]], on="intervention_id")
x = ia[(ia.expected > 0) & (ia.date_demande < cutoff)]
print("IDF taux non facturé papier vs app:", x.groupby("rapport").is_billed.apply(lambda s: round(1 - s.mean(), 3)).to_dict())

# 3. Warranty
CONS = {"FLUID", "FILTR", "JOINT", "SONDE", "THERM", "CONTA", "CONDO"}
W = {"Polarys": 24, "Glacéo": 24, "Vulcane": 24, "Frigonord": 12, "Thermaline": 12, "Inoxa": 12, "Kalda": 12}
ints = pd.concat([i[["intervention_id", "equipement_id", "date_demande"]], l[["intervention_id", "equipement_id", "date_demande"]]])
pw = pieces.merge(ints, on="intervention_id").merge(parc[["equipement_id", "marque", "date_mise_en_service"]], on="equipement_id")
pw["fam"] = pw.ref_piece.str.split("-").str[0]
pw = pw[~pw.fam.isin(CONS) & pw.marque.notna() & pw.date_mise_en_service.notna()]
pw["months"] = (pw.date_demande - pw.date_mise_en_service).dt.days / 30.44
pw = pw[(pw.months >= 0) & (pw.months <= pw.marque.map(W))]
pw["credit"] = pw.pa + 65
g = rc("stock/garanties_constructeur.csv")
claimed = set(g.intervention_id)
pw["claimed"] = pw.intervention_id.isin(claimed)
print("=== 3. Garanties: pièces éligibles", len(pw), "valeur", eur(pw.credit.sum()), "| réclamées", pw.claimed.sum(), "| non réclamées", eur(pw[~pw.claimed].credit.sum()))
print("   avoirs reçus", eur(g.avoir_ht.sum()), "| par marque non réclamé:", pw[~pw.claimed].groupby("marque").credit.sum().round().to_dict())

# 4. Return visits & van kit
rev = A[A.type == "revisite"]
print("=== 4. Revisites:", rev.groupby("site").size().to_dict(), "| part des dépannages nécessitant pièce:", A[A.type == "depannage"].groupby("site").resultat.apply(lambda s: round(s.isin(["piece_a_commander", "piece a commander"]).mean(), 3)).to_dict())
sal = rc("rh/salaries.csv")
print("bandes coût:", sal.cout_annuel_charge_tranche.value_counts().head(8).to_dict())
pr = i[i.type == "revisite"]
print("IDF revisite trajet moyen", pr.trajet_min.mean().round(1), "sur site", pr.duree_sur_site_min.mean().round(1))
# parts that triggered piece_a_commander: from compte_rendu ref
pac = i[i.resultat == "piece_a_commander"].compte_rendu.str.extract(r"réf ([A-Z]+-[A-Z]+-\d+)")[0]
print("pièces manquantes top familles:", pac.str.split("-").str[0].value_counts().head(8).to_dict())
kit = rc("stock/stock_vehicules.csv")
print("refs manquantes dans kit 2019 (top 10):", pac.value_counts().head(10).to_dict(), "dont dans kit:", pac.isin(set(kit.ref)).mean().round(3))

# 5. Contracts
lst = {"Essentiel": (480, 60), "Confort": (890, 110), "Premium": (1450, 190)}
lost = ct[ct.statut == "échu non renouvelé"]
print("=== 5. Contrats échus non renouvelés:", len(lost), eur(lost.prix_annuel_ht.sum()), "/an | par reconduction", lost.reconduction.value_counts().to_dict())
print("   résiliés:", (ct.statut == "résilié").sum(), eur(ct[ct.statut == "résilié"].prix_annuel_ht.sum()))
act = ct[ct.statut == "actif"].copy()
nb_parc = parc[parc.contrat_id.notna()].groupby("contrat_id").size()
act["nb_parc"] = act.contrat_id.map(nb_parc).fillna(0)
act["list_price"] = act.apply(lambda r: lst[r.formule][0] + lst[r.formule][1] * r.nb_equipements, axis=1)
act["list_parc"] = act.apply(lambda r: lst[r.formule][0] + lst[r.formule][1] * max(r.nb_parc, r.nb_equipements), axis=1)
print("   actifs:", len(act), "CA", eur(act.prix_annuel_ht.sum()), "| prix liste", eur(act.list_price.sum()), "| sous liste-10%:", eur((act.list_price * 0.9 - act.prix_annuel_ht).clip(lower=0).sum()))
print("   équipements couverts en parc > équipements facturés:", (act.nb_parc > act.nb_equipements).sum(), "contrats, manque", eur((act.list_parc - act.list_price).sum()))
# contract invoiced each year?
cinv = F[F.nature == "contrat"]
print("   factures contrat:", len(cinv), eur(cinv.montant_ht.sum()), "vs contrats actifs attendus/an", eur(act.prix_annuel_ht.sum()))
# preventive visits delivered vs promised (last 12 months)
yr = A[(A.date_demande >= "2025-12-01")]
prev = pd.concat([i[(i.type == "preventive") & (i.date_demande >= "2025-12-01")][["ct"]], l[(l.type == "preventive") & (l.date_demande >= "2025-12-01")][["ct"]]]).ct.value_counts()
act["prev_done"] = act.contrat_id.map(prev).fillna(0)
act["prev_due"] = act.formule.map({"Essentiel": 1, "Confort": 2, "Premium": 2})
short = act[act.prev_done < act.prev_due]
print("   contrats actifs avec préventives manquantes (12 mois):", len(short), "/", len(act), "CA à risque", eur(short.prix_annuel_ht.sum()))
up = act[(act.reconduction == "expresse") & act.date_fin.between("2026-12-01", "2027-06-30")]
print("   contrats expresse à renouveler d'ici 30/06/27:", len(up), eur(up.prix_annuel_ht.sum()))

# 6. Leak checks (F-gas)
GWP = {"R404A": 3922, "R134a": 1430, "R452A": 2140, "R449A": 1397, "R290": 3, "R744": 1}
parc["charge_kg"] = parc.charge_kg.map(frnum); parc["t"] = parc.charge_kg * parc.fluide.map(GWP) / 1000
sub = parc[parc.t > 5].copy()
sub["freq_m"] = np.where(sub.t > 50, 6, 12)
sub["overdue"] = sub.dernier_controle_etancheite.isna() | (sub.dernier_controle_etancheite < pd.Timestamp("2026-12-01") - pd.to_timedelta(sub.freq_m * 30.44, unit="D"))
nc = sub[sub.contrat_id.isna()]
print("=== 6. F-gaz: équipements soumis", len(sub), "| en retard", sub.overdue.sum(), "| hors contrat en retard", nc.overdue.sum(), "→ vente", eur(nc.overdue.sum() * 140 * (12 / nc.freq_m).mean()))
print("   charge inconnue:", parc.charge_kg.isna().groupby(parc.agence).mean().round(3).to_dict())

# 7. Receivables
F["paid"] = F.date_reglement.notna()
ttc = F.montant_ttc.fillna(F.montant_ht * 1.2)
open_ = F[~F.paid]
over_due = open_[open_.date_echeance < "2026-11-30"]
print("=== 7. Créances ouvertes", eur(ttc[~F.paid].sum()), "| échues", eur(ttc[over_due.index].sum()), "| >90j", eur(ttc[open_[open_.date_echeance < "2026-09-01"].index].sum()))
F["late"] = (F.date_reglement - F.date_echeance).dt.days
print("   retard moyen paiement (j) par site", F.groupby("site").late.mean().round(1).to_dict())
cli = pd.concat([rc("crm/clients_idf_sellsy.csv")[["id_client", "enseigne_groupe"]].rename(columns={"id_client": "client_ref"})])
z = over_due.merge(cli, on="client_ref", how="left")
print("   top enseignes échues:", z.groupby("enseigne_groupe").montant_ttc.sum().sort_values(ascending=False).head(6).round().to_dict())
fi["nb_relances"] = fi.nb_relances.fillna(0)
print("   factures IDF échues jamais relancées:", ((~fi.date_reglement.notna()) & (fi.date_echeance < "2026-11-30") & (fi.nb_relances == 0)).sum())

# 8. Quotes
d = rc("commerce/devis.csv", parse_dates=["date_demande", "date_envoi", "date_reponse"])
d["delai"] = (d.date_envoi - d.date_demande).dt.days
d["bucket"] = pd.cut(d.delai, [-1, 2, 5, 10, 20, 999], labels=["0-2j", "3-5j", "6-10j", "11-20j", ">20j"])
dd = d[d.statut.isin(["accepte", "refuse", "sans_reponse"])]
print("=== 8. Devis: conversion par délai d'envoi", dd.groupby("bucket", observed=True).statut.apply(lambda s: round((s == "accepte").mean(), 3)).to_dict())
print("   délai médian par trimestre", d.groupby(d.date_demande.dt.to_period("Q")).delai.median().to_dict())
print("   montant moyen accepté", eur(d[d.statut == "accepte"].montant_ht.mean()), "| sans réponse", len(d[d.statut == "sans_reponse"]), eur(d[d.statut == "sans_reponse"].montant_ht.sum()))
best = dd[dd.bucket == "0-2j"].statut.eq("accepte").mean()
gain = (dd.assign(acc=dd.statut.eq("accepte")).groupby("bucket", observed=True).apply(lambda g: (best - g.acc.mean()) * g.montant_ht.sum() if g.acc.mean() < best else 0, include_groups=False)).sum()
print("   gain si tous envoyés en ≤2j (24 mois):", eur(gain))
print("   devis à faire (interventions) sans devis:", ((A.resultat.isin(["devis_a_faire", "devis a faire"])) & ~A.intervention_id.isin(d.intervention_liee)).sum(), "/", A.resultat.isin(["devis_a_faire", "devis a faire"]).sum())

# 9. Calls
a = rc("telephonie/appels_aircall.csv", parse_dates=["date_heure"])
miss = a[a.decroche == "non"]
print("=== 9. Appels manqués", len(miss), "taux par file", a.groupby("file").decroche.apply(lambda s: round((s == "non").mean(), 3)).to_dict())
print("   attente moyenne manqués", miss.attente_s.mean().round(), "| manqués par mois été vs hiver", miss.groupby(miss.date_heure.dt.month).size().to_dict())
# missed calls with a client_ref where no intervention within 7 days after
