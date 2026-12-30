// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Les trois états de route de `/app`, gardés PAR L'ARBRE et non par des exemples (TCK-382).
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────
 * POURQUOI « SEGMENT PROPRE » ET NON « SEGMENT OU PARENT »
 * ────────────────────────────────────────────────────────────────────────────────────────────
 *
 * L'AC1 du ticket demandait « un `loading.tsx` dans son segment OU un segment parent ». Écrit
 * ainsi, le contrôle était **invérifiable** : `app/loading.tsx` existait alors à la racine, donc
 * ancêtre de TOUT `/app` ; aucune page ne pouvait jamais manquer de repli, et le test serait
 * resté vert quoi qu'on ajoute. Il aurait coché l'AC en ne mesurant rien — exactement la
 * régression que la revue adverse cherche. (TCK-426 a depuis déplacé ce repli dans le groupe
 * `app/(accueil)/` ; la règle étroite ci-dessous reste néanmoins la bonne, pour sa raison
 * propre — la FORME du squelette, pas la portée du fichier.)
 *
 * La règle tenue ici est donc plus étroite, et elle dit ce que la direction UX demandait
 * vraiment (*« le squelette a la forme de ce qui arrive »*) : un repli posé trois niveaux plus
 * haut ne peut pas avoir la forme de la page qu'il remplace.
 *
 *   Toute page qui `await` une donnée serveur a un `loading.tsx` dans SON segment,
 *   ou dans un segment ancêtre STRICTEMENT SOUS `app/`.
 *
 * ⚠ **Cette phrase décrit la RÈGLE DE CE TEST, pas Next.** Une première rédaction disait
 * « `app/loading.tsx` couvre `app/page.tsx` et rien d'autre », ce qui est faux du framework :
 * mesuré le 2026-08-27 sur Next 16.3.1, un repli ANCÊTRE efface le statut d'une page profonde
 * exactement comme un repli de segment (sonde `ancetre/enfant` → 200 au lieu de 404). C'est le
 * test qui refuse de compter un repli racine, parce qu'un squelette posé trois niveaux plus haut
 * n'a pas la forme de la page — pas Next qui l'ignorerait.
 *
 * TCK-426 a supprimé la question : `app/loading.tsx` a été DÉPLACÉ dans le groupe
 * `app/(accueil)/`. Il n'existe plus de repli à la racine de `/app`, donc plus d'ancêtre
 * universel. Une page ajoutée demain sous `app/<neuf>/` sans repli rougit ici.
 *
 * Vérifié par ablation le 2026-08-27 : `mv app/bookings/loading.tsx` → 1 page en échec ;
 * `mv app/overview/loading.tsx` → 7 pages en échec. ⚠ La seconde n'est plus reproductible telle
 * quelle : TCK-426 a supprimé `overview/loading.tsx` et l'a descendu dans les SEPT vues, pour
 * sortir l'aiguilleur `overview/page.tsx` de sa portée. Retirer l'un des sept replis rend
 * aujourd'hui 1 page en échec, pas 7.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────
 * CE QUE CES REPLIS COÛTAIENT, ET CE QUE TCK-426 A RENDU
 * ────────────────────────────────────────────────────────────────────────────────────────────
 *
 * ⚠ **Tout ce paragraphe est au passé, et ce n'est pas un effet de style.** Il a été écrit au
 * PRÉSENT par TCK-382, puis laissé tel quel par le commit de TCK-426 qui abolissait ce qu'il
 * décrivait — six affirmations que les règles de CE fichier, deux cents lignes plus bas,
 * réfutaient. *Un docblock qui décrit l'ancien monde au présent est plus nuisible qu'un docblock
 * absent : on ne s'en méfie pas.*
 *
 * LE MÉCANISME (inchangé, et c'est la seule chose ici qui soit encore au présent). Un
 * `loading.tsx` ouvre une frontière de suspension : Next envoie la coque **et le code de
 * réponse** avant que la page n'ait rien décidé. Mesuré sur Next 16.3.1 par sondes jetables
 * (`next dev`, pages nues, ablation du seul repli) :
 *
 *     notFound()  sans repli → 404   | repli même segment → 200 | repli ANCÊTRE → 200
 *     redirect()  sans repli → 307   | repli même segment → 200 | page SYNCHRONE → 200
 *     permanentRedirect() sans repli → 308                      | avec repli    → 200
 *     LAYOUT redirect() + repli DU MÊME SEGMENT ou plus bas     → **307**, repli conservé
 *     LAYOUT redirect() + repli d'un ANCÊTRE                    → 200
 *     generateMetadata() notFound() SEUL, sans repli → 200      | avec repli → 200
 *     corps notFound() SEUL, sans repli → 404                   | avec repli → 200
 *
 * D'où la règle — **nécessaire, PAS suffisante**, et la première rédaction écrivait « si et
 * seulement si », ce que la ligne `generateMetadata` casse à elle seule (dans cette sonde-là il
 * n'existe AUCUNE frontière sur le chemin : la condition est trivialement remplie, et le statut
 * ne survit pas) :
 *
 *   *Un statut ne survit QUE SI il est décidé strictement au-dessus de toute frontière de
 *   suspension de son chemin — et QUE SI il est décidé dans le rendu de la PAGE ou d'un LAYOUT.*
 *
 * ⚠ **Les deux dernières lignes corrigent une croyance, et elles viennent d'ailleurs.** Mesurées
 * par `g9-etats` puis par `v4`, rejouées ici le 2026-08-28 : `generateMetadata` **ne tient pas le
 * statut, ni avec repli ni sans**. C'est pourtant le remède qu'avait retenu TCK-335 pour la fiche
 * de bien publique, dont le docblock explique encore que « `generateMetadata` est attendu AVANT
 * que la coque ne parte ».
 *
 * ⚠⚠ Le premier rejeu portait une sonde avec les DEUX appels — `generateMetadata` ET corps. Elle
 * prouvait l'effet du repli, et RIEN sur qui produit le 404 en son absence : elle a fait écrire
 * ici une ligne créditant `generateMetadata` d'un 404 qui vient du corps, c'est-à-dire la croyance
 * même que ce paragraphe existe pour tuer. Désagrégé depuis, quatre sondes d'UN SEUL appel chacune,
 * forme contrôlée par `md5` avant mesure, contrôle positif sur les quatre : seul le `notFound()`
 * du CORPS, et seulement sans frontière au-dessus, produit un 404. Celui de `generateMetadata`
 * rend un **soft-404** — l'écran introuvable est rendu, le titre retombe sur celui de la racine,
 * et la réponse reste 200.
 *
 * Conséquence pour ce fichier : le seul remède reste STRUCTUREL, et c'est bien ce que gardent les
 * trois règles du bloc « TCK-426 » ci-dessous. *Aucun second appel à `notFound()`, si haut soit-il
 * dans le rendu, ne rattrape une frontière posée au-dessus de lui — et celui des métadonnées n'en
 * rattrape aucune, même sans frontière.*
 *
 * CE QUE ÇA COÛTAIT, JUSQU'À TCK-426. `app/loading.tsx` était posé à la racine, donc ancêtre de
 * tout `/app` : l'échange était TOTAL, jamais segmentaire. Il couvrait 32 `redirect()` littéraux
 * sur 15 pages — plus neuf refus délégués à `assertCanReach*` que ce relevé ne voyait pas, la
 * population réelle étant donc de 41. La grande majorité étaient des refus d'**autorisation**.
 * Un utilisateur sans le droit recevait 200 + `AppShell` + le squelette de la route interdite,
 * puis rebondissait côté client : aucun contenu ne fuyait, mais l'écran mentait une fraction de
 * seconde, et le refus était indiscernable d'un succès pour tout ce qui n'est pas un navigateur.
 * `crm/page.tsx` perdait de même son 308, celui qui existe pour que les liens en favori résolvent
 * encore.
 *
 * CE QUE TCK-426 A RENDU, mesuré sur l'application réelle (API servie, session authentifiée) :
 * **307 sur les dix-huit surfaces agence** pour un `service_provider`, 200 pour les rôles admis,
 * **308** pour `/app/crm`, **307** pour l'aiguilleur `/app/overview`. Aucun squelette perdu :
 * `data-testid="route-skeleton"` est toujours servi sur les routes vérifiées.
 *
 * COMMENT. Vingt-trois refus ont remonté dans le `layout.tsx` de leur segment ; `app/loading.tsx`,
 * `leases/loading.tsx` et `maintenance/loading.tsx` sont descendus dans un groupe de routes avec
 * la page de liste qu'ils servaient ; `overview/loading.tsx` est descendu dans ses sept vues.
 *
 * ⚠ Les renvois de ligne de la rédaction précédente (`owners:36`, `maintenance/providers:34`,
 * `settings/agency/upgrade:34`) ont été RETIRÉS plutôt que corrigés. Ces trois lignes portent
 * aujourd'hui un commentaire disant que le refus a déménagé — mais un numéro de ligne se périme
 * au premier commentaire ajouté au-dessus, et c'est le motif que `PRO_ROUTES` a déjà payé.
 *
 * CE QUI GARDE TOUT CELA, désormais, et ce n'est plus « rien » : les trois règles du bloc
 * « TCK-426 » de ce fichier — aucune page muette sous une frontière, aucune page qui refuse un
 * UTILISATEUR sous une frontière, aucun layout de refus sous le repli d'un ancêtre — plus
 * `scripts/check-pro-routes.mjs`, qui lit maintenant la page ET ses layouts d'ancêtres.
 *
 * ⚠ **CE PARAGRAPHE DISAIT « ce qui reste dû », ET IL NE RESTE PLUS RIEN — TCK-442.** Il écrivait :
 * *« les 9 `notFound()` des pages de détail rendent toujours 200 ; la règle de ce fichier les exclut
 * par une propriété DÉRIVÉE du code (l'appel vit dans un bloc `catch`) »*. L'exclusion est
 * **supprimée**, avec la fonction `estDansUnCatch` qui la calculait et le test qui la délimitait :
 * la requête est montée avec la décision, dans un `layout.tsx` par segment de détail
 * (`src/lib/detail/ressource-de-detail.ts`), et les six `loading.tsx` de segment parent qui les
 * couvraient sont descendus dans un groupe `(liste)`.
 *
 * *Une exception dérivée se referme le jour où le code change — encore faut-il la retirer ce
 * jour-là. Une exclusion qu'on garde « au cas où » redevient une liste.*
 *
 * ⚠ Il n'existe toujours aucune suite e2e dans ce dépôt (`npm run test` = vitest/jsdom). Les
 * relevés HTTP ci-dessus ont été pris à la main, sur sondes jetables et sur l'application réelle ;
 * les règles de ce fichier gardent la FORME de l'arbre qui les produit, jamais les statuts
 * eux-mêmes.
 *
 * ⚠ Sur le catalogue PUBLIC, le même échange est inacceptable et le dépôt l'a déjà payé :
 * TCK-335 a SUPPRIMÉ `properties/[slug]/loading.tsx` pour rendre un vrai 404 à l'indexation, et
 * `[locale]/(public)/__tests__/pas-de-frontiere-de-suspension.test.ts` le garde. Ne pas
 * recopier le patron de ce fichier-ci vers `(public)`.
 *
 * ⚠ Et c'est cette SUPPRESSION qui le tient, plus le `notFound()` du CORPS de la page — pas celui
 * de sa `generateMetadata`, qui ne produit aucun statut. La distinction n'est pas académique :
 * elle dit que le test qui interdit la frontière est la garde RÉELLE de ce 404, et qu'aucun appel
 * supplémentaire ne le sauverait si on la levait.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────
 * CE QUE CE FICHIER NE PROUVE PAS
 * ────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Il lit des fichiers, il ne rend rien. Il ne peut donc pas voir qu'un squelette est *permanent*
 * (c'est impossible par construction : Next démonte le repli dès que l'enfant résout) ni qu'il
 * ressemble à sa page. La ressemblance est portée par le typage — `RouteSkeleton` n'accepte que
 * cinq variantes — et par la relecture, pas par ce test.
 */
const APP = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Appels `await` qui ne sont PAS un aller-retour réseau : ils ne justifient aucun repli. */
const AWAITS_SANS_RESEAU = /^(params|searchParams|props|getTranslations|getLocale|getFormatter|cookies|headers)$/;

interface Page {
  /** Chemin absolu du `page.tsx`. */
  readonly fichier: string;
  /** Chemin relatif à `app/`, pour les messages d'échec. */
  readonly rel: string;
  /** Répertoire du segment. */
  readonly segment: string;
  readonly source: string;
  /** Corps de l'export par défaut, ou `null` quand il n'a pas pu être localisé. */
  readonly corps: string | null;
}

/**
 * Les trois formes d'export par défaut que ce fichier sait lire.
 *
 * ⚠ Une quatrième forme rendait cette garde AVEUGLE, et non bruyante : la version d'origine
 * faisait `corps = source.slice(search(...))`, or `search` rend `-1` quand il ne trouve rien, et
 * `slice(-1)` rend le dernier caractère — un corps non vide et sans aucun `await`. Une page
 * écrite `const Page = async () => {…}; export default Page;` passait donc pour « n'attend
 * aucune donnée » et n'avait besoin d'aucun repli. Mesuré : deux formes légales passaient au
 * vert sans `loading.tsx`. Le dépôt en a utilisé une variante (l'ancienne page des biens de la
 * console d'agence réexportait `export { default } from …`).
 *
 * Un corps illisible est désormais `null`, et le premier test de ce fichier échoue dessus. *Une
 * garde qui ne sait pas lire un fichier doit le DIRE, jamais le compter comme conforme.*
 */
const FORMES_EXPORT_DEFAUT: readonly RegExp[] = [
  /export default (async )?function/,          // export default async function Page() {}
  /export default (async )?\(/,                // export default async (props) => {}
  /export default [A-Za-z_$][\w$]*\s*;/,       // const Page = …; export default Page;
  /export \{[^}]*\bdefault\b[^}]*\}/,         // export { default } from '…'
];

function pagesDeApp(): Page[] {
  const sortie: Page[] = [];
  const parcours = (dir: string) => {
    for (const entree of readdirSync(dir, { withFileTypes: true })) {
      const chemin = join(dir, entree.name);
      if (entree.isDirectory()) {
        if (entree.name === '__tests__') continue;
        parcours(chemin);
      } else if (entree.name === 'page.tsx') {
        const source = readFileSync(chemin, 'utf8');
        // Une déclaration `export default function` ouvre le corps à sa position ; les trois
        // autres formes désignent un symbole défini plus haut, et le corps utile est alors le
        // fichier entier moins ses imports.
        const declaration = source.search(FORMES_EXPORT_DEFAUT[0]);
        const reconnue = FORMES_EXPORT_DEFAUT.some((forme) => forme.test(source));
        sortie.push({
          fichier: chemin,
          rel: relative(APP, chemin),
          segment: dir,
          source,
          corps: declaration >= 0
            ? source.slice(declaration)
            : reconnue
              ? source.split('\n').filter((l) => !/^import\s/.test(l)).join('\n')
              : null,
        });
      }
    }
  };
  parcours(APP);
  return sortie.sort((a, b) => a.rel.localeCompare(b.rel));
}

/** Le code seul : ni `//`, ni `/* … *\/`. Une garde ne doit jamais lire ses propres motifs. */
function sansCommentaires(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.replace(/\/\/.*$/, ''))
    .join('\n');
}

