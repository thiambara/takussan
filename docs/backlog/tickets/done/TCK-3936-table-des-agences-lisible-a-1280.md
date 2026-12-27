---
id: TCK-3936
title: "La table des agences se lit dès 1280 px, et l'accueil de la console suit la police"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-338--police-agrandie-dans-la-console-la-réservation-lonboarding-et-app-avec-des-données"
tags: [front, console, super-admin, agences, kyc, accueil, accessibilite, responsive, pistes]
---

## Objectif utilisateur

Un opérateur lit la fin de validité d'un KYC et le plan de l'agence sans que l'un couvre l'autre.

## Contexte

Réf : **P338.06** du fichier de pistes. À 1280 et 1366 px, police d'usine, « Vérifié jusqu'au 12 mars 2027 » couvrait la colonne « Plan ». En anglais, l'en-tête « Properties » couvrait « Members ».

## Décision du porteur (déléguée)

à l'accueil, `6.5rem` et `10.25rem` au lieu des pixels ; à la table des agences, une largeur minimale de 58 rem, le défilement restant dans la table, et des largeurs de colonnes réglées pour qu'aucun en-tête n'en couvre un autre à 1280, 1366 et 1600 px ; dans cette table seulement, la pastille d'une agence vérifiée écrit « Jusqu'au 12 mars 2027 », mois court si la place manque, et garde « Vérifié jusqu'au 12 mars 2027 » en infobulle et au lecteur d'écran ; la fiche et les cartes du téléphone gardent la phrase entière ; tests : la date reste lisible dans la ligne, la phrase entière en nom accessible, aucune largeur en `px` dans `admin/super/accueil` ; relevé au navigateur aux trois largeurs, dans la police du site ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes

- À 1280 px, les neuf colonnes tiennent sans défiler (TCK-3083, AC-F6).
- La fiche et les cartes du téléphone gardent la phrase entière.

## Delta à produire

- [x] Pastille courte dans la table, phrase entière en infobulle et au lecteur d'écran.
- [x] Largeur minimale de 58 rem et largeurs de colonnes réglées.
- [x] Les largeurs de l'accueil de la console en `rem`, et leur garde.

## Critères d'acceptation

- [x] AC1 — Dans la ligne, « Jusqu'au 12 mars 2027 » ; la phrase entière est le texte lu et l'infobulle ; la carte du téléphone la garde.
- [x] AC2 — Aucun en-tête ni aucune cellule n'en couvre une autre à 1280, 1366 et 1600 px (police 16) et à 1366 px (police 24), en français et en anglais.
- [x] AC3 — À 1280 px, la table ne défile pas ; à 800 px elle défile dans son conteneur, la page non.
- [x] AC4 — Aucune largeur en `px` dans `admin/super/accueil`.

## Hors périmètre

- Les hauteurs en `px` de l'accueil : la décision ne porte que sur les largeurs.

## Notes d'implémentation

- Relevé au navigateur (Chrome sans fenêtre, vrais composants dans la coque, police du site, banc retiré), écart entre la pastille KYC et « Plan » :

| Fenêtre · police | Avant | Après |
|---|---|---|
| 1280 · 16 | −74 px | 16 px |
| 1366 · 16 | −60 px | 31 px |
| 1600 · 16 | −23 px | 74 px |
| 1366 · 24 | −147 px | 16 px |

- Le mois est toujours abrégé dans la table : « Jusqu'au 30 septembre 2027 » demande 189 px pour une colonne qui en a 149 à 1280 px.
- Les en-têtes chiffrés débordent à gauche (`float-right`) : aligné à droite, un contenu trop large déborde quand même à droite, sur l'en-tête voisin.
- Contrepartie : la colonne « Agence » perd 23 px à 1280 px ; le nom reste entier, la ville est coupée plus tôt.
- Avant le correctif, trois tests étaient rouges : la pastille courte, le mois abrégé et la garde de l'accueil. Largeur minimale retirée : son test rougit.
