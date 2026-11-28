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

**Re-mesure du contrat (2026-11-28)** — exacte pour `jsonld-site.ts` (ni `logo` ni `sameAs`), `jsonld-property.ts`
(une seule image, `Offer` sans `availability` ni vendeur) et le fil (fiche seule). Deux écarts :

- **« variable d'environnement publique du front » n'existe pas sous cette forme** : le front n'a AUCUNE
  `NEXT_PUBLIC_*` (ADR-0069 § 3, `scripts/check-front-env-keys.mjs` les refuse). La clé est `COMPTES_SOCIAUX`, clé
  d'EXÉCUTION lue par le serveur dans `jsonld-site.ts` à l'appel, hors de `ConfigPublique` (rien n'en part au
  navigateur hors du JSON-LD). Conséquence sur la contrainte « fait échouer le build ou est rejetée bruyamment » :
  une clé d'exécution ne peut pas faire échouer le build, et lever dans le layout public rendrait 500 sur tout le
  site. Une adresse non `https://` est donc **écartée et journalisée** (`console.error` nommant la variable et la
  valeur) ; les autres restent émises.
- **Les annuaires, la liste et les profils n'AFFICHENT pas de fil d'Ariane** (seule la fiche en rend un) : la
  contrainte « le JSON-LD ne dit que ce que la page affiche » est en tension avec le delta. Tranché ainsi : libellés
  déjà présents à l'écran (`propertyDetail.breadcrumb.*`, onglets `publicProfileIndex.tabs.*`, nom affiché en
  `<h1>`, ville/quartier des filtres), et tout `item` est une URL canonique d'elle-même (même invariant que
  `maillonsDeFiche`). Un fil VISIBLE sur ces pages reste une décision de design hors de ce ticket.

**Décisions** :

- `logo` = `${origineSite()}/icons/icon-512.png` (celui du manifeste ; hors `matcher` du proxy, donc sans langue) ;
  un test vérifie que le fichier existe.
- `availability` : table explicite, clé OMISE par défaut. `pending` (« En attente » à l'écran) est omis : aucun
  équivalent schema.org sûr. Une fiche servie n'a que `available`, `published` ou `pending`
  (`Property::NON_PUBLIC_STATUSES`).
- `seller` suit `PropertyAgentCard` : l'agence (hors espace `individual`, sans fiche — TCK-1313), sinon
  `primary_contact ?? owner` (`RealEstateAgent` ou `Person`, URL seulement avec un slug), jamais téléphone ni courriel.
- `image` : `photos[].full` dans l'ordre de la galerie (celui de l'API), au plus 10, repli sur `main_photo_url`.
- `ItemList` : `position` = rang dans la liste entière (page 3 → à partir de `2 × per_page + 1`) ; rien sur une
  panne ni une liste vide. Pour les annuaires, émis dans `IndexDeProfils.tsx`, où la liste est chargée : `apiFetch`
  porte un `signal`, Next ne mémoïserait pas un second appel depuis la page.
- `scripts/check-env-production.mjs` : `COMPTES_SOCIAUX` ajoutée à `VIDES_PERMISES` (vide = pas de `sameAs`, sans
  défaut écrasé), sur le patron de `TEMPS_REEL_*`.

**Ablation AC1** : la garde `estUneAdresseHttps` remplacée par `return true` → 9 rouges sur 14 dans
`jsonld-site.test.tsx` (dont l'AC1 « trois URL, la troisième refusée ») ; restaurée par copie, md5 vérifié.

**Ce que la preuve de l'AC1 couvre** : le bloc tel que `DonneesStructurees` l'écrit (`renderToStaticMarkup`), sous
`vi.stubEnv` — pas un `curl` du HTML de `/fr` servi par `next start`.
