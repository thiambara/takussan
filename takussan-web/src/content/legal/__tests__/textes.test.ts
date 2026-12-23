/**
 * TCK-531 — les textes juridiques RÉELS : publiés, rendables par `TexteJuridique`, et parallèles
 * d'une langue à l'autre.
 *
 * Ce test ne juge pas le fond (c'est l'affaire d'un juriste). Il garde ce qu'une relecture ne voit
 * pas : une interpolation qui rend `undefined`, une syntaxe que le rendu réduit ne sait pas
 * afficher (liste imbriquée, tableau, lien), une traduction qui a perdu un article.
 */
import { describe, expect, it } from 'vitest';

import { analyserTexteJuridique } from '@/components/legal/TexteJuridique';
import { contenuLegal } from '@/lib/legal-content';
import { DOCUMENTS_LEGAUX } from '@/lib/legal-routes';
import { A_COMPLETER, VERSION_DOCUMENTS } from '@/content/legal/editeur';
import * as notice from '@/content/legal/notice';
import * as privacy from '@/content/legal/privacy';
import * as terms from '@/content/legal/terms';
import { SEUIL_DU_RESUME } from '@/lib/queries/copilote';

const SOURCES = { terms, privacy, notice } as const;

/** Tout crochet qui annonce une valeur à compléter, quelle qu'en soit la graphie. */
const MARQUEUR = /\[[^\]]*compl[ée]ter[^\]]*\]/gi;

/** Les titres de premier niveau — les articles — d'un texte. */
function articles(texte: string): number {
  return analyserTexteJuridique(texte).filter((b) => b.type === 'titre' && b.niveau === 1).length;
}

