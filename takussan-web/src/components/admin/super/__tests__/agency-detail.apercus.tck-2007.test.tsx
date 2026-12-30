/**
 * TCK-2007 (P171.04) — les onglets « Équipe » et « Portefeuille » de la fiche d'agence de la console
 * gardent un aperçu court (10 membres, 8 biens), mais disent le total et mènent à la liste entière,
 * filtrée sur l'agence.
 *
 * Avant : la liste reçue seule, sans `meta.total` ni lien — 8 biens sous « Portefeuille » pour une
 * agence qui en porte 214.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { avecGestes } from '@/test/habilitations';
import { withIntl } from '@/test/intl';
import fr from '@/messages/fr.json';
import { AgencyPropertiesTab } from '../agency-detail';
import { OngletEquipe } from '../agences/fiche/OngletsDeLaFiche';
import type { AdminAgencyDetail, AdminAgencyTeamMember, AdminPropertyRow } from '@/types/super-admin';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(''),
  usePathname: () => '/super-admin/agencies/7',
}));

const biens = Array.from({ length: 8 }, (_, i) => ({
  id: i + 1, title: `Bien ${i + 1}`, reference_number: `R-${i + 1}`, status: 'published', price: 1000, currency: 'XOF',
})) as unknown as AdminPropertyRow[];
const membres = Array.from({ length: 10 }, (_, i) => ({
  id: i + 1, full_name: `Membre ${i + 1}`, email: `m${i + 1}@exemple.sn`, roles: ['agent'],
})) as unknown as AdminAgencyTeamMember[];

describe('TCK-2007 — aperçus de la fiche d’agence', () => {
  it('« Portefeuille » dit le total et mène aux biens de l’agence', () => {
    render(withIntl(avecGestes(<AgencyPropertiesTab properties={biens} total={214} agencyId={7} loading={false} />)));
    expect(screen.getByText('214')).toBeInTheDocument();
    const lien = screen.getByRole('link', { name: fr.superAdmin.agencyDetail.seeAll });
    const url = new URL(lien.getAttribute('href') ?? '', 'http://site.test');
    expect(url.pathname).toBe('/super-admin/properties');
    expect(url.searchParams.get('filter[agency_id]')).toBe('7');
  });

  // TCK-3084 — l'équipe en table dit « N membres · n affichés » et mène à la liste entière, filtrée sur l'agence.
  it('« Équipe » dit le total et mène aux comptes de l’agence', () => {
    const agence = { id: 7, primary_admin: null } as unknown as AdminAgencyDetail;
    render(withIntl(avecGestes(<OngletEquipe agency={agence} membres={membres} total={37} chargement={false} erreur={null} donnee={null} onRetry={() => {}} />)));
    expect(screen.getByText('37 membres · 10 affichés')).toBeInTheDocument();
    const lien = screen.getByRole('link', { name: 'Voir les 37 dans Utilisateurs' });
    const url = new URL(lien.getAttribute('href') ?? '', 'http://site.test');
    expect(url.pathname).toBe('/super-admin/users');
    expect(url.searchParams.get('agency')).toBe('7');
  });

  // TCK-3082 — « Voir tout » n'est rendu que si la page visée est ouverte au niveau (inventaire TCK-3035) :
  // `/super-admin/properties` est au seul `super_admin`.
  it('viewer : « Portefeuille » dit le total, sans « Voir tout » vers une page qu’il n’ouvre pas', () => {
    const viewer = { level: 'viewer' as const, abilities: ['platform.console.access' as const, 'platform.agencies.view' as const] };
    render(withIntl(avecGestes(<AgencyPropertiesTab properties={biens} total={214} agencyId={7} loading={false} />, viewer)));
    expect(screen.getByText('214')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: fr.superAdmin.agencyDetail.seeAll })).toBeNull();
  });
});
