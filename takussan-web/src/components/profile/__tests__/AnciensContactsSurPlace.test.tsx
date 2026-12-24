/**
 * TCK-3328 (P278.06) — le profil propose de remplacer l'ancien numéro sur les contacts saisis à la main ; il n'écrit rien
 * sans la personne, et attend que le nouveau numéro soit vérifié.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { AnciensContactsSurPlace } from '../AnciensContactsSurPlace';

const api = doublerLApi();
const CHEMIN = '/api/me/former-phone-contacts';
const CONTACTS = {
  data: [
    { id: 1, label: 'Bureau', phone: '+221770000901', property: { id: 7, title: 'Villa à Ngor' } },
    { id: 2, label: null, phone: '+221770000901', property: { id: 8, title: 'Studio au Plateau' } },
  ],
};
const compte = (verifie: boolean) => ({
  utilisateur: { id: 1, roles: ['owner'], phone: '+221770000902', phone_verified_at: verifie ? '2026-12-23T00:00:00Z' : null },
});

describe('<AnciensContactsSurPlace>', () => {
  it('nomme les annonces, et remplace par le nouveau numéro au geste seulement', async () => {
    let reste: object = CONTACTS;
    api.sur('GET', CHEMIN, () => reste);
    api.sur('POST', `${CHEMIN}/replace`, () => {
      reste = { data: [] };
      return reste;
    });
    rendre(<AnciensContactsSurPlace />, { compte: compte(true) });

    expect(await screen.findByRole('heading', { name: '2 annonces portent encore votre ancien numéro en contact sur place' })).toBeInTheDocument();
    expect(screen.getByText('Villa à Ngor · Bureau · +221 77 000 09 01')).toBeInTheDocument();
    expect(api.appels(`${CHEMIN}/replace`)).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: 'Remplacer par +221 77 000 09 02' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Numéro remplacé sur vos annonces.');
    expect(screen.queryByTestId('anciens-contacts-sur-place')).toBeNull();
  });

  it('nouveau numéro non vérifié : le remplacement attend, garder reste possible', async () => {
    let reste: object = { data: [CONTACTS.data[0]] };
    api.sur('GET', CHEMIN, () => reste);
    api.sur('DELETE', CHEMIN, () => {
      reste = { data: [] };
      return reste;
    });
    rendre(<AnciensContactsSurPlace />, { compte: compte(false) });

    expect(await screen.findByText('Vérifiez votre nouveau numéro pour le mettre à la place de l’ancien.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remplacer/ })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Garder l’ancien numéro' }));
    await waitFor(() => expect(screen.queryByTestId('anciens-contacts-sur-place')).toBeNull());
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('aucun contact à l’ancien numéro : rien', async () => {
    api.sur('GET', CHEMIN, { data: [] });
    const { container } = rendre(<AnciensContactsSurPlace />, { compte: compte(true) });
    await waitFor(() => expect(api.appels(CHEMIN)).toHaveLength(1));
    expect(container).toBeEmptyDOMElement();
  });

  it('lecture en échec : la panne se dit, et « Réessayer » relit', async () => {
    api.refuser('GET', CHEMIN, 500, { message: 'Server Error' });
    rendre(<AnciensContactsSurPlace />, { compte: compte(true) });

    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    api.sur('GET', CHEMIN, CONTACTS);
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByTestId('anciens-contacts-sur-place')).toBeInTheDocument();
  });
});
