/**
 * TCK-3881 (P335.07) — « Profil professionnel » du prestataire pendant et après ses lectures : squelette au
 * chargement, message et « Réessayer » en panne, rien seulement quand le compte n'a pas de profil de
 * prestataire. La section rendait une page blanche dans les trois cas.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { ProfileServiceProviderSection } from '../ProfileServiceProviderSection';

const api = doublerLApi();
const PANNE = 'Une erreur est survenue';
const PROFILS = {
  data: [{ id: 'service_provider:2', type: 'service_provider', numeric_id: 2, agency_id: null, agency: null, status: 'active', created_at: null }],
  meta: { active_profile_id: 'service_provider:2', count: 1 },
};
const REGLAGES = { data: { id: 2, trades: ['plumbing'], intervention_zones: ['Dakar'], hourly_rate: null, visit_fee: null, available_slots: [] } };

const squelette = (c: HTMLElement) => c.querySelector('[data-slot="skeleton"]');

describe('<ProfileServiceProviderSection> — ses lectures (TCK-3881)', () => {
  it('réglages en panne : le message et « Réessayer », qui relit', async () => {
    api.sur('GET', '/api/me/profiles', PROFILS).refuser('GET', '/api/me/profiles/2', 500, { message: 'Server Error' });
    rendre(<ProfileServiceProviderSection />);
    const reessayer = await screen.findByRole('button', { name: 'Réessayer' });
    expect(screen.getByRole('alert')).toHaveTextContent(PANNE);

    api.sur('GET', '/api/me/profiles/2', REGLAGES);
    await userEvent.setup().click(reessayer);
    expect(await screen.findByRole('button', { name: 'Enregistrer' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('profils en panne : le message aussi, jamais une page blanche', async () => {
    api.refuser('GET', '/api/me/profiles', 500, { message: 'Server Error' });
    rendre(<ProfileServiceProviderSection />);
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });

  it('au chargement : un squelette, puis le formulaire', async () => {
    api.sur('GET', '/api/me/profiles', PROFILS).sur('GET', '/api/me/profiles/2', REGLAGES);
    const { container } = rendre(<ProfileServiceProviderSection />);
    expect(squelette(container)).not.toBeNull();
    await screen.findByRole('button', { name: 'Enregistrer' });
    expect(squelette(container)).toBeNull();
  });

  it('sans profil de prestataire : rien', async () => {
    api.sur('GET', '/api/me/profiles', { data: [], meta: { active_profile_id: null, count: 0 } });
    const { container } = rendre(<ProfileServiceProviderSection />);
    await api.auRepos();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
