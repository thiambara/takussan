import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { FeuilleSansCompte } from '../FeuilleSansCompte';

/** TCK-3998 (P340.08, 2) — au second facteur de la feuille de publication, les deux gestes de la connexion (TCK-3630). */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/contact-preferences', () => ({ updateContactPreferencesAction: vi.fn() }));

const api = doublerLApi();
const DEMANDER = '/api/auth/phone/request-code';

beforeEach(() => {
  api.sur('POST', DEMANDER, { data: { retry_after: 1 } }, 202);
  api.sur('POST', '/api/auth/phone/verify-code', { requires_2fa: true });
});

async function jusquAuSecondFacteur() {
  rendre(<FeuilleSansCompte ouverte onFermer={vi.fn()} rappel={null} envoi={false} onEmail={vi.fn()} onPublier={vi.fn()} />, { compte: null });
  fireEvent.change(await screen.findByLabelText('Votre numéro'), { target: { value: '771234567' } });
  fireEvent.click(screen.getByRole('button', { name: 'Recevoir un code' }));
  await waitFor(() => expect(document.querySelector('#feuille-code')).not.toBeNull());
  for (const [id, valeur] of [['feuille-code', '654321'], ['feuille-prenom', 'Awa'], ['feuille-nom', 'Diop']] as const)
    fireEvent.change(document.querySelector(`#${id}`)!, { target: { value: valeur } });
  fireEvent.click(screen.getByRole('button', { name: 'Publier mon annonce' }));
  await screen.findByLabelText('Code à 6 chiffres');
}

describe('TCK-3998 — le second facteur de la feuille de publication', () => {
  it('« Renvoyer le code », le délai passé, renvoie un SMS et ramène au code', async () => {
    await jusquAuSecondFacteur();
    const renvoi = await screen.findByRole('button', { name: 'Renvoyer le code' });
    await waitFor(() => expect(renvoi).toBeEnabled());
    await act(async () => {
      fireEvent.click(renvoi);
    });
    expect(api.appels(DEMANDER)).toHaveLength(2);
    expect(document.querySelector('#feuille-code')).toHaveValue('');
  });

  it('« Changer de numéro » ramène au numéro, encore écrit', async () => {
    await jusquAuSecondFacteur();
    fireEvent.click(screen.getByRole('button', { name: 'Changer de numéro' }));
    expect(screen.getByLabelText('Votre numéro')).toHaveValue('771234567');
  });
});
