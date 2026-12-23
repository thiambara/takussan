import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { EXTRACTED, fiche, rendreFiche } from './support';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/radar/1',
}));

Element.prototype.scrollIntoView = vi.fn();

const api = doublerLApi();

beforeEach(() => {
  navigationDeTest.reinitialiser();
});

/** Revue finale : la ponctuation d'un libellé appartient à sa langue (« : » français, « : » collé en anglais). */
const SANS_PASSAGE = fiche({
  extracted: { ...EXTRACTED, title: { value: 'Appartement F3', confidence: 'high', evidence: 'introuvable dans la source', flags: [] } },
});

describe('ponctuation par langue (TCK-2387)', () => {
  it('en anglais, ni « Make advertiser : » ni « Cited passage : » ni « chosen, to be saved : »', async () => {
    const { user } = await rendreFiche(api, SANS_PASSAGE, { locale: 'en' });

    expect(screen.getByRole('button', { name: 'Make advertiser: +221771234567' })).toBeInTheDocument();
    expect(screen.getByTestId('champ-title').textContent).toContain('Cited passage: introuvable dans la source');

    await user.click(screen.getByRole('button', { name: /Almadies \(Dakar\)/ }));
    expect(screen.getByTestId('radar-neighborhood-link')).toHaveTextContent('Neighborhood chosen, to be saved: Almadies');
    expect(document.body.textContent).not.toMatch(/Make advertiser :|Cited passage :|saved :/);
  });

  it('en français, l\'espace avant les deux-points reste', async () => {
    const { user } = await rendreFiche(api, SANS_PASSAGE, { locale: 'fr' });

    expect(screen.getByRole('button', { name: 'En faire l’annonceur : +221771234567' })).toBeInTheDocument();
    expect(screen.getByTestId('champ-title').textContent).toContain('Passage cité : introuvable dans la source');

    await user.click(screen.getByRole('button', { name: /Almadies \(Dakar\)/ }));
    expect(screen.getByTestId('radar-neighborhood-link')).toHaveTextContent('Quartier choisi, à enregistrer : Almadies');
  });
});
