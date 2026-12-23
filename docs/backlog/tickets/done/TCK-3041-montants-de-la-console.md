---
id: TCK-3041
title: "Console : une seule règle pour les montants — colonne « montant » de DataTable (chasse fixe, « 1 570 000 F »), « F CFA » dans les seules confirmations de geste"
status: done
phase: P1
family: front
estimate: S
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: []
blocks: [TCK-3042, TCK-3044, TCK-3046, TCK-3047, TCK-3048, TCK-3049]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [front, console, super-admin, argent, montants, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Dans toute table d'argent de la console, l'opérateur lit les montants alignés au chiffre et écrits comme dans `/app` (« 1 570 000 F »), et ne lit « F CFA » en toutes lettres que là où un geste engage de l'argent (« Clôturer et créer 5 reversements · 18 740 000 F CFA ») — chantier H de l'[audit 10](../../../qa/audit-ux-2026-11/10-console-argent.md#synthèse), décision **7a** retenue (§ « Retenu (délégué, 2026-12-03) »).

## Contrat de données

Aucun endpoint. Les montants arrivent de l'API en nombre ou en chaîne décimale (principe 3 : décimal en base) ; ce ticket ne touche qu'à leur **rendu**.

Relevé du 2026-12-03 (à re-mesurer) : trois règles coexistent — « 1 570 000 F CFA » (Paiements, `fmt.montant`), « 100 000 F CFA » à `maximumFractionDigits: 0` (Rapports), « 50000 » brut (Plans) ; `/app` affiche « 1 570 000 F » (`montantCourt` du formateur, TCK-2685). `components/console/DataTable.tsx:193, 276` aligne `align: 'end'` à droite **sans** `tabular-nums` (51 fichiers importent `DataTable`).

## Direction UX / Artistique

- Maquettes de la famille (`?p=console-f10-paiements&a=a`, `…-reversements`, `…-abonnements`, `…-credits`, `…-mise-en-avant`, `…-rapports`) : composants `Montant`, `F`, `FCFA` de `pages/console/f10-pieces.tsx` (« 1 570 000 F », chasse fixe, à droite ; « F CFA » dans les boutons et récapitulatifs de geste) — **référence non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Une colonne déclarée « montant » : `align` à droite, `tabular-nums`, valeur formatée par `montantCourt` dans la devise de la ligne (une devise autre que XOF garde son symbole, TCK-738) ; `—` pour une valeur nulle, jamais « 0 F » inventé.
- Une colonne « nombre » (comptes, crédits, impressions) : à droite, `tabular-nums`, séparateur de milliers de la langue.

## Contraintes strictes (métier)

- **Une règle** : la forme est celle de `montantCourt` ; aucune nouvelle fonction de format n'est écrite dans la console. « F CFA » en toutes lettres n'apparaît que dans un composant de confirmation de geste (dialogue, bouton de geste, aperçu de clôture).
- Les crédits ne sont **pas** des montants (ADR-0061) : jamais suffixés « F ».
- **Pas de régression** : les 51 usages de `DataTable` gardent leur rendu (une colonne `align: 'end'` sans `kind` reste ce qu'elle est : l'ajout est opt-in, `align: 'end'` porte aussi les colonnes d'actions).

## Delta à produire

- [x] `DataTable` : `kind?: 'montant' | 'nombre'` sur une colonne (ou un helper `colonneMontant(...)`) qui pose alignement, `tabular-nums` et format ; le nom exact se décide au code.
- [x] Les colonnes d'argent de `payments.tsx` passent sur `kind: 'montant'` (les autres pages de la famille le font dans leur ticket).
- [x] Test de `DataTable` (harnais `rendre`).

## Critères d'acceptation

- [x] AC1 — Une colonne `kind: 'montant'` rend « 1 570 000 F » pour `1570000` en XOF (`fr`), porte `tabular-nums` et `text-right` sur la cellule et l'en-tête ; une valeur `null` rend « — ».
- [x] AC2 — Une ligne en EUR rend son symbole, pas « F ».
- [x] AC3 — Une colonne `align: 'end'` sans `kind` (colonne d'actions) ne reçoit ni `tabular-nums` ni format (test qui rougit si l'opt-in devient défaut).
- [x] AC4 — `grep` : aucun `toLocaleString`/`Intl.NumberFormat` neuf sous `components/admin/super/`, `components/billing/Admin*`, `components/boost/admin/`, `components/reporting/` dans le diff de ce ticket ni des tickets qu'il bloque (relu en revue). — vérifié le 2026-12-03 : `git diff origin/dev...HEAD -U0` sur les quatre chemins (et sur tout `takussan-web/src`, arbre de travail compris) : 0 ligne ajoutée `toLocaleString`/`Intl.NumberFormat` ; témoin positif `^+.*Intl\.` = 3 lignes, le motif mord.

## Hors périmètre

- Reprendre chaque page d'argent (TCK-3042 à TCK-3049).
- Les montants de `/app`.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- `DataTable` : la colonne devient une union — libre (`cell`, inchangée) ou **chiffrée** (`kind: 'montant' | 'nombre'`, `valeur`, `devise?`). La table pose `text-right tabular-nums whitespace-nowrap` sur `<th>` et `<td>` et formate par `montantCourt` / `nombre` de `useFormatteurs` ; `null`, `undefined`, `''` ou illisible → « — » (un vrai `0` → « 0 F »). La chaîne décimale de l'API est lue comme un nombre.
- Le formateur vit dans un composant interne monté seulement pour une colonne chiffrée : la table ne lit toujours pas la locale, les tests qui la rendent sans provider restent verts.
- `payments.tsx` : la colonne Montant passe sur `kind: 'montant'` (« F » au lieu de « F CFA », « — » au lieu d'un vide) ; les trois comptes du tableau par fournisseur sur `kind: 'nombre'`.
- Preuves : `DataTable.colonnes-chiffrees.tck-3041.test.tsx` (6 cas, AC1-AC3, EUR, chaîne décimale, nombre) ; `components/console/__tests__` + `PaymentsConsole.test.tsx` + `gestes-des-ecritures.test.ts` verts (221 tests) ; ESLint propre ; `tsc` sans erreur liée (les 48 consommateurs compilent ; deux erreurs `GesteDeConsole` dans `agency-detail.tsx` / `AgencyModerationCard.tsx` viennent d'un autre ticket en cours).
- Ablations : opt-in rendu défaut pour `align: 'end'` → AC3 rouge ; garde du `null` retirée → 2 rouges (« 0 F » inventé). Fichier restauré, md5 vérifié.
- AC4 : aucun `toLocaleString`/`Intl.NumberFormat` ajouté par ce diff ; reste à relire en revue des tickets bloqués.
- Écart : la capture de `/super-admin/payments` (port 9501) a été prise avant la fin du chargement (squelettes) ; le rendu est prouvé par les tests, pas par la capture.

