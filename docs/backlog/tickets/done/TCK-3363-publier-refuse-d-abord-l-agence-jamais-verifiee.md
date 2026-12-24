---
id: TCK-3363
title: "« Publier » dit d'abord que l'agence doit être vérifiée, avant de demander un numéro ou de mettre en file"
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
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-279---publié---en-ligne---ce-que-disent-les-gestes-dun-bien-que-la-modération-ou-la-vérification-retient"
tags: [back, front, biens, onboarding, moderation, pistes]
---

## Objectif utilisateur

L'agent d'une agence pas encore vérifiée apprend tout de suite pourquoi il ne peut pas publier.

## Contexte

Réf : **P279.08** du fichier de pistes, `validé (délégué)`. Critère accordé : V7 (moment du refus, message). Le refus est écrit dans ADR-0125 § 5.

## Décision du porteur (déléguée)

> refuser plus tôt, avec le code et le texte d'aujourd'hui. (1) `publish` (et le passage à « public », qui l'appelle) juge `Agency::awaitsFirstVerification()` après les droits, avant le quota, les coordonnées et toute écriture : 422 `agency.unverified_publication`, y compris quand l'agence modère ses annonces, donc plus de bien mis en file par ce geste ; un bien déjà en ligne garde l'exemption de l'observateur, dont la garde reste en place ; les biens déjà en file ne sont pas touchés. (2) Dans l'assistant, sur ce seul code, le message devient « Le bien est enregistré en brouillon. {message} » (`en` : « The property is saved as a draft. {message} », texte français en `wo`), sans « Réessayez » ; « Ouvrir le brouillon » reste. Tests : agence jamais vérifiée et numéro non vérifié → `agency.unverified_publication`, pas `property.publish_contact_incomplete` ; même agence en `moderation_required` → 422, bien inchangé ; agence vérifiée, ou ouverte par la console → comme aujourd'hui ; reste : `abilities.publish` et `make_available` faux pour cette agence, avec la phrase qui explique l'absence de « Publier », la feuille de coordonnées que l'assistant ouvre avant d'appeler l'API, et l'avis de vérification qui dirait que les annonces peuvent être publiées

## Reste à faire

- `abilities.publish` et `make_available` faux pour cette agence, avec la phrase qui explique l'absence de « Publier », la feuille de coordonnées que l'assistant ouvre avant d'appeler l'API, et l'avis de vérification qui dirait que les annonces peuvent être publiées.

## Contrat de données

`POST /api/properties/{id}/publish`, `PUT …/visibility` et `PATCH …` à `public` : 422 `agency.unverified_publication`, code et texte existants, rendu plus tôt.

## Delta à produire

- [x] `PropertyController::publish()` juge `Agency::awaitsFirstVerification()` après les droits, avant le quota, les coordonnées et toute écriture.
- [x] Assistant : sur ce seul code, « Le bien est enregistré en brouillon. » suivi du motif, sans « Réessayez ».

## Critères d'acceptation

- [x] AC1 — Agence jamais vérifiée, numéro non vérifié : `agency.unverified_publication`, pas `property.publish_contact_incomplete`.
- [x] AC2 — Même agence en `moderation_required` : 422, bien inchangé.
- [x] AC3 — Agence vérifiée : comme avant.
- [x] AC4 — Bien déjà en ligne : l'exemption de l'observateur reste.
- [x] AC5 — Un autre refus garde « Réessayez ».

## Hors périmètre

- Les biens déjà en file d'une agence jamais vérifiée.
- La création d'un bien directement public (`POST /api/properties`) : l'observateur la refuse, comme avant.

## Notes d'implémentation

- La garde de l'observateur reste : elle couvre toute sauvegarde qui ne passe pas par `publish()`.
- Une agence ouverte par la console (`self_opened_at` nul) n'est pas visée ; `test_une_agence_de_la_console_non_verifiee_publie_comme_avant` le garde.
- Avant correctif : 3 rouges à l'API (les trois gestes), 1 à l'écran. Ablation de l'exemption « déjà en ligne » → 1 rouge, remise.
- Écran non ouvert au navigateur.
