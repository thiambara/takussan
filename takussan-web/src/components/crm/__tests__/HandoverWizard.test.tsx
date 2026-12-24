/**
 * TCK-591 §8 — « Retirer de l'agence » passe par la passation : le portefeuille se lit, un
 * repreneur se choisit, la relecture précède l'envoi ; sans repreneur, le retrait exige l'aveu
 * `leave_unassigned` ; un portefeuille vide se retire sans détour.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { HandoverWizard } from '../HandoverWizard';

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1 }, token: 'jeton', isLoading: false }),
}));

const fetchMemberPortfolio = vi.fn();
const fetchAgencyAgents = vi.fn();
const handOverPortfolio = vi.fn();
const removeMember = vi.fn();
vi.mock('@/lib/queries/agent-crm', async (original) => ({
  ...(await original<typeof import('@/lib/queries/agent-crm')>()),
  fetchMemberPortfolio: (...a: unknown[]) => fetchMemberPortfolio(...a),
  fetchAgencyAgents: (...a: unknown[]) => fetchAgencyAgents(...a),
  handOverPortfolio: (...a: unknown[]) => handOverPortfolio(...a),
  removeMember: (...a: unknown[]) => removeMember(...a),
}));

const VIDE = {
  tasks: 0, visits: 0, maintenance: 0, responsible_properties: 0, held_properties: 0, collaborations: 0, customers: 0,
  contact_leads: 0,
  owner_referents: 0,
};
const TOUT = ['tasks', 'visits', 'maintenance', 'responsible_properties', 'held_properties', 'collaborations', 'customers', 'contact_leads', 'owner_referents'];
const partant = { id: 7, first_name: 'Moussa', last_name: 'Fall' };

function rendu(membre: { id: number; first_name: string; last_name: string; email?: string | null } = partant) {
  const onDone = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(withIntl(
    <QueryClientProvider client={client}>
      <HandoverWizard agencyId={3} member={membre} onClose={vi.fn()} onDone={onDone} />
    </QueryClientProvider>,
  ));
  return onDone;
}

describe('HandoverWizard', () => {
  beforeEach(() => {
    for (const m of [fetchMemberPortfolio, fetchAgencyAgents, handOverPortfolio, removeMember]) m.mockReset();
    fetchAgencyAgents.mockResolvedValue([{ id: 7, name: 'Moussa Fall' }, { id: 8, name: 'Awa Diop' }]);
  });

  it('transmet au repreneur choisi, après relecture, puis retire', async () => {
    fetchMemberPortfolio.mockResolvedValue({
      user_id: 7,
      portfolio: { ...VIDE, tasks: 3, customers: 2 },
      transferable: TOUT,
      pending: [],
    });
    handOverPortfolio.mockResolvedValue({ moved: { tasks: 3, customers: 2 }, unassigned: {}, removed: true });
    const onDone = rendu();

    expect(await screen.findByText('Tâches ouvertes')).toBeInTheDocument();
    // Le partant ne se reprend pas lui-même.
    await userEvent.click(await screen.findByRole('combobox', { name: 'Repreneur' }));
    await screen.findByRole('option', { name: 'Awa Diop' });
    expect(screen.queryByRole('option', { name: 'Moussa Fall' })).toBeNull();
    await userEvent.click(screen.getByRole('option', { name: 'Awa Diop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Relire' }));

    expect(screen.getByTestId('handover-review')).toHaveTextContent('Awa Diop reprendra ce que Moussa Fall porte');
    expect(handOverPortfolio).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Transmettre et retirer' }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(handOverPortfolio).toHaveBeenCalledWith('jeton', 3, 7, {
      successor_id: 8,
      remove_after: true,
      leave_unassigned: false,
    });
    expect(removeMember).not.toHaveBeenCalled();
  });

  it('sans repreneur, le retrait attend l’aveu « sans responsable »', async () => {
    fetchMemberPortfolio.mockResolvedValue({
      user_id: 7, portfolio: { ...VIDE, visits: 1 }, transferable: ['visits'], pending: [],
    });
    removeMember.mockResolvedValue(undefined);
    rendu();

    expect(await screen.findByText('Visites à venir')).toBeInTheDocument();
    const retirer = await screen.findByRole('button', { name: "Retirer de l'agence" });
    expect(retirer).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(retirer);

    await waitFor(() => expect(removeMember).toHaveBeenCalledWith('jeton', 3, 7, { leave_unassigned: true }));
  });

  /** TCK-603 AC5 — les biens se transmettent comme le reste : ni « pas encore transmissible », ni aveu. */
  it('les biens du partant se transmettent sans aveu', async () => {
    fetchMemberPortfolio.mockResolvedValue({
      user_id: 7,
      portfolio: { ...VIDE, responsible_properties: 2, held_properties: 1 },
      transferable: TOUT,
      pending: [],
    });
    handOverPortfolio.mockResolvedValue({
      moved: { responsible_properties: 2, held_properties: 1 }, unassigned: {}, removed: true,
    });
    const onDone = rendu();

    const portefeuille = await screen.findByTestId('handover-portfolio');
    expect(portefeuille).toHaveTextContent('Biens dont il est l’agent responsable2');
    expect(portefeuille).toHaveTextContent('Biens saisis à son nom1');
    expect(portefeuille).not.toHaveTextContent('pas encore transmissible');
    await userEvent.click(await screen.findByRole('combobox', { name: 'Repreneur' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Awa Diop' }));
    expect(screen.queryByRole('checkbox')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Relire' }));

    const relecture = screen.getByTestId('handover-review');
    expect(relecture).toHaveTextContent('2 × Biens dont il est l’agent responsable');
    expect(relecture).toHaveTextContent('1 × Biens saisis à son nom');
    await userEvent.click(screen.getByRole('button', { name: 'Transmettre et retirer' }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(handOverPortfolio).toHaveBeenCalledWith('jeton', 3, 7, {
      successor_id: 8, remove_after: true, leave_unassigned: false,
    });
  });

  /** TCK-2170 (P204.04) — les demandes de contact non traitées sont une catégorie du portefeuille. */
  it('compte les demandes de contact non traitées du partant', async () => {
    fetchMemberPortfolio.mockResolvedValue({
      user_id: 7, portfolio: { ...VIDE, contact_leads: 2 }, transferable: TOUT, pending: [],
    });
    rendu();

    const portefeuille = await screen.findByTestId('handover-portfolio');
    expect(portefeuille).toHaveTextContent('Demandes de contact non traitées2');
    expect(portefeuille).not.toHaveTextContent('pas encore transmissible');
  });

  /** TCK-3301 (P275.08) — les bailleurs dont il est le référent sont une catégorie du portefeuille. */
  it('compte les bailleurs dont le partant est le référent', async () => {
    fetchMemberPortfolio.mockResolvedValue({
      user_id: 7, portfolio: { ...VIDE, owner_referents: 3 }, transferable: TOUT, pending: [],
    });
    rendu();

    const portefeuille = await screen.findByTestId('handover-portfolio');
    expect(portefeuille).toHaveTextContent('Bailleurs dont il est le référent3');
    expect(portefeuille).not.toHaveTextContent('pas encore transmissible');
  });

  /** P275.06 (TCK-3339) — ses invitations d'équipe ouvertes se décident à part, et ne bloquent rien. */
  it('montre ses invitations ouvertes, les reprend ou les révoque, et n’exige aucun choix', async () => {
    const traces = { open_invitations: 2, can_take_over_invitations: true, can_revoke_invitations: true, open_share_links: 0 };
    fetchMemberPortfolio.mockResolvedValue({ user_id: 7, portfolio: VIDE, transferable: TOUT, pending: [], traces });
    removeMember.mockRejectedValue(new Error('hors ligne'));
    rendu();

    const reste = await screen.findByTestId('handover-traces');
    expect(reste).toHaveTextContent('2 invitations d’équipe envoyées par Moussa Fall sont encore ouvertes.');
    expect(screen.queryByText(/ne laisse rien en suspens/)).toBeNull();
    expect(screen.getByRole('radio', { name: /Ne rien décider/ })).toBeChecked();
    const retirer = screen.getByRole('button', { name: "Retirer de l'agence" });
    await userEvent.click(retirer);
    await waitFor(() => expect(removeMember).toHaveBeenLastCalledWith('jeton', 3, 7, { leave_unassigned: false }));

    await userEvent.click(screen.getByRole('radio', { name: 'Reprendre à mon nom' }));
    await userEvent.click(retirer);
    await waitFor(() =>
      expect(removeMember).toHaveBeenLastCalledWith('jeton', 3, 7, { leave_unassigned: false, open_invitations: 'take_over' }));

    await userEvent.click(screen.getByRole('radio', { name: 'Révoquer' }));
    await userEvent.click(retirer);
    await waitFor(() =>
      expect(removeMember).toHaveBeenLastCalledWith('jeton', 3, 7, { leave_unassigned: false, open_invitations: 'revoke' }));
  });

  it('n’offre pas de reprendre une invitation que l’administrateur ne pourrait pas émettre', async () => {
    fetchMemberPortfolio.mockResolvedValue({
      user_id: 7, portfolio: { ...VIDE, tasks: 1 }, transferable: TOUT, pending: [],
      traces: { open_invitations: 1, can_take_over_invitations: false, can_revoke_invitations: false, open_share_links: 0 },
    });
    rendu();

    expect(await screen.findByTestId('handover-traces')).toHaveTextContent('1 invitation d’équipe envoyée par Moussa Fall est encore ouverte.');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByText(/le lien reste bloqué/)).toBeInTheDocument();
  });

  /** P275.07 (TCK-3341) — ses liens de partage ouverts : comptés, case décochée par défaut, rien d'exigé. */
  it('compte ses liens de partage et ne les révoque que si la case est cochée', async () => {
    const traces = { open_invitations: 0, can_take_over_invitations: false, can_revoke_invitations: false, open_share_links: 4 };
    fetchMemberPortfolio.mockResolvedValue({ user_id: 7, portfolio: VIDE, transferable: TOUT, pending: [], traces });
    removeMember.mockRejectedValue(new Error('hors ligne'));
    rendu();

    expect(await screen.findByTestId('handover-traces'))
      .toHaveTextContent('4 liens de partage créés par Moussa Fall sont encore ouverts sur des pièces de l’agence.');
    const caseLiens = screen.getByRole('checkbox', { name: 'Révoquer ces liens' });
    expect(caseLiens).not.toBeChecked();
    expect(screen.queryByRole('radio')).toBeNull();
    const retirer = screen.getByRole('button', { name: "Retirer de l'agence" });
    await userEvent.click(retirer);
    await waitFor(() => expect(removeMember).toHaveBeenLastCalledWith('jeton', 3, 7, { leave_unassigned: false }));

    await userEvent.click(caseLiens);
    await userEvent.click(retirer);
    await waitFor(() =>
      expect(removeMember).toHaveBeenLastCalledWith('jeton', 3, 7, { leave_unassigned: false, revoke_share_links: true }));
  });

  it('envoie ses choix avec la passation', async () => {
    fetchMemberPortfolio.mockResolvedValue({
      user_id: 7, portfolio: { ...VIDE, tasks: 1 }, transferable: TOUT, pending: [],
      traces: { open_invitations: 1, can_take_over_invitations: true, can_revoke_invitations: true, open_share_links: 1 },
    });
    handOverPortfolio.mockResolvedValue({ moved: { tasks: 1 }, unassigned: {}, removed: true });
    const onDone = rendu();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Repreneur' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Awa Diop' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Reprendre à mon nom' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Révoquer ces liens' }));
    await userEvent.click(screen.getByRole('button', { name: 'Relire' }));
    await userEvent.click(screen.getByRole('button', { name: 'Transmettre et retirer' }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(handOverPortfolio).toHaveBeenCalledWith('jeton', 3, 7, {
      successor_id: 8, remove_after: true, leave_unassigned: false, open_invitations: 'take_over', revoke_share_links: true,
    });
  });

  it('un portefeuille vide se retire sans passation ni aveu', async () => {
    fetchMemberPortfolio.mockResolvedValue({ user_id: 7, portfolio: VIDE, transferable: [], pending: [] });
    removeMember.mockResolvedValue(undefined);
    rendu();

    expect(await screen.findByText(/Son portefeuille est vide/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: "Retirer de l'agence" }));
    await waitFor(() => expect(removeMember).toHaveBeenCalledWith('jeton', 3, 7, { leave_unassigned: false }));
  });

  it("nomme un partant sans nom par son e-mail (P220.04, TCK-2138)", async () => {
    fetchMemberPortfolio.mockResolvedValue({
      user_id: 7,
      portfolio: { ...VIDE, tasks: 1 },
      transferable: TOUT,
      pending: [],
    });
    rendu({ id: 7, first_name: '', last_name: '', email: 'moussa@example.test' });

    await userEvent.click(await screen.findByRole('combobox', { name: 'Repreneur' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Awa Diop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Relire' }));

    expect(screen.getByTestId('handover-review')).toHaveTextContent(
      'Awa Diop reprendra ce que moussa@example.test porte',
    );
  });
});
