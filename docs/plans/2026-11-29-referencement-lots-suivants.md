# Référencement « la référence » — plan des lots suivants (2026-11-29)

Chantier : [ADR-0141](../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md), tickets TCK-3019 à
TCK-3033 (vague 100). Ce plan prépare l'implémentation ; il ne décide rien que l'ADR ou les tickets ne disent déjà.
**Les tickets font foi** : ce document ne fixe que l'ordre, les périmètres et la façon de livrer.

## Où on en est (relevé du 2026-11-29)

| Branche | Contenu | État |
|---|---|---|
| `feat/seo-reference` → PR #1729 vers `dev` | lot 1 (TCK-3019 première passe, 3020 à 3023) + TCK-3026 | CI : Web vert ; **API rouge sur 2 tests** (étape 0) |
| `feat/seo-reference-lot-2` (locale, non poussée) | TCK-3024, 3025, 3027, 3031, 3033 + ces documents | commitée, tests ciblés verts, suite non jouée |

Décisions du porteur du 2026-11-29 (Q12 à Q18, toutes les recommandations validées) :

| Q | Décision | Écrite dans |
|---|---|---|
| Q12 | Le navigateur déclare la recherche au journal par un jeton signé ; la liste se met en cache partagé | ADR-0088 § 8 (amendé), TCK-3019 « seconde passe » |
| Q13 | Quartier : maquette A, « Le guide d'abord » | TCK-3028 |
| Q14 | Ville : maquette A, « Le guide d'abord, quartiers en tuiles » | TCK-3028 |
| Q15 | Guide : maquette A, « La colonne de lecture », avec les encadrés « À vérifier » en cases de C | TCK-3029 |
| Q16 | Indice : maquette A, « Le tableau », avec « Citer ce chiffre » de D | TCK-3032 |
| Q17 | Un bien publié pour un annonceur du Radar, avec accord, compte dans l'indice (déjà le comportement livré) | ADR-0141 § 3, TCK-3031 |
| Q18 | La version des documents passe au 2026-11-28 (`VERSION_DOCUMENTS`, `TERMS_VERSION`) | ADR-0141 § 6, TCK-3024 |

## Étape 0 — remettre la PR #1729 au vert (session, deux lignes)

Relevé sur le run `46202880949` (`lint-and-test`, 18 065 tests, 2 échecs) :

1. `NoPersonalDataInLogsTest` : `app/Services/Seo/IndexNow.php:129` journalise `$e->getMessage()` ; passer par
   `SafeExceptionContext::of($e)` (TCK-3021).
2. `ValeursEnListeParcoursDesRoutesTest` : `api/public/places/{city}/{neighborhood?}` (TCK-3026) manque à
   `HORS_PARCOURS`. **Déjà corrigé sur la branche du lot 2** (commit de TCK-3027) : reporter la même ligne sur
   `feat/seo-reference`.

Puis pousser la PR #1729, attendre la CI verte, et fusionner sur demande du porteur seulement.

## Étape 1 — publier le lot 2

Après la fusion de #1729 : rebaser `feat/seo-reference-lot-2` sur `dev`, pousser, PR vers `dev`. La CI joue les
suites entières ; personne ne les joue en local. Avant la fusion, passer chaque ticket du lot à `done` après
vérification de ses AC (pas en bloc), puis `node docs/backlog/ranger-tickets.mjs`.

**TCK-3024 n'est pas fini** : la montée de version des documents (Q18) reste à faire — deux constantes et leurs tests
(ticket, dernière case du delta). C'est la première tâche de l'étape 2, dans la même branche ou juste après.

## Étape 2 — ce qui ne dépend de rien (en parallèle)

| Ticket | Périmètre | Migration |
|---|---|---|
| TCK-3024 (reste) | `content/legal/editeur.ts`, `PublishReadiness::TERMS_VERSION`, `textes.test.ts`, tests API qui figent `2026-11-16` | aucune |
| TCK-3019 (seconde passe) | API : réponse de la recherche (`meta.journal`), route de déclaration, `PlatformAnyRouteExempt`, inventaires ; front : `public-search.ts`, déclaration depuis la page 1 | aucune prévue ; sinon `2026_11_29_100000` |
| TCK-3029 | `takussan-web/content/guides/`, routes `/guides`, chargement MDX, garde des guides, sitemap des guides | aucune |

TCK-3019 et TCK-3029 touchent tous deux le sitemap et les inventaires : **Edit localisé seulement**, comme au lot 2.

## Étape 3 — les pages de lieu, puis l'indice (en série)

1. **TCK-3028** — pages `/places`, redirections des anciennes URL (`proxy.ts` ou route), sitemap des lieux, liens
   internes. Il pose l'emplacement du bloc de l'indice, vide.
2. **TCK-3032** — pages de l'indice et de la méthode, bloc de l'indice dans la page de lieu, « Citer ce chiffre »,
   et le branchement de `BrouillonDeTexteDeLieu::prixPublies()` sur les cases publiées. Après TCK-3028 : les deux
   éditent le gabarit de la page de lieu.

## Étape 4 — les douze guides (TCK-3030)

Après TCK-3029. Rédigés par l'IA d'après les textes en vigueur, **relus et signés par le porteur** (`reviewedBy`) :
la PR ne se fusionne pas sans sa relecture. Prévoir un lot de relecture à part, guide par guide.

## Comment livrer (reprend le lot 2, qui a tenu la machine)

- **Agents** : au plus 5 à la fois, Opus effort medium, un agent neuf par ticket ; un relevé de fidélité aux maquettes
  (360 et 1280) par un agent Sonnet après chaque page.
- **Arbre partagé** : les agents éditent, la session commite par manifeste ; règles écrites dans le prompt dès le
  départ : `tsc` une fois en fin de ticket sous verrou, une commande `php artisan test` à la fois, dictionnaires
  i18n par l'outil sérialisé, `test -e` avant tout fichier neuf, horodatages de migration réservés.
- **Maquettes** : locales (`takussan-web/src/app/[locale]/(public)/playground/maquettes-seo/`, hors git), la
  référence de fidélité ; jamais copiées telles quelles.
- **Vérification** : tests ciblés et ablation par l'agent ; suites entières par la CI de la PR.

## Ce qui reste à relever hors du code

- Sur la préproduction, une fois déployée : le 410 d'une vraie fiche sortie depuis plus de 30 jours, et les polices des
  images de partage dans le build de production (sans elles, toute image retombe en silence sur celle du site).
- Avant la production : les adresses des comptes sociaux (D-74), et les actions de déploiement du chantier
  (`node scripts/check-actions-de-deploiement.mjs --report preview`).
