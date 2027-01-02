import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { withIntl } from '@/test/intl';
import { LISTES_PAR_SECTION, listePour } from '@/lib/navigation/app-sections';

/**
 * AC2 — l'introuvable du tableau de bord (TCK-382).
 *
 * ⚠ Ce que ce fichier NE peut PAS prouver, et qu'il ne faut donc pas lire dans son vert : que
 * l'écran est rendu **dans le shell**, barre latérale comprise. Cela dépend de l'endroit où Next
 * insère la frontière `not-found`, et aucun harnais jsdom ne monte le routeur de Next. La
 * question a été tranchée par MESURE, pas par déduction : sonde jetable sur `next dev` (Next
 * 16.3.1) le 2026-08-27, deux couches de layouts au-dessus d'un `notFound()` —
 *
 *     GET /sonde-404/nu  →  404  ·  le layout du segment portant not-found.tsx REND
 *                              ·  le layout PLUS PROFOND rend aussi
 *
 * — d'où le placement du fichier sous `app/`, dont `layout.tsx` monte `AppShell`. La sonde a été
 * supprimée ; le relevé vit dans le docblock de `not-found.tsx` et dans le rapport du ticket.
 */
const APP = join(dirname(fileURLToPath(import.meta.url)), '..');

const usePathnameMock = vi.fn<() => string>();
vi.mock('next/navigation', () => ({ usePathname: () => usePathnameMock() }));

// Import dynamique : `vi.mock` doit être posé avant que le module ne lise `usePathname`.
// TCK-2619 — `not-found.tsx` est un composant serveur ASYNCHRONE (il lit le compte pour nommer le
// retour) : jsdom rend son corps, `CorpsDeLIntrouvable` ; le câblage est éprouvé par
// `introuvable-aller-a.tck-2619.test.tsx`.
const { CorpsDeLIntrouvable } = await import('../CorpsDeLIntrouvable');
const AppNotFound = () => <CorpsDeLIntrouvable aujourdhui={false} />;

beforeEach(() => {
  usePathnameMock.mockReset();
});

/** TCK-4105 — les liens de secours se chargent à la demande : le rendu attend leurs modules. */
async function monter(ui: Parameters<typeof render>[0]) {
  render(ui);
  await act(async () => {
    await vi.dynamicImportSettled();
  });
}