describe.each(DOCUMENTS_LEGAUX)('texte juridique « %s »', (document) => {
  const { fr, en } = SOURCES[document];

  it('est publié en français, traduit en anglais, et retombe sur le français en wolof', () => {
    expect(contenuLegal(document, 'fr')).toMatchObject({ etat: 'publie', langue: 'fr', mention: null });
    expect(contenuLegal(document, 'en')).toMatchObject({ etat: 'publie', langue: 'en', mention: 'traduction' });
    expect(contenuLegal(document, 'wo')).toMatchObject({ etat: 'publie', langue: 'fr', mention: 'francais-seul' });
  });

  it.each([
    ['fr', fr],
    ['en', en],
  ])('ne porte aucune interpolation ratée ni syntaxe que le rendu ne sait pas afficher (%s)', (_l, texte) => {
    expect(texte).not.toMatch(/undefined|\[object |\$\{/);
    // Le rendu aplatit une liste indentée et affiche tels quels tableaux, liens et titres de niveau 4.
    expect(texte).not.toMatch(/^[ \t]+[-*]\s/m);
    expect(texte).not.toMatch(/^[ \t]*\|/m);
    expect(texte).not.toMatch(/\]\(|^#{4,}/m);
    // Un texte à compléter ne l'est que par les marqueurs d'`editeur.ts`, jamais par un TODO libre.
    expect(texte).not.toMatch(/\b(TODO|TBD|XXX|FIXME)\b/);
    const marqueurs = texte.match(MARQUEUR) ?? [];
    for (const m of marqueurs) expect(m.startsWith(`${A_COMPLETER} à compléter : `)).toBe(true);
  });

  it('reconnaît un marqueur « à compléter » — refus de vacuité du motif ci-dessus', () => {
    // Sur une chaîne de synthèse : les vrais textes perdront leurs marqueurs quand le porteur les
    // remplira, et ce jour-là ne doit rougir aucune suite.
    expect(`x ${A_COMPLETER} à compléter : RCCM] y`.match(MARQUEUR)).toHaveLength(1);
    expect('[À COMPLETER RCCM]'.match(MARQUEUR)).toHaveLength(1);
  });

  it('a autant d’articles en anglais qu’en français', () => {
    expect(articles(fr)).toBeGreaterThan(0);
    expect(articles(en)).toBe(articles(fr));
  });
});

/**
 * TCK-918 (P19.06) — une nouvelle purge se reporte dans la politique dans le même changement
 * (README de ce dossier). L'API supprime les notifications lues 6 mois après leur lecture
 * (`notifications:prune-read`, `PruneReadNotifications::RETENTION_MONTHS`).
 */
describe('politique de confidentialité — durées de conservation tenues par une purge', () => {
  it('donne la durée des notifications lues, en français et en anglais', () => {
    expect(privacy.fr).toContain('- **Notifications dans l’application** : 6 mois après leur lecture.');
    expect(privacy.en).toContain('- **In-app notifications**: 6 months after they are read.');
  });
});

/**
 * TCK-2342 (P19.04) — décision du porteur : le journal d'activité se conserve par famille, durées
 * écrites dans la politique. L'API les tient par `audit:prune-activity-log`
 * (`PruneActivityLog::DEFAULT_RETENTION_MONTHS`, `PROOF_RETENTION_YEARS`,
 * `ACCOUNTING_RETENTION_YEARS`).
 */
describe('politique de confidentialité — durées du journal d’activité par famille', () => {
  it('donne les trois durées, en français et en anglais', () => {
    expect(privacy.fr).toContain('- **Journal d’activité** : 12 mois, sauf les deux familles qui suivent.');
    expect(privacy.fr).toContain(
      '- **Journaux de sécurité et de preuve** (consultation de vos données, exercice de vos droits, sécurité et suppression du compte, accès du support, vérification d’identité, rôles et adhésions dans une agence, intégrations, exports) : 5 ans.',
    );
    expect(privacy.fr).toContain(
      '- **Journaux des paiements, factures, reversements, commissions et abonnements** : 10 ans, comme les pièces qu’ils concernent.',
    );
    expect(privacy.en).toContain('- **Activity log**: 12 months, except for the two families below.');
    expect(privacy.en).toContain(
      '- **Security and evidence logs** (access to your data, exercise of your rights, account security and deletion, support access, identity verification, roles and memberships within an agency, integrations, exports): 5 years.',
    );
    expect(privacy.en).toContain(
      '- **Logs of payments, invoices, payouts, commissions and subscriptions**: 10 years, like the records they relate to.',
    );
  });
});

/**
 * TCK-2389 (ADR-0077 §6) — les clauses du Radar entrent avec le code qu'elles décrivent : l'article 6.3 des CGU (annonces
 * reprises sur l'accord de l'annonceur), la finalité, le prestataire d'IA précisé, les deux durées et le « STOP » de la
 * politique. Les passages ⚠ y restent marqués : ils sont à trancher avec l'avocat avant la production.
 */
describe('Radar — l’article 6.3 et les ajouts de la politique de confidentialité', () => {
  it('l’article 6.3 existe en français et en anglais, après le 6.2 et avant l’article 7', () => {
    for (const [texte, suivant, precedent] of [
      [terms.fr, '# 7. Professionnels et agences', '## 6.2 Rôle de'],
      [terms.en, '# 7. Professionals and agencies', '## 6.2 Our role'],
    ] as const) {
      const i = texte.indexOf('## 6.3 ');
      expect(i).toBeGreaterThan(texte.indexOf(precedent));
      expect(i).toBeLessThan(texte.indexOf(suivant));
    }
    expect(terms.fr).toContain('vos annonces sont alors retirées de la plateforme sans délai');
    expect(terms.en).toContain('your listings are then removed from the platform without delay');
  });

  it('la puce IA du § 4.3 garde la vérification par une personne, le refus des données sensibles, et dit ce qui part en clair', () => {
    expect(privacy.fr).toContain('une rédaction ou un avis qu’une personne vérifie. Aucune demande que nous classons comme portant une donnée sensible (pièce d’identité, revenus) ne leur est transmise.');
    expect(privacy.en).toContain('a draft or an assessment that a person reviews. No request that we classify as carrying sensitive data (identity documents, income) is sent to them.');
    expect(privacy.fr).toContain('leur parvient en clair : nous ne les masquons pas');
    expect(privacy.en).toContain('reaches them in clear: we do not mask them');
  });

  /** TCK-2450 (ADR-0085 §5) — ces phrases ne valent que tant que `AiProviderRoutingOptionsTest` (API) lit `store` et `data_collection` dans le corps envoyé. */
  it('la puce IA nomme OpenAI et OpenRouter, dit ce que chacun garde et n’annonce plus de fournisseur à venir', () => {
    expect(privacy.fr).toContain('Nous demandons à OpenAI de ne pas conserver ses réponses');
    expect(privacy.en).toContain('We ask OpenAI not to store its responses');
    expect(privacy.fr).toContain('pour protéger ses services ou des tiers');
    expect(privacy.en).toContain('to protect its services or third parties');
    expect(privacy.fr).toContain('de n’utiliser que des fournisseurs qui déclarent ne pas collecter ces données');
    expect(privacy.en).toContain('use only providers that declare they do not collect this data');
    expect(privacy.fr).toContain('il conserve des métadonnées de chaque demande');
    expect(privacy.en).toContain('it keeps metadata for each request');
    expect(privacy.fr).not.toContain('tout autre fournisseur retenu');
    expect(privacy.en).not.toContain('any other provider retained');
  });

  /** TCK-2450 + TCK-2423 — la puce porte les deux textes, et aucune phrase de l'un ne vaut pour Voyage AI, qui entraîne par défaut. */
  it('la puce IA garde Voyage AI et limite aux trois autres la phrase sur l’entraînement', () => {
    expect(privacy.fr).toContain('Voyage AI Innovations, Inc. (États-Unis)');
    expect(privacy.en).toContain('Voyage AI Innovations, Inc. (United States)');
    expect(privacy.fr).toContain('⚠ Anthropic, OpenAI et OpenRouter n’utilisent pas les données transmises');
    expect(privacy.en).toContain('⚠ Anthropic, OpenAI and OpenRouter do not use the data sent');
    expect(privacy.fr).not.toContain('Ces prestataires n’utilisent pas');
    expect(privacy.en).not.toContain('These providers do not use');
    expect(privacy.fr.indexOf('⚠ Anthropic, OpenAI et OpenRouter')).toBeLessThan(privacy.fr.indexOf('Voyage AI Innovations'));
    expect(privacy.en.indexOf('⚠ Anthropic, OpenAI and OpenRouter')).toBeLessThan(privacy.en.indexOf('Voyage AI Innovations'));
  });

  /** TCK-2450 — aucun filtre de pays n'est imposé : le texte ne présente ni le traitement comme fait sur nos instructions, ni ces pays comme protecteurs. */
  it('par OpenRouter, le § 4.3 et le § 5 disent plusieurs pays, leurs conditions, et aucune protection présumée', () => {
    expect(privacy.fr).toContain('sauf ce que la rubrique « Intelligence artificielle » dit des fournisseurs de modèles joints par OpenRouter');
    expect(privacy.en).toContain('except for what the “Artificial intelligence” item says about the model providers reached through OpenRouter');
    expect(privacy.fr).toContain('par des fournisseurs de plusieurs pays, selon leurs propres conditions et non sur nos instructions');
    expect(privacy.en).toContain('by providers in several countries, under their own terms and not on our instructions');
    expect(privacy.fr).toContain('nous ne présentons pas ces pays comme assurant un niveau de protection suffisant');
    expect(privacy.en).toContain('we do not present those countries as ensuring an adequate level of protection');
  });

  /** TCK-2450 — la formalité auprès de la CDP est un geste du porteur : tant qu'il n'est pas fait, le texte ne le dit pas fait. */
  it('le § 5 ne dit plus que les formalités auprès de la CDP sont accomplies', () => {
    expect(privacy.fr).toContain('ces formalités ne sont pas accomplies');
    expect(privacy.fr).toContain('dans les cas d’exception de son art. 50');
    expect(privacy.en).toContain('in the exceptional cases of its Art. 50');
    expect(privacy.fr).toContain('Le § 5 dit où en sont nos formalités');
    expect(privacy.en).toContain('Section 5 states where our formalities');
    expect(privacy.fr).not.toContain('dans le respect de la **loi');
    expect(privacy.en).not.toContain('in accordance with Senegal’s **Law');
    expect(privacy.en).toContain('these formalities have not been completed');
    expect(privacy.fr).not.toContain('après avoir accompli les formalités');
    expect(privacy.en).not.toContain('after completing the required formalities');
  });

  it('la politique dit la collecte, la finalité, les deux durées et le STOP, dans les deux langues', () => {
    for (const fragment of [
      '(article 6.3 des Conditions)',
      '**Proposer à un annonceur de publier sur la plateforme une annonce qu’il a publiée ailleurs**',
      '- **Annonces relevées ailleurs et jamais publiées** : 90 jours à compter du relevé',
      '- **Preuve de votre accord à la publication** : tant que les annonces concernées sont en ligne, puis ⚠ 3 ans.',
      'Le droit d’opposition s’exerce aussi en répondant « STOP » au message reçu.',
      'vérification d’une preuve d’accord',
    ]) {
      expect(privacy.fr).toContain(fragment);
    }
    for (const fragment of [
      '(article 6.3 of the Terms)',
      '**Offering an advertiser to publish on the platform a listing they have published elsewhere**',
      '- **Listings collected elsewhere and never published**: 90 days from collection',
      '- **Proof of your agreement to publication**: for as long as the listings concerned are online, then ⚠ 3 years.',
      'The right to object can also be exercised by replying “STOP” to the message received.',
      'checking of a proof of agreement',
    ]) {
      expect(privacy.en).toContain(fragment);
    }
  });
});

/**
 * TCK-2472 (ADR-0088 §6) — le journal anonyme et agrégé des recherches entre dans la politique avec le code qui l'écrit
 * (`App\Services\Search\SearchJournal`) : ce qui est compté, ce qui ne l'est jamais, le seuil de cinq visiteurs, la
 * finalité, et les deux durées que tient `search:purge-journal` (empreinte du jour avant 48 heures, compteurs 13 mois).
 */
describe('politique de confidentialité — le journal des recherches', () => {
  it('dit les données, les exclusions, le seuil, la finalité et les deux durées, dans les deux langues', () => {
    for (const fragment of [
      '- **Recherches** : lorsque vous lancez une recherche sur la liste des biens',
      // Revue adverse du 2026-11-04 (n° 7, n° 1, n° 8) : l'empreinte est propre à chaque recherche, un courriel écrit sans
      // arobase n'est pas enregistré, et le seuil d'affichage compte les réseaux distincts.
      'une empreinte chiffrée de votre adresse IP, recalculée chaque jour et propre à chaque recherche, si bien qu’elle ne relie pas vos recherches entre elles, effacée en moins de 48 heures',
      'plus de 80 caractères, six chiffres ou plus, une arobase (@) ou ce qui ressemble à une adresse électronique écrite sans elle',
      'un même jour par au moins cinq visiteurs distincts venus d’au moins cinq réseaux distincts',
      '**Améliorer la recherche et l’offre de biens**',
      '- **Journal des recherches** : 13 mois pour les compteurs par jour ; moins de 48 heures pour l’empreinte du jour qui sert à compter les visiteurs distincts.',
    ]) {
      expect(privacy.fr).toContain(fragment);
    }
    for (const fragment of [
      '- **Searches**: when you run a search on the property list',
      'an encrypted fingerprint of your IP address, recomputed every day and specific to each search, so that it does not link your searches together, deleted within 48 hours',
      'more than 80 characters, six or more digits, an at sign (@) or what looks like an email address written without it',
      'on the same day by at least five distinct visitors from at least five distinct networks',
      '**Improving search and the range of properties**',
      '- **Search log**: 13 months for the daily counters; less than 48 hours for the daily fingerprint used to count distinct visitors.',
    ]) {
      expect(privacy.en).toContain(fragment);
    }
  });

  /**
   * Revue adverse du 2026-11-04 (défaut n° 2) — la politique disait des recherches sous le seuil de cinq visiteurs qu'elles « ne
   * servent qu'à nos statistiques », alors que les recherches SANS résultat d'au moins deux visiteurs partent chaque semaine à
   * l'usage `search.variantes` (texte normalisé et nombre de visiteurs, `SearchAliasCurator::input()`) et chaque nuit à
   * `radar.cibles` (critères et nombre de visiteurs, `RadarDemandSignals`), chez Anthropic, OpenAI ou OpenRouter.
   */
  it('dit l’envoi des recherches sans résultat au fournisseur d’IA, ses deux usages, et ne promet plus « nos statistiques » seules', () => {
    for (const fragment of [
      'les recherches sans résultat comptées pour au moins deux visiteurs sur les 30 derniers jours (un même visiteur compte une fois par jour) sont transmises, agrégées, à un fournisseur d’intelligence artificielle',
      'le texte saisi, normalisé, et le nombre de visiteurs, pour tenir les variantes d’écriture que la recherche reconnaît',
      'leurs seuls critères et le nombre de visiteurs, pour orienter le relevé de nouvelles annonces vers ce que les visiteurs cherchent',
      'Ni votre compte, ni votre adresse IP, ni l’empreinte du jour ne leur sont transmis.',
      'tenir les variantes d’écriture de la recherche et orienter le relevé de nouvelles annonces, à partir des recherches sans résultat agrégées décrites au § 2.2',
    ]) {
      expect(privacy.fr).toContain(fragment);
    }
    for (const fragment of [
      'searches without results counted for at least two visitors over the last 30 days (the same visitor counts once a day) are sent, aggregated, to an artificial intelligence provider',
      'the text entered, normalised, and the number of visitors, to maintain the alternative spellings that search recognises',
      'their criteria alone and the number of visitors, to steer the collection of new listings towards what visitors are looking for',
      'Neither your account, nor your IP address, nor the daily fingerprint is sent to it.',
      'maintaining the alternative spellings recognised by search and steering the collection of new listings, from the aggregated searches without results described in § 2.2',
    ]) {
      expect(privacy.en).toContain(fragment);
    }
    expect(privacy.fr).not.toContain('les autres ne servent qu’à nos statistiques');
    expect(privacy.en).not.toContain('the others are used only for our statistics');
  });

  it('la version des documents avance avec le journal', () => {
    // Avancée par TCK-2482 (le journal y entrait le 4 novembre 2026), puis par TCK-2511, puis par TCK-2603.
    expect(VERSION_DOCUMENTS).toEqual({ date: '28 novembre 2026', dateEn: 'November 28, 2026' });
  });
});

/**
 * TCK-2511 (ADR-0088, amendement du 2026-11-09) — la page de réclamation du Radar montre à
 * l'annonceur le total des recherches du quartier de ses annonces : une sortie neuve du journal,
 * que la politique doit nommer, avec son seuil et ce qu'elle ne contient pas.
 */
describe('politique de confidentialité — la demande du quartier montrée à l’annonceur', () => {
  it('dit le total, la période, le seuil et l’absence de recherche particulière, dans les deux langues', () => {
    expect(privacy.fr).toContain('le nombre total de recherches faites sur les 30 derniers jours pour le quartier de ses annonces, et seulement à partir de 50 recherches');
    expect(privacy.fr).toContain('ce total ne contient aucun texte saisi ni aucune recherche particulière');
    expect(privacy.en).toContain('the total number of searches run over the last 30 days for the neighbourhood of their listings, and only from 50 searches upwards');
    expect(privacy.en).toContain('this total contains no text entered and no individual search');
  });

  it('la version des documents avance avec elle', () => {
    // Avancée depuis par TCK-2603.
    expect(VERSION_DOCUMENTS).toEqual({ date: '28 novembre 2026', dateEn: 'November 28, 2026' });
  });
});

/**
 * TCK-2603 (ADR-0088, amendement du 2026-11-10, cinquième sortie) — le départ de la publication montre à tout
 * visiteur le total des recherches d'une ville sur 7 jours : une sortie PUBLIQUE du journal, que la politique doit
 * nommer avec sa période, son seuil, son arrondi et ce qu'elle ne contient pas.
 */
describe('politique de confidentialité — la demande d’une ville montrée au départ de la publication', () => {
  it('dit le total, la période, l’arrondi, le seuil et l’absence de quartier et de recherche particulière, dans les deux langues', () => {
    expect(privacy.fr).toContain(
      'au départ de la publication d’une annonce, nous pouvons montrer à tout visiteur le nombre total de recherches faites sur les 7 derniers jours pour une ville, arrondi à la dizaine inférieure et seulement à partir de 200 recherches',
    );
    expect(privacy.fr).toContain('ce total ne contient aucun texte saisi, aucun quartier ni aucune recherche particulière');
    expect(privacy.en).toContain(
      'when a listing is about to be published, we may show any visitor the total number of searches run over the last 7 days for a city, rounded down to the nearest ten and only from 200 searches upwards',
    );
    expect(privacy.en).toContain('this total contains no text entered, no neighbourhood and no individual search');
  });

  it('la version des documents avance avec elle', () => {
    expect(VERSION_DOCUMENTS).toEqual({ date: '28 novembre 2026', dateEn: 'November 28, 2026' });
  });
});

/**
 * TCK-2482 (A15) — la palette de commandes retient sur l'appareil les pages de l'espace ouvertes
 * récemment (`src/lib/navigation/pages-recentes.ts`) : la politique les nomme dans le stockage local.
 * Le même changement rattrape les dernières recherches de TCK-2475 (`src/lib/recherches-recentes.ts`,
 * clé `takussan.recherches-recentes`), gardées sur l'appareil depuis sans que la liste les nomme.
 */
// TCK-2846 — les récents retiennent désormais le NOM des fiches ouvertes (« Villa 4 chambres à Ngor »,
// « Moussa Diallo ») : la politique le dit.
describe('politique de confidentialité — ce que le stockage local garde de la navigation', () => {
  it('nomme les pages récentes de la palette, dans les deux langues', () => {
    expect(privacy.fr).toContain('pages et fiches de votre espace ouvertes récemment, avec leur nom (palette de commandes)');
    expect(privacy.en).toContain('recently opened pages and records of your space, with their name (command palette)');
  });

  it('nomme les dernières recherches de biens (TCK-2475), dans les deux langues', () => {
    expect(privacy.fr).toContain('dernières recherches de biens (barre de recherche)');
    expect(privacy.en).toContain('latest property searches (search bar)');
  });

  it('les range dans la ligne du stockage local du navigateur', () => {
    expect(privacy.fr).toContain(
      '- **stockage local du navigateur** — biens consultés récemment, dernières recherches de biens (barre de recherche), pages et fiches de votre espace ouvertes récemment, avec leur nom (palette de commandes), favoris',
    );
    expect(privacy.en).toContain(
      '- **browser local storage** — recently viewed properties, latest property searches (search bar), recently opened pages and records of your space, with their name (command palette), offline favourites',
    );
  });

  it('la version des documents avance avec elles', () => {
    // Avancée depuis par TCK-2511, puis par TCK-2603.
    expect(VERSION_DOCUMENTS).toEqual({ date: '28 novembre 2026', dateEn: 'November 28, 2026' });
  });
});

/**
 * TCK-2482 (revue, I1) — la même avance de version rattrape les trois éléments que le front écrit sur
 * l'appareil sans que la § 8 les nomme : les coordonnées d'un visiteur sans compte (TCK-590,
 * `src/lib/coordonnees-retenues.ts`), le cookie du menu réduit aux icônes (TCK-2480,
 * `src/lib/navigation/mode-icones.ts`) et la source d'arrivée (TCK-590, `src/lib/attribution.ts`).
 * Compléter plus tard coûterait une seconde avance de version, donc une seconde réacceptation.
 */
describe('politique de confidentialité — tout ce que le front garde sur l’appareil', () => {
  it('nomme les coordonnées retenues d’un visiteur sans compte, dans les deux langues', () => {
    expect(privacy.fr).toContain('- **takussan.coordonnees** (stockage local) — ');
    expect(privacy.fr).toContain('vos nom et numéro de téléphone');
    expect(privacy.en).toContain('- **takussan.coordonnees** (local storage) — ');
    expect(privacy.en).toContain('your name and phone number');
  });

  it('nomme le cookie du menu réduit aux icônes, avec sa durée, dans les deux langues', () => {
    expect(privacy.fr).toContain('- **menu_icones** — ');
    expect(privacy.fr).toMatch(/\*\*menu_icones\*\* — [^\n]*\(1 an\) ;/);
    expect(privacy.en).toContain('- **menu_icones** — ');
    expect(privacy.en).toMatch(/\*\*menu_icones\*\* — [^\n]*\(1 year\);/);
  });

  it('nomme la source d’arrivée gardée pour la session, et dit qu’elle est transmise, dans les deux langues', () => {
    expect(privacy.fr).toContain('- **takussan.arrivee** (stockage de session) — ');
    expect(privacy.fr).toMatch(/\*\*takussan\.arrivee\*\*[^\n]*transmise avec/);
    expect(privacy.en).toContain('- **takussan.arrivee** (session storage) — ');
    expect(privacy.en).toMatch(/\*\*takussan\.arrivee\*\*[^\n]*sent with/);
  });

  it('les range dans la § 8, avant le paragraphe qui dit comment les effacer', () => {
    for (const [texte, titre, fin] of [
      [privacy.fr, '# 8. Cookies et stockage local', 'Vous pouvez effacer ces éléments'],
      [privacy.en, '# 8. Cookies and local storage', 'You can clear these items'],
    ] as const) {
      const section = texte.slice(texte.indexOf(titre), texte.indexOf(fin));
      for (const nom of ['**takussan.coordonnees**', '**menu_icones**', '**takussan.arrivee**']) {
        expect(section).toContain(nom);
      }
    }
  });
});

/**
 * TCK-537 (décisions du porteur du 2026-11-16) — la politique dit ce que le code fait devenu : l'auteur
 * d'un avis public par son prénom et l'initiale de son nom (`NomPublic`, API), ipapi.co au premier
 * geste seulement (`UserLocationProvider`), les jobs échoués (30 jours, TCK-803), l'archive face aux
 * fiches clients (TCK-956, ADR-0070 § 7) et la dictée vocale du navigateur (TCK-2903).
 */
describe('politique de confidentialité — les écarts fermés par TCK-537', () => {
  it('nomme l’auteur d’un avis par son prénom et l’initiale de son nom, plus par son nom', () => {
    expect(privacy.fr).toContain('accompagnés de votre prénom, de l’initiale de votre nom et de votre photo de profil');
    expect(privacy.en).toContain('together with your first name, the initial of your last name and your profile photo');
    expect(privacy.fr).not.toContain('accompagnés de vos prénom, nom et photo de profil');
    expect(privacy.en).not.toContain('your first name, last name and profile photo');
  });

  it('ne joint ipapi.co qu’après le premier geste, jamais au chargement', () => {
    expect(privacy.fr).toContain('n’est demandée qu’après votre premier geste dans la page (un appui, un clic ou une touche du clavier), jamais au simple chargement d’une page');
    expect(privacy.en).toContain('only requested after your first gesture on the page (a tap, a click or a key press), never on a mere page load');
    expect(privacy.fr).toContain('ipapi.co, qui reçoit votre adresse IP pour en déduire votre ville, seulement après votre premier geste');
    expect(privacy.en).toContain('ipapi.co, which receives your IP address to infer your city, only after your first gesture');
  });

  it('dit la durée des tâches en échec, la dictée et le contenu de l’archive', () => {
    expect(privacy.fr).toContain('**Tâches techniques en échec**');
    expect(privacy.fr).toContain('30 jours, puis suppression automatique');
    expect(privacy.en).toContain('**Failed technical tasks**');
    expect(privacy.fr).toContain('**Dictée vocale**');
    expect(privacy.fr).toContain('aucun son ne nous parvient ni n’est conservé par nous');
    expect(privacy.en).toContain('**Voice dictation**');
    expect(privacy.fr).toContain('les notes, les critères de recherche et les autres informations de travail que l’agence y ajoute n’y figurent pas : ils vous sont communiqués sur demande');
    expect(privacy.en).toContain('are provided on request to the agency concerned or to us');
  });

  it('la version des documents avance avec eux', () => {
    expect(VERSION_DOCUMENTS).toEqual({ date: '28 novembre 2026', dateEn: 'November 28, 2026' });
  });
});

/**
 * TCK-537 (AC4) — les durées du § 6 dites comme le code les applique : la fin de la relation KYC, le
 * dernier échange d'une demande de contact, la preuve du consentement et ce qu'elle contient.
 */
describe('politique de confidentialité — les durées tenues par les purges de TCK-537', () => {
  it('dit les trois règles dans les deux langues', () => {
    expect(privacy.fr).toContain('5 ans après sa fin (la fin du profil qui les porte, ou la suppression de l’agence pour son dossier de vérification)');
    expect(privacy.fr).toContain('3 ans à compter du dernier échange (le dépôt de la demande, la réponse ou le traitement le plus récent)');
    expect(privacy.fr).toContain('- **Consentements** : le temps du consentement, puis 5 ans pour pouvoir en justifier. Quand vous cochez une case d’acceptation');
    expect(privacy.fr).toContain('(le document, sa version, la date et l’adresse IP) est conservée tant que votre compte existe, puis 5 ans après sa suppression');
    expect(privacy.en).toContain('5 years after it ends (the end of the profile they belong to');
    expect(privacy.en).toContain('3 years from the last exchange (the request itself, or its latest reply or handling)');
    expect(privacy.en).toContain('is kept for as long as your account exists, then 5 years after its deletion');
    expect(privacy.en).toContain('- **Consents**: for as long as the consent applies, then 5 years so that it can be evidenced.');
  });
});

/**
 * TCK-3221 (P261.10, ADR-0131, amendement du 2026-12-23) — ce que l'assistant d'une conversation transmet : des messages
 * d'office à l'ouverture (`DemandeDesPromesses`, `CeQueVousAvezManque`), et le fichier audio d'une note vocale
 * (`TranscrireLaNoteVocale`). La politique disait « à la demande » et « aucune pièce jointe ».
 */
describe('politique de confidentialité — ce que l’assistant d’une conversation transmet', () => {
  it('dit l’envoi d’office à l’ouverture, avec le seuil du résumé, dans les deux langues', () => {
    expect(privacy.fr).toContain(
      `des messages récents leur sont transmis d’office, sans geste de sa part, pour repérer les engagements pris et, à partir de ${SEUIL_DU_RESUME} messages non lus, pour les résumer`,
    );
    expect(privacy.en).toContain(
      `recent messages are sent to them automatically, without any action on their part, to spot the commitments made and, from ${SEUIL_DU_RESUME} unread messages upwards, to summarise them`,
    );
  });

  it('dit que l’audio d’une note vocale part tel quel, et ne promet plus « aucune pièce jointe »', () => {
    expect(privacy.fr).toContain('L’enregistrement audio d’une note vocale leur est transmis tel quel pour être transcrit');
    expect(privacy.en).toContain('The audio recording of a voice note is sent to them as it is to be transcribed');
    expect(privacy.fr).toContain('aucune image ni aucun document joint n’est transmis');
    expect(privacy.en).toContain('no attached image or document is sent');
    expect(privacy.fr).not.toContain('aucune pièce jointe n’est transmise');
    expect(privacy.en).not.toContain('no attachment is sent');
  });

  it('dit ce qui est masqué, liens et question compris, et l’effacement à 30 jours', () => {
    expect(privacy.fr).toContain('les numéros de téléphone, les adresses électroniques et les liens écrits dans ces messages ou dans sa question sont masqués avant l’envoi');
    expect(privacy.en).toContain('phone numbers, email addresses and links written in these messages or in their question are masked before sending');
    expect(privacy.fr).toContain('les propositions et les transcriptions sont effacées au bout de 30 jours');
    expect(privacy.en).toContain('the suggestions and transcriptions are deleted after 30 days');
  });
});
