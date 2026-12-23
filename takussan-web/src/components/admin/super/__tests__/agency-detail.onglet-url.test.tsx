/**
 * P168.05 — le lien « agence » du profil utilisateur mène à `?tab=team`, que la fiche d'agence accepte toujours
 * (TCK-3084 : traduit vers `?onglet=equipe`).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { avecGestes } from '@/test/habilitations';
import { withIntl } from '@/test/intl';
import type { FicheDePersonne } from '../utilisateurs/personne';
import { AGENCY_DETAIL_TABS } from '../agency-detail';
import { UserProfilesSection } from '../user-detail';

const navigation = vi.hoisted(() => ({ replace: vi.fn(), query: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigation.replace, push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(navigation.query),
  usePathname: () => '/super-admin/agencies/12',
}));

function rendre(noeud: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(withIntl(<QueryClientProvider client={client}>{avecGestes(noeud)}</QueryClientProvider>));
}

// TCK-3084 — la lecture et l'écriture de l'onglet (`?onglet=`, l'ancien `?tab=` traduit) sont éprouvées par
// `agency-detail.fiche.tck-3084.test.tsx` ; reste ici le lien du profil, que l'ancien `?tab=team` sert toujours.
describe('profil utilisateur — lien vers l’équipe de l’agence (P168.05)', () => {
  it('mène à `?tab=team`', () => {
    const user = {
      id: 7,
      roles: [],
      profiles: { agent: [{ id: 4, agency_id: 12, agency_name: 'Dakar Immo', status: 'active' }], owner: [], agency_admin: [], service_provider: null },
      agencies: [],
      attachments: { leases: [] },
    } as unknown as FicheDePersonne; // TCK-3087 — la forme de la fiche (rattachements)
    rendre(<UserProfilesSection user={user} />);
    const liens = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(liens).toContain('/super-admin/agencies/12?tab=team');
    // L'ancien `?tab=` reste une valeur acceptée par la fiche (traduite vers `?onglet=equipe`).
    expect(AGENCY_DETAIL_TABS).toContain('team');
  });
});
