import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { fetchAdminAiProviders, fetchAdminAiUsages, patchAdminAiUsage } from '@/lib/queries/super-admin';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { AiUsageRow } from '@/types/super-admin';
import { AiUsagesPanel } from '../AiUsagesPanel';

vi.mock('@/lib/queries/super-admin', () => ({
  fetchAdminAiUsages: vi.fn(),
  fetchAdminAiProviders: vi.fn(),
  patchAdminAiUsage: vi.fn(),
}));

const usage: AiUsageRow = {
  key: 'essai.extraction', role: 'extraction', prompt_version: 1, max_data_class: 'publique', authority: 'x', enabled: true,
  forced: null, daily_budget_usd: '0.5', default_daily_budget_usd: '0.5', spent_today_usd: '0.00000000004',
  chain: [{ provider: 'anthropic', model: 'modele-a', max_tokens: null }],
};
const providers = [{ key: 'anthropic', legal_name: 'Anthropic', key_present: true, selectable: true, reason: null, host: 'api.anthropic.com', models: ['modele-a', 'modele-b'] }];

function renderPanel() {
  rendre(<AiUsagesPanel />, { compte: { utilisateur: { id: 1, roles: ['super_admin'] } }, gestes: SUPER_ADMIN });
}

async function ouvrirLesReglages() {
  await userEvent.click(await screen.findByRole('button', { name: 'Réglages' }));
}

