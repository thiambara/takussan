---
id: TCK-3024
title: "Mesure d'audience du site public sans cookie : Umami auto-hébergé, Search Console et Bing"
status: todo
phase: P1
family: technique
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-11-28
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
    - "docs/features.md#210-pages-légales-publiques"
  models: []
tags: [seo, mesure, umami, infra, legal, decision-2026-11-28]
---
## Objectif utilisateur

Que le porteur sache quelles pages publiques attirent qui, depuis quel moteur, sans poser de cookie ni suivre
personne ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 6).

## Contrat de données

Aucun endpoint de l'API. Un service Umami (image officielle) dans la pile Dokploy, avec sa base ; le front charge son
script sur le seul site public.

## Contraintes strictes (métier)

- **Jamais sur `/app`, `/super-admin`, `/auth`, `/onboarding`, `/publish`** ni sur une page à jeton (`share`, `pay`,
  `claim`, `fil/a`) : l'audience ne couvre que la surface publique indexable.
- Aucun cookie, aucun identifiant persistant ; l'adresse du script et l'identifiant du site viennent de la
  configuration ; absents = aucun script (développement, CI).
- **La politique de confidentialité est mise à jour dans la même livraison** (`privacy.ts` : outil, finalité, absence
  de cookie, durée de conservation) ; la version des documents (`VERSION_DOCUMENTS`, garde `check-terms-version`)
  suit si le texte change.
- Le script ne doit pas dégrader le LCP : chargé après l'interaction ou en différé.

## Delta à produire

- [ ] Service Umami dans la configuration de déploiement (`deploy/takussan/…`), sauvegarde de sa base comprise, et
      runbook dans `docs/infra/hebergement.md`.
- [ ] Chargement du script sur le layout public seulement, derrière la configuration.
- [ ] Mise à jour de la politique de confidentialité (fr, en ; le wolof est en pause).
- [ ] Actions de déploiement (ADR-0127) : instance Umami et ses clés ; propriété Bing Webmaster Tools (la Search
      Console est déjà au plan de la phase F, F1 étape 7) ; import de la Search Console dans Bing.
- [ ] Tests : aucun script sous `/app` ni sous une page à jeton ; aucun script sans configuration.

## Critères d'acceptation

- [ ] AC1 — Avec la configuration, `/fr` charge le script d'Umami ; `/app` et `/fr/share/<jeton>` ne le chargent pas.
- [ ] AC2 — Aucune réponse du site public ne pose de cookie du fait de la mesure (relevé des en-têtes `Set-Cookie`).
- [ ] AC3 — La politique de confidentialité nomme l'outil et dit qu'il ne pose pas de cookie.

## Hors périmètre

- Les Core Web Vitals (TCK-3025).
- Des tableaux de bord de la console à partir d'Umami.

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
