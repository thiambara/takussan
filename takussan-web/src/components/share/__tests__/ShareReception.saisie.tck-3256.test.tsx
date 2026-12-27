/**
 * TCK-3256 (P270.05, ADR-0133 § 13) — le document partagé protégé : le champ prend le focus à l'arrivée, clavier ouvert,
 * et « Ouvrir le document » se pose sur le clavier au lieu de rester dessous.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { ShareReception } from '../ShareReception';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const T = fr.shareReception;
const racine = document.documentElement;
const avantMedia = window.matchMedia;
const EN_SAISIE = ['max-lg:saisie:bottom-[var(--clavier,0px)]', 'max-lg:saisie:pb-3'];

beforeEach(() => {
  window.matchMedia = ((requete: string) => ({
    matches: requete.includes('coarse'), media: requete, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = avantMedia;
});

const api = doublerLApi();

describe('TCK-3256 — le document protégé au-dessus du clavier', () => {
  it('la page s’abonne dès l’arrivée, sa barre porte le réglage, et Entrée ouvre toujours le document', async () => {
    api.refuser('GET', '/api/share/jeton-abc', 401, { message: 'Invalid password.' });
    api.sur('POST', '/api/share/jeton-abc', {
      data: { token: 'jeton-abc', document: { id: 4, name: 'Bail signé.pdf', type: 'other', size: 2048 }, expires_at: null, downloads_count: 0, max_downloads: null },
    });
    const user = userEvent.setup();
    rendre(<ShareReception token="jeton-abc" />, { compte: null });

    const champ = await screen.findByLabelText(T.passwordLabel);
    expect(champ).toHaveFocus();
    // Le focus vient au rendu, l'abonnement dans l'effet qui suit : `findBy…` peut rendre la main entre les deux.
    await waitFor(() => expect(racine.dataset.saisie).toBe('ouvert'));
    const barre = screen.getByRole('button', { name: T.submit }).parentElement!;
    // Hors saisie, sous le pouce (TCK-2514) ; en saisie, sur le clavier.
    expect(barre).toHaveClass('sticky', 'bottom-0', ...EN_SAISIE);
    expect(champ.closest('[data-slot="mot-de-passe-du-lien"]')).toHaveClass('max-lg:saisie:pb-[calc(var(--clavier,0px)+var(--spacing)*8)]');

    await user.type(champ, 'secret1234{Enter}');
    expect(await screen.findByText('Bail signé.pdf')).toBeInTheDocument();
    expect(api.appels('/api/share/jeton-abc').at(-1)).toMatchObject({ methode: 'POST', corps: { password: 'secret1234' } });
    // Le document ouvert, plus rien à taper : `<html>` est rendu propre.
    await waitFor(() => expect(racine.dataset.saisie).toBeUndefined());
  });
});