describe('TCK-382 / AC2 — l’écran introuvable', () => {
  it('dit l’absence sans affirmer laquelle des deux causes, et n’offre AUCUNE reprise', async () => {
    usePathnameMock.mockReturnValue('/app/leases/999');
    await monter(withIntl(<AppNotFound />));

    // TCK-2619 — le titre de la page dit « Page introuvable » (l'onglet garde « Introuvable »).
    expect(screen.getByRole('heading', { level: 1, name: 'Page introuvable' })).toBeInTheDocument();
    // Les deux causes — objet absent, objet hors agence — sont couvertes, aucune n'est affirmée.
    expect(
      screen.getByText(/n.existe pas, ou il ne relève pas de votre agence/),
    ).toBeInTheDocument();
    // Un « réessayer » ferait de l'absence une panne. `error.tsx` en a un ; celui-ci n'en a pas.
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(/[Rr]éessayer/)).not.toBeInTheDocument();
  });

  it('ramène vers la LISTE dont l’objet manquant relève', async () => {
    usePathnameMock.mockReturnValue('/app/leases/999');
    await monter(withIntl(<AppNotFound />));

    const versLaListe = screen.getByRole('link', { name: 'Revenir à la liste' });
    expect(versLaListe).toHaveAttribute('href', '/app/leases');
    expect(screen.getByRole('link', { name: 'Retour à l’accueil' })).toHaveAttribute('href', '/app');
  });

  it('change de liste avec la section — le lien n’est pas figé', async () => {
    // Non-vacuité du test précédent : un `href="/app/leases"` codé en dur le passerait aussi.
    usePathnameMock.mockReturnValue('/app/properties/42');
    await monter(withIntl(<AppNotFound />));
    expect(screen.getByRole('link', { name: 'Revenir à la liste' })).toHaveAttribute(
      'href',
      '/app/properties',
    );
  });

  it('n’invente pas de liste pour une section inconnue', async () => {
    // Proposer `/app/<inconnu>` comme remède à un introuvable, c'est en offrir un second.
    usePathnameMock.mockReturnValue('/app/section-qui-nexiste-pas/7');
    await monter(withIntl(<AppNotFound />));
    expect(screen.queryByRole('link', { name: 'Revenir à la liste' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à l’accueil' })).toBeInTheDocument();
  });

  it('rend le libellé de la langue active', async () => {
    usePathnameMock.mockReturnValue('/app/leases/999');
    await monter(withIntl(<AppNotFound />, 'en'));
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the list' })).toBeInTheDocument();
  });
});

describe('TCK-382 — l’écran introuvable est rendu par le SERVEUR', () => {
  it('not-found.tsx n’est pas un module client', () => {
    // ⚠ Ce cliquet ne garde PLUS un rendu HTML : mesuré le 2026-11-14 (TCK-2740, `next build` +
    // `next start`, sonde hors de `/app` comprise), une 404 de `notFound()` est servie en document
    // d'erreur au corps vide, que l'introuvable soit serveur ou client. Le relevé du 2026-08-27 qui
    // disait le contraire est démenti. Il garde la structure serveur (aucune lecture client avant le
    // premier rendu), cf. le docblock de `not-found.tsx`.
    //
    // Ce test lit une directive, pas un rendu : jsdom ne peut pas observer le HTML que Next
    // produit. C'est un cliquet sur la CAUSE, comme
    // `[locale]/(public)/__tests__/pas-de-frontiere-de-suspension.test.ts`.
    const source = readFileSync(join(APP, 'not-found.tsx'), 'utf8');
    expect(source.split('\n').slice(0, 3).join('\n')).not.toMatch(/['"]use client['"]/);
  });

  it('TCK-2619 — le corps, le champ et le retour à l’accueil sont SERVEUR ; la liste seule est client', () => {
    // Le champ « Aller à… » (AC5) et le retour principal vivent dans un module sans directive, et la
    // moitié client (les pages proposées) n'y rend ni champ ni retour. Aucun n'est dans le HTML du 404
    // (TCK-2740, ci-dessus) : la répartition reste, pas la promesse de rendu serveur.
    const corps = readFileSync(join(APP, 'CorpsDeLIntrouvable.tsx'), 'utf8');
    expect(corps.split('\n').slice(0, 3).join('\n')).not.toMatch(/['"]use client['"]/);
    expect(corps).toContain('data-slot="aller-a-dans-la-page"');
    expect(corps).toContain('data-slot="retour-a-l-accueil"');
    const secours = readFileSync(join(APP, 'SecoursDeLIntrouvable.tsx'), 'utf8');
    expect(secours.split('\n')[0]).toMatch(/['"]use client['"]/);
    expect(secours).not.toContain('<input');
    expect(secours).not.toContain('retour-a-l-accueil');
  });

  it('les morceaux client sont le raccourci contextuel et (TCK-2619) les secours : jamais la page', () => {
    // Non-vacuité : si `RetourVersLaListe` cessait d'être client, `usePathname()` casserait —
    // et l'assertion ci-dessus resterait verte en ayant supprimé la fonctionnalité.
    const source = readFileSync(join(APP, 'RetourVersLaListe.tsx'), 'utf8');
    expect(source.split('\n')[0]).toMatch(/['"]use client['"]/);
    expect(source).toContain('usePathname');
  });
});

describe('TCK-382 — la table des listes ne peut pas se périmer', () => {
  // ⚠ Tout segment DYNAMIQUE, pas seulement `[id]`. La version d'origine testait le nom
  // littéral `[id]` : une route de détail nommée `[slug]` — convention déjà employée par
  // `(public)/properties/[slug]` — ou `[factureId]` passait au vert sans chemin de retour.
  const estDynamique = (nom: string) => /^\[.+\]$/.test(nom);
  const sectionsAvecDetail = readdirSync(APP, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name !== '__tests__')
    .filter((e) =>
      readdirSync(join(APP, e.name), { withFileTypes: true })
        .some((enfant) => enfant.isDirectory() && estDynamique(enfant.name)))
    .map((e) => e.name)
    .sort();

  it('relève des sections à segment dynamique (non-vacuité)', () => {
    expect(sectionsAvecDetail.length).toBeGreaterThanOrEqual(6);
  });

  it('toute section portant un [id] a sa liste dans la table', () => {
    const absentes = sectionsAvecDetail.filter((s) => !(s in LISTES_PAR_SECTION));
    expect(absentes, `sections sans chemin de retour : ${absentes.join(', ')}`).toEqual([]);
  });

  /**
   * Une URL ne se lit pas comme un chemin de disque : un GROUPE de routes `(nom)` est un
   * répertoire réel qui ne consomme AUCUN segment d'URL.
   *
   * TCK-426 en a posé trois — `app/(accueil)`, `leases/(liste)`, `maintenance/(liste)` — pour
   * sortir des pages de la portée d'un `loading.tsx` qui leur volait leur statut HTTP. La
   * version précédente de ce test faisait `join(APP, href.replace('/app/', ''), 'page.tsx')` et
   * déclarait donc `/app/leases` et `/app/maintenance` mortes alors qu'elles n'ont jamais cessé
   * d'être servies. *Un test qui traduit une URL en chemin de fichier doit connaître les
   * conventions du routeur, sinon il mesure l'arborescence et prétend mesurer le produit.*
   */
  function servieParUnePage(href: string): boolean {
    const segments = href.replace('/app', '').split('/').filter(Boolean);
    const descendre = (dossier: string, reste: string[]): boolean => {
      if (!existsSync(dossier)) return false;
      if (reste.length === 0 && existsSync(join(dossier, 'page.tsx'))) return true;
      // Un groupe de routes ne consomme aucun segment : on y descend à `reste` INCHANGÉ, et à
      // TOUS les niveaux — y compris quand il ne reste plus de segment à consommer. C'est ce
      // dernier cas que `leases/(liste)/page.tsx` réclame, et la première version de cette
      // fonction l'avait oublié.
      const groupes = readdirSync(dossier, { withFileTypes: true })
        .filter((e) => e.isDirectory() && /^\(.*\)$/.test(e.name));
      if (groupes.some((e) => descendre(join(dossier, e.name), reste))) return true;
      if (reste.length === 0) return false;
      const [tete, ...queue] = reste;
      return descendre(join(dossier, tete), queue);
    };
    return descendre(APP, segments);
  }

  it('toute destination de la table existe sur le disque', () => {
    const mortes = Object.entries(LISTES_PAR_SECTION)
      .filter(([, href]) => !servieParUnePage(href))
      .map(([section, href]) => `${section} -> ${href}`);
    expect(mortes, `destinations inexistantes : ${mortes.join(', ')}`).toEqual([]);
  });

  it('la résolution par groupe de routes ne rend pas le test complaisant', () => {
    // Le pendant : si `servieParUnePage` rendait `true` trop facilement, le test ci-dessus
    // passerait au vert sur une table périmée — exactement ce qu'il existe pour empêcher.
    expect(servieParUnePage('/app/leases')).toBe(true);
    expect(servieParUnePage('/app/nimporte-quoi')).toBe(false);
    expect(servieParUnePage('/app/leases/nimporte-quoi')).toBe(false);
  });

  it('listePour ignore ce qui n’est pas sous /app', () => {
    expect(listePour('/super-admin/properties/9')).toBeNull();
    expect(listePour('/app')).toBeNull();
    expect(listePour(null)).toBeNull();
  });
});
