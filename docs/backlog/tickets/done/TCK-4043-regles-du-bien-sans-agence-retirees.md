---
id: TCK-4043
title: "Les règles du bien « sans agence » se retirent, premier domaine : le bien lui-même"
status: done
phase: P2
family: technique
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-4035]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#3-property"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-341--états-posés-par-les-tests-quaucune-route-ne-donne"
tags: [back, biens, autorisation, pistes]
---

## Objectif utilisateur

Les droits sur un bien se jugent toujours dans son agence : aucune règle ne prévoit plus un bien qui n'en a pas.

## Contexte

Réf : **P341.09** du fichier de pistes. ADR-0157, point 5. `TCK-4035` a rendu `properties.agency_id` obligatoire. Les branches qui restaient n'étaient pas inertes : un bien relu sans sa colonne `agency_id` y entrait, et l'auteur qui a quitté l'agence retrouvait ses droits.

## Décision du porteur

ADR-0157, point 5 : les branches qui ne servent qu'un bien sans agence se retirent par lots, un domaine par livraison, avec les tests qui ne jouent qu'elles ; seulement après la livraison de P341.08 ; aucune règle d'un bien d'agence ne change, et un bail, une réservation, un fil ou une fiche client sans agence garde ses règles ; une branche qui sert aussi à autre chose reste

## Contraintes strictes

- Aucune règle d'un bien d'agence ne change.
- Un bail, une réservation, un fil ou une fiche client sans agence garde ses règles : `BailleurDuBien` garde sa branche, que lisent les baux.
- Une branche qui sert aussi à une sélection partielle de colonnes reste (`PropertyResource`).

## Delta à produire

- [x] `PropertyPolicy`, `PropertyModerationPolicy` : modifier, supprimer, publier, resoumettre.
- [x] `Property::agencyIsPublic()`, `scopeOfPublicAgency()`, `PropertyListScope` : visibilité publique et liste.
- [x] `PropertyController::store`, `TitulaireALaSaisie`, `PropertyDuplicationService`, `PropertyOwnerTransfer` : naissance, copie et titulaire.
- [x] `PropertyObserver`, `PropertyModerationChecks`, `PropertyModerationNotifier`, `PropertyRewriteModeration`, `DuplicateListingDetector` : modération, quota et compteur.
- [x] `PrimaryPropertyContact`, `ResponsibleAgentAssigner`, `CollaboratorEligibleForProperty` : contact, agent responsable, collaborateurs.
- [x] Quatre tests dont le nom disait encore « sans agence » disent l'hôte individuel qu'ils jouent.

## Critères d'acceptation

- [x] AC1 — l'auteur parti ne modifie, ne supprime, ne publie ni ne copie le bien, même relu sans sa colonne d'agence.
- [x] AC2 — il n'en est ni le propriétaire, ni le contact, ni le destinataire des avis.
- [x] AC3 — la cible d'une réattribution se juge dans l'agence du bien, jamais dans celle de l'acteur à défaut.
- [x] AC4 — la liste et le filtre public ne cherchent plus de bien sans agence.

## Reste à faire

Un domaine par livraison : les autres domaines, un par livraison : visites, interventions, baux et réservations d'un bien, demandes et fiches client, documents et états des lieux, messagerie, avis, mise en avant.

## Hors périmètre

- Réécrire les ADR voisins (ADR-0157, « Conséquences »).

## Notes d'implémentation

- La base refuse un bien sans agence : le test passe donc par un bien relu sans la colonne `agency_id`, seul moyen restant d'atteindre ces branches.
- Ablation : la version d'avant de `PropertyPolicy`, `PrimaryPropertyContact`, `Property` et `PropertyListScope`, remise une à une, fait rougir 4, 1, 2 et 1 tests.
- Seules ces quatre classes et `ResponsibleAgentAssigner` ont un test propre à la branche retirée ; pour les autres, les tests existants du bien d'agence restent verts.
- `view` et `resubmit` passent encore par `BailleurDuBien::est()`, dont la branche « sans agence » sert aux baux : sur un bien relu sans sa colonne, elle ouvre toujours. Aucun appelant de ce genre n'a été trouvé.
