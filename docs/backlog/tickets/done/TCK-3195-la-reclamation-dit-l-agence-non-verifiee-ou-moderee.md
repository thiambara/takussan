---
id: TCK-3195
title: "Radar : une annonce réclamée n'est plus promise en ligne quand son agence n'est pas vérifiée ou la modère"
status: done
phase: P2
family: full
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
  adr:
    - "docs/adr/0077-le-radar.md"
    - "docs/adr/0125-l-espace-pro-de-l-orientation-est-une-agence-verifiee-ensuite.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-265--publication-pour-lannonceur-et-mandat-du-radar"
tags: [api, web, radar, pistes, adr-0077, adr-0125]
---

## Objectif utilisateur

L'annonceur sait si ses annonces seront en ligne, attendent la validation de son agence, ou ne peuvent pas encore y être publiées.

## Contexte

Réf : **P265.05** du fichier de pistes. Suite de TCK-3193, hors mandat.

Dans une agence qui modère ses biens, la confirmation promettait « en ligne d'ici quelques minutes », puis la page ne montrait
plus rien. Dans une agence jamais vérifiée, l'annonce restait en attente sans que personne puisse agir.

## Décision du porteur

> (1) agence jamais vérifiée, hors mandat : l'envoi du code et la confirmation refusent avant tout SMS, comme P265.04, avec « Votre agence n'est pas encore vérifiée : vos annonces ne peuvent pas y être publiées pour l'instant. » (« Your agency is not verified yet: your listings cannot be published there for now. »), dit au seul titulaire connecté ; aucune reprise automatique à la vérification ; (2) agence modérée : la confirmation est acceptée, la page montre ces biens sous « En attente de validation par votre agence » (« Awaiting approval by your agency ») et ne promet plus « en ligne d'ici quelques minutes » ; l'aperçu de « publier pour lui » le dit sans bloquer ; tests : les deux états, page et récapitulatif

## Contraintes strictes (métier)

- Le refus vient après la connexion exigée, et ne consomme pas le code.
- Rien ne reprend la publication à la vérification de l'agence.
- La modération ne bloque jamais, ni la réclamation ni « publier pour lui ».

## Delta à produire

- [x] API : refus `radar.claim.agency_unverified` hors mandat ; liste `awaiting_approval` et `claim.agency.moderated` de la
  réclamation ; `account.moderated` de l'aperçu et `agency.moderated` de la publication « pour lui ».
- [x] Page de réclamation : état bloqué, section « En attente de validation par votre agence », confirmation sans promesse.
- [x] Console : une ligne dans l'aperçu ; récapitulatif sans lien public ni second message quand l'espace modère.
- [x] Messages fr et en (wolof : le texte français, à relire). Tests des deux côtés.

## Critères d'acceptation

- [x] AC1 — Agence jamais vérifiée : 409 avant le SMS et avant le code ; rien n'est écrit ; le code sert après vérification.
- [x] AC2 — Un visiteur non connecté n'apprend rien de cette attente.
- [x] AC3 — Agence modérée : confirmation acceptée, biens montrés en attente, avant comme après le passage du job.
- [x] AC4 — Un bien retenu par la plateforme n'est pas dit en attente de l'agence.
- [x] AC5 — « Publier pour lui » : l'aperçu et le récapitulatif le disent, la publication passe.

## Hors périmètre

- Reprendre la publication à la vérification de l'agence : écarté par la décision.
- Un accord déjà donné avant ce ticket dans une agence jamais vérifiée : il reste dans la file de l'opérateur.

## Notes d'implémentation

- Hypothèse : le porteur du lien, même non connecté, voit la liste « en attente de validation », comme il voit déjà les autres listes.
- Hypothèse : trois textes ne sont pas dans la décision et en reprennent les mots (confirmation, aperçu, récapitulatif).
- Le second message dit « vos annonces sont en ligne » : dans un espace qui modère, le récapitulatif ne l'offre plus. Il se
  compose depuis « déjà publiées » une fois un bien validé.
- Ablations, 1 rouge au moins chacune : 9 côté API, 7 côté front. Un test attendait le français alors que la requête de test
  part en anglais ; corrigé, et les deux ablations qu'il faussait rejouées.
