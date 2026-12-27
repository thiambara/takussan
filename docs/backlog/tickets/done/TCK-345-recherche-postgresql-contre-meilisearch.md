---
id: TCK-345
title: "Recherche PostgreSQL (pg_trgm / FTS) : faut-il retirer Meilisearch ?"
status: done
phase: P3
family: technique
estimate: XL
wave: 44
created: 2026-08-21
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - docs/features.md#12-recherche--découverte-publique
tags: [back, postgresql, recherche, adr]
---

## Tranché le 2026-12-27 : on garde Meilisearch

La mesure demandée a été faite en local, sur les deux moteurs et les mêmes documents. **Aucun démontage.** La décision et
ses limites sont dans l'[amendement du 2026-12-27 d'ADR-0008](../../../adr/0008-meilisearch-sur-tous-les-environnements.md) ;
aucun ADR ne le remplace.

**La dépendance à TCK-344 est levée** : elle existait parce que l'argument hybride supposait `pg_trgm` et `vector`, tous
deux installés depuis. Le chatbot ne changerait pas ce que mesure ce banc, la recherche par mots.

**Banc.** 967 biens semés indexables, le document de `Property::toSearchableArray()` chargé tel quel des deux côtés, avec
les réglages réels de `config/scout.php` et le repli réel (`all`, puis `last` si vide et au moins deux mots). 116 couples
« type + quartier », six écritures. Chaque case : biens justes parmi les 20 premiers / biens justes en tête
(autant de places que de biens justes) / recherches sans réponse.

| Écriture | Meilisearch | `LIKE` par mot | Plein texte français | Plein texte + trigrammes (0,4) |
|---|---|---|---|---|
| exacte | 99,8 / 96,9 / 0 % | 95,7 / 84,3 / 0 % | 98,3 / 90,7 / 0 % | 98,3 / 92,7 / 0 % |
| sans accents | 99,8 / 96,9 / 0 % | 95,7 / 84,3 / 0 % | 98,3 / 90,7 / 0 % | 98,3 / 92,7 / 0 % |
| ordre inversé | 99,8 / 92,3 / 0 % | 96,6 / 93,5 / 0 % | 98,3 / 90,7 / 0 % | 98,3 / 92,7 / 0 % |
| phrase | 99,8 / 93,5 / 0 % | 0,3 / 0,3 / 98,3 % | 0 / 0 / 100 % | 96,6 / 86,1 / 0 % |
| une faute | 99,8 / 96,0 / 0 % | 1,7 / 1,3 / 98,3 % | 1,7 / 1,3 / 98,3 % | 94,4 / 84,0 / 3,4 % |
| en cours de frappe | 99,8 / 95,5 / 0 % | 87,4 / 71,5 / 0 % | 36,2 / 34,5 / 62,9 % | 82,9 / 72,2 / 0 % |

- **PostgreSQL a été avantagé** : quatre seuils essayés et le meilleur retenu (0,5 tombe à 86 % avec une faute, 0,7 à
  37 %), accents retirés par `unaccent`, « cherche » écarté à la main de ses mots, index GIN sur les deux colonnes.
- **Temps à 45 233 biens** (base gonflée, seul le temps y est lisible : les copies n'ont pas d'adresse) : Meilisearch 4 à
  9 ms en médiane, 14 ms au plus au 95ᵉ centile ; plein texte + trigrammes 50 à 159 ms, et de 272 à 930 ms.
- **À la main, douze écritures entendues** : « sikap », « vila ngor », « appartement meublé almadi » ne sont bien servies
  que par Meilisearch ; « wakam » que par les trigrammes ; « mermose » et « gorr » par aucun des deux.
- **Ce qui n'a pas été mesuré** : des saisies réelles, il n'y en a pas avant la mise en service. L'écart sur une seule
  faute est assez grand pour ne pas en dépendre.

## Re-vérification du 2026-11-16 (sur dev @ 9112194ec)

**Verdict : bloqué externe** — décision d'architecture du porteur, et dépendance TCK-344 (chatbot)
non faite. La prémisse factuelle tient : ADR-0008 est toujours accepté, les mêmes 7 modèles sont
`Searchable`, `phpunit.xml:76` force `SCOUT_DRIVER=meilisearch`. Aucun commit ne cite ce ticket.

