import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { Profile } from '@/types/profile';

import { MyProfilesSection } from '../MyProfilesSection';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

/**
 * TCK-2635 (AC2) — « Mes espaces » ne montre plus le code : ni `license_number` ni `tax_id`, ni le statut
 * brut après un point médian (« · active ») ; le statut se dit (« Actif »).
 */
const PROFILS: Profile[] = [
  {
    id: 'agent:3',
    type: 'agent',
    numeric_id: 3,
    agency_id: 1,
    agency: { id: 1, name: 'Dakar Immo', slug: 'dakar-immo', city: 'Thiès' },
    status: 'active',
    created_at: null,
  },
  { id: 'owner:7', type: 'owner', numeric_id: 7, agency_id: null, status: 'suspended', created_at: null },
  // Un statut que le front ne connaît pas encore ne s'affiche pas plutôt qu'en code.
  { id: 'service_provider:2', type: 'service_provider', numeric_id: 2, agency_id: null, status: 'en_revue', created_at: null },
];

const api = doublerLApi();
let actif = 'agent:3';
beforeEach(() => {
  actif = 'agent:3';
  api.sur('GET', '/api/me/profiles', () => ({ data: PROFILS, meta: { active_profile_id: actif } }));
  api.sur('GET', '/api/me/service-provider/agencies', { data: [], meta: { total: 0, service_provider_profile_id: 2 } });
});

/** La section, une fois ses profils lus. */
async function monter() {
  const rendu = rendre(<MyProfilesSection />);
  await screen.findByTestId('my-profiles-section');
  return rendu;
}

describe('<MyProfilesSection> — le vocabulaire de l’utilisateur (TCK-2635, AC2)', () => {
  it('aucun nom de colonne, aucun statut en code après un point médian', async () => {
    const { container } = await monter();
    const texte = container.textContent ?? '';

    expect(texte).not.toMatch(/license_number|tax_id/);
    expect(texte).not.toMatch(/·\s*[a-z_]+\b/);
    expect(texte).not.toContain('en_revue');
  });

  it('le statut se dit', async () => {
    await monter();
    expect(screen.getByText('· Actif')).toBeInTheDocument();
  });

  it('TCK-3879 — aucune carte ne nomme une pièce : la liste vient de l’API, dans « Vos pièces »', async () => {
    const { container } = await monter();
    expect(container.textContent).not.toMatch(/certification|attestation|assurance|RIB|IBAN|fiscal|carte professionnelle|KYC/i);
  });

  it.each(['agent:3', 'owner:7', 'service_provider:2'])('TCK-3879 — %s actif : « Vos pièces » sur sa carte, et sur elle seule', async (profilActif) => {
    actif = profilActif;
    await monter();
    const liens = screen.getAllByRole('link', { name: 'Vos pièces' });
    expect(liens).toHaveLength(1);
    expect(liens[0]).toHaveAttribute('href', '/app/pieces');
    expect(screen.getByTestId(`my-profile-card-${profilActif}`)).toContainElement(liens[0]!);
  });

  it('TCK-3879 — un profil d’administrateur actif, sans carte : aucun lien', async () => {
    actif = 'agency_admin:9';
    await monter();
    expect(screen.queryByRole('link', { name: 'Vos pièces' })).toBeNull();
  });

  it('la carte d’un espace d’agence dit sa ville, comme la vue d’ensemble du bureau', async () => {
    await monter();
    expect(screen.getByTestId('my-profile-card-agent:3')).toHaveTextContent('· Thiès');
    expect(screen.getByTestId('my-profile-card-owner:7')).not.toHaveTextContent('Thiès');
  });
});
