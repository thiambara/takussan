import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { RadarTarget, RadarTargetCriteria } from '@/types/radar';

import { PanneauCible } from '../PanneauCible';

/**
 * TCK-3067 — le panneau d'une cible : AC8 (l'aperçu en phrase qui suit la saisie, « … l'épinglera » avant de régler
 * les critères d'une cible de la demande, le refus d'une cible en double avec le lien vers celle qui existe, rien sans
 * le geste `platform.radar.publish`), puis le formulaire de la maquette a-4 (lot fidélité 5) : le corps envoyé, le nom
 * exigé, un refus de validation lu par son code, les sites avec leur état, et ce qu'une cible enregistrée porte hors
 * des choix courts de la maquette (un plafond de chambres, un type replié) qui se lit et ne se perd pas.
 */
vi.mock('@/lib/queries/referentiel-public', () => ({
  useVillesDuReferentiel: () => ({ data: { data: [{ id: 41, name: 'Dakar' }, { id: 7, name: 'Thiès' }] }, isLoading: false }),
  useQuartiersDuReferentiel: (villeId: number | null) => ({
    data: {
      data: villeId === 41
        ? [{ id: 1, name: 'Ngor', status: 'approved' }, { id: 2, name: 'Almadies', status: 'approved' }, { id: 3, name: 'Ngor Plage', status: 'pending' }]
        : villeId === 7 ? [{ id: 9, name: 'Randoulène', status: 'approved' }] : [],
    },
    isLoading: false,
  }),
}));

const api = doublerLApi();
api.sur('GET', '/api/admin/radar/crawl/sources', {
  data: [
    { id: 1, site: 'expat_dakar', enabled: true },
    { id: 2, site: 'coinafrique', enabled: false },
  ],
});

// Le manque de l'offre de l'observatoire : Ngor manque le plus, Almadies aussi ; un quartier hors de la cible n'est pas nommé.
api.sur('GET', '/api/admin/radar/observatory', {
  data: {
    supply_gap: [
      { neighborhood: { id: 5, name: 'Médina' }, radar_online: 80, catalog_public: 1, gap: 79 },
      { neighborhood: { id: 1, name: 'Ngor' }, radar_online: 42, catalog_public: 3, gap: 39 },
    ],
  },
  meta: { confirm_runs: 2 },
});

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

const CREEE: RadarTarget = {
  id: 21, name: 'Villas à louer', origin: 'operator', status: 'active', pinned: false,
  criteria: { ...SANS_CRITERE, types: ['villa'], contract: 'rent', price_max: 2_500_000 },
  demand_count: null, matches_count: 0, last_matched_at: null, created_at: '2026-12-04T09:00:00+00:00',
} as RadarTarget;

async function ouvrir(props: Partial<Parameters<typeof PanneauCible>[0]> = {}) {
  rendre(<PanneauCible open onOpenChange={() => {}} {...props} />, { gestes: SUPER });
  return screen.findByTestId('radar-cible-panneau');
}

describe('Le panneau d’une cible (TCK-3067, AC8)', () => {
  it('l’aperçu se lit en phrase et suit la saisie ; sans quartier, l’observatoire n’est pas lu', async () => {
    const user = userEvent.setup();
    const panneau = await ouvrir();
    const apercu = within(panneau).getByTestId('radar-cible-apercu');
    expect(apercu).toHaveTextContent('Aucun critère pour l’instant');

    await user.click(within(panneau).getByRole('button', { name: 'Villa' }));
    expect(apercu).toHaveTextContent('Villa');
    await user.click(within(panneau).getByRole('button', { name: 'Location' }));
    expect(apercu).toHaveTextContent('Villa · location');
    await api.auRepos();
    expect(api.appels('/api/admin/radar/observatory')).toHaveLength(0);
    expect(within(panneau).queryByTestId('radar-cible-manque')).toBeNull();
  });

  it('régler les critères d’une cible de la demande : « … l’épinglera » le dit avant d’enregistrer', async () => {
    const user = userEvent.setup();
    const panneau = await ouvrir({ cible: DE_LA_DEMANDE });
    // Le nom seul ne change aucun critère : rien à dire.
    expect(within(panneau).queryByTestId('radar-cible-epinglera')).toBeNull();
    await user.click(within(panneau).getByRole('button', { name: 'Villa' }));
    expect(await within(panneau).findByTestId('radar-cible-epinglera')).toHaveTextContent('l’épinglera');
  });

  it('une cible en double : le refus se lit, avec le lien vers la cible existante', async () => {
    api.refuser('POST', '/api/admin/radar/targets', 422, { code: 'radar.targets.duplicate', message: 'x', params: { target_id: 12 } });
    const user = userEvent.setup();
    const panneau = await ouvrir();
    await user.click(within(panneau).getByRole('button', { name: 'Villa' }));
    await user.click(within(panneau).getByRole('button', { name: 'Poser la cible' }));

    const zone = await within(panneau).findByTestId('radar-cible-refus');
    expect(zone).toHaveTextContent('Une cible porte déjà exactement ces critères.');
    expect(zone).not.toHaveTextContent('radar.targets');
    expect(within(zone).getByRole('link', { name: 'Voir la cible existante' })).toHaveAttribute('href', '/super-admin/radar/targets/12');
    await waitFor(() => expect(api.appels('/api/admin/radar/targets')).toHaveLength(1));
    expect(api.appels('/api/admin/radar/targets')[0].corps).toMatchObject({ name: 'Villas' });
  });

  it('sans le geste `platform.radar.publish` : aucun panneau, aucune requête', async () => {
    rendre(<PanneauCible open onOpenChange={() => {}} />, { gestes: SUPPORT });

    await api.auRepos();
    expect(screen.queryByTestId('radar-cible-panneau')).toBeNull();
    expect(api.appels()).toHaveLength(0);
  });
});

