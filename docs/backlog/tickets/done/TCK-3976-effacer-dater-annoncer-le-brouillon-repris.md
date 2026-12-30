---
id: TCK-3976
title: "Le brouillon d'annonce ou de bail repris se dit, porte sa date et s'efface"
status: done
phase: P1
family: applicatif
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-2600, TCK-2912, TCK-3966, TCK-3974]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#70-wizarddraft-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-344--brouillons-gardés-longtemps-dont-les-choix-ne-valent-plus"
tags: [front, property, lease, drafts, pistes]
---

## Objectif utilisateur

Qui rouvre « Publier un bien » ou « Nouveau bail » voit qu'il reprend un vieux brouillon, de quand il date, et peut repartir de zéro.

## Contexte

Réf : **P344.08** du fichier de pistes. Un brouillon du compte se rouvrait jusqu'à 90 jours sans pouvoir être effacé, le bail ne disait pas qu'il en reprenait un, et son en-tête n'en donnait que l'heure.

## Décision du porteur (déléguée)

> trois gestes, dans l'assistant connecté et le nouveau bail : « Effacer ce brouillon », après confirmation, rend un formulaire vierge et efface le brouillon du serveur et ses photos gardées localement ; la date s'ajoute à l'heure dès que l'enregistrement n'est plus du jour, à l'heure de Dakar ; le nouveau bail dit qu'il reprend un brouillon, avec la phrase de l'assistant ; la purge à 90 jours ne change pas ; tests : brouillon d'il y a 60 jours → date affichée ; brouillon du jour → heure seule ; effacé → formulaire vierge, et rien ne revient au rechargement ; « Annuler » → rien n'est perdu ; textes en `fr` et `en`, texte français en `wo`

## Hypothèses (mode sans humain)

- L'assistant d'annonce ne disait aucune heure : le moment de l'enregistrement s'y lit sous la phrase de reprise. L'en-tête garde « Brouillon enregistré », faute de place.
- La place du geste : à côté de la phrase de reprise tant qu'elle s'affiche, puis sous l'aperçu (annonce) ou au bas du formulaire (bail). Un seul à la fois.
- « Vierge » pour un bail ouvert depuis un bien, un client ou une réservation : ce que l'adresse préremplit, et rien d'autre.
- Les photos locales ne s'effacent que pour l'annonce venue de `/publish` : ce sont les siennes. Le brouillon sans compte d'une autre annonce n'est pas touché.
- Le bien déjà créé (envoi de photos en échec), le geste disparaît : effacer inviterait à créer un doublon.

## Delta à produire

- [x] `components/wizard/BrouillonRepris.tsx` : la reprise, le moment, le geste et sa confirmation, partagés par les deux écrans.
- [x] `useWizardDraft().clear()` attend l'écriture en vol avant de supprimer.
- [x] Les textes communs passent sous `wizardDrafts.brouillon` ; la table des espaces de noms suit, plafonds inchangés.

## Critères d'acceptation

- [x] AC1 — brouillon d'il y a 60 jours : jour et heure ; brouillon du jour : heure seule.
- [x] AC2 — effacé après confirmation : formulaire vierge, et rien ne revient au rechargement, dans les deux écrans.
- [x] AC3 — « Annuler » ne perd rien ; un refus du serveur se dit et garde la saisie.
- [x] AC4 — le nouveau bail dit qu'il reprend un brouillon ; sans brouillon, ni phrase ni geste.
- [x] AC5 — une annonce venue de `/publish` perd aussi ses photos gardées dans le navigateur.

## Hors périmètre

- La purge à 90 jours, l'API, et `/publish`, qui a déjà son « Effacer ce brouillon ».
- Les photos locales d'un autre compte (P344.05).

## Notes d'implémentation

- Une écriture partie juste avant le `DELETE` et arrivée après lui recréait le brouillon : reproduit par un test (`DELETE` puis `PUT`). Tous les appelants de `clear()` en profitent, la publication réussie comprise.
- La reprise d'une annonce relance l'enregistrement automatique : `updated_at` devenait l'heure qu'il est, et la date disparaissait en une seconde. La ligne garde la date lue à la reprise.
- `check-i18n-namespaces --update` abaisse aussi tous les plafonds : ils ont été rétablis, seuls les trois espaces ajoutés changent.
- Ablations, chacune rouge : attente de l'écriture en vol, date hors du jour, remontage de l'assistant, remontage du bail, photos locales, phrase du bail, geste après la création du bien.
- Non vu au navigateur : l'assistant et le bail enregistrent tout seuls, ce qui aurait écrit dans la base de développement.
