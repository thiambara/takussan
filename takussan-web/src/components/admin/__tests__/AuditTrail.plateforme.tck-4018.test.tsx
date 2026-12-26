import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';

import { OngletHistoriqueDuBail } from '@/components/leases/fiche/OngletsDuBail';
import type { LeaseWithRelations } from '@/lib/queries/leases';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { AuditTrail } from '../AuditTrail';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

/**
 * TCK-4018 (P348.05 ; ADR-0044, amendement « ce que l'agence lit au journal ») — d'un geste de la plateforme, l'API sert
 * le nom de l'opérateur sans son adresse, et `by_platform` : un opérateur sans nom se dit « Takussan », jamais « #12 ».
 */
const api = doublerLApi();
const META = { total: 1, current_page: 1, last_page: 1, per_page: 50 };
const ligne = (reste: object) => ({
  id: 1, log_name: 'Property', event: 'property.withdrawn', description: 'property.withdrawn', causer_id: 12,
  causer_type: 'App\\Models\\User', causer: { id: 12, name: 'Ndeye Operatrice', email: null }, by_platform: true,
  subject_type: 'App\\Models\\Property', subject_id: 3, properties: { reason_code: 'fraud' }, created_at: '2026-12-20T10:00:00Z', ...reste,
});
const compte = { utilisateur: { id: 1, roles: ['agency_admin'], agency_id: 7 } };

async function auteurLu(reste: object): Promise<string> {
  api.sur('GET', '/api/agencies/7/members', { data: [], meta: { ...META, total: 0 } });
  api.sur('GET', '/api/activity-log', { data: [ligne(reste)], meta: META });
  rendre(<AuditTrail />, { compte, url: '/app/agency/audit' });
  const lignes = await screen.findAllByRole('row');
  return within(lignes[1]).getAllByRole('cell')[1].textContent ?? '';
}

describe('Le journal de l’agence nomme l’opérateur de la plateforme (TCK-4018)', () => {
  it.each([
    ['nommé, sans adresse', {}, 'Ndeye Operatrice'],
    ['sans nom', { causer: { id: 12, name: null, email: null } }, 'Takussan'],
    ['au compte supprimé', { causer: null }, 'Takussan'],
    ['membre sans nom ni adresse', { by_platform: false, causer: { id: 12, name: null, email: null } }, '#12'],
    ['membre supprimé', { by_platform: false, causer: null }, 'Compte supprimé #12'],
    ['acte système', { causer: null, causer_id: null }, 'Système'],
  ])('%s', async (_cas, reste, attendu) => {
    expect(await auteurLu(reste)).toBe(attendu);
  });

  it('l’historique d’un bail dit « Takussan » pour un opérateur sans nom', async () => {
    api.sur('GET', '/api/audit-log/lease/4', {
      data: [{ id: 1, event: 'updated', properties: null, created_at: '2026-12-20T10:00:00Z', causer: { id: 12, name: null }, by_platform: true }],
      meta: META,
    });
    rendre(<OngletHistoriqueDuBail lease={{ id: 4, currency: 'XOF' } as unknown as LeaseWithRelations} />, { compte });
    expect((await screen.findByText('Bail modifié')).closest('li')).toHaveTextContent('Bail modifié · Takussan');
  });
});
