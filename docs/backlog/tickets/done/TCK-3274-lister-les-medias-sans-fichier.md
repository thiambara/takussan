---
id: TCK-3274
title: "Une commande nomme les lignes media dont le fichier manque"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#27-médias--fichiers"
  models:
    - "docs/models-spec.md#74-mediafingerprint-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-272--ligne-sans-fichier-fichier-perdu--ce-qui-reste-quand-le-disque-des-médias-échoue"
tags: [medias, stockage, exploitation, back, pistes]
---

## Objectif utilisateur

L'exploitant sait quels médias enregistrés n'ont plus leur fichier, sans ouvrir chaque document.

## Contexte

Réf : **P272.09** du fichier de pistes. Aucune commande ne cherche les lignes `media` sans fichier : `media:cleanup` part du modèle porteur, `RadarOrphanFiles` des dossiers du disque.

Entrée **autonome** (critère A5, un contrôle ajouté en lecture seule) : aucune décision du porteur à recopier.

## Contrat de données

- Aucun changement : la commande lit la table `media` et les disques.

## Contraintes strictes (métier)

- Ni nom de fichier, ni adresse dans la sortie : ce sont des données de la personne.
- Un disque qui ne répond pas ne prouve aucune absence.
- Aucune écriture, aucune planification.

## Delta à produire

- [x] `php artisan media:list-missing-files`.

## Critères d'acceptation

- [x] AC1 — Une ligne saine et une ligne sans fichier → seule la seconde est nommée, par identifiant, modèle, collection et disque.
- [x] AC2 — Disque illisible → ligne comptée à part, jamais absente, et code de sortie 1.
- [x] AC3 — La table `media` est inchangée après le passage.

## Hors périmètre

- Effacer ou réparer les lignes trouvées ; vérifier les conversions ; planifier la commande.

## Notes d'implémentation

- La présence se demande par `PrivateMediaAccess::fichierPresent()` (TCK-3270), qui lève quand le disque ne répond pas.
- L'erreur d'un disque s'affiche une fois par disque, par `SafeExceptionContext` : le message brut du driver porte le chemin du fichier.
- Un appel au disque par ligne : sur R2, la durée suit le nombre de médias.
- Ablation : erreur de lecture prise pour une absence → 1 rouge sur 3.
