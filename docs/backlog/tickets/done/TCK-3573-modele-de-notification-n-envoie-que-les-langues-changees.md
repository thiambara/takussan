---
id: TCK-3573
title: "Corriger le français d'un modèle de notification ne remet plus l'anglais à sa version d'avant"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#23-notifications"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-303--formulaires-recopiés-dune-lecture-quand-cette-lecture-se-relit-avec-succès-pendant-la-saisie"
tags: [front, super-admin, notifications, saisie, pistes]
---

## Objectif utilisateur

L'opérateur qui corrige un texte dans une langue ne défait pas la correction qu'un collègue vient d'enregistrer dans une autre.

## Contexte

Réf : **P303.07** du fichier de pistes. La première frappe copiait les trois langues et l'état du modèle, et l'enregistrement les envoyait tous. Règles écrites : TCK-748, « seules les langues modifiées sont persistées », et TCK-2114, un `is_active` absent garde l'état.

## Delta à produire

- [x] L'enregistrement n'envoie que les langues dont le texte a changé, plus le français de la dernière lecture, que l'API exige toujours.
- [x] `is_active` ne part que s'il a changé.
- [x] Les champs non touchés suivent chaque relecture.

## Critères d'acceptation

- [x] AC1 — Français corrigé, anglais changé par un autre : ni `en`, ni `wo`, ni `is_active` dans le corps.
- [x] AC2 — Anglais corrigé, français changé par un autre : le français relu part avec l'anglais.
- [x] AC3 — Corps corrigé, objet de la même langue changé par un autre : l'objet relu part.
- [x] AC4 — Une saisie effacée suit la relecture.
- [x] AC5 — La bascule seule envoie `is_active` et le français ; écrire dans un modèle mis de côté le rallume, comme avant.

## Hors périmètre

- « Revenir au texte par défaut » renvoie toujours les trois langues de la dernière lecture (AC7 de TCK-3058) : aucune saisie n'y entre.
- Dire que le modèle a changé pendant la saisie (P303.09).

## Notes d'implémentation

- La saisie se garde par champ (objet, corps) et non par langue : l'API remplace l'objet et le corps d'une langue ensemble, donc un corps corrigé aurait remis l'ancien objet.
- Le français non touché est celui de la dernière lecture : s'il change entre cette lecture et l'envoi, il est encore écrasé quand on corrige une autre langue. L'éviter demanderait que l'API ne l'exige plus.
- La doublure de l'API du test remplaçait les trois textes ; elle garde désormais une langue absente, comme `NotificationTemplateService::update`. L'AC7 de TCK-3058 attendait `is_active: true` dans le corps d'un modèle déjà actif : il attend maintenant son absence.
- Sans le correctif : 5 des 6 tests neufs rouges, plus l'AC7 réécrit ; le sixième (rallumer un modèle mis de côté) est un témoin. Sans le retrait d'un champ revenu au texte lu : AC4 rouge.
