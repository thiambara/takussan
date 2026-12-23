---
id: TCK-3290
title: "Le catalogue IA dit ce que fait un modèle : le test de connexion et les rôles ne prennent que la bonne nature"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#211-socle-ia"
  models:
    - "docs/models-spec.md#116-aimodel-"
  adr:
    - "docs/adr/0085-un-modele-se-regle-dans-la-console-un-fournisseur-dans-le-deploiement.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-274--console-ia-du-super-admin--réglage-évaluation-et-coût-face-à-ce-que-joue-la-passerelle"
tags: [back, front, ia, super-admin, pistes]
---

## Objectif utilisateur

Le super-admin teste une clé avec un modèle de texte, jamais avec un modèle de transcription, et ne peut plus donner à un rôle un modèle qui ne sait pas le jouer.

## Contexte

Réf : **P274.08** du fichier de pistes. Le premier modèle d'OpenAI ajouté pour transcrire recevait « OK ? » du test de connexion, et s'affectait au rôle Rédaction. Rien ne disait ce que fait un modèle.

## Décision du porteur

> le catalogue dit ce que fait un modèle : une colonne `kind` sur `ai_models` (`text`, `transcription`, `embedding`), `text` par défaut, saisie à l'ajout et corrigeable dans la console ; le test de connexion ne joue qu'un modèle de texte, et, s'il n'y en a aucun, répond 422 `ai.no_text_model` sans appeler ; un modèle ne s'affecte et ne se force qu'à un rôle de sa nature (422 `ai.model_kind_mismatch`) ; un réglage déjà en place n'est pas coupé ; message, en `fr` : « Ajoutez un modèle de texte pour tester cette connexion. », en `en` : « Add a text model to test this connection. », et le texte français en `wo` ; `down()` retire la colonne ; tests : transcription seule → aucun appel, texte plus cher à côté → texte choisi, transcription au rôle Rédaction → 422 ; spec : ADR-0085, et `docs/models-spec.md` après livraison, amendée par la session

## Contraintes strictes (métier)

- Un réglage déjà en place n'est pas coupé : la passerelle ne lit pas la nature, seules les écritures la vérifient.
- Un fournisseur de vecteurs garde son test par vecteur.

## Delta à produire

- [x] Migration : `ai_models.kind` (`text` par défaut), avec reprise des lignes déjà employées ; `down()` retire la colonne.
- [x] `AiModelKind`, `AiModelRole::kind()`, `AiModelCatalogue::kindOf()` ; `kind` à l'ajout, à la correction et au catalogue, `model_kinds` aux fournisseurs.
- [x] 422 `ai.no_text_model` sans appel ; 422 `ai.model_kind_mismatch` à la chaîne d'un rôle, au forçage d'un usage et à l'évaluation.
- [x] Console : colonne et champ « Nature » ; les menus de la chaîne et du modèle forcé ne montrent que la nature du rôle.

## Critères d'acceptation

- [x] AC1 — Seul un modèle de transcription au catalogue → aucun appel, 422.
- [x] AC2 — Un modèle de texte plus cher à côté → c'est lui que le test joue.
- [x] AC3 — Un modèle de transcription au rôle Rédaction → 422.
- [x] AC4 — La nature se saisit à l'ajout et se corrige.

## Hors périmètre

- Déduire la nature d'un modèle auprès du fournisseur.

## Notes d'implémentation

- Un modèle de la configuration sans ligne tient sa nature de ce que sert son fournisseur, puis de la chaîne `transcription` de la configuration.
- Le modèle en place d'une autre nature reste lisible dans la chaîne : le masquer laisserait un champ vide.
- Ablation : sans le tri par nature au test ni à l'écriture, les deux tests d'API rougissent ; sans le filtre des menus, les deux tests du front.
