import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('next/navigation', async () => (await import('./doublures')).navigation);
vi.mock('@/app/actions/admin-agency', async () => (await import('./doublures')).ACTIONS);
vi.mock('@/context/AuthContext', async () => (await import('./doublures')).auth);
vi.mock('@/hooks/useCan', async () => (await import('./doublures')).can);
vi.mock('@/lib/queries/kyc', async () => (await import('./doublures')).KYC);
vi.mock('@/lib/queries/admin-users', async (original) => ({ ...(await original<object>()), ...(await import('./doublures')).EQUIPE }));
vi.mock('@/lib/queries/agency-queues', async (original) => ({ ...(await original<object>()), ...(await import('./doublures')).fileDeModeration }));

import fr from '@/messages/fr.json';
import type { Agency } from '@/types/agency';

import { ACTIONS, reinitialiserLesDoublures } from './doublures';
import { AGENCE, INDIVIDUELLE, champ, enregistrer, rendreLaFiche } from './outils';

/**
 * TCK-2670 — la section « Facturation et mentions légales » : la devise (P268.04), les taux vides
 * (TCK-1729), les mentions légales (TCK-594) et la commission de la colonne (TCK-962) — portés de
 * `AgencyConfigForm`.
 */

const sansEspaces = (s: string | null | undefined) => (s ?? '').replace(/[\s  ]/g, '');
const ouvrir = (agence: Agency) => rendreLaFiche(agence, { section: 'facturation' });

beforeEach(() => {
  reinitialiserLesDoublures();
  ACTIONS.updateAgencyAction.mockResolvedValue({ ok: true, data: AGENCE });
});

/**
 * P268.04 (TCK-3232) — la devise d'une agence se lit et ne se choisit plus : passée en euros, son
 * relevé et ses reversements se fermaient sur ses loyers en francs.
 */
describe('la devise se montre sans se choisir (P268.04)', () => {
  it.each([
    [AGENCE, 'XOF (F CFA)', '100000seraaffiché:100000FCFA'],
    [{ ...AGENCE, currency: 'EUR' } as Agency, 'EUR (€)', '100000seraaffiché:100000,00€'],
    [{ ...AGENCE, currency: 'XAF' } as Agency, 'XAF (F CFA)', '100000seraaffiché:100000FCFA'],
  ])('la devise de l’agence, son aperçu, et aucune liste (%#)', (agence, devise, apercu) => {
    ouvrir(agence);
    expect(screen.getByText('Devise').parentElement).toHaveTextContent(devise);
    expect(sansEspaces(screen.getByText(/sera affiché/).textContent)).toBe(apercu);
    expect(screen.queryByRole('combobox', { name: 'Devise' })).toBeNull();
    expect(screen.queryByText(/changement de devise/)).toBeNull();
  });

  it('un autre champ modifié part sans la devise', async () => {
    const user = userEvent.setup();
    ouvrir(AGENCE);
    await user.type(champ('default_tax_rate'), '18');
    expect(await enregistrer(user)).toEqual({ default_tax_rate: 18 });
  });
});

