---
id: TCK-3024
title: "Mesure d'audience du site public sans cookie : Umami auto-hébergé, Search Console et Bing"
status: done
phase: P1
family: technique
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-12-01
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

- [x] Service Umami dans la configuration de déploiement (`deploy/takussan/…`), sauvegarde de sa base comprise, et
      runbook dans `docs/infra/hebergement.md`.
- [x] Chargement du script sur le layout public seulement, derrière la configuration.
- [x] Mise à jour de la politique de confidentialité (fr, en ; le wolof est en pause).
- [x] Actions de déploiement (ADR-0127) : instance Umami et ses clés ; propriété Bing Webmaster Tools (la Search
      Console est déjà au plan de la phase F, F1 étape 7) ; import de la Search Console dans Bing.
- [x] Tests : aucun script sous `/app` ni sous une page à jeton ; aucun script sans configuration.
- [x] **Version des documents au 2026-11-28** (décision du porteur du 2026-11-29, Q18 (a)) : `VERSION_DOCUMENTS` de
      `takussan-web/src/content/legal/editeur.ts` → « 28 novembre 2026 » / « November 28, 2026 », et son reflet
      `PublishReadiness::TERMS_VERSION` → `'2026-11-28'` (garde `scripts/check-terms-version.mjs`) ; les attentes de
      `src/content/legal/__tests__/textes.test.ts` suivent, et les tests de l'API qui figent `2026-11-16` (à relever par
      `grep -rn "2026-11-16" takussan-api/tests`). Effet accepté par le porteur : les CGU sont reproposées à la
      prochaine connexion par téléphone, et une réclamation du Radar faite sur l'ancienne version est refusée
      (`radar.claim.terms_outdated`) ; seule la préproduction existe.

## Critères d'acceptation

- [x] AC1 — Avec la configuration, `/fr` charge le script d'Umami ; `/app` et `/fr/share/<jeton>` ne le chargent pas.
- [x] AC2 — Aucune réponse du site public ne pose de cookie du fait de la mesure (relevé des en-têtes `Set-Cookie`).
- [x] AC3 — La politique de confidentialité nomme l'outil et dit qu'il ne pose pas de cookie.

## Hors périmètre

- Les Core Web Vitals (TCK-3025).
- Des tableaux de bord de la console à partir d'Umami.

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

2026-11-28 — livré dans `feat/seo-reference-lot-2`.

**Re-mesuré avant d'implémenter, et ce qui différait du ticket :**

- Les pages à jeton (`share`, `pay`, `claim`, `fil/a`) vivent **sous le layout public** : « charger le script sur le
  layout public » les aurait couvertes. Et un seul layout racine porte tous les groupes : `/fr` → `/app` est une
  navigation douce, le script reste dans la page, et le traqueur d'Umami en suivi automatique enveloppe
  `history.pushState` (lu dans le `script.js` servi par 3.4.1). Une garde « pas de balise sur `/app` » aurait été verte
  avec la fuite. **La décision se prend donc à l'envoi** : `data-auto-track="false"`, et `MesureAudience` envoie chaque
  page vue après `cheminMesurable()` (liste d'admission par la langue, puis sections écartées).
- Écartées en plus des pages à jeton : `account`, `bookings`, `favorites`, `notifications`, `search-alerts`, `compare`,
  `playground` — toutes `robots: { index: false }` (« surface publique indexable »).
- `document.referrer` porte l'adresse entière d'une page à jeton après un chargement complet depuis elle : le référent
  envoyé est réduit à l'origine d'un site extérieur ; l'URL au chemin plus les seuls `utm_*`.
- Umami ne purge rien lui-même : un service `purge` du Compose tient la durée (13 mois) que la politique annonce.
  Le sel des sessions est mensuel par défaut : `SALT_ROTATION=day`.

**Mesuré sur une instance jetable Umami 3.4.1** (conteneurs retirés après) : migrations avec un propriétaire sans
superutilisateur ; aucun `Set-Cookie` sur `/script.js`, `/api/send` ni `/api/auth/login` ; IP non enregistrée ;
`compose.umami.yml` démarré tel quel (`umami` *healthy*, `purge` : un événement de 420 jours effacé, celui du jour
gardé). Le vrai `script.js`, exécuté dans jsdom avec les attributs du composant : aucun envoi au chargement ni après
deux `pushState`, `pushState` non enveloppé, `credentials: omit`, aucun cookie ni `localStorage`.

Le titre de la page n’est jamais envoyé (`title: ''`) : après une navigation douce depuis une page à jeton, il peut être encore le sien. Le script est chargé en `crossorigin="anonymous"`.

**Ablations** (restaurées par `cp`, md5 comparé) : garde de chemin de l'effet (6 rouges), `autoTrack` (1),
annulation (2), `share` retiré de la liste (5), référent du même site (2), admission par la langue (12), filtre `utm_*`
(3), « absentes = rien » (2), montage conditionnel du layout (1), `crossOrigin` (1), titre vidé (1), attente de `load` (1), durée de la purge ≠ politique (1), phrase « aucun
cookie » de la politique (1).

**Version des documents (2026-12-01, session)** : `VERSION_DOCUMENTS` → 28 novembre 2026, `PublishReadiness::TERMS_VERSION`
→ `'2026-11-28'` ; `check-terms-version` vert ; `textes.test.ts` (52 tests) et les 210 tests de l'API qui lisent
`TERMS_VERSION` verts. Aucun test de l'API ne figeait la date en dur (les `'2026-11-16'` relevés sont d'autres dates).

**Non fait ici** : relevé navigateur sur une vraie page (`next dev` non lancé,
pour ne pas charger la machine du lot).

**Clôture (2026-12-01, vérifiée AC par AC avant la fusion des PR #1731 et #1732)** — AC1 : `mesure-audience-du-layout.test.tsx`
(montage conditionnel du layout), `MesureAudience.test.tsx` et `lib/mesure-audience/__tests__/chemins.test.ts` (`/app`, `share`
et les pages à jeton écartés à l'envoi ; ablations en notes) — prouvé par tests, pas par un relevé au navigateur, qui se fera
sur la préproduction avec l'instance (action `2026-11-28-instance-umami.md`). AC2 : mesuré sur une instance jetable 3.4.1
(notes : aucun `Set-Cookie`). AC3 : `privacy.ts` § « Mesure d'audience », tenu égal à la purge par
`content/legal/__tests__/mesure-audience.test.ts`. Delta : `deploy/takussan/compose.umami.yml`, runbook dans
`docs/infra/hebergement.md`, actions `2026-11-28-instance-umami.md` et `2026-11-28-bing-webmaster-tools.md` ; version des
documents livrée par la branche du lot 3.
