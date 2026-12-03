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

  // TCK-3072 — un seul sous-titre pour les trois onglets (maquette `console-f13-sante`), l'en-tête porte l'heure de
  // lecture et « Relancer les sondes », et la rangée d'onglets porte ses pastilles (compteur, point).
  it.each([
    ['État', etat],
    ['Tâches en échec', echecs],
    ['Planificateur', planificateur],
  ])('%s : H1 « Santé », sous-titre commun, actions et onglets de Santé', async (_, page) => {
    const rendu = (await page.default()) as {
      props: { title: string; description: { type: { name: string }; props: { texte: string } }; actions: { type: { name: string } }; sousNavigation: { type: { name: string } } };
    };
    expect(rendu.props.title).toBe('Santé');
    // Passe de fidélité (TCK-3072) : le sous-titre porte la pastille du niveau hors `super_admin` (« Lecture »).
    expect(rendu.props.description.type.name).toBe('SousTitreDeLaSante');
    expect(rendu.props.description.props.texte).toBe('Ce qui fonctionne, ce qui ne fonctionne pas, et depuis quand.');
    expect(rendu.props.actions.type.name).toBe('ActionsDeLaSante');
    expect(rendu.props.sousNavigation.type.name).toBe('OngletsDeLaSante');
  });
});
