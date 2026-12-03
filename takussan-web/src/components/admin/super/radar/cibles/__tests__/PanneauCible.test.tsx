import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { RadarTarget, RadarTargetCriteria } from '@/types/radar';

import { PanneauCible } from '../PanneauCible';

/**
 * TCK-3067 (AC8) — le panneau d'une cible, qui n'avait aucun test propre : l'aperçu en phrase qui suit la saisie,
 * « … l'épinglera » avant de régler les critères d'une cible de la demande, et le refus d'une cible en double avec le
 * lien vers celle qui existe. Rien ne part sans le geste `platform.radar.publish`.
 */
vi.mock('@/lib/queries/referentiel-public', () => ({
  useVillesDuReferentiel: () => ({ data: { data: [] }, isLoading: false }),
  useQuartiersDuReferentiel: () => ({ data: { data: [] }, isLoading: false }),
}));

const api = doublerLApi();

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.radar.operate'] };

const SANS_CRITERE: RadarTargetCriteria = {
  cities: [], neighborhoods: [], types: [], contract: null, price_min: null, price_max: null,
  bedrooms_min: null, bedrooms_max: null, furnished: null, sites: [], max_age_days: null,
};

const DE_LA_DEMANDE: RadarTarget = {
  id: 13,
  name: 'Studios meublés au Plateau',
  origin: 'demand',
  status: 'active',
  pinned: false,
  criteria: { ...SANS_CRITERE, types: ['studio'], contract: 'rent', furnished: true },
  demand_count: 31,
  matches_count: 12,
  last_matched_at: null,
  created_at: '2026-11-21T03:40:00+00:00',
};

describe('Le panneau d’une cible (TCK-3067, AC8)', () => {
  it('l’aperçu se lit en phrase et suit la saisie', async () => {
    const user = userEvent.setup();
    rendre(<PanneauCible open onOpenChange={() => {}} />, { gestes: SUPER });

    const panneau = await screen.findByTestId('radar-cible-panneau');
    const apercu = within(panneau).getByTestId('radar-cible-apercu');
    expect(apercu).toHaveTextContent('Aucun critère pour l’instant');

    await user.click(within(panneau).getByRole('button', { name: 'Villa' }));
    expect(apercu).toHaveTextContent('Villa');
    const meuble = within(panneau).getByRole('group', { name: 'Meublé' });
    await user.click(within(meuble).getByRole('button', { name: 'Oui' }));
    expect(apercu).toHaveTextContent('Villa · meublé');
  });

  it('régler les critères d’une cible de la demande : « … l’épinglera » le dit avant d’enregistrer', async () => {
    const user = userEvent.setup();
    rendre(<PanneauCible open onOpenChange={() => {}} cible={DE_LA_DEMANDE} />, { gestes: SUPER });

    const panneau = await screen.findByTestId('radar-cible-panneau');
    // Le nom seul ne change aucun critère : rien à dire.
    expect(within(panneau).queryByTestId('radar-cible-epinglera')).toBeNull();
    await user.click(within(panneau).getByRole('button', { name: 'Villa' }));
    expect(await within(panneau).findByTestId('radar-cible-epinglera')).toHaveTextContent('l’épinglera');
  });

  it('une cible en double : le refus se lit, avec le lien vers la cible existante', async () => {
    api.refuser('POST', '/api/admin/radar/targets', 422, { code: 'radar.targets.duplicate', message: 'x', params: { target_id: 12 } });
    const user = userEvent.setup();
    rendre(<PanneauCible open onOpenChange={() => {}} />, { gestes: SUPER });

    const panneau = await screen.findByTestId('radar-cible-panneau');
    await user.type(within(panneau).getByLabelText('Nom'), 'Doublon');
    await user.click(within(panneau).getByRole('button', { name: 'Créer la cible' }));

    const zone = await within(panneau).findByTestId('radar-cible-refus');
    expect(zone).toHaveTextContent('Une cible porte déjà exactement ces critères.');
    expect(zone).not.toHaveTextContent('radar.targets');
    expect(within(zone).getByRole('link', { name: 'Voir la cible existante' })).toHaveAttribute('href', '/super-admin/radar/targets/12');
    await waitFor(() => expect(api.appels('/api/admin/radar/targets')).toHaveLength(1));
    expect(api.appels('/api/admin/radar/targets')[0].corps).toMatchObject({ name: 'Doublon' });
  });

  it('sans le geste `platform.radar.publish` : aucun panneau, aucune requête', async () => {
    rendre(<PanneauCible open onOpenChange={() => {}} />, { gestes: SUPPORT });

    await api.auRepos();
    expect(screen.queryByTestId('radar-cible-panneau')).toBeNull();
    expect(api.appels()).toHaveLength(0);
  });
});
