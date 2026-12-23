---
id: TCK-3255
title: "Un bail dont le bien est supprimé ne part pas en signature, et un bien sous bail ouvert ne se supprime pas"
status: done
phase: P1
family: back
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#14-lease-"
  adr:
    - "docs/adr/0139-une-fiche-lit-ses-gestes-sur-l-api-policy-et-etat-compris.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-267--écritures-jugées-sur-un-parent-mis-en-corbeille"
tags: [back, baux, signature, biens, pistes]
---

## Objectif utilisateur

L'agence n'engage aucun locataire sur un bien supprimé, et ne supprime pas par erreur un bien loué.

## Contexte

Réf : **P267.05** du fichier de pistes. L'envoi en signature rendait une erreur 500, et la signature sur papier activait
le bail. La règle n'existait que pour le renouvellement (`lease.renewal_property_deleted`, TCK-2753).

## Décision du porteur

> envoyer ou renvoyer en signature un bail dont le bien est supprimé (ou absent) est refusé par `422 lease_signature.property_deleted`, avant le rendu du contrat et rejugé sous le verrou du bien : le bail garde son statut, rien n'est figé, aucune candidature n'est close, aucun avis ne part ; la fiche du bail n'offre plus ce geste dans ce cas ; message, en `fr` : « Le bien de ce bail a été supprimé : le bail ne peut plus être envoyé en signature. Créez un nouveau bail sur un bien de l'agence. », en `en` : « This lease's property has been deleted: the lease can no longer be sent for signature. Create a new lease on one of the agency's properties. », et le texte français en `wo` ; tests : bien supprimé, bail en brouillon puis en attente de signature → 422 et bail inchangé, geste non offert ; bien en place → 200 ; la signature sur papier d'un bail en brouillon dont le bien est supprimé est refusée de même, par le même code et le même message, et le bail reste en brouillon ; supprimer un bien dont un bail est actif ou en attente de signature est refusé (422 `property.has_open_lease`), ce qui ferme aussi la signature par code d'un contrat déjà envoyé ; message, en `fr` : « Ce bien porte un bail en cours ou en signature : il ne peut pas être supprimé. », en `en` : « This property has an active lease or one awaiting signature: it cannot be deleted. », et le texte français en `wo` ; si une règle existante refuse déjà une partie de ces cas, la compléter et garder son code ; un contrat déjà envoyé dont le bien est supprimé ne se signe plus par code, même refus `lease_signature.property_deleted` ; tests : bail actif, en signature → 422 et bien en place, bail terminé ou brouillon → suppression permise

## Delta à produire

- [x] `GestesDuBail::bienEnPlace()` et `signableSurPapier()`, lus par `LeaseSignatureService` (envoi, sous verrou, code,
  signature, papier) et par `LeaseResource`.
- [x] `GestesDuBien::refusDeSupprimer()` : `property.has_open_lease` sur `Lease::OPEN_STATUSES`.
- [x] `PropertyController::destroy()` : engagements relus sous le verrou du bien.
- [x] `lang/{fr,en,wo}/errors.php` : les deux messages.
- [x] Tests : `LeaseSignatureTest`, `PropertySuppressionEngagementsTest`, `GestesDuBienTest`.

## Critères d'acceptation

- [x] AC1 — Brouillon, bien supprimé : envoi et papier → 422 `lease_signature.property_deleted`, bail inchangé, candidature
  ouverte, aucun avis, gestes non offerts.
- [x] AC2 — Contrat déjà envoyé, bien supprimé : renvoi, code et signature → même refus.
- [x] AC3 — Bien supprimé pendant le rendu du contrat : même refus, rien n'est figé.
- [x] AC4 — Supprimer un bien : bail actif, en préavis ou en signature → 422 et bien en place ; brouillon, échu, résilié ou
  renouvelé → suppression permise.

## Hors périmètre

- La signature sur papier d'un contrat déjà envoyé reste permise : la décision ne ferme que le brouillon.
- La suppression par la modération de la plateforme n'est pas gardée, comme pour TCK-1708.
- Le panneau de signature garde sa phrase « Demandez la signature » quand le geste n'est plus offert.

## Notes d'implémentation

- Le préavis (`terminating`) compte comme « en cours » : le loyer reste dû (P162.03).
- Quand plusieurs refus se cumulent, la réservation prime, puis la visite, puis le bail : les codes de TCK-1708 ne changent
  pas.
- Six ablations dans la signature, six rouges. Le refus de suppression et son verrou étaient rouges avant le correctif.
