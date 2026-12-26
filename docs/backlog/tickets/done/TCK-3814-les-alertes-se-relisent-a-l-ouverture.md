---
id: TCK-3814
title: "Une règle d'alerte se relit à l'ouverture et n'envoie que ce qui change"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#59-alertrule-"
    - "docs/models-spec.md#65-thresholdalert-"
  adr:
    - "docs/adr/0153-une-ecriture-sur-une-lecture-perimee.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-330--écritures-dapi-qui-remplacent-une-liste-entière-sans-juger-la-version-lue"
tags: [back, front, alertes, console, pistes]
---

## Objectif utilisateur

Un destinataire ajouté par un collègue continue de recevoir les alertes quand quelqu'un d'autre règle la même alerte.

## Contexte

Réf : **P330.04** du fichier de pistes. Le dialogue d'une règle de la console et le formulaire d'une alerte de seuil partaient d'une copie de la liste et renvoyaient tous leurs champs. Le journal ne disait rien des destinataires.

## Décision du porteur (déléguée)

> le dialogue d'une règle d'alerte de la console et le formulaire d'une alerte de seuil d'agence relisent à l'ouverture, disent par `VersionChangeeAilleurs` que la version a changé pendant la saisie, avec les textes en place, et n'envoient que les champs changés ; le journal d'une règle modifiée dit combien d'adresses et de webhooks ont été ajoutés et retirés, jamais lesquels, et la modification d'une alerte de seuil se journalise de même ; tests : règle relue avec une adresse de plus → elle survit à l'ajout d'un canal ; aucune adresse au journal

## Contrat de données

- `PATCH /api/admin/alert-rules/{id}` et `PATCH /api/threshold-alerts/{id}` : inchangés, l'écran n'envoie que les clés changées.
- `super_admin_alert_rule_updated` porte en plus `emails_added`, `emails_removed`, `webhooks_added`, `webhooks_removed` : des comptes.
- `threshold_alert_updated`, événement neuf (famille `settings`) : `agency_id`, `metric`, `fields`, `recipients_added`, `recipients_removed`.

## Contraintes strictes (métier)

- Aucune adresse, aucune URL de webhook et aucun identifiant de destinataire au journal.
- La saisie en cours ne se perd jamais à la relecture.

## Delta à produire

- [x] `DialogueDeRegle` et `FormulaireDAlerte` prennent `useSaisieRelue` ; `VersionChangeeAilleurs` quand un champ touché a changé ailleurs.
- [x] Relecture à l'ouverture : la liste des règles ; `lireThresholdAlertAction` pour une alerte de seuil.
- [x] Journal des deux modifications, en comptes.

## Critères d'acceptation

- [x] AC1 — Une adresse ajoutée ailleurs se voit à l'ouverture et survit à l'ajout d'un canal et de son webhook.
- [x] AC2 — Un destinataire ajouté ailleurs survit au changement du seuil.
- [x] AC3 — Un champ touché ici et changé ailleurs : la saisie reste, la version est dite, « Repartir de la version enregistrée » la reprend.
- [x] AC4 — Le journal compte les entrées et les sorties sans nommer personne.

## Hors périmètre

- Refuser côté API une écriture partie d'une lecture périmée : ADR-0153 retient ici le dernier enregistrement, prévenu à l'écran.

## Notes d'implémentation

- `recipients` est une seule clé d'API, mais trois champs de saisie (adresses, webhooks affichés, autres URL) : l'adresse d'un collègue survit donc aussi quand on saisit un webhook.
- L'avertissement ne paraît que si un champ **touché** a changé ailleurs ; un champ non touché suit la relecture, sans rien dire.
- « Enregistrer » sans rien changer ferme sans envoyer : un `PATCH` vide aurait écrit une ligne « modifiée » au journal.
- Dans la version affichée, un webhook se dit par son hôte et ses quatre derniers caractères.
- Pour une alerte de seuil, « tous » est rangé sans liste : passer de « tous » à deux personnes compte deux ajouts.
- Trois tests d'avant enregistraient sans rien changer, ou attendaient tous les champs : ils font maintenant une vraie modification.
- Ablation : les trois composants d'avant remis, 6 rouges sur 6.