/** Une page qui ne rend jamais de JSX ne produit aucun document : ni onglet, ni attente. */
function estUneRedirectionSeule(page: Page): boolean {
  if (page.corps === null) return false;
  const redirige = /\b(permanentRedirect|redirect)\(/.test(page.corps);
  const rendDuJsx = /return\s*\(|return\s*</.test(page.corps);
  return redirige && !rendDuJsx;
}

function attendUneDonneeServeur(page: Page): boolean {
  if (page.corps === null) return false; // signalé par le test « toute page est analysable »
  if (/^\s*['"]use client['"]/m.test(page.source.split('\n').slice(0, 3).join('\n'))) return false;
  const appels = [...page.corps.matchAll(/await\s+([A-Za-z0-9_.$]+)\s*\(/g)].map((m) => m[1]);
  return appels.some((nom) => !AWAITS_SANS_RESEAU.test(nom));
}

const PAGES = pagesDeApp();

describe('TCK-382 — inventaire', () => {
  it('trouve les pages de /app (non-vacuité de tout ce fichier)', () => {
    // Si ce relevé tombait à zéro — un glob cassé, un renommage de répertoire — chacune des
    // assertions ci-dessous passerait au vert en ayant mesuré l'ensemble vide.
    expect(PAGES.length).toBeGreaterThanOrEqual(40);
  });

  it('toute page est analysable — sinon la garde se tait au lieu de rougir', () => {
    const illisibles = PAGES.filter((p) => p.corps === null).map((p) => p.rel);
    expect(
      illisibles,
      `export par défaut non localisé : ${illisibles.join(', ')} — ajouter la forme à ` +
        'FORMES_EXPORT_DEFAUT, sans quoi ces pages échappent à TOUTES les règles de ce fichier',
    ).toEqual([]);
  });

  it('dix pages seulement ne rendent aucun document, et ce sont des redirections nues', () => {
    // Ratchet : l'exemption des règles « titre » ci-dessous est DÉRIVÉE (aucun JSX rendu), pas
    // écrite. Ce test fige sa taille pour qu'une page muette de plus soit un acte conscient.
    const muettes = PAGES.filter(estUneRedirectionSeule).map((p) => p.rel);
    // TCK-2644 : `leases/onboarding-pending` est devenu un onglet de la liste des baux ; la route
    // reste pour les liens déjà envoyés (notifications, courriels).
    // TCK-2625 : « Ma situation » (`overview/tenant`) est absorbée par l'accueil `/app` ; l'adresse
    // reste pour les signets.
    // TCK-2628 (ADR-0096 § 4) : les sept anciennes vues de `/app/overview` sont des onglets de « Rapports » ;
    // leurs adresses restent pour les signets, les e-mails et les notifications.
    expect(muettes.sort()).toEqual([
      'crm/page.tsx',
      'leases/onboarding-pending/page.tsx',
      'overview/agency/page.tsx',
      'overview/agent/page.tsx',
      'overview/alerts/page.tsx',
      'overview/exports/page.tsx',
      'overview/kpis/page.tsx',
      'overview/owner/page.tsx',
      'overview/page.tsx',
      'overview/tenant/page.tsx',
    ]);
  });
});

/**
 * TCK-426 — LE STATUT HTTP, et la seule règle du sujet qui n'admette AUCUNE exception.
 *
 * Le mécanisme, mesuré le 2026-08-27 sur Next 16.3.1 par sondes jetables sous `next dev`
 * (port 3999, huit formes, `curl -w '%{http_code}'`) :
 *
 *   | ce qui décide          | repli en scope        | statut |
 *   |------------------------|-----------------------|--------|
 *   | page `notFound()`      | aucun                 | 404    |
 *   | page `notFound()`      | même segment          | 200    |
 *   | page `notFound()`      | segment ANCÊTRE       | 200    |
 *   | page `redirect()`      | aucun                 | 307    |
 *   | page `redirect()`      | même segment          | 200    |
 *   | page `redirect()` SYNCHRONE (non `async`) | même segment | 200 |
 *   | page `permanentRedirect()` | aucun / avec repli | 308 / 200 |
 *   | **layout** `redirect()` | repli DU MÊME SEGMENT | **307**, et le repli couvre la page |
 *   | **layout** `redirect()` | repli ANCÊTRE         | 200    |
 *
 * D'où la règle : *un statut survit si et seulement si il est décidé STRICTEMENT AU-DESSUS de
 * toute frontière de suspension de son chemin.* Un `layout.tsx` est au-dessus du `loading.tsx`
 * de SON segment, et en dessous de celui de tous ses ancêtres.
 *
 * Ce test ne garde qu'un cas, mais il le garde sans exception : **une page qui ne rend aucun
 * document ne doit vivre sous aucune frontière.** L'échange « statut contre squelette » est
 * défendable quand il y a un squelette à montrer ; ici il n'y en a pas — la page ne rend rien,
 * jamais. Elle payait son statut pour rien.
 *
 * Ce que ce test NE garde PAS, et qui reste dû : les 24 `redirect()` et 9 `notFound()` des pages
 * qui, elles, rendent un document. Le remède est mesuré (ligne « layout » du tableau) mais il
 * demande de remonter la décision dans un `layout.tsx` par segment. Chiffré et priorisé dans
 * TCK-426 — *ce fichier dit ce qu'il garde, pas ce qu'on aimerait qu'il garde.*
 */
/**
 * CE QUI COMPTE COMME UN REFUS FONDÉ SUR L'UTILISATEUR — une seule définition, deux règles.
 *
 * Les deux formes directes (`redirect`, `permanentRedirect`) plus les TROIS terminateurs
 * partagés du dépôt, parce qu'un refus délégué refuse tout autant qu'un refus écrit sur place :
 *
 *  · `assertCanReachAgentArea` / `assertCanReachAgencyStaffArea` (`src/lib/auth/guards.ts`) —
 *    neuf appels que le relevé de TCK-426 ne voyait pas, faute de compter autre chose que des
 *    `redirect()` littéraux. *Un inventaire qui compte une écriture ne compte pas une
 *    population.*
 *  · `ensureStandardAgencyOrRedirect` (`src/lib/access/server-guards.ts`) — ajouté ici par
 *    ANTICIPATION, et il faut le dire : mesuré le 2026-08-27, `grep -rn` sous
 *    `app/(dashboard)/app` ne rend AUCUN appel, il ne gardait alors que les cinq routes de la
 *    console d'agence. Il refuse pourtant par `redirect('/app')` exactement comme les deux autres, et
 *    la première page de `/app` qui l'appellerait échapperait à ces règles en silence. *Une
 *    liste fermée de terminateurs se complète quand on la lit, pas quand elle rate quelque
 *    chose.*
 *
 * ⚠ La liste reste FERMÉE, et c'est le point : une forme neuve de refus devra s'ajouter ici
 * explicitement. Une expression ouverte (« tout ce qui ressemble à un refus ») rendrait la règle
 * ininterprétable le jour où elle rougit.
 *
 * ⚠⚠ **`notFound` y est entré avec TCK-442, et c'est ce qui rend la règle sans exception.** Il
 * refuse pour une autre raison que les cinq autres — l'absence de la RESSOURCE, pas le droit de
 * l'utilisateur — mais il perd son statut exactement de la même façon : sous un repli, un
 * `notFound()` de page rend **200**, avec l'écran introuvable affiché quand même. La distinction
 * qui justifiait de l'exclure portait sur le COÛT du remède, jamais sur la justesse de la règle ;
 * le remède est payé, la distinction n'a plus lieu d'être.
 *
 * ⚠ `exigerRessource` est le terminateur qui porte ce `notFound()` dans les huit layouts de
 * détail — même motif que les trois terminateurs ci-dessus : *un refus délégué refuse tout autant
 * qu'un refus écrit sur place.*
 *
 * ⚠ `garderPageAdmin` y est entré avec TCK-649 : les pages d'administration de l'agence ont
 * rejoint `/app` (`/app/agency/*`, ADR-0064) et refusent par `redirect()` vers la première page
 * accessible. Elles appellent leur garde DANS la page, et c'est voulu (`scripts/check-pro-routes.mjs`
 * l'exige) — ce qui n'est juste que tant qu'aucun repli ne se pose au-dessus d'elles. La règle
 * ci-dessous le refuse donc comme pour tout autre terminateur.
 */
/*
 * ⚠ `aiguillerVersLArgent` y est entré avec TCK-2677 : `/app/payments` mène l'admin d'agence à
 * « Argent » selon `?tab=` — une décision de page (un layout ne lit pas `searchParams`), par
 * `redirect()`, exactement comme `garderPageAdmin`.
 */
/**
 * TCK-2831 — **la seule exception, et elle est étroite : le titre qui REFLÈTE le refus du layout.**
 *
 * Le `generateMetadata` d'une page de détail rappelle `exigerRessource('<s>', …)` pour que l'onglet
 * d'une fiche absente reste « Page introuvable » après l'hydratation (mesuré : sans lui, Next réécrit
 * l'onglet avec le titre de la page demandée). Ce n'est pas un refus de page : le statut est déjà
 * décidé par le `layout.tsx` du MÊME segment, au-dessus du repli, et `cache()` y rend la même
 * promesse (404 inchangé, aucune requête de plus, relevés de TCK-2831).
 *
 * N'est retiré du balayage que cet appel-là : dans le corps de `generateMetadata`, avec le segment du
 * dossier, ET seulement si le layout du dossier fait le même appel. Le même appel dans le rendu de la
 * page, ou sans le layout qui décide, reste un fautif.
 *
 * TCK-2837 — **même exception pour le refus de RÔLE** : `assertCanReach<X>(` dans le corps de
 * `generateMetadata`, retiré du balayage SEULEMENT si le layout du dossier appelle la même garde
 * (`owners/[id]` : `assertCanReachOwnerAccount`, 404). Appel par appel : une autre garde dans le
 * titre, ou la même dans le rendu de la page, reste un fautif.
 */
function sansMiroirDuLayout(dossier: string, source: string): string {
  const layout = join(dossier, 'layout.tsx');
  if (!existsSync(layout)) return source;
  const sourceDuLayout = readFileSync(layout, 'utf8');
  const debut = source.search(/export\s+(async\s+)?(function\s+generateMetadata|const\s+generateMetadata\s*=)/);
  if (debut < 0) return source;
  const fin = source.slice(debut).search(/\n\}[;\n]/);
  if (fin < 0) return source;
  let bloc = source.slice(debut, debut + fin);
  const ressource = `exigerRessource('${basename(dirname(dossier))}'`;
  const miroirs = [ressource, ...new Set(bloc.match(/\bassertCanReach\w*\(/g) ?? [])].filter((appel) =>
    sourceDuLayout.includes(appel),
  );
  for (const appel of miroirs) bloc = bloc.split(appel).join('MIROIR_DU_LAYOUT');
  return source.slice(0, debut) + bloc + source.slice(debut + fin);
}

const REFUS = /\b(permanentRedirect|redirect|notFound)\s*\(|\b(assertCanReach\w*|ensureStandardAgencyOrRedirect|exigerRessource|garderPageAdmin|aiguillerVersLArgent)\s*\(/;

/**
 * TCK-649 — une page qui se garde elle-même par `garderPageAdmin` (la table des pages,
 * `src/lib/access/pages-admin.ts`) refuse depuis son propre rendu : un repli au-dessus d'elle
 * changerait son 307 en 200 (AC3 de TCK-649). Elle n'a donc PAS de repli, et la règle « chaque
 * page qui attend une donnée a son repli » l'exempte — par une propriété DÉRIVÉE du code, comme
 * `estUneRedirectionSeule`, jamais par une liste. Le pendant est tenu par la règle « aucune page
 * ne REFUSE depuis sous une frontière », où `garderPageAdmin` est un terminateur.
 */
function seGardeParLaTableDesPages(page: Page): boolean {
  return /\bawait\s+garderPageAdmin\s*\(/.test(sansCommentaires(page.source));
}

/**
 * TCK-2677 — la même logique pour `/app/payments`, qui mène l'admin d'agence à « Argent » par
 * `aiguillerVersLArgent` depuis son propre rendu : un repli au-dessus d'elle changerait son 307 en
 * 200. Elle n'a donc PAS de repli (le sien a été retiré), et la règle des refus, où
 * `aiguillerVersLArgent` est un terminateur, la veut hors de toute frontière. Propriété DÉRIVÉE du
 * code, comme `seGardeParLaTableDesPages`.
 *
 * L'exemption ne vaut que pour une page qui n'attend RIEN d'autre que des lectures déjà payées
 * par le layout de `/app` : `getMeAction` (`cache()`), l'aiguillage lui-même (l'agence, `cache()`ée
 * par rendu et déjà lue par le layout), les messages (`getTranslations`, sans réseau) et ses
 * propres `searchParams` / `params`. Elle se PERD (et la règle des replis réclame un `loading.tsx`)
 * dès que la page :
 *
 *   1. attend un autre nom (`await fetch…`, `await Promise.all…`) ;
 *   2. enchaîne une attente par `.then(` (E3 de la vérification : `getTranslations(…).then(() => fetch(…))`) ;
 *   3. déclare ou réaffecte localement un des noms permis (E4 : `const params = fetch(…); await params;`),
 *      ou importe une fonction permise d'un autre module que le sien (`import { lire as getTranslations }`) ;
 *   4. rend un composant serveur qui attend (E5 : `<Lent />`, composant `async` importé) : chaque balise
 *      du rendu dont le nom commence par une capitale est résolue jusqu'à sa définition (barils
 *      `export { X } from` suivis) ; un module `'use client'` passe ; un module serveur passe s'il ne
 *      contient ni `async` ni `await` ; une définition introuvable fait perdre l'exemption.
 *
 * ⚠ **Limites, écrites plutôt que tues** (une garde statique ne lit pas tout) :
 *   - un composant serveur SYNCHRONE importé, sans `async` ni `await` dans son module, qui rend
 *     lui-même un composant serveur `async` d'un AUTRE module : la descente s'arrête au premier niveau ;
 *   - une balise venue d'un paquet (`next/link`, `react`) n'est pas lue : un paquet n'expose pas de
 *     composant serveur qui attend notre API ;
 *   - une attente cachée derrière un appel de fonction sans `await` ni `.then` dans la page (une
 *     promesse rendue en enfant, `{lire()}`) n'est pas vue ;
 *   - cinq écritures artificielles d'une attente échappent au relevé des noms attendus (contre-vérification
 *     de TCK-2677) : `await(fetch(…))` sans espace, `await [fetch(…)][0]`, `await (0, fetch)(…)`, et
 *     `use(fetch(…))` de React, dans la page comme dans un composant local. Aucune n'est une forme du
 *     dépôt ; la règle 1 ne lit que `await`, une espace, puis un nom (une parenthèse ouvrante admise).
 */
const ATTENTES_SANS_RESEAU = new Set(['getMeAction', 'aiguillerVersLArgent', 'getTranslations', 'searchParams', 'params']);

/** Le module d'où chaque fonction permise doit venir : un homonyme importé d'ailleurs n'est pas elle. */
const MODULE_DE_L_ATTENTE: Readonly<Record<string, string>> = {
  getMeAction: '@/app/actions/auth',
  aiguillerVersLArgent: '@/lib/access/pages-admin-server',
  getTranslations: 'next-intl/server',
};

const SRC = join(APP, '..', '..', '..');

/** Les imports de valeur d'un module : nom local → module. Les `import type` ne lient rien au rendu. */
function importsDe(source: string): Map<string, string> {
  const sortie = new Map<string, string>();
  for (const m of source.matchAll(/^import\s+(?!type\s)([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/gm)) {
    const [, clause, module] = m;
    const accolades = /\{([\s\S]*)\}/.exec(clause)?.[1];
    if (accolades) {
      for (const brut of accolades.split(',')) {
        const nom = brut.trim().replace(/^type\s+/, '');
        if (!nom || brut.trim().startsWith('type ')) continue;
        const local = nom.split(/\s+as\s+/).pop()!.trim();
        sortie.set(local, module);
      }
    }
    const parDefaut = /^([A-Za-z_$][\w$]*)/.exec(clause.trim())?.[1];
    if (parDefaut) sortie.set(parDefaut, module);
  }
  return sortie;
}

/** Lecteur des modules : le disque, ou un dictionnaire spécifiant → source (tests de la garde). */
type LecteurDeModule = (specifiant: string, depuis: string) => { readonly fichier: string; readonly source: string } | null;

const lireDuDepot: LecteurDeModule = (specifiant, depuis) => {
  const base = specifiant.startsWith('@/') ? join(SRC, specifiant.slice(2)) : specifiant.startsWith('.') ? join(dirname(depuis), specifiant) : null;
  if (base === null) return null;
  for (const suffixe of ['', '.tsx', '.ts', '/index.tsx', '/index.ts']) {
    const fichier = base + suffixe;
    if (existsSync(fichier) && !readdirSafe(fichier)) return { fichier, source: readFileSync(fichier, 'utf8') };
  }
  return null;
};

function readdirSafe(chemin: string): boolean {
  try {
    readdirSync(chemin);
    return true; // un répertoire
  } catch {
    return false;
  }
}

const estUnPaquet = (specifiant: string) => !specifiant.startsWith('@/') && !specifiant.startsWith('.');

/**
 * Un composant `nom` importé de `specifiant` peut-il suspendre le rendu serveur ? `true` aussi quand
 * sa définition est introuvable : une garde qui ne sait pas lire le DIT, elle ne compte pas conforme.
 */
function composantQuiAttend(nom: string, specifiant: string, depuis: string, lire: LecteurDeModule, profondeur = 0): boolean {
  if (estUnPaquet(specifiant)) return false;
  if (profondeur > 5) return true;
  const lu = lire(specifiant, depuis);
  if (lu === null) return true;
  const code = sansCommentaires(lu.source);
  if (/^\s*['"]use client['"]/.test(code)) return false;
  const attend = /\basync\b|\bawait\b/.test(code);
  if (new RegExp(`export\\s+(?:default\\s+)?(?:async\\s+)?function\\s+${nom}\\b|export\\s+(?:const|let)\\s+${nom}\\b`).test(code)) return attend;
  for (const m of code.matchAll(/export\s+\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]/g)) {
    const noms = m[1].split(',').map((x) => x.trim().split(/\s+as\s+/));
    const trouve = noms.find((x) => (x[1] ?? x[0]).replace(/^type\s+/, '') === nom);
    if (trouve) return composantQuiAttend(trouve[0], m[2], lu.fichier, lire, profondeur + 1);
  }
  for (const m of code.matchAll(/export\s+\*\s+from\s+['"]([^'"]+)['"]/g)) {
    const sous = lire(m[1], lu.fichier);
    if (sous && new RegExp(`\\b${nom}\\b`).test(sous.source)) return composantQuiAttend(nom, m[1], lu.fichier, lire, profondeur + 1);
  }
  // Un import par défaut (`import Lent from './Lent'`) : la définition est l'export par défaut.
  if (/export\s+default\b/.test(code)) return attend;
  return true;
}

function aiguilleDansSonRendu(page: Page, lire: LecteurDeModule = lireDuDepot): boolean {
  const source = sansCommentaires(page.source);
  if (!/\bawait\s+aiguillerVersLArgent\s*\(/.test(source)) return false;
  // 1. Rien d'autre n'est attendu.
  const attendus = [...source.matchAll(/\bawait\s+(?:\(\s*)?([A-Za-z_$][\w$]*)/g)].map((m) => m[1]);
  if (!attendus.every((nom) => ATTENTES_SANS_RESEAU.has(nom))) return false;
  // 2. Aucune attente enchaînée.
  if (/\.then\s*\(/.test(source)) return false;
  // 3. Les noms permis sont ceux qu'on croit : ni affectés (`const params = …` compris), ni déstructurés,
  //    ni importés d'ailleurs (une fonction locale homonyme n'est pas importée : elle tombe aussi).
  const permis = [...ATTENTES_SANS_RESEAU].join('|');
  if (new RegExp(`\\b(?:const|let|var)\\s*[{[][^=]*\\b(?:${permis})\\b[^=]*[}\\]]\\s*=`).test(source)) return false;
  if (new RegExp(`(?<![.\\w$])(?:${permis})\\s*=(?![=>])`).test(source)) return false;
  const imports = importsDe(page.source);
  for (const [nom, origine] of Object.entries(MODULE_DE_L_ATTENTE)) {
    if (imports.has(nom) && imports.get(nom) !== origine) return false;
    if (attendus.includes(nom) && !imports.has(nom)) return false;
  }
  // 4. Aucun enfant serveur qui attend.
  const corps = sansCommentaires(page.corps ?? page.source);
  for (const balise of new Set([...corps.matchAll(/<([A-Z][\w$]*)/g)].map((m) => m[1]))) {
    const origine = imports.get(balise);
    if (origine === undefined) {
      // Défini dans la page : il ne doit pas être `async`.
      if (new RegExp(`async\\s+function\\s+${balise}\\b|\\b${balise}\\s*=\\s*async\\b`).test(source)) return false;
      continue;
    }
    if (composantQuiAttend(balise, origine, page.fichier, lire)) return false;
  }
  return true;
}

describe('TCK-426 — aucune page muette sous une frontière de suspension', () => {
  it('aucune redirection nue de /app ne vit sous un loading.tsx', () => {
    const sous: string[] = [];
    for (const page of PAGES.filter(estUneRedirectionSeule)) {
      let dossier = page.segment;
      for (;;) {
        if (existsSync(join(dossier, 'loading.tsx'))) {
          const ou = relative(APP, dossier);
          sous.push(`${page.rel} ← ${ou ? `${ou}/loading.tsx` : 'app/loading.tsx (RACINE)'}`);
          break;
        }
        if (dossier === APP) break;
        dossier = dirname(dossier);
      }
    }
    expect(
      sous,
      'ces pages ne rendent rien et perdent pourtant leur statut HTTP : ' + sous.join(', '),
    ).toEqual([]);
  });

  it('aucune page ne REFUSE depuis sous une frontière — utilisateur ou ressource', () => {
    // LA RÈGLE, et elle est désormais à zéro exception — AC3 de TCK-442. Un refus fondé sur
    // l'utilisateur — son rôle, son jeton, son agence — se décide AVANT toute donnée : TCK-426 en
    // a remonté 23 sur 14 segments. Un refus fondé sur la RÉPONSE de l'API — « ce bail n'existe
    // pas » — ne montait pas sans que la REQUÊTE monte avec lui : TCK-442 l'a fait monter, dans
    // huit `[id]/layout.tsx`.
    //
    // ⚠ **Il n'y a plus d'exclusion « dans un bloc `catch` », ni de test qui la délimite.** Elle
    // était dérivée et non listée, ce qui était le bon choix tant qu'elle décrivait un reste à
    // faire ; une fois le reste fait, une exclusion qu'on garde redevient une liste. Ce test
    // porte donc sur TOUS les appels de `REFUS`, où qu'ils soient écrits dans la page.
    const fautifs: string[] = [];
    let examinees = 0;

    for (const page of PAGES) {
      let dossier = page.segment;
      let couverte = false;
      for (;;) {
        if (existsSync(join(dossier, 'loading.tsx'))) { couverte = true; break; }
        if (dossier === APP) break;
        dossier = dirname(dossier);
      }
      if (!couverte) continue;
      examinees += 1;

      const source = sansMiroirDuLayout(
        page.segment,
        sansCommentaires(page.source)
          .split('\n')
          .filter((l) => !/^\s*import\b/.test(l))
          .join('\n'),
      );

      for (const trouve of source.matchAll(new RegExp(REFUS, 'g'))) {
        const ligne = source.slice(0, trouve.index).split('\n').length;
        fautifs.push(`${page.rel}:${ligne} → ${trouve[0]}`);
      }
    }

    expect(
      fautifs,
      'ces refus rendent 200 + le squelette de la route interdite au lieu de leur statut ; ' +
        `remonte-les dans le layout.tsx de leur segment : ${fautifs.join(', ')}`,
    ).toEqual([]);

    // Le plancher OBLIGATOIRE, joué après la règle : elle serait verte si `couverte` devenait
    // faux partout — c'est-à-dire au moment précis où elle cesserait d'examiner quoi que ce
    // soit. C'est le mode de défaillance que le test « délimite » couvrait autrement.
    expect(examinees, 'la règle n’a examiné AUCUNE page sous une frontière').toBeGreaterThanOrEqual(20);
  });

  it("aucun layout qui refuse ne vit SOUS le repli d'un ancêtre", () => {
    // LA RÈGLE QUE LA RELECTURE N'AURAIT PAS TROUVÉE, et qui a coûté deux routes.
    //
    // Remonter une garde dans le `layout.tsx` de son segment ne suffit pas : il faut encore
    // qu'aucun `loading.tsx` ne soit posé PLUS HAUT. Un repli d'ancêtre efface le statut d'un
    // layout descendant aussi sûrement que celui d'une page — mesuré par sonde
    // (layout qui redirige sous un repli d'ancêtre → 200), puis constaté sur l'application
    // réelle : `maintenance/loading.tsx` couvrait `maintenance/providers/layout.tsx`, et un
    // prestataire recevait 200 là où les seize autres surfaces agence lui rendaient 307.
    // `leases/loading.tsx` faisait de même au-dessus de `leases/onboarding-pending`.
    //
    // Les deux replis sont descendus dans un groupe `(liste)` avec la page de liste qu'ils
    // servaient. *Quatorze layouts justes, deux au mauvais étage : c'est la mesure de bout en
    // bout qui l'a dit, pas la relecture — d'où cette règle, pour que la prochaine fois ce soit
    // la CI.*
    const fautifs: string[] = [];

    const parcours = (dir: string) => {
      for (const entree of readdirSync(dir, { withFileTypes: true })) {
        const chemin = join(dir, entree.name);
        if (entree.isDirectory()) {
          if (entree.name !== '__tests__') parcours(chemin);
          continue;
        }
        if (entree.name !== 'layout.tsx') continue;
        if (!new RegExp(REFUS).test(sansCommentaires(readFileSync(chemin, 'utf8')))) continue;

        // Un repli STRICTEMENT au-dessus du segment de ce layout.
        let ancetre = dirname(dir);
        for (;;) {
          if (existsSync(join(ancetre, 'loading.tsx'))) {
            const ou = relative(APP, ancetre);
            fautifs.push(`${relative(APP, chemin)} ← ${ou ? `${ou}/loading.tsx` : 'app/loading.tsx (RACINE)'}`);
            break;
          }
          if (ancetre === APP || !ancetre.startsWith(APP)) break;
          ancetre = dirname(ancetre);
        }
      }
    };
    parcours(APP);

    expect(
      fautifs,
      "ces layouts refusent depuis SOUS un repli d'ancêtre : leur redirection rend 200. " +
        `Descends le repli de l'ancêtre dans un groupe de routes : ${fautifs.join(', ')}`,
    ).toEqual([]);
  });

  it("il n'existe plus de repli à la RACINE de /app", () => {
    // Le cas le plus coûteux et le plus invisible : posé là, un repli est l'ancêtre de TOUT
    // `/app` et efface le statut de chaque page du sous-arbre qui n'en a pas de plus proche.
    // Il vit désormais dans le groupe `(accueil)`, qui ne consomme aucun segment d'URL.
    expect(existsSync(join(APP, 'loading.tsx'))).toBe(false);
    expect(existsSync(join(APP, '(accueil)', 'loading.tsx'))).toBe(true);
    expect(existsSync(join(APP, '(accueil)', 'page.tsx'))).toBe(true);
  });
});

describe('TCK-382 / AC1 — l’attente', () => {
  it('chaque page qui attend une donnée serveur a son propre repli', () => {
    const manquantes: string[] = [];
    for (const page of PAGES) {
      if (!attendUneDonneeServeur(page)) continue;
      // TCK-426 — une page qui ne rend AUCUN document n'a rien à montrer pendant qu'elle
      // attend : un repli au-dessus d'elle ne lui apporte rien et lui coûte son statut HTTP.
      // L'exemption est DÉRIVÉE (`estUneRedirectionSeule`), pas listée, et la règle qui suit
      // ce bloc l'oblige dans l'autre sens : ces pages ne doivent PAS être couvertes.
      if (estUneRedirectionSeule(page)) continue;
      // TCK-649 — même logique : une garde DANS la page ne survit à aucun repli au-dessus d'elle.
      if (seGardeParLaTableDesPages(page)) continue;
      // TCK-2677 — et la page qui aiguille l'admin d'agence vers « Argent ».
      if (aiguilleDansSonRendu(page)) continue;
      let dossier = page.segment;
      let couverte = false;
      // `app/loading.tsx` ne couvre que `app/page.tsx` : la boucle s'arrête AVANT de remonter
      // au-dessus du segment de la page quand ce segment est déjà `app/`.
      for (;;) {
        if (existsSync(join(dossier, 'loading.tsx'))) { couverte = true; break; }
        if (dossier === APP) break;
        dossier = dirname(dossier);
        if (dossier === APP) break; // un repli à la racine ne compte pas pour une page profonde
      }
      if (!couverte) manquantes.push(page.rel);
    }
    expect(manquantes, `pages sans loading.tsx dans leur segment : ${manquantes.join(', ')}`).toEqual([]);
  });

  it('un loading.tsx ne fait ni requête ni lecture de session', () => {
    // Contrainte métier du ticket. Un repli qui `await` se suspend lui-même : Next n'affiche
    // alors RIEN pendant qu'il attend — le contraire exact de sa raison d'être.
    const fautifs: string[] = [];
    const parcours = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) { if (e.name !== '__tests__') parcours(p); continue; }
        if (e.name !== 'loading.tsx') continue;
        const s = readFileSync(p, 'utf8');
        if (/\bawait\b|getToken|getMeAction|apiRequest|apiFetch|cookies\(/.test(s)) {
          fautifs.push(relative(APP, p));
        }
      }
    };
    parcours(APP);
    expect(fautifs).toEqual([]);
  });
});

describe('TCK-382 / TCK-442 — l’introuvable est branché sur toutes les pages de détail', () => {
  const DETAILS = PAGES.filter((p) => /\[[^\]]+\]\/page\.tsx$/.test(p.rel));

  it('relève les pages de détail (non-vacuité)', () => {
    expect(DETAILS.length).toBeGreaterThanOrEqual(6);
  });

  it('chacune décide son introuvable DANS SON LAYOUT, jamais dans sa page', () => {
    // ⚠ **Cette règle disait l'inverse jusqu'à TCK-442** : elle exigeait que chaque
    // `[id]/page.tsx` appelle `notFound()`. C'était le bon cliquet tant que l'appel vivait là —
    // et c'était aussi la raison pour laquelle il rendait 200. Il a déménagé d'un étage, la
    // règle avec lui.
    //
    // ⚠ Sur la source DÉBARRASSÉE de ses commentaires. La rédaction d'origine lisait la source
    // brute, et l'ablation mesurée l'avait montré vert : le docblock qui *expliquait*
    // `notFound()` le contenait encore. *Une garde qui lit ses propres explications se prouve
    // elle-même.* Le même piège s'applique mot pour mot au layout — les huit en portent un.
    const sansLayout: string[] = [];
    for (const page of DETAILS) {
      const layout = join(page.segment, 'layout.tsx');
      const source = existsSync(layout) ? sansCommentaires(readFileSync(layout, 'utf8')) : '';
      if (!/\bnotFound\s*\(|\bexigerRessource\s*\(/.test(source)) sansLayout.push(page.rel);
    }
    expect(
      sansLayout,
      'ces pages de détail ne refusent l’introuvable nulle part au-dessus de leur repli : leur ' +
        `404 rendrait 200 — ${sansLayout.join(', ')}`,
    ).toEqual([]);
  });

  it('et AUCUNE ne le décide encore dans sa page (le pendant du test ci-dessus)', () => {
    // Sans ce pendant, l'appel pourrait vivre AUX DEUX endroits : le layout cocherait la règle,
    // et celui de la page continuerait de rendre 200 sur les chemins qu'il est seul à couvrir.
    const dansLaPage = DETAILS.filter((p) => /\bnotFound\s*\(/.test(sansCommentaires(p.source)))
      .map((p) => p.rel);
    expect(
      dansLaPage,
      `un notFound() de PAGE rend 200 sous un repli : remonte-le dans le layout du segment — ${dansLaPage.join(', ')}`,
    ).toEqual([]);
  });
});

describe('TCK-382 / AC4 & AC6 — le titre d’onglet', () => {
  it('aucune page rendant un document n’est dépourvue de generateMetadata', () => {
    const sans: string[] = [];
    for (const page of PAGES) {
      if (estUneRedirectionSeule(page)) continue;
      if (/generateMetadata/.test(page.source)) continue;
      sans.push(page.rel);
    }
    // ⚠ AUCUN repli vers un `layout.tsx` de segment ici, et c'est délibéré. Une version
    // antérieure de ce test en offrait un, en citant un `payments/return/layout.tsx` qui
    // n'existe pas : la scission page serveur / composant client lui a été PRÉFÉRÉE, parce
    // qu'un `layout.tsx` ouvre une frontière de dictionnaire de 38 espaces de noms
    // (`scripts/check-i18n-namespaces.mjs`). Une branche morte adossée à une justification
    // fausse est pire qu'une règle stricte : elle décrit un mécanisme que personne ne peut
    // relire.
    expect(sans, `pages sans titre d'onglet : ${sans.join(', ')}`).toEqual([]);
  });

  it('generateMetadata est déclarée APRÈS le dernier import', () => {
    const malPlacees: string[] = [];
    for (const page of PAGES) {
      const lignes = page.source.split('\n');
      const dernierImport = lignes.reduce((acc, l, i) => (/^import\s/.test(l) ? i : acc), -1);
      const declaration = lignes.findIndex((l) =>
        /export\s+(async\s+)?(function|const)\s+generateMetadata/.test(l));
      if (declaration >= 0 && declaration < dernierImport) {
        malPlacees.push(`${page.rel} (l. ${declaration + 1} < import l. ${dernierImport + 1})`);
      }
    }
    expect(malPlacees).toEqual([]);
  });

  it('aucun titre d’onglet n’est écrit en dur', () => {
    // `visits/[id]` rendait `export const metadata = { title: 'Visite' }` et `customers`
    // `{ title: 'Clients (CRM)' }` — deux libellés français dans le code, qu'aucune garde n'a
    // vus : le contrôle B de check-i18n.mjs ne lit ni les propriétés d'objet ni les gabarits
    // interpolés, et il le dit lui-même dans sa sortie.
    //
    // ⚠ Cette règle porte sur la VALEUR de `title`, pas sur une seule de ses écritures. Une
    // première version ne cherchait que `title:` suivi d'un guillemet ; deux échappées
    // mesurées la traversaient — `title: UNE_CONSTANTE` définie plus haut, et surtout
    // `title: t('x') + ' — suffixe français'`, la forme réaliste. La règle est donc : ce que
    // `title:` reçoit doit être un appel de traduction, ou un identifiant qui n'est lié à
    // aucun littéral du fichier — et aucune concaténation avec un littéral.
    const fautifs: string[] = [];
    for (const page of PAGES) {
      const lignes = page.source.split('\n');
      // Les identifiants du fichier liés à un littéral de chaîne : `const X = 'texte'`.
      const constantesLitterales = new Set(
        [...page.source.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*['"`]/g)]
          .map((m) => m[1]),
      );
      for (const [i, ligne] of lignes.entries()) {
        if (/^\s*\*/.test(ligne) || /^\s*\/\//.test(ligne)) continue; // commentaires
        const brut = ligne.match(/\btitle:\s*(.+?)$/)?.[1];
        if (brut === undefined) continue;
        // La valeur, débarrassée de la ponctuation de fin de ligne : `X };`, `X,`, `X)` …
        const valeur = brut.replace(/[\s,;)}\]]+$/, '');
        const litteralDirect = /^['"`]/.test(valeur);
        const concatenation = /[+`].*['"`]/.test(valeur) && /['"`][^'"`]*[A-Za-zÀ-ÿ]/.test(valeur);
        const constante = constantesLitterales.has(valeur);
        if (litteralDirect || concatenation || constante) fautifs.push(`${page.rel}:${i + 1}`);
      }
    }
    expect(fautifs, `titres codés en dur : ${fautifs.join(', ')}`).toEqual([]);
  });
});

describe('TCK-2677 (reprise) — l’exemption de la page qui aiguille ne se contourne pas', () => {
  const REELLE = PAGES.find((p) => p.rel === join('payments', 'page.tsx'))!;
  const variante = (remplacer: (source: string) => string): Page => {
    const source = remplacer(REELLE.source);
    const debut = source.search(/export default (async )?function/);
    return { ...REELLE, source, corps: debut >= 0 ? source.slice(debut) : null };
  };
  const APRES_L_AIGUILLAGE = '  await aiguillerVersLArgent(user, searchParams);\n';

  it('la page réelle garde son exemption', () => {
    expect(REELLE).toBeDefined();
    expect(aiguilleDansSonRendu(REELLE)).toBe(true);
  });

  it('E2 — une attente réseau directe la perd', () => {
    expect(aiguilleDansSonRendu(variante((s) => s.replace(APRES_L_AIGUILLAGE, `${APRES_L_AIGUILLAGE}  await fetch('/api/x');\n`)))).toBe(false);
  });

  it('E3 — une attente enchaînée par `.then` la perd', () => {
    const mutant = variante((s) => s.replace("const t = await getTranslations('dashboard.pages.payments');\n  const client", "const t = await getTranslations('dashboard.pages.payments').then((x) => fetch('/api/x').then(() => x));\n  const client"));
    expect(mutant.source).toContain('.then(');
    expect(aiguilleDansSonRendu(mutant)).toBe(false);
  });

  it('E4 — une promesse réseau nommée `params` (ou `searchParams` réaffecté) la perd', () => {
    expect(aiguilleDansSonRendu(variante((s) => s.replace(APRES_L_AIGUILLAGE, `${APRES_L_AIGUILLAGE}  const params = fetch('/api/x');\n  await params;\n`)))).toBe(false);
    expect(aiguilleDansSonRendu(variante((s) => s.replace(APRES_L_AIGUILLAGE, `  searchParams = fetch('/api/x') as never;\n${APRES_L_AIGUILLAGE}`)))).toBe(false);
    expect(aiguilleDansSonRendu(variante((s) => s.replace(APRES_L_AIGUILLAGE, `${APRES_L_AIGUILLAGE}  const { params } = { params: fetch('/api/x') };\n  await params;\n`)))).toBe(false);
  });

  it('une fonction permise importée d’un autre module (homonyme) la perd', () => {
    const mutant = variante((s) => s.replace("import { getTranslations } from 'next-intl/server';", "import { lireLeReseau as getTranslations } from '@/lib/api';"));
    expect(mutant.source).toContain('lireLeReseau as getTranslations');
    expect(aiguilleDansSonRendu(mutant)).toBe(false);
  });

  it('E5 — un composant serveur `async` importé, rendu par la page, la perd ; un composant client non', () => {
    const avecEnfant = (module: string) =>
      variante((s) => s.replace("import type { ParametresDeLaPage }", `import { Lent } from '${module}';\nimport type { ParametresDeLaPage }`).replace('<PageHeader title', '<Lent />\n      <PageHeader title'));
    const lire = (sources: Record<string, string>) => (specifiant: string, depuis: string) =>
      specifiant in sources ? { fichier: specifiant, source: sources[specifiant] } : lireDuDepot(specifiant, depuis);
    const serveur = "export async function Lent() { const r = await fetch('/api/x'); return <p>{String(r.ok)}</p>; }";
    const client = "'use client';\nexport function Lent() { return <p />; }";
    expect(aiguilleDansSonRendu(avecEnfant('@/components/lent'), lire({ '@/components/lent': serveur }))).toBe(false);
    expect(aiguilleDansSonRendu(avecEnfant('@/components/lent'), lire({ '@/components/lent': client }))).toBe(true);
    // Introuvable : la garde le dit au lieu de le compter conforme.
    expect(aiguilleDansSonRendu(avecEnfant('@/components/introuvable-tck-2677'))).toBe(false);
  });

  it('un composant `async` défini dans la page la perd aussi', () => {
    const mutant = variante((s) => s.replace('export const dynamic', "async function Lent() { return null; }\n\nexport const dynamic").replace('<PageHeader title', '<Lent />\n      <PageHeader title'));
    expect(aiguilleDansSonRendu(mutant)).toBe(false);
  });
});

