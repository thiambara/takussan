---
id: TCK-3020
title: "Données structurées complètes : ItemList, fils d'Ariane, Organization avec sameAs configurable, Offer enrichie"
status: todo
phase: P1
family: front
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-11-28
depends_on: []
blocks: [TCK-3028]
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
tags: [seo, front, json-ld, decision-2026-11-28]
---
## Objectif utilisateur

Que les moteurs de recherche et d'IA comprennent sans ambiguïté qui publie Takussan, ce que contient chaque liste, et
où se situe chaque page ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 4, § 7).

## Contrat de données

Endpoints existants seulement. JSON-LD actuel : `lib/jsonld-site.ts` (`Organization` sans logo ni `sameAs`,
`WebSite` + `SearchAction`), `lib/jsonld-property.ts` (`RealEstateListing`, `Offer` sans `availability` ni vendeur,
une seule image), `lib/jsonld-profil.ts`. Le fil d'Ariane n'existe que sur la fiche.

## Contraintes strictes (métier)

- **Aucun compte social en dur** (dette D-74) : `sameAs` vient d'une variable d'environnement publique du front
  (liste d'URL `https://`), absente ou vide = pas de `sameAs`. Une valeur non `https://` fait échouer le build ou est
  rejetée bruyamment, jamais émise.
- Le JSON-LD ne dit que ce que la page affiche (règle de Google sur les données structurées).
- `availability` dérive de l'état public du bien, jamais d'une constante.

## Delta à produire

- [ ] `Organization` : `logo` (URL absolue d'un fichier servi), `sameAs` depuis la configuration.
- [ ] `ItemList` (positions, URL des fiches de la page) sur `/properties` et sur les annuaires `/agencies`, `/agents`.
- [ ] `BreadcrumbList` sur la liste filtrée, les annuaires et les profils d'agence et d'agent.
- [ ] Fiche : `image` = toutes les photos (au plus 10) ; `Offer.availability` ; vendeur (`seller` → agence ou personne
      publique de la fiche, quand elle est affichée).
- [ ] La clé de configuration dans `.env.example` et le gabarit de production, et l'action de déploiement
      `docs/deploiement/actions/2026-11-28-adresses-des-comptes-sociaux.md` (ADR-0127) qui renvoie à D-74.
- [ ] Tests `jsonld-*` étendus (une par forme ajoutée) ; un test qui prouve qu'une valeur `http://` ou non-URL n'est
      jamais émise.

## Critères d'acceptation

- [ ] AC1 — Sans la variable, le HTML de `/fr` ne contient pas `sameAs` ; avec deux URL, il les contient toutes les
      deux, et une troisième non `https://` est refusée.
- [ ] AC2 — Les gabarits listés ci-dessus émettent un JSON-LD valide (contrôlé par un test qui parse chaque bloc).
- [ ] AC3 — `scripts/check-env-parity.mjs` et `node scripts/check-actions-de-deploiement.mjs` restent verts.

## Hors périmètre

- Les pages de lieu et les guides (TCK-3028, TCK-3029), qui réutiliseront ces constructeurs.
- Le `sameAs` d'une agence vers son profil Google (TCK-3033).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