- **Fermé entre-temps, en faveur de la mesure** : `pg_trgm` est installée (TCK-2392, migration
  `2026_10_30_392200`, présente en préproduction) et `vector` + table `embeddings` aussi
  (TCK-2423, ADR-0076 §11). L'argument hybride existe donc sans le chatbot.
- L'appareil à démonter s'est alourdi (inventaire mis à jour ci-dessous).

**Reste à faire** : banc de mesure (requêtes réelles — le journal anonyme des recherches d'ADR-0088
en fournit —, deux moteurs, pertinence et tolérance aux fautes), puis un ADR qui remplace ou
confirme ADR-0008, puis seulement le démontage ou la fermeture.

**Décision attendue du porteur** : (a) garder `depends_on: [TCK-344]` et attendre le chatbot,
(b) lever la dépendance et lancer la mesure maintenant, (c) fermer le ticket en « on garde
Meilisearch » ? À trancher avec TCK-578.

## Contexte

⚠ **Ce ticket RÉVOQUERAIT [ADR-0008](../../../adr/0008-meilisearch-sur-tous-les-environnements.md).**
Il ne s'implémente pas sans un ADR qui le remplace.

Ce qu'il faudrait démonter, mesuré le 2026-08-21 : **7 modèles indexés** (`Property`, `Document`,
`Message`, `Customer`, `MaintenanceRequest`, `Agency`, `User`), le driver forcé **sans repli** dans
`phpunit.xml`, un conteneur de service en CI, et tout l'appareil d'isolation d'index par processus
(`TestSearchIndex`, `MeilisearchBarrier`, dette D-44) — plus TCK-334 ~~, encore ouverte~~ (done,
relevé 2026-11-16).

S'y ajoutent depuis (relevé 2026-11-16) : l'index de **suggestions**
(`app/Services/Search/Suggestions/SuggestionIndex*`, ADR-0088), le coffre de documents
(`app/Services/Documents/RechercheDuCoffre.php`, `rawSearch`), `RepartitionDesPrix` (multi-search)
et la tuile Santé `search`.

## L'argument POUR, et il n'est devenu bon que récemment

Il n'existait pas au moment de la migration : **c'est TCK-344 qui le crée**. — *Relevé
2026-11-16 : l'argument a pris corps avec TCK-2392 (`pg_trgm` installée, signal de similarité du
Radar) et TCK-2423 (`vector` + table `embeddings`, ADR-0076 §11) ; le chatbot de TCK-344 reste à
faire.* pgvector et `pg_trgm`
dans la même base, c'est de la **recherche hybride** — sémantique et lexicale, jointes à la donnée
métier — sans second système à exploiter, à sauvegarder, à surveiller et à isoler en test.

Tant que le chatbot n'existe pas, cet argument est théorique. C'est pourquoi ce ticket dépend de
TCK-344 et non de la migration. *(Dépendance discutable depuis TCK-2392/TCK-2423 — à revoir par
le porteur, cf. re-vérification.)*

## L'argument CONTRE

Meilisearch apporte la tolérance aux fautes de frappe et un classement par pertinence que TCK-281
a précisément travaillé à restituer de bout en bout. `pg_trgm` fait de la similarité de trigrammes,
la FTS fait du lexical avec stemming : **ni l'un ni l'autre n'est un remplaçant direct**, et le
front sénégalais mêle français, wolof et noms propres — le pire cas pour un stemmer.

## Comment trancher

**Par mesure, sur un jeu réel, avant tout démontage.** Prendre un échantillon de requêtes
réellement soumises, jouer les deux moteurs, comparer pertinence et tolérance aux fautes. Un
ticket de cette taille ne se décide pas sur une préférence d'architecture.

## Références

- [ADR-0008](../../../adr/0008-meilisearch-sur-tous-les-environnements.md) — la décision à révoquer
- [ADR-0020](../../../adr/0020-postgresql-sur-tous-les-environnements.md) — pourquoi ce chantier a été reporté