describe('usages IA (TCK-2385)', () => {
  beforeEach(() => {
    vi.mocked(fetchAdminAiUsages).mockReset().mockResolvedValue({ data: [usage], meta: { usd_to_xof: '600' } });
    vi.mocked(fetchAdminAiProviders).mockReset().mockResolvedValue({ data: providers });
    vi.mocked(patchAdminAiUsage).mockReset().mockResolvedValue({ data: [usage], meta: { usd_to_xof: '600' } });
  });

  it('ne propose pas le modèle d’un fournisseur non sélectionnable, sauf le forçage en place (TCK-2450)', async () => {
    vi.mocked(fetchAdminAiProviders).mockResolvedValue({ data: [...providers, { key: 'openai', legal_name: 'OpenAI', key_present: false, selectable: false, reason: 'key_missing', host: 'api.openai.com', models: ['modele-o'] }] });
    vi.mocked(fetchAdminAiUsages).mockResolvedValue({ data: [{ ...usage, forced: { provider: 'openrouter', model: 'modele-r', max_tokens: null } }], meta: { usd_to_xof: '600' } });
    renderPanel();
    await ouvrirLesReglages();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Modèle forcé' }));

    expect(await screen.findByRole('option', { name: 'Anthropic · modele-a' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'openrouter/modele-r' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'OpenAI · modele-o' })).not.toBeInTheDocument();
  });

  it('ne propose de forcer que les modèles de la nature du rôle (P274.08)', async () => {
    vi.mocked(fetchAdminAiProviders).mockResolvedValue({ data: [{ ...providers[0], model_kinds: { 'modele-a': 'text', 'modele-b': 'transcription' } }] });
    renderPanel();
    await ouvrirLesReglages();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Modèle forcé' }));

    expect(await screen.findByRole('option', { name: 'Anthropic · modele-a' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Anthropic · modele-b' })).not.toBeInTheDocument();
  });

  it('un changement de modèle seul n’épingle pas le plafond par défaut', async () => {
    renderPanel();
    await ouvrirLesReglages();
    expect(await screen.findByLabelText('Plafond journalier (USD)')).toHaveValue('');
    expect(screen.getByText(/Défaut : 300\s*F\s*CFA/)).toBeInTheDocument(); // TCK-3078 — F CFA d'abord

    await userEvent.click(screen.getByRole('combobox', { name: 'Modèle forcé' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Anthropic · modele-b' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    const payload = vi.mocked(patchAdminAiUsage).mock.calls[0][1];
    expect(payload).toEqual({ forced_provider: 'anthropic', forced_model: 'modele-b' });
    expect('daily_budget_usd' in payload).toBe(false);
  });

  it('abaisser le plafond d’un usage forcé n’envoie pas le forçage : le modèle peut être sorti du catalogue', async () => {
    vi.mocked(fetchAdminAiUsages).mockResolvedValue({ data: [{ ...usage, forced: { provider: 'anthropic', model: 'modele-retire', max_tokens: null } }], meta: { usd_to_xof: '600' } });
    renderPanel();
    await ouvrirLesReglages();

    await userEvent.type(await screen.findByLabelText('Plafond journalier (USD)'), '0.01');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(vi.mocked(patchAdminAiUsage).mock.calls[0][1]).toEqual({ daily_budget_usd: '0.01' });
  });

  it('forcer un modèle sous la référence ouvre le motif, et le rejeu le porte (P274.04)', async () => {
    vi.mocked(patchAdminAiUsage).mockRejectedValueOnce(new ApiError(422, { code: 'ai.evaluation_below_baseline', message: 'Ce modèle a été évalué sous la référence : indiquez un motif.' }));
    renderPanel();
    await ouvrirLesReglages();
    await userEvent.click(await screen.findByRole('combobox', { name: 'Modèle forcé' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Anthropic · modele-b' }));
    expect(screen.queryByLabelText('Motif de la dérogation')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    const motif = await screen.findByLabelText('Motif de la dérogation');
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await userEvent.type(motif, 'Panne prolongée');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(vi.mocked(patchAdminAiUsage).mock.lastCall?.[1]).toEqual({ forced_provider: 'anthropic', forced_model: 'modele-b', override_reason: 'Panne prolongée' });
  });

  it('retirer le forçage l’envoie', async () => {
    vi.mocked(fetchAdminAiUsages).mockResolvedValue({ data: [{ ...usage, forced: { provider: 'anthropic', model: 'modele-a', max_tokens: null } }], meta: { usd_to_xof: '600' } });
    renderPanel();
    await ouvrirLesReglages();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Modèle forcé' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Celui du rôle' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(vi.mocked(patchAdminAiUsage).mock.calls[0][1]).toEqual({ forced_provider: null, forced_model: null });
  });

  it('un plafond saisi est envoyé', async () => {
    renderPanel();
    await ouvrirLesReglages();

    await userEvent.type(await screen.findByLabelText('Plafond journalier (USD)'), '0,00000000004');
    expect(screen.getByText(/^≈ 0,000000024\s*F\s*CFA$/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(vi.mocked(patchAdminAiUsage).mock.calls[0][1]).toMatchObject({ daily_budget_usd: '0.00000000004' });
  });

  it('un plafond propre à l’usage s’affiche, et le vider renvoie null (retour au défaut)', async () => {
    vi.mocked(fetchAdminAiUsages).mockResolvedValue({ data: [{ ...usage, daily_budget_usd: '9' }], meta: { usd_to_xof: '600' } });
    renderPanel();
    await ouvrirLesReglages();
    const champ = await screen.findByLabelText('Plafond journalier (USD)');
    expect(champ).toHaveValue('9');

    await userEvent.clear(champ);
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(vi.mocked(patchAdminAiUsage).mock.calls[0][1]).toMatchObject({ daily_budget_usd: null });
  });

  it('une saisie qui n’est pas un montant ne part pas', async () => {
    renderPanel();
    await ouvrirLesReglages();

    await userEvent.type(await screen.findByLabelText('Plafond journalier (USD)'), '1e-3');

    expect(screen.getByRole('alert')).toHaveTextContent('Saisissez un montant en dollars');
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  });

  it('AC10 — la dépense se lit sans se lire 0 ; TCK-3078 : en F CFA d’abord, le dollar en infobulle', async () => {
    renderPanel();

    const ligne = await screen.findByRole('row', { name: /essai\.extraction/ });
    expect(ligne).toHaveTextContent(/0,000000024\s*F\s*CFA\s*\/\s*300\s*F\s*CFA/);
    expect(within(ligne).getByText(/^0,000000024\s*F\s*CFA$/)).toHaveAttribute('title', '$0.00000000004');
  });

  it('une lecture des fournisseurs en échec s’affiche au lieu de vider le menu en silence', async () => {
    vi.mocked(fetchAdminAiProviders).mockRejectedValue(new Error('Boum'));
    renderPanel();
    await ouvrirLesReglages();

    expect(await screen.findByRole('alert')).toHaveTextContent('Les modèles disponibles n’ont pas pu être chargés');
  });
});
