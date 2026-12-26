import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { AuditTrail } from '../AuditTrail';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();

/** TCK-4024 (P348.04) — quatre sujets entrent au journal de l'agence : chacun s'y nomme, jamais « Autre objet ». */
describe('Les sujets neufs du journal de l’agence ont un nom (TCK-4024)', () => {
  it('tâche, état des lieux, liste d’entrée et document', async () => {
    api.sur('GET', '/api/agencies/7/members', { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 100 } });
    api.sur('GET', '/api/activity-log', {
      data: ['Task', 'Inventory', 'TenantOnboardingChecklist', 'Document'].map((modele, i) => ({
        id: i + 1, log_name: modele, event: 'updated', description: 'updated', causer_id: null, causer_type: null, causer: null,
        subject_type: `App\\Models\\${modele}`, subject_id: 3, properties: null, created_at: '2026-12-20T10:00:00Z',
      })),
      meta: { total: 4, current_page: 1, last_page: 1, per_page: 50 },
    });
    rendre(<AuditTrail />, { compte: { utilisateur: { id: 1, roles: ['agency_admin'], agency_id: 7 } }, url: '/app/agency/audit' });

    const lignes = (await screen.findAllByRole('row')).slice(1);
    expect(lignes.map((l) => within(l).getAllByRole('cell')[3].textContent)).toEqual([
      'Tâche n° 3', 'État des lieux n° 3', "Liste d'entrée du locataire n° 3", 'Document n° 3',
    ]);
  });

  it('TCK-4028 (P348.06) — quatre événements se nomment, jamais « Autre action »', async () => {
    api.sur('GET', '/api/agencies/7/members', { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 100 } });
    api.sur('GET', '/api/activity-log', {
      data: ['owner_departed', 'super_admin_agency_admin_named', 'super_admin_agency_reopened', 'super_admin_credits_adjusted'].map((event, i) => ({
        id: i + 1, log_name: 'Agency', event, description: event, causer_id: null, causer_type: null, causer: null,
        subject_type: 'App\\Models\\Agency', subject_id: 7, properties: null, created_at: '2026-12-20T10:00:00Z',
      })),
      meta: { total: 4, current_page: 1, last_page: 1, per_page: 50 },
    });
    rendre(<AuditTrail />, { compte: { utilisateur: { id: 1, roles: ['agency_admin'], agency_id: 7 } }, url: '/app/agency/audit' });
    const lignes = (await screen.findAllByRole('row')).slice(1);
    expect(lignes.map((l) => within(l).getAllByRole('cell')[2].textContent)).toEqual([
      'Bailleur parti', 'Administrateur d’agence nommé', 'Agence rouverte', 'Crédits ajustés',
    ]);
  });
});
