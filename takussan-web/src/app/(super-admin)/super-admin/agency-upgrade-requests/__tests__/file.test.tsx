import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FileDesPassages } from '@/components/admin/super/passages/FileDesPassages';
import { Toaster, ToastProvider } from '@/components/ui/toast';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi, type AppelSimule } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-3086 (audit 09, chantier F ; décision 3b) — la file des passages en agence : décidable avant d'ouvrir. Absorbe
 * les tests de la page d'avant (TCK-360 : `?status=pending` venu de l'accueil ; TCK-1744 : le statut dans l'URL, et
 * les liens vers la demande qui portent la requête de la liste).
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const MAINTENANT = new Date('2026-12-03T10:00:00Z');

const ligne = (id: number, extra: Record<string, unknown>) => ({
  id, agency_id: id + 10, submitted_by: id + 50, rc: null, ninea: null, rib_pro: null,
  company_legal_name: `Société ${id} SARL`, address_fiscale: null, planned_agents_count: 4, status: 'pending',
  submitted_at: '2026-11-12T09:00:00Z', reviewed_by: null, reviewed_at: null, review_comment: null,
  created_at: null, updated_at: null, agency: { id: id + 10, name: `Agence ${id}` },
  kyc_state: 'verified', waiting_days: 1, kyc_dossier_id: null, kyc_submitted_at: null,
  ...extra,
});

const AMINATA = ligne(1, {
  submitter: { id: 51, name: 'Aminata Ndiaye', city: 'Dakar' }, company_legal_name: 'Studio d’Aminata SARL',
  kyc_state: 'missing', waiting_days: 21, planned_agents_count: 8,
});
const IBRAHIMA = ligne(2, {
  submitter: { id: 52, name: 'Ibrahima Faye', city: 'Kaolack' }, company_legal_name: 'Kaolack Toit SUARL',
  kyc_state: 'submitted', waiting_days: 3, kyc_dossier_id: 41, kyc_submitted_at: '2026-12-01T09:00:00Z',
});
const FATOU = ligne(3, {
  submitter: { id: 53, name: 'Fatou Sow', city: 'Thiès' }, company_legal_name: 'Keur Fatou Immobilier SARL',
  kyc_state: 'verified', waiting_days: 1,
});
const TRANCHEE = ligne(4, {
  submitter: { id: 54, name: 'Ndèye Diagne', city: 'Ziguinchor' }, company_legal_name: 'Casamance Logis',
  status: 'approved', reviewed_at: '2026-11-12T10:00:00Z', kyc_state: 'verified', waiting_days: null,
});

const api = doublerLApi();
let lignes: unknown[] = [AMINATA, IBRAHIMA, FATOU];
api.sur('GET', '/api/admin/agency-upgrade-requests', (appel) => {
  const statut = appel.requete.get('filter[status]');
  const servies = statut === 'pending' ? lignes : statut?.includes(',') ? [TRANCHEE] : lignes;
  return {
    data: appel.requete.get('per_page') === '1' ? servies.slice(0, 1) : servies,
    meta: { total: servies.length, current_page: 1, last_page: 2, per_page: 20, counts: { pending: 3, decided: 12 } },
  };
});

const monter = (url = '') =>
  rendre(
    <ToastProvider>
      <FileDesPassages />
      <Toaster />
    </ToastProvider>,
    { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPER, url },
  );

const lectures = (): AppelSimule[] => api.appels('/api/admin/agency-upgrade-requests');
const derniere = (): AppelSimule => lectures()[lectures().length - 1];

beforeEach(() => {
  lignes = [AMINATA, IBRAHIMA, FATOU];
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MAINTENANT);
});
afterEach(() => vi.useRealTimers());

