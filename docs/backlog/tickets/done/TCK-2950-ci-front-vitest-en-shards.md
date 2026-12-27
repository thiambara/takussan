---
id: TCK-2950
title: "CI du front — Vitest en 4 shards parallèles, le statique à côté, le check requis devient l'agrégateur"
status: done
phase: P2
family: technique
estimate: S
wave: null
created: 2026-11-16
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - docs/features.md#29-administration--configuration
  models: []
tags: [infra, github, ci, front, vitest, adr-0063]
---

## Objectif utilisateur

- **Le porteur, qui livre** : le check requis du front rend son verdict en ~10 min au lieu de ~30.

## Contrat de données

Aucune donnée applicative. [ADR-0063](../../../adr/0063-attestation-de-ci-par-arbre.md) (attestation
par arbre), amendé le 2026-11-16 pour le front ; pendant côté API :
[TCK-637](TCK-637-ci-parallele-couverture-decouplee.md).

Mesure de départ (2026-11-16, runs `web-ci.yml` 43921607586, 43916471402, 43915535384) : le job unique
`quality` dure ~30 min, dont **Vitest 18-26 min** (1 919 fichiers, 17 076 tests ;
`Duration 1575s (import 1520s, environment 1373s, tests 1260s)` sur un runner à 4 cœurs) — le coût est
la mise en place par fichier, pas les tests. ⚠ Le run 43921607586 est rouge (3 tests en échec), mais il
a joué la suite entière : sa durée vaut mesure.

## Contraintes strictes (métier)

- Le check requis de `preview`/`master` **`Front / Web (ESLint + tsc + Vitest + build)` garde son nom au
  caractère près** ; la protection de branche n'est pas modifiée.
- Un job requis dont une dépendance a échoué est *skipped*, et un *skipped* passe un check requis :
  l'agrégateur tourne sous `!cancelled()` et échoue explicitement sur tout autre résultat que
  « tout `success` », ou « tout sauté par une attestation trouvée ».
- L'attestation `ci-vert-web-<clé>` ne se dépose que si **tous** les shards et le job statique sont
  verts, par l'agrégateur seul ; jamais sur le chemin déjà attesté (la validité de 7 jours borne la dérive).
- `scripts/ci-attestation.mjs` n'est pas touché : il est dans la clé de l'API, et le modifier rejouerait
  les ~77 min de `API / couverture`.

## Delta à produire

- [x] `web-ci.yml` : job `tests` en matrice `shard: [1, 2, 3, 4]`,
      `npx vitest run --shard=${{ matrix.shard }}/${{ strategy.job-total }}`, `fail-fast: false`.
- [x] `web-ci.yml` : job `statique` — ESLint, `tsc --noEmit`, les `check:*`, build, poids des routes —
      en même temps que les shards (les deux ne dépendent que d'`attestation`).
- [x] `web-ci.yml` : job `quality` (nom inchangé) = agrégateur, `needs: [attestation, statique, tests]`,
      `if: ${{ !cancelled() }}`, verdict explicite, puis dépôt de l'attestation.
- [x] `scripts/check-ci-attestation.mjs` : forme du front tenue (jobs lourds sautés sur l'attestation et
      sans dépôt, matrice 1..N, agrégateur sous `!cancelled()` qui lit les deux `result` avant le dépôt,
      nom du check requis).
- [x] Amendement d'ADR-0063 daté du 2026-11-16.

## Critères d'acceptation

- [x] AC1 — Durée du check requis `Web (ESLint + tsc + Vitest + build)` (du premier job démarré au
      `completedAt` de l'agrégateur) relevée en CI : avant = les trois runs ci-dessus ; après = trois runs
      qui jouent réellement les shards (non sautés par l'attestation), avec la durée de chaque shard et
      du job statique — un shard nettement plus lourd que les autres se dit.
- [x] AC2 — Ablation en CI : un test rendu rouge dans UN seul shard rend `quality` **rouge** (et non
      sauté), et la liste des artefacts du run ne contient **aucun** `ci-vert-web-*`.
- [x] AC3 — Un arbre déjà attesté (push suivant qui ne change pas la clé `web`) : `statique` et les 4
      shards sont *skipped*, `quality` est **vert** et ne redépose pas d'artefact.

## Hors périmètre

- La protection de branche (`required_status_checks`) : inchangée, par construction.
- Un équilibrage des shards par durée mesurée : le découpage de Vitest (hachage des chemins) suffit tant
  qu'aucun shard ne dépasse nettement les autres.
- L'image du front (job `image`) : inchangée.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Mesures en CI (2026-11-16)

- **AC2, tenu** — branche jetable `ablation/tck-2950-ac2` (commit `a05ee95ae` = HEAD de la PR + un seul
  test `expect(1).toBe(2)`, jamais fusionné, branche supprimée après), `workflow_dispatch` de `web-ci.yml`,
  run 43942095863 : `Vitest (shard 2/4)` **failure**, les trois autres shards et `statique` success,
  `Web (ESLint + tsc + Vitest + build)` **failure** ; **aucun artefact `ci-vert-web-*`** dans le run.
- **AC1, premier relevé** — run 43940159721 (PR #1688, `3df2f414f`) : du premier job au verdict de
  l'agrégateur, **9,8 min** (19:31:10 → 19:40:58), contre ~30 min pour le job unique d'avant (runs
  43915535384, 43916471402, 43921607586 : Vitest seul 18,5 à 26,3 min). Par job : `statique` 9,3 min,
  shards 7,2 / 9,4 / 6,0 / 6,3 min, agrégateur 0,1 min ; 480 + 480 + 480 + 479 = **1 919 fichiers**, tous
  verts ; artefact `ci-vert-web-96337e54…` déposé par l'agrégateur seul. Deux runs restent à relever.
- **AC3, tenu** — push de `15b7119d2` sur la PR (documentation seule, même clé `web`), run 43956487948 :
  `attestation` trouve l'artefact, `statique` et les 4 shards **skipped**, `Web (ESLint + tsc + Vitest +
  build)` **vert en 3 s** (« Arbre déjà attesté vert (ADR-0063) : rien n'est rejoué ») ; aucun nouvel
  artefact `ci-vert-web-*` déposé (le délai de 7 jours n'est pas prolongé par un saut).
- **AC1, deuxième relevé** — run de `5b5e5c98f` : shards 7,0 / 6,7 / 9,6 / 9,4 min, `statique` 7,9 min,
  agrégateur 5 s. Le troisième se relèvera sur la prochaine PR qui touche le front.

## Clôture (2026-12-27)

**AC1, troisième relevé** — run 44307241392 (PR `feat/le-fil`, `186974125`, 2026-11-18), les 4 shards joués :
du premier job au verdict de l'agrégateur, **8,4 min** (12:47:14 → 12:55:37). Par job : `statique` 6,5 min,
shards 7,4 / 6,9 / 8,0 / 6,6 min, agrégateur 6 s. Aucun shard ne se détache. Avec les deux relevés du
2026-11-16 (9,8 min pour le premier), le check requis est passé de ~30 min à environ 10 au plus.

Depuis, le découpage est passé à 6 shards et le statique à trois jobs ; relevé du 2026-12-26 pour mémoire,
run 52027074853 : 6,5 min (23:47:24 → 23:53:55), artefact `ci-vert-web-472468d4…` déposé.

```bash
gh api "repos/thiambara/takussan/actions/runs/44307241392/jobs?per_page=60" \
  -q '.jobs[]|[.name,.conclusion,.started_at,.completed_at]|@tsv'
```
