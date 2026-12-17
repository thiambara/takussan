---
id: TCK-3093
title: "Les gardes ne jugent pas les fichiers ignorés par git ; ESLint ne plante plus sur un `.cjs`"
status: done
phase: P2
family: technique
estimate: S
wave: null
created: 2026-12-16
updated: 2026-12-16
depends_on: []
blocks: []
spec_refs:
  features:
    - docs/design-guidelines.md
  models: []
tags: [technique, garde, ci, eslint, outillage, porteur]
---

## Objectif utilisateur

Le porteur garde ses maquettes statiques en local (`.git/info/exclude`, jamais commitées) sous
`src/app/[locale]/(public)/playground/`. Les gardes qui balaient `takussan-web/src` les jugent comme du code livré
et rougissent en local, alors que la CI, qui ne les a pas, est verte. Un rouge local qui ne dit rien sur le dépôt
apprend à ignorer les rouges.

Relevé du 2026-12-16 sur `dev` : **8 gardes racine** (`check-ai-usages`, `check-champs-uniformes`,
`check-destructive-contrast`, `check-feedback-states`, `check-heritage-encre`, `check-locale-figee`,
`check-public-chrome-tokens`, `check-status-badge-unique`), **2 gardes du front** (`check:i18n`,
`check:classes-emises`) et **6 fichiers de test** (`encre-primary`, `encre-sans-alpha`, `focus-et-contour-des-champs`,
`surface-publique`, `Navbar.lien-evitement`, `sitemap-couverture`) rougissent **uniquement** sur ces fichiers.

Second défaut, de même nature : `npm run lint` plante (« could not find plugin "jsx-a11y" ») sur les `.cjs` de
`.fidelite/` (ignoré par git). La cause est dans `eslint.config.mjs` : le bloc `takussan/a11y-en-erreur` n'a pas de
`files:`, alors que `eslint-config-next` n'enregistre le plugin que pour `**/*.{js,jsx,mjs,ts,tsx,mts,cts}`. Un `.cjs`
**versionné** ferait planter la CI de la même façon.

## Contrat

- **Une règle, un seul lecteur** : un fichier qu'ignore git (`git ls-files --others --ignored --exclude-standard`,
  donc `.gitignore` ET `.git/info/exclude`) ne compte pour aucune garde. Le lecteur est partagé par les gardes
  racine, les gardes du front et les tests ; aucune garde ne nomme un dossier de maquettes.
- Un fichier **non suivi mais non ignoré** (le travail en cours, pas encore ajouté) reste jugé.
- Hors d'un dépôt git, ou si git échoue, rien n'est exclu : l'erreur va du côté strict.

## Critères d'acceptation

- [x] AC1 — En local, avec les maquettes présentes, les 10 gardes et les 6 fichiers de test du relevé sont verts.
- [x] AC2 — Le lecteur est éprouvé sur un dépôt temporaire : un fichier ignoré (par `.gitignore` comme par
  `info/exclude`) et un dossier ignoré sont exclus ; un fichier suivi et un fichier non suivi non ignoré restent.
- [x] AC3 — Ablation : le lecteur neutralisé, les rouges du relevé reviennent.
- [x] AC4 — `npm run lint` ne plante plus en présence d'un `.cjs` ; ablation : le `files:` retiré, il plante de
  nouveau sur un `.cjs` hors `.fidelite/`.
- [x] AC5 — Dans un arbre propre (sans fichier ignoré), les verdicts des gardes sont inchangés.

## Hors périmètre

- Le contenu des maquettes, qui ne se commite pas.

## Notes d'implémentation

- **Le lecteur** : `takussan-web/src/test/ignores-git.mjs`, en `.mjs` sans dépendance, pour que les tests, les gardes
  du front et les gardes racine le partagent (il vit sous `takussan-web/src/`, donc dans la clé d'attestation de Web CI
  et dans les `paths` de Repo CI). `ignoresParGit` rend le prédicat et `motifsIgnoresParGit` les motifs d'ESLint,
  métacaractères échappés (`[locale]` serait une classe de caractères).
- **Deux pièges de `git ls-files --others --ignored --directory`**, couverts par le test :
  - il liste AUSSI un dossier non suivi qui ne fait que CONTENIR un ignoré ; le prendre pour ignoré exclurait du travail
    en cours. Git ne descend jamais dans un dossier vraiment ignoré, donc un dossier listé avec une entrée listée sous lui
    est un contenant et il est écarté. `git check-ignore` dit la même chose, mais en 0,8 s sur ce dépôt ;
  - le dépôt compte environ 5 500 dossiers ignorés : comparer chaque fichier à chacun d'eux a fait dépasser 20 s à
    `portees-sombres`. Le prédicat remonte donc les ancêtres dans un `Set`. Le lecteur prend 148 ms, et le lot des
    84 fichiers de test qui balaient `src/` est plus rapide qu'avant (152 s de tests contre 206).
- **Branché sur** 8 gardes racine, `check-i18n`, `check-classes-emises` (feuilles CSS comprises), `sourcesDe`
  (`analyse-statique.ts`), `routes-publiques.ts`, et les balayeurs propres de `encre-sans-alpha`,
  `focus-et-contour-des-champs`, `surface-publique`, `Navbar.lien-evitement` et `sitemap-couverture`.
- **ESLint** : le bloc `takussan/a11y-en-erreur` relit le `files:` du jeu de Next au lieu de s'appliquer partout, et
  `globalIgnores` reçoit les motifs lus à git. Avant, `npm run lint` plantait localement sur `.fidelite/`. Le plantage
  corrigé, il signalait 45 erreurs, toutes dans les maquettes ignorées. Après : plus aucune.
- **Ablations** (AC3, AC4) : le lecteur neutralisé, le test du lecteur, `sitemap-couverture`, `check-locale-figee`,
  `check:i18n` et ESLint sur une maquette rougissent de nouveau. Le `files:` retiré, ESLint replante sur un `.cjs`
  placé hors de `.fidelite/`.
- **AC5** : en CI, aucun fichier ignoré ne vit sous `src/`, donc les verdicts sont inchangés par construction. La PR
  le vérifie.
