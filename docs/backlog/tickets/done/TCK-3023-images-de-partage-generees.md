---
id: TCK-3023
title: "Images de partage générées pour la fiche et les profils, et le générateur commun"
status: done
phase: P2
family: front
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-11-28
depends_on: []
blocks: [TCK-3028, TCK-3029]
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
tags: [seo, front, open-graph, decision-2026-11-28]
---
## Objectif utilisateur

Qu'un lien Takussan partagé sur WhatsApp, Facebook ou X montre ce qu'il désigne — le bien, l'agence, l'agent — et
non le seul logo ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) Contexte).

## Contrat de données

Existant : une seule image générée (`app/[locale]/(public)/opengraph-image.tsx`, le logo) ; la fiche utilise
`main_photo_url` en `og:image`. Données : fiche (`title`, `price`, `currency`, `rent_period`, quartier, ville, photo),
profils (nom, logo ou photo, note, nombre de biens).

## Direction UX / Artistique

Charte « Ancrage Local Contemporain » (`docs/design-guidelines.md`) : palette Lin, Bricolage/DM Sans. Lisible en
vignette WhatsApp (petite) : le prix et le quartier d'abord. Le générateur est réutilisable par les pages de lieu
(TCK-3028) et les guides (TCK-3029).

## Contraintes strictes (métier)

- 1200 × 630, poids raisonnable (WhatsApp ignore les images trop lourdes) ; les polices viennent du dépôt.
- Le prix s'affiche comme sur la fiche (XOF sans décimale, période de loyer) ; libellés par next-intl dans la langue
  de l'URL.
- Une image qui ne peut pas se générer (API en panne) retombe sur l'image du site, jamais sur une erreur.

## Delta à produire

- [ ] Générateur commun d'images de partage.
- [ ] Image par fiche, par agence, par agent ; `og:locale` sur la fiche.
- [ ] Tests : le contenu (prix, quartier) est celui de la fiche ; repli en panne.

## Critères d'acceptation

- [ ] AC1 — `og:image` de `/fr/properties/<slug>` désigne une image propre à ce bien, en 1200 × 630.
- [ ] AC2 — Le prix affiché dans l'image est celui de la fiche, dans la langue de l'URL.
- [ ] AC3 — API coupée : l'image de partage répond quand même (image du site).

## Hors périmètre

- Les images des lieux et des guides (dans leurs tickets, avec ce générateur).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

**Livré (2026-11-28).**

- Générateur commun `takussan-web/src/lib/partage/image-de-partage.tsx` : `imageDePartage(carte | null)` rend une
  carte 1200 × 630 (surtitre, ligne principale en Bricolage 700, complément, lieu et détail en DM Sans 500, photo de
  fond voilée ou vignette ronde), texte CENTRÉ (WhatsApp recadre la vignette en carré au centre). Réutilisable tel
  quel par TCK-3028 et TCK-3029 : ils n'écrivent qu'une `CarteDePartage`.
- Cartes : `lib/partage/cartes-de-partage.ts` (`carteDeBien`, `carteDAgence`, `carteDAgent`), libellés par
  `getTranslations({ locale, namespace })` dans la langue de l'URL ; espace neuf `meta.shareImage` (fr, en ; wo = fr,
  wolof en pause). Le nom d'un propriétaire reste abrégé (TCK-2523).
- `opengraph-image.tsx` sous `properties/[slug]`, `agencies/[slug]`, `agents/[slug]` ; même lecture que la page
  (`getProperty`/`getAgency`/`getAgent`, même cache). `twitter:image` en hérite (mesuré au rendu), pas de
  `twitter-image.tsx`.
- `generateMetadata` de la fiche et des deux profils : plus d'`images` (photo, logo, avatar bruts), `og:locale`,
  `siteName` et `type` reposés. `LOCALE_OPEN_GRAPH` sort du layout public vers `lib/partage/locale-open-graph.ts`.
- L'image du site (logo) passe dans le générateur (`imageDuSite`) : elle est aussi le repli.

**Re-mesures — ce qui différait du ticket.**

- « Les polices viennent du dépôt » : le dépôt n'avait que des `woff2` VARIABLES (ADR-0074), que Satori ne lit pas.
  Ajout de quatre `woff` statiques Fontsource (`src/app/fonts/`, README complété, ~69 Kio, serveur seulement).
- Ce que le ticket ne disait pas : l'`openGraph` d'une page REMPLACE celui du layout public — la fiche et les
  profils perdaient donc `og:locale` ET `og:site_name`, pas seulement `og:locale` ; les profils mettaient aussi le
  logo ou l'avatar bruts en `og:image`.
- `next/og` refuse toute image d'adresse locale ou privée (protection SSRF, `@vercel/og`) et les photos de l'API
  sont en WebP : la photo est téléchargée par le générateur (3 s, 5 Mio au plus), réencodée par `sharp`, passée en
  `data:` ; en panne, la carte part sans photo.
- « Poids raisonnable » : le PNG de Satori avec photo est lourd ; la carte sort en **JPEG** (`sharp`, q80). Mesuré au
  rendu réel : 47 Kio avec photo, 20 à 24 Kio sans. L'image du site reste en PNG (35 Kio).
- Le glyphe ★ n'existe pas dans les polices : la note s'écrit « Note 4,8/5 (12 avis) ».

**Preuves.** `npx vitest run` des fichiers touchés (lib/partage, `opengraph-image.test.ts` ×3, `page.server.test.tsx`
×3, `apercu-de-partage.test.ts`) verts. Rendu réel sur `next dev` + API locale : `/fr/properties/<slug>` →
`og:image` = `…/opengraph-image-…`, `image/jpeg`, 1200 × 630, `og:locale` `fr_SN` ; `/en/…` → « For rent … / month »,
`en_US` ; agence et agent → JPEG. API arrêtée → l'image d'un bien répond 200, `image/png` (l'image du site).
Ablation du repli (le `catch` et le retour de l'image du site retirés) : 4 tests rouges (deux du générateur, les deux
AC3 de la fiche), restauration par `cp` vérifiée par md5.

**À vérifier au build (non mesuré ici).** Les polices sont lues par `readFile(join(process.cwd(), 'src/app/fonts/…'))`,
la forme de la documentation de Next ; que le traçage de `output: 'standalone'` copie ces fichiers dans l'image n'a
pas été vérifié par un `next build`. S'il ne le fait pas, aucune erreur : chaque carte retombe sur l'image du site
(journal serveur `[image de partage]`) — à relever sur l'image (`smoke-web.sh`) avant de cocher AC1 en préproduction.
