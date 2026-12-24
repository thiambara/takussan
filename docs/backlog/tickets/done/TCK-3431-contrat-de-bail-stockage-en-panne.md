---
id: TCK-3431
title: "Une panne du stockage ne se dit plus « contrat de bail introuvable », et se rapporte"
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
    - "docs/features.md#14-location-longue-durée-baux"
  adr:
    - "docs/adr/0042-preuve-de-consentement-a-la-signature-du-bail.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-289--lire-un-fichier-absent-ou-illisible-sur-le-disque-des-médias"
tags: [leases, signature, medias, back, pistes]
---

## Objectif utilisateur

Le signataire d'un bail sait qu'il suffit de réessayer quand le stockage ne répond pas, au lieu d'être renvoyé au support.

## Contexte

Réf : **P289.06** du fichier de pistes. `Lease::frozenContractBytes()` attrapait toute erreur en silence : une panne passagère rendait le 409 d'un contrat perdu, et un contrat vraiment perdu ne se signalait à personne.

**Décision du porteur (déléguée)** : « quand le stockage ne répond pas, le téléchargement et la signature d'un contrat de bail figé sont refusés en 503 `lease_signature.contract_unavailable`, et non plus en 409 ; le 409 `lease_signature.contract_missing` reste pour un contrat absent ou dont l'empreinte est fausse, avec son texte actuel ; dans tous ces cas une exception est rapportée, aucun rendu à la volée ne remplace le contrat, et la signature reste refusée ; message du 503, en `fr` : « Le contrat ne peut pas être lu pour le moment. Réessayez dans quelques minutes. », en `en` : « The contract cannot be read right now. Please try again in a few minutes. », et le texte français en `wo` ; tests : lecture qui lève, fichier présent → 503 rapporté, au téléchargement et à la signature, puis 200 au téléchargement une fois le disque revenu ; présence impossible à vérifier → 503 ; fichier absent ou empreinte fausse → 409 rapporté »

## Contrat de données

- `GET /api/leases/{id}/contract/pdf`, `POST /api/leases/{id}/signature` et `…/signature/otp` : 503 `lease_signature.contract_unavailable` quand le stockage ne répond pas ; 409 `lease_signature.contract_missing` inchangé.

## Contraintes strictes (métier)

- ADR-0042 §1 : fermé à l'échec. Aucun rendu à la volée ne remplace le contrat, et rien ne se signe sans lui.
- Le code de signature reçu n'est pas consommé par une panne.

## Delta à produire

- [x] `Lease::frozenContractBytes()` : panne → 503 ; absence ou empreinte fausse → `null`, que ses deux appelants rendent en 409 ; tout échec rapporté.
- [x] `errors.lease_signature.contract_unavailable` en `fr`, `en`, et le texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Lecture qui lève, fichier présent → 503 rapporté, au téléchargement et à la signature ; disque revenu → 200, et le même code signe.
- [x] AC2 — Présence impossible à vérifier → 503 rapporté.
- [x] AC3 — Fichier absent ou empreinte fausse → 409 rapporté, aux deux gestes.

## Hors périmètre

- L'écran : le panneau de signature affiche déjà le message de l'API ; le bouton de téléchargement dit son échec général.
- Une lecture coupée en route sans erreur du stockage : les octets tronqués n'ont pas l'empreinte, et rendent le 409, désormais rapporté.

## Notes d'implémentation

- L'envoi du code (`signature/otp`) passe par la même garde (`assertAwaiting()`) : il rend donc aussi le 503.
- Ablation : 503 retiré → 1 rouge ; absence traitée comme une panne → 1 rouge ; rapport retiré → 2 rouges.
