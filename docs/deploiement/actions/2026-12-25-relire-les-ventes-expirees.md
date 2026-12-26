---
titre: "Relire une par une les ventes passées « expiré »"
type: verification
tickets: [TCK-3772]
cles: []
creee: 2026-12-25
preview: a-faire
production: a-faire
---

## Quoi faire

Avant TCK-3772, une vente signée qui portait une date de fin passait « expiré » à cette date : son acompte devenait à rendre et
son bien se revendait. La tâche nocturne écarte maintenant les ventes, mais **aucune migration ne réécrit celles qui ont déjà
expiré** (ADR-0151 § 2). En demander la liste, dans la base de l'environnement :

```sql
SELECT v.id, v.reference_number, v.agency_id, v.property_id, p.status AS statut_du_bien, v.end_date, v.deposit_amount, v.deposit_refunded_amount,
       (SELECT count(*) FROM leases a WHERE a.property_id = v.property_id AND a.type = 'sale' AND a.status = 'active' AND a.deleted_at IS NULL) AS autres_ventes_actives
FROM leases v JOIN properties p ON p.id = v.property_id
WHERE v.type = 'sale' AND v.status = 'expired' AND v.deleted_at IS NULL
ORDER BY v.id;
```

Relire chaque ligne avec l'agence : la vente a-t-elle abouti, un acompte a-t-il été rendu à tort, une autre vente du même bien
a-t-elle été signée depuis ? Rien ne se corrige d'office.

## Comment vérifier

- La requête ne rend aucune ligne, ou chacune a sa décision écrite ci-dessous.

## Historique
