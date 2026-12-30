import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';

import { CoordonneesDeLAssistant } from '@/components/publication/CoordonneesDeLAssistant';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { LocaleDeTest } from '@/test/intl';
import type { AgencyKind, ProfileType } from '@/types/profile';
import { CoordonneesPublication } from '../CoordonneesPublication';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

/**
 * TCK-3302 (P278.01) — la fiche publique d'un agent porte son numéro principal dès l'ouverture : le bloc
 * « Vos coordonnées pour les intéressés » ne lui promet plus qu'il n'est révélé « qu'à leur demande ».
 * « Agent » au sens de la fiche publique (`PublicProfileFacts::rolesPublics()`), tous espaces confondus.
 */
const api = doublerLApi();

const AWA = {
  id: 1, first_name: 'Awa', last_name: 'Diop', roles: ['customer'], phone: '+221770000901', phone_whatsapp: true,
  phone_verified_at: '2026-10-01T00:00:00Z', terms_accepted_at: '2026-10-01T00:00:00Z',
};
const SECOND = {
  secondary_phone: '+221780000902', secondary_phone_verified_at: '2026-10-02T00:00:00Z', secondary_phone_whatsapp: false,
  secondary_phone_on_listings: true,
};

const UN_PARTICULIER = 'Les visiteurs vous joindront à ce numéro. Il n’est révélé qu’à leur demande.';
const DES_PARTICULIER = 'Les visiteurs vous joindront à ces numéros. Ils ne sont révélés qu’à leur demande.';
const UN_AGENT = 'Les visiteurs vous joindront à ce numéro. Il figure aussi sur votre fiche publique.';
const DES_AGENT = 'Les visiteurs vous joindront à ces numéros. Votre numéro principal figure aussi sur votre fiche publique.';

type Espace = readonly [ProfileType, AgencyKind];
const profils = (espaces: readonly Espace[]) => ({
  data: espaces.map(([type, kind], i) => ({
    id: `${type}:${i + 1}`, type, numeric_id: i + 1, agency_id: i + 1, status: 'active', created_at: null,
    agency: { id: i + 1, name: `Espace ${i + 1}`, slug: `espace-${i + 1}`, kind },
  })),
  meta: { active_profile_id: espaces.length > 0 ? `${espaces[0][0]}:1` : null, count: espaces.length },
});

const BLOCS = [
  ['la boîte « Publier »', <CoordonneesPublication key="b" manquantsServeur={null} contactEstSoi />],
  ['l’assistant', <CoordonneesDeLAssistant key="a" numeroAVerifier={false} contactEstSoi />],
] as const;

function monter(bloc: React.ReactNode, espaces: readonly Espace[], compte: object = {}, locale: LocaleDeTest = 'fr') {
  api.sur('GET', '/api/me/profiles', profils(espaces));
  return rendre(bloc, { compte: { utilisateur: { ...AWA, ...compte } }, locale });
}

describe.each(BLOCS)('TCK-3302 — la phrase des numéros, dans %s', (_nom, bloc) => {
  it.each<[string, readonly Espace[]]>([
    ['un agent', [['agent', 'standard']]],
    ['l’administrateur d’une agence standard', [['agency_admin', 'standard']]],
    ['un agent dont l’espace actif est son espace particulier', [['agency_admin', 'individual'], ['agent', 'standard']]],
  ])('%s lit que son numéro figure sur sa fiche publique', async (_qui, espaces) => {
    monter(bloc, espaces);
    expect(await screen.findByText(UN_AGENT)).toBeInTheDocument();
    expect(screen.queryByText(/qu’à leur demande/)).not.toBeInTheDocument();
  });

  it.each<[string, readonly Espace[]]>([
    ['un compte sans espace', []],
    ['l’administrateur d’un espace particulier', [['agency_admin', 'individual'], ['owner', 'individual']]],
    ['un bailleur d’agence', [['owner', 'standard']]],
  ])('%s lit toujours « qu’à leur demande »', async (_qui, espaces) => {
    monter(bloc, espaces);
    expect(await screen.findByText(UN_PARTICULIER)).toBeInTheDocument();
    expect(screen.queryByText(/fiche publique/)).not.toBeInTheDocument();
  });

  it('à plusieurs numéros, l’agent apprend que seul le principal figure sur sa fiche', async () => {
    monter(bloc, [['agent', 'standard']], SECOND);
    expect(await screen.findByText(DES_AGENT)).toBeInTheDocument();
  });

  it('à plusieurs numéros, la phrase du particulier ne change pas', async () => {
    monter(bloc, [], SECOND);
    expect(await screen.findByText(DES_PARTICULIER)).toBeInTheDocument();
  });

  it('en anglais, l’agent lit la même chose', async () => {
    monter(bloc, [['agent', 'standard']], {}, 'en');
    expect(
      await screen.findByText('Visitors will reach you at this number. It also appears on your public profile.'),
    ).toBeInTheDocument();
  });

  it('tant que les espaces sont inconnus (lecture refusée), aucune des deux promesses', async () => {
    api.refuser('GET', '/api/me/profiles', 500, { message: 'panne' });
    rendre(bloc, { compte: { utilisateur: AWA } });
    await api.auRepos();
    expect(screen.getByText('Vos coordonnées pour les intéressés')).toBeInTheDocument();
    expect(screen.queryByText(/Les visiteurs vous joindront/)).not.toBeInTheDocument();
  });
});

describe('TCK-3302 — le second numéro seul vérifié', () => {
  it('l’agent ne lit pas que CE numéro figure sur sa fiche : seul le principal y paraît', async () => {
    monter(<CoordonneesDeLAssistant numeroAVerifier contactEstSoi />, [['agent', 'standard']], SECOND);
    expect(await screen.findByText(DES_AGENT)).toBeInTheDocument();
    expect(screen.queryByText(UN_AGENT)).not.toBeInTheDocument();
  });
});