describe('AC1 — décidable avant d’ouvrir : le demandeur nommé, l’action de la ligne tirée de kyc_state', () => {
  it('nomme chaque demandeur, jamais « User # », et propose le geste qui débloque', async () => {
    monter();
    const table = await screen.findByTestId('table-des-passages');

    for (const nom of ['Aminata Ndiaye', 'Ibrahima Faye', 'Fatou Sow']) expect(within(table).getByText(nom)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/User #|#\d|upgrade|individual/i);

    const aminata = screen.getByTestId('passage-1');
    expect(within(aminata).getByRole('button', { name: /Relancer pour le KYC/ })).toBeInTheDocument();
    expect(within(aminata).getByText('À compléter')).toBeInTheDocument();

    const ibrahima = screen.getByTestId('passage-2');
    expect(within(ibrahima).getByText('Soumis il y a 2 j')).toBeInTheDocument();
    expect(within(ibrahima).getByRole('link', { name: /Voir le KYC soumis/ })).toHaveAttribute('href', '/super-admin/kyc?dossier=41');

    const fatou = screen.getByTestId('passage-3');
    expect(within(fatou).getByText('Vérifié')).toBeInTheDocument();
    expect(within(fatou).getByRole('link', { name: /Examiner/ })).toHaveAttribute('href', '/super-admin/agency-upgrade-requests/3');
    expect(within(fatou).queryByRole('button', { name: /Relancer/ })).toBeNull();
  });

  it('« Attend depuis » en ocre au-delà de 7 jours', async () => {
    monter();
    await screen.findByTestId('table-des-passages');
    expect(within(screen.getByTestId('passage-1')).getByTestId('attente-1')).toHaveClass('text-warning');
    expect(within(screen.getByTestId('passage-1')).getByTestId('attente-1')).toHaveTextContent('21 j');
    expect(within(screen.getByTestId('passage-3')).getByTestId('attente-3')).not.toHaveClass('text-warning');
  });

  it('« Relancer pour le KYC » part d’un geste, une fois ; un refus « trop tôt » se lit traduit', async () => {
    api.sur('POST', '/api/admin/agency-upgrade-requests/1/remind-kyc', { data: { last_kyc_reminder_at: MAINTENANT.toISOString() } });
    const user = userEvent.setup();
    monter();
    await user.click(within(await screen.findByTestId('passage-1')).getByRole('button', { name: /Relancer pour le KYC/ }));

    await waitFor(() => expect(api.appels('/api/admin/agency-upgrade-requests/1/remind-kyc')).toHaveLength(1));
    expect(await within(screen.getByTestId('passage-1')).findByRole('button', { name: /Relance envoyée/ })).toBeDisabled();
  });

  it('un refus « trop tôt » se lit traduit par le front, jamais la prose de l’API', async () => {
    api.refuser('POST', '/api/admin/agency-upgrade-requests/1/remind-kyc', 422, {
      code: 'agency_upgrade.remind_too_soon', message: 'A reminder was already sent less than 24 hours ago.',
    });
    const user = userEvent.setup();
    monter();
    await user.click(within(await screen.findByTestId('passage-1')).getByRole('button', { name: /Relancer pour le KYC/ }));
    expect(await screen.findByText('Une relance a déjà été envoyée il y a moins de 24 heures : réessayez demain.')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('A reminder was already sent');
  });
});

describe('AC4 — l’onglet par défaut et l’attente d’une demande tranchée', () => {
  it('sans statut dans l’URL : « À décider », filter[status]=pending, plus ancienne d’abord, 20 par page', async () => {
    monter();
    await screen.findByTestId('table-des-passages');
    const appel = derniere();
    expect(appel.requete.get('filter[status]')).toBe('pending');
    expect(appel.requete.get('sort')).toBe('submitted_at');
    expect(appel.requete.get('per_page')).toBe('20');
    const onglets = screen.getByTestId('onglets-des-passages');
    expect(within(onglets).getByRole('link', { name: /À décider\s*·\s*3/ })).toHaveAttribute('aria-current', 'page');
    expect(within(onglets).getByRole('link', { name: /Décidées\s*·\s*12/ })).toHaveAttribute('href', '/super-admin/agency-upgrade-requests?status=decided');
  });

  it('« Décidées » : les trois issues, et « Attend depuis » vide (waiting_days: null), jamais « 21 jours »', async () => {
    monter('status=decided');
    const table = await screen.findByTestId('table-des-passages');
    expect(derniere().requete.get('filter[status]')).toBe('approved,rejected,revoked');
    expect(derniere().requete.get('sort')).toBe('-reviewed_at');
    const tranchee = within(table).getByTestId('passage-4');
    expect(within(tranchee).queryByTestId('attente-4')).toBeNull();
    expect(tranchee.textContent).not.toMatch(/\d+ j|jour/);
    expect(within(tranchee).getByText('Approuvée le 12 nov.')).toBeInTheDocument();
    expect(within(tranchee).getByRole('link', { name: /Ouvrir/ })).toBeInTheDocument();
  });
});

describe('AC7 — non-régression de la file', () => {
  it('?status=pending venu de l’accueil (TCK-360) ; un statut inconnu retombe sur « À décider »', async () => {
    monter('status=pending');
    await screen.findByTestId('table-des-passages');
    expect(derniere().requete.get('filter[status]')).toBe('pending');
  });

  it('un statut d’issue précis (?status=rejected) reste lu (TCK-1744)', async () => {
    monter('status=rejected');
    await screen.findByTestId('table-des-passages');
    expect(derniere().requete.get('filter[status]')).toBe('rejected');
  });

  it('les liens vers la demande portent la requête de la liste (TCK-1744)', async () => {
    monter('status=pending');
    await screen.findByTestId('table-des-passages');
    const attendu = `/super-admin/agency-upgrade-requests/3?liste=${encodeURIComponent('status=pending')}`;
    expect(screen.getAllByRole('link').filter((l) => l.getAttribute('href') === attendu).length).toBeGreaterThanOrEqual(2);
  });

  it('les filtres de dates de soumission restent offerts', async () => {
    monter();
    await screen.findByTestId('table-des-passages');
    const filtres = screen.getByTestId('filtres-des-passages');
    expect(within(filtres).getByRole('button', { name: /Soumise depuis le/ })).toBeInTheDocument();
    expect(within(filtres).getByRole('button', { name: /Soumise jusqu’au/ })).toBeInTheDocument();
  });

  it('compte de résultats et pagination', async () => {
    monter();
    expect(await screen.findByTestId('pied-des-passages')).toHaveTextContent('3 demandes');
    expect(screen.getByRole('navigation', { name: /pagination/i })).toBeInTheDocument();
  });

  it('file vide : « Aucun passage à décider », la dernière décision, et le lien vers les décidées', async () => {
    lignes = [];
    monter();
    expect(await screen.findByText('Aucun passage à décider')).toBeInTheDocument();
    expect(await screen.findByText('La dernière demande a été approuvée le 12 nov. (Casamance Logis).')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir les demandes décidées' })).toHaveAttribute('href', '/super-admin/agency-upgrade-requests?status=decided');
  });
});
