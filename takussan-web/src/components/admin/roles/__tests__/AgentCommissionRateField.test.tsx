import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { AgencyRoleAssignment } from '@/types/agency-role';

import { AgentCommissionRateField } from '../AgentCommissionRateField';

const AGENT: AgencyRoleAssignment = {
  profile_id: 42,
  profile_type: 'agent',
  user_id: 12,
  agency_role_id: 1,
  agency_role_name: 'Agent',
  commission_rate: 12.5,
};
const CHEMIN = '/api/profiles/42/commission-rate';
const REFUS = 'Le taux doit être compris entre 0 et 100.';

const api = doublerLApi();
beforeEach(() => {
  api.sur('PATCH', CHEMIN, { data: {} });
});
const refuser = () => api.refuser('PATCH', CHEMIN, 422, { message: REFUS, errors: { commission_rate: [REFUS] } });
const envois = () => api.appels(CHEMIN).map((a) => a.corps);

/**
 * TCK-2364 (P241.02) — le taux de commission de l'agent, sur sa fiche de membre : la part que le
 * grand livre lui verse sur chaque bail qu'il négocie (ADR-0049 « Ventilation » § 2).
 */
describe('<AgentCommissionRateField>', () => {
  const champ = () => screen.getByLabelText("Taux de commission de l'agent (%)");
  const enregistrer = () => screen.getByRole('button', { name: 'Enregistrer le taux' });
  function monter() {
    rendre(<AgentCommissionRateField assignment={AGENT} />);
    return userEvent.setup();
  }

  it('affiche le taux en place, sans bouton tant que rien ne change', () => {
    monter();
    // ADR-0135 — un champ TEXTE (profil `decimal`) : la valeur affichée est une chaîne.
    expect(champ()).toHaveValue('12.5');
    expect(screen.queryByRole('button', { name: 'Enregistrer le taux' })).toBeNull();
  });

  it('enregistre le taux saisi', async () => {
    const user = monter();
    await user.clear(champ());
    await user.type(champ(), '30');
    await user.click(enregistrer());
    await waitFor(() => expect(envois()).toEqual([{ commission_rate: 30 }]));
  });

  it('lit la virgule décimale, et une saisie illisible ne part pas (ADR-0135)', async () => {
    const user = monter();
    await user.clear(champ());
    await user.type(champ(), '12a');
    expect(screen.queryByRole('button', { name: 'Enregistrer le taux' })).toBeNull();

    await user.clear(champ());
    await user.type(champ(), '7,5');
    await user.click(enregistrer());
    await waitFor(() => expect(envois()).toEqual([{ commission_rate: 7.5 }]));
  });

  it('un champ vidé efface le taux', async () => {
    const user = monter();
    await user.clear(champ());
    await user.click(enregistrer());
    await waitFor(() => expect(envois()).toEqual([{ commission_rate: null }]));
  });

  it("un refus s'affiche, et le champ revient au taux en place", async () => {
    refuser();
    const user = monter();
    await user.clear(champ());
    await user.type(champ(), '150');
    await user.click(enregistrer());
    expect(await screen.findByRole('alert')).toHaveTextContent(REFUS);
    expect(champ()).toHaveValue('12.5');
  });
});

describe('P306.05 — la rangée de la fiche (`ligne`) : où va le focus quand le champ se ferme', () => {
  const ouvrir = () => screen.getByRole('button', { name: 'Modifier le taux' });
  const champ = () => screen.getByLabelText('Commission');
  async function monterEnEdition() {
    rendre(<AgentCommissionRateField assignment={AGENT} disposition="ligne" ligne={{ libelle: 'Commission', valeur: '12,5 %', modifier: 'Modifier le taux' }} />);
    const user = userEvent.setup();
    await user.click(ouvrir());
    await waitFor(() => expect(champ()).toHaveFocus());
    return user;
  }

  it('enregistré : « Modifier le taux »', async () => {
    const user = await monterEnEdition();
    await user.clear(champ());
    await user.type(champ(), '30');
    screen.getByRole('button', { name: 'Enregistrer le taux' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(ouvrir()).toHaveFocus());
    expect(envois()).toEqual([{ commission_rate: 30 }]);
  });

  it('annulé : « Modifier le taux »', async () => {
    const user = await monterEnEdition();
    screen.getByRole('button', { name: 'Annuler' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(ouvrir()).toHaveFocus());
    expect(envois()).toEqual([]);
  });

  it('refusé : le champ reste ouvert et porte le focus', async () => {
    refuser();
    const user = await monterEnEdition();
    await user.clear(champ());
    await user.type(champ(), '150');
    screen.getByRole('button', { name: 'Enregistrer le taux' }).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('alert');
    await waitFor(() => expect(champ()).toHaveFocus());
  });
});