describe('Le formulaire « Nouvelle cible » de la maquette a-4 (lot fidélité 5)', () => {
  it('soumission : sans champ « Nom », « Poser la cible » envoie le nom dérivé et les onze critères, puis ferme et rend la cible', async () => {
    api.sur('POST', '/api/admin/radar/targets', { data: CREEE }, 201);
    const fermer = vi.fn();
    const enregistree = vi.fn();
    const user = userEvent.setup();
    const panneau = await ouvrir({ onOpenChange: fermer, onEnregistree: enregistree });

    // Option b de la session : la création n'a pas de champ « Nom » (maquette a-4).
    expect(within(panneau).queryByLabelText('Nom')).toBeNull();
    await user.click(within(panneau).getByRole('button', { name: 'Villa' }));
    await user.click(within(panneau).getByRole('button', { name: 'Location' }));
    await user.type(within(panneau).getByLabelText('Prix maximum'), '2500000');
    await user.click(within(panneau).getByRole('checkbox', { name: /Expat-Dakar/ }));
    await user.click(within(panneau).getByRole('button', { name: 'Poser la cible' }));

    await waitFor(() => expect(enregistree).toHaveBeenCalledWith(expect.objectContaining({ id: 21 })));
    expect(fermer).toHaveBeenCalledWith(false);
    const [appel] = api.appels('/api/admin/radar/targets');
    expect(appel.methode).toBe('POST');
    expect(appel.corps).toEqual({
      name: 'Villas à louer',
      criteria: {
        ...SANS_CRITERE,
        types: ['villa'],
        contract: 'rent',
        price_max: 2_500_000,
        sites: ['expat_dakar'],
      },
    });
  });

  it('champ requis : sans critère, pas de nom à dériver — « Poser la cible » reste éteint et rien ne part', async () => {
    const user = userEvent.setup();
    const panneau = await ouvrir();
    const poser = within(panneau).getByRole('button', { name: 'Poser la cible' });
    expect(poser).toBeDisabled();
    await user.click(poser);
    await api.auRepos();
    expect(api.appels('/api/admin/radar/targets')).toHaveLength(0);

    await user.click(within(panneau).getByRole('button', { name: 'Terrain' }));
    expect(poser).toBeEnabled();
  });

  it('au réglage, le champ « Nom » est là, exigé, et renomme la cible', async () => {
    api.sur('PATCH', '/api/admin/radar/targets/13', { data: { ...DE_LA_DEMANDE, name: 'Studios au Plateau' } });
    const user = userEvent.setup();
    const panneau = await ouvrir({ cible: DE_LA_DEMANDE });
    const nom = within(panneau).getByLabelText('Nom');
    expect(nom).toBeRequired();
    expect(nom).toHaveValue('Studios meublés au Plateau');
    const enregistrer = within(panneau).getByRole('button', { name: 'Enregistrer' });
    await user.clear(nom);
    expect(enregistrer).toBeDisabled();
    await user.type(nom, 'Studios au Plateau');
    await user.click(enregistrer);
    await waitFor(() => expect(api.appels('/api/admin/radar/targets/13')).toHaveLength(1));
    expect(api.appels('/api/admin/radar/targets/13')[0].corps).toEqual({ name: 'Studios au Plateau' });
  });

  it('validation : un refus de l’API se lit par son code, jamais brut', async () => {
    api.refuser('POST', '/api/admin/radar/targets', 422, { code: 'radar.targets.empty_criteria', message: 'x' });
    const user = userEvent.setup();
    const panneau = await ouvrir();
    await user.click(within(panneau).getByRole('button', { name: 'Vente' }));
    await user.click(within(panneau).getByRole('button', { name: 'Poser la cible' }));

    const zone = await within(panneau).findByTestId('radar-cible-refus');
    expect(zone).toHaveTextContent('Choisissez au moins un critère');
    expect(zone).not.toHaveTextContent('radar.targets');
  });

  it('les sites qui la lisent disent leur état : allumé, ou éteint et ce que ça implique', async () => {
    const panneau = await ouvrir();
    expect(await within(panneau).findByText('· allumé')).toBeInTheDocument();
    expect(within(panneau).getByText('· éteint : ne lira rien tant qu’il n’est pas allumé')).toBeInTheDocument();
    expect(within(panneau).getByText('Aucun site coché : tous les sites allumés la lisent.')).toBeInTheDocument();
  });

  it('une cible enregistrée hors des choix courts : plafond de chambres et type replié se lisent, et ne partent pas changés', async () => {
    const regle: RadarTarget = {
      ...DE_LA_DEMANDE,
      origin: 'operator',
      criteria: { ...SANS_CRITERE, types: ['office'], bedrooms_min: 2, bedrooms_max: 4, max_age_days: 45 },
    };
    api.sur('PATCH', '/api/admin/radar/targets/13', { data: { ...regle, name: 'Bureaux' } });
    const user = userEvent.setup();
    const panneau = await ouvrir({ cible: regle });

    expect(within(panneau).getByRole('button', { name: 'Bureau' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(panneau).getByText('2 à 4')).toBeInTheDocument();
    expect(within(panneau).getByText('Moins de 45 jours')).toBeInTheDocument();

    const nom = within(panneau).getByLabelText('Nom');
    await user.clear(nom);
    await user.type(nom, 'Bureaux');
    await user.click(within(panneau).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(api.appels('/api/admin/radar/targets/13')).toHaveLength(1));
    // Rien des critères n'a changé : seul le nom part.
    expect(api.appels('/api/admin/radar/targets/13')[0].corps).toEqual({ name: 'Bureaux' });
  });

  it('les lieux : un quartier de la ville ouverte se tape et devient un jeton ; une ville s’ouvre sans s’ajouter', async () => {
    const user = userEvent.setup();
    const panneau = await ouvrir();
    const lieux = within(panneau).getByLabelText('Villes et quartiers · du référentiel');

    await user.type(lieux, 'Ngor');
    // Un quartier en attente de vérification n'est pas proposé.
    expect(screen.queryByRole('option', { name: /Ngor Plage/ })).toBeNull();
    await user.click(await screen.findByRole('option', { name: 'Ngor · Dakar' }));
    expect(within(panneau).getByRole('button', { name: 'Retirer Ngor · Dakar' })).toBeInTheDocument();
    expect(within(panneau).getByTestId('radar-cible-apercu')).toHaveTextContent('Ngor');
    // L'observatoire nomme, parmi les quartiers de la cible, celui où il manque le plus de biens (Médina n'en est pas).
    expect(await within(panneau).findByTestId('radar-cible-manque')).toHaveTextContent(
      'Ngor est le quartier où il manque le plus de biens (observatoire : 42 en ligne ailleurs, 3 sur Takussan).',
    );

    await user.type(lieux, 'Thi');
    await user.click(await screen.findByRole('option', { name: /^Thiès\s*· ses quartiers/ }));
    // Ouvrir une ville n'ajoute pas de critère de ville.
    expect(within(panneau).queryByRole('button', { name: /Retirer Thiès/ })).toBeNull();
    await user.type(lieux, 'Rand');
    await user.click(await screen.findByRole('option', { name: 'Randoulène · Thiès' }));

    await user.type(lieux, 'Dak');
    await user.click(await screen.findByRole('option', { name: /^Dakar\s*· toute la ville/ }));

    api.sur('POST', '/api/admin/radar/targets', { data: CREEE }, 201);
    await user.click(within(panneau).getByRole('button', { name: 'Poser la cible' }));
    await waitFor(() => expect(api.appels('/api/admin/radar/targets')).toHaveLength(1));
    expect(api.appels('/api/admin/radar/targets')[0].corps).toMatchObject({
      name: 'Biens · Ngor et Randoulène',
      criteria: { cities: ['Dakar'], neighborhoods: [{ name: 'Ngor', city: 'Dakar' }, { name: 'Randoulène', city: 'Thiès' }] },
    });
  });
});
