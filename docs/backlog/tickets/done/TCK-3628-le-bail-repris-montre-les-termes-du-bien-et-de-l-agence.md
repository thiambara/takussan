---
id: TCK-3628
title: "Le panneau « Nouveau bail » d'une candidature montre et envoie les termes du bien et de l'agence"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3620, TCK-3624]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-304--réglages-dagence-que-seul-lécran-applique-à-la-création"
tags: [web, lease, booking, pistes]
---

## Objectif utilisateur

L'agent qui crée le bail depuis une candidature acceptée voit les charges et la pénalité avant de créer, les corrige au besoin, et le contrat les porte.

## Contexte

Réf : **P304.01** du fichier de pistes. Le panneau « Nouveau bail · repris de la candidature » n'envoyait que le loyer, la caution et la fin : dans une agence à 5 % de pénalité, le contrat disait « Aucune » et les charges de l'annonce n'étaient jamais appelées. P304.02 (TCK-3620) les fait reprendre par l'API ; restait à les montrer.

## Décision du porteur

> après P304.02, le panneau « Nouveau bail » montre, avant la création, les charges, le jour de paiement, la pénalité, le délai de grâce, l'indemnité et le préavis repris du bien et de l'agence, et laisse les corriger ; test : panneau envoyé sans rien changer → bail aux termes de l'agence et du bien, pénalité et charges comprises

## Hypothèses (mode sans humain)

- Les bornes et le refus d'un champ vidé sont ceux de « Modifier les termes » : « aucune » s'écrit 0.
- Un terme que ni le bien ni l'agence ne disent (des charges absentes) reste vide, et sa clé ne part pas.

## Delta à produire

- [x] `TermesDuBailRepris`, dans le panneau, prérempli par `GET /api/leases/defaults`.
- [x] Les champs communs avec « Modifier les termes » sortent dans `ChampsDesTermesDeLocation`.
- [x] Textes `fr` et `en`, `wo` en français.

## Critères d'acceptation

- [x] AC1 — Les six termes se lisent avant la création.
- [x] AC2 — Envoyé sans rien changer, le panneau crée un bail aux termes du bien et de l'agence.
- [x] AC3 — Corrigés, ils partent corrigés ; hors des bornes, le champ le dit et rien ne part.
- [x] AC4 — Tant que les réglages ne sont pas lus, la création reste fermée.

## Hors périmètre

- La commission (P304.04) : le panneau ne la demande pas, la décision exigeant qu'il parte sans rien changer. Elle se saisit sur le brouillon, par « Modifier les termes ».
- Un échec de lecture des réglages laisse le bouton fermé sans le dire, comme avant.

## Notes d'implémentation

- Les valeurs de départ sont celles lues au montage : une relecture au retour sur l'onglet ne réécrit pas la saisie.
- Ablations, toutes rouges : les termes retirés du corps, le tri des termes absents.
- Le panneau emprunte des textes de l'espace `lease` : la page des demandes ne le servait pas, et les libellés s'y seraient affichés en clés brutes. `check:i18n-namespaces` l'a vu, aucun test ne le pouvait ; l'espace est déclaré dans `src/i18n/namespaces.json`.
