import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

import { LoyerDuLocataireAussi } from '@/components/accueil/locataire/LoyerDuLocataireAussi';
import { composerMenu, entreesDuMenu } from '@/lib/navigation/composer-menu';
import { resoudrePersona } from '@/lib/navigation/personas';
import { doublerLApi } from '@/test/api-simulee';
import { rendre, type CompteDeTest } from '@/test/rendu';
import type { UserRole } from '@/types/user';

import MesPaiementsPage from '../page';

/**
 * TCK-4076 (P376.01, P376.02) — l'agent, le bailleur, l'administrateur ou le prestataire qui loue un logement n'avait
 * aucune page où payer son loyer : ni au menu, ni à l'accueil, et `/app/payments` lui montrait l'argent de son activité.
 */
const api = doublerLApi();
const AGENT_LOCATAIRE: CompteDeTest = { utilisateur: { id: 9, roles: ['agent', 'customer', 'tenant'], agency_id: 1 } };
const PROFILS: UserRole[] = ['agent', 'agency_admin', 'owner', 'service_provider'];

const resume = (total: number) => ({
  data: {
    currency: 'XOF', total_due: total, parts: { payable_online: total, payable_at_agency: 0 },
    items: total ? [{ kind: 'rent', lease_payment_id: 501, lease_id: 40, payment_type: 'rent', due_date: '2026-12-05', period_start: '2026-12-01', period_end: '2026-12-31', amount: total, currency: 'XOF', days_late: 0, payable_online: true }] : [],
    next_rent: null, schedule_state: total ? 'due' : 'up_to_date', lease: null, offline_payment: null,
  },
});

describe('« Mes paiements » de qui tient aussi un profil', () => {
  beforeEach(() => {
    api.sur('GET', '/api/me/rent-summary', resume(150_000));
    api.sur('GET', /\/providers$/, { data: { providers: [] } });
    api.parDefaut({ data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 20 } });
  });

  it('la page ne lit que ce que la personne paie elle-même', async () => {
    rendre(await MesPaiementsPage(), { compte: AGENT_LOCATAIRE });
    expect(await screen.findByRole('heading', { level: 1, name: 'Mes paiements' })).toBeInTheDocument();
    await api.auRepos();
    const historiques = api.appels('/api/payments/history');
    expect(historiques).toHaveLength(2);
    expect(historiques.map((a) => a.requete.get('filter[as_payer]'))).toEqual(['1', '1']);
    expect(api.appels('/api/invoices').map((a) => a.requete.get('filter[as_customer]'))).toEqual(['1']);
  });

  it.each(PROFILS)('le menu de « %s » la montre s’il loue un logement, et seulement alors', (profil) => {
    const hrefs = (roles: UserRole[]) =>
      entreesDuMenu(composerMenu({ roles, capacites: [] }, resoudrePersona({ roles, typeProfilActif: profil as never }))).map((e) => e.href);
    expect(hrefs([profil, 'customer', 'tenant'])).toContain('/app/payments/mine');
    expect(hrefs([profil, 'customer'])).not.toContain('/app/payments/mine');
  });

  it('l’accueil montre le loyer dû, et rien quand tout est payé', async () => {
    const { unmount } = rendre(<LoyerDuLocataireAussi />, { compte: AGENT_LOCATAIRE });
    expect(await screen.findByTestId('montant-du-loyer')).toHaveTextContent(/150\s?000/);
    await api.auRepos();
    unmount();
    api.sur('GET', '/api/me/rent-summary', resume(0));
    const { container } = rendre(<LoyerDuLocataireAussi />, { compte: AGENT_LOCATAIRE });
    await api.auRepos();
    expect(container.querySelector('[data-slot="carte-du-loyer"]')).toBeNull();
  });
});