describe('taux laissés vides (TCK-1729)', () => {
  // P283.03 (TCK-3481) — un calcul de reversement lu avant le changement de taux ne se resert pas.
  it('enregistrer le taux de TVA périme celui que lisent les factures (P283.07)', async () => {
    const user = userEvent.setup();
    const { client } = ouvrir(AGENCE);
    const cle = ['agency-invoice-defaults', 3];
    client.setQueryData(cle, { data: {} });
    await user.clear(champ('default_tax_rate'));
    await user.type(champ('default_tax_rate'), '20');
    expect(await enregistrer(user)).toEqual({ default_tax_rate: 20 });
    await waitFor(() => expect(client.getQueryState(cle)?.isInvalidated).toBe(true));
  });

  it('enregistrer le taux périme le calcul des reversements déjà lu', async () => {
    const user = userEvent.setup();
    const { client } = ouvrir(AGENCE);
    const cle = ['payouts', 'preparation', { landlord_id: 42 }];
    client.setQueryData(cle, { data: {} });
    await user.clear(champ('commission_rate'));
    await user.type(champ('commission_rate'), '12');
    expect(await enregistrer(user)).toEqual({ commission_rate: 12 });
    await waitFor(() => expect(client.getQueryState(cle)?.isInvalidated).toBe(true));
  });

  it('ni `5` ni `18` en exemple, et l’aide « vide : 0 % » sous chacun des deux champs', () => {
    ouvrir({ ...AGENCE, commission_rate: null } as unknown as Agency);
    expect(champ('commission_rate')).not.toHaveAttribute('placeholder', '5');
    expect(champ('default_tax_rate')).not.toHaveAttribute('placeholder', '18');
    expect(screen.getAllByText(fr.admin.agencyConfig.fields.emptyRateIsZero, { exact: false })).toHaveLength(2);
  });

  it('le taux de commission dit une fois qu’il ne touche pas les loyers déjà encaissés (P283.02)', () => {
    ouvrir(AGENCE);
    expect(screen.getAllByText(/S’applique aux loyers encaissés à partir de maintenant ; ceux déjà encaissés gardent leur taux\./)).toHaveLength(1);
    expect(screen.queryByText(/nouveaux biens/)).toBeNull();
  });
});

/**
 * TCK-594 (ADR-0039 §4, §7) — les mentions légales ne sont jamais proposées à une agence
 * `individual` (le serveur les refuse). Ces tests gardent l'accord entre l'écran et le serveur.
 */
describe('mentions légales (TCK-594)', () => {
  it('une agence standard a ses mentions ; une individuelle n’en a aucune, et la section s’appelle « Facturation »', () => {
    const { unmount } = ouvrir(AGENCE);
    expect(champ('ninea')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: fr.admin.agencyConfig.fiche.facturation.titre })).toBeInTheDocument();
    unmount();

    ouvrir(INDIVIDUELLE);
    expect(document.getElementById('field-ninea')).toBeNull();
    expect(document.getElementById('field-legal_name')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: fr.admin.agencyConfig.fiche.facturation.titreIndividuelle })).toBeInTheDocument();
  });

  it('une individuelle n’envoie jamais de mentions légales', async () => {
    const user = userEvent.setup();
    ouvrir({ ...INDIVIDUELLE, ninea: '000111222' });
    await user.type(champ('default_tax_rate'), '18');
    expect(await enregistrer(user)).toEqual({ default_tax_rate: 18 });
  });

  it('l’aperçu de la facture dit ce qui manque', () => {
    ouvrir(AGENCE);
    expect(screen.getByText(fr.admin.agencyConfig.fiche.facturation.apercuAbsents)).toBeInTheDocument();
  });
});

/**
 * TCK-962 (P47.02) — la commission et la devise se lisent sur leurs colonnes. Le fuseau, que l'API
 * jette, n'a plus de champ ; les miroirs de `settings` ne sont ni lus ni renvoyés.
 */
describe('colonnes seules, sans fuseau (TCK-962)', () => {
  const ANCIENNE: Agency = {
    ...AGENCE,
    commission_rate: 5,
    currency: null as unknown as Agency['currency'],
    settings: { default_commission_rate: 12, currency: 'EUR', timezone: 'Africa/Dakar' } as Agency['settings'],
  };

  it('affiche la commission de la colonne, pas celle du miroir, et ne renvoie aucun miroir', async () => {
    const user = userEvent.setup();
    ouvrir(ANCIENNE);
    expect(champ('commission_rate')).toHaveValue('5');
    expect(screen.queryByLabelText('Fuseau horaire')).toBeNull();
    expect(screen.getByText('Devise').parentElement).toHaveTextContent('XOF (F CFA)');

    await user.type(champ('default_tax_rate'), '18');
    expect(await enregistrer(user)).toEqual({ default_tax_rate: 18 });
  });
});
