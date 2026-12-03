/**
 * TCK-3073 (AC7) — les trois onglets de Santé portent le même H1 « Santé » ; le `<title>` (`generateMetadata`) dit
 * l'onglet. Lu dans le vrai dictionnaire `fr` : une clé mal écrite rendrait son chemin.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
// La garde de page (TCK-3037) a ses propres tests : ici, l'opérateur porte le geste.
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => null }));

const etat = await import('../health/page');
const echecs = await import('../jobs/page');
const planificateur = await import('../scheduler/page');

describe('Santé — titres des trois onglets (TCK-3073, AC7)', () => {
  it.each([
    ['État', etat, 'Santé · Console Takussan'],
    ['Tâches en échec', echecs, 'Tâches en échec · Console Takussan'],
    ['Planificateur', planificateur, 'Planificateur · Console Takussan'],
  ])('%s : <title> « %s »', async (_, page, titre) => {
    expect((await page.generateMetadata()).title).toBe(titre);
  });

  it.each([
    ['État', etat, 'État des dépendances — base, cache, stockage, envois — et files de tâches.'],
    ['Tâches en échec', echecs, 'Ce qui a échoué, la trace complète, et le rejeu.'],
    ['Planificateur', planificateur, 'Tâches planifiées et dernières exécutions.'],
  ])('%s : H1 « Santé » et son sous-titre', async (_, page, sousTitre) => {
    const rendu = (await page.default()) as { props: { title: string; description: string; sousNavigation: boolean } };
    expect(rendu.props.title).toBe('Santé');
    expect(rendu.props.description).toBe(sousTitre);
    expect(rendu.props.sousNavigation).toBe(true);
  });
});
