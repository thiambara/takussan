import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { WizardDraftsBanner } from '@/components/wizard/WizardDraftsBanner';
import frMessages from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * P305.09 (TCK-3599) — un agent suspendu ou retiré garde son brouillon d'assistant (90 jours) ; le bandeau lui
 * promettait « 1 démarche en cours », dont le lien le renvoyait à l'accueil. `GET /api/me/profiles` ne rend que les
 * profils actifs : c'est la liste que lit aussi la page de l'assistant.
 */
const api = doublerLApi();
const B = frMessages.wizardDrafts.banner;

const brouillon = (key: string) => ({ id: 1, key, step: 1, data: { bio: 'Dix ans à Dakar' }, updated_at: null });
const profil = (type: string, numeric_id: number) => ({ id: `${type}:${numeric_id}`, type, numeric_id, agency_id: 1, status: 'active', created_at: null });

function servir(cles: string[], profils: ReturnType<typeof profil>[]) {
  api.sur('GET', '/api/me/wizard-drafts', { data: cles.map(brouillon) });
  api.sur('GET', '/api/me/profiles', { data: profils, meta: { active_profile_id: null, count: profils.length } });
}

describe('<WizardDraftsBanner> — le brouillon d’un profil qui n’est plus actif', () => {
  it.each(['agent-onboarding-4', 'owner-onboarding-4', 'sp-onboarding-4'])('%s sans son profil : aucune démarche proposée', async (cle) => {
    servir([cle], []);
    rendre(<WizardDraftsBanner />);

    await api.auRepos();
    expect(screen.queryByRole('region', { name: B.ariaLabel })).not.toBeInTheDocument();
    // Il n'est pas supprimé : un agent réactivé le retrouve.
    expect(api.appels().every((a) => a.methode === 'GET')).toBe(true);
  });

  it.each([
    ['agent-onboarding-4', 'agent', '/onboarding/agent?agent=4'],
    ['owner-onboarding-4', 'owner', '/onboarding/owner?owner=4'],
    ['sp-onboarding-4', 'service_provider', '/onboarding/service-provider?sp=4'],
  ])('%s avec son profil actif : la démarche reste proposée', async (cle, type, lien) => {
    servir([cle], [profil(type, 4)]);
    rendre(<WizardDraftsBanner />);
    expect(await screen.findByRole('link')).toHaveAttribute('href', lien);
  });

  it('un profil du même numéro mais d’un autre type ne suffit pas ; les autres démarches restent comptées', async () => {
    servir(['agent-onboarding-4', 'host-individual-wizard'], [profil('owner', 4)]);
    rendre(<WizardDraftsBanner />);
    expect(await screen.findByText('Vous avez 1 démarche en cours.')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/onboarding/host');
  });

  it('les profils illisibles : la démarche reste proposée, on ne cache pas une saisie sur une panne', async () => {
    api.sur('GET', '/api/me/wizard-drafts', { data: [brouillon('agent-onboarding-4')] });
    api.refuser('GET', '/api/me/profiles', 500, { code: 'server_error', message: 'x' });
    rendre(<WizardDraftsBanner />);
    expect(await screen.findByRole('link')).toHaveAttribute('href', '/onboarding/agent?agent=4');
  });
});
