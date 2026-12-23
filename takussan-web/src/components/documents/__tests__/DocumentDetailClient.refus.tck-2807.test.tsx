/**
 * TCK-2807 — la fiche d'un document distingue le refus (403), l'absence (404) et la panne : un 403 ne
 * se dit plus « introuvable », et ni le 403 ni le 404 ne proposent « Réessayer », qui n'y changerait
 * rien. Une panne garde sa reprise, comme dans `QueryBoundary` (TCK-2751).
 *
 * La lecture du document est la VRAIE (`useDocumentWithVersions` → `useApiQuery` → `apiRequest`) sur
 * un `fetch` doublé : l'`ApiError` naît de la réponse, et la relance se compte en requêtes.
 */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { DocumentDetailClient } from '../DocumentDetailClient';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 11 }, token: 'jeton-du-lecteur' }) }));

const fetchMock = vi.fn();
const lecturesDuDocument = () => fetchMock.mock.calls.filter(([url]) => /\/api\/documents\/7(\?|$)/.test(String(url))).length;

function rendre() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const avecClient = (ui: ReactNode) => <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
  render(withIntl(avecClient(<DocumentDetailClient documentId={7} />)));
  return client;
}

const reponse = (status: number, corps: unknown) =>
  new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('<DocumentDetailClient> sur une lecture en erreur (TCK-2807)', () => {
  it('AC3 — un 403 dit le refus, sans « Réessayer » et sans « introuvable »', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(reponse(403, { message: 'This action is unauthorized.' })));
    rendre();

    expect(await screen.findByText('Votre profil actif ne permet pas d\'ouvrir ce document.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    expect(screen.queryByText(/introuvable/i)).toBeNull();
  });

  it('AC3 — un 404 dit « introuvable », sans « Réessayer »', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(reponse(404, { message: 'Not found.' })));
    rendre();

    expect(await screen.findByText('Document introuvable.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
  });

  it('AC3 — une panne (500) propose « Réessayer », et un clic relance la lecture', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(reponse(500, { message: 'Server Error' })));
    rendre();

    const reessayer = await screen.findByRole('button', { name: 'Réessayer' });
    expect(screen.queryByText(/introuvable/i)).toBeNull();
    expect(lecturesDuDocument()).toBe(1);
    await userEvent.click(reessayer);
    await vi.waitFor(() => expect(lecturesDuDocument()).toBe(2));
  });
});

/**
 * TCK-3150 (P260.08) — la fiche se relit d'elle-même avant que son lien signé expire. Une relecture qui
 * tombe en panne ne retire pas la fiche déjà lue, ni le formulaire ouvert dessus ; un refus ou une
 * absence, si : la personne ne lit plus ce document.
 */
describe('<DocumentDetailClient> sur une relecture en erreur', () => {
  const FICHE = {
    id: 7, documentable_id: 3, documentable_type: 'App\\Models\\Property', uploaded_by: 1, name: 'Titre foncier', type: null,
    description: null, is_verified: false, verified_by: null, verified_at: null, expiry_date: null,
    file_url: 'https://media.test/signe/titre.pdf', file_name: 'titre.pdf', file_size: 1024, mime_type: 'application/pdf',
    created_at: '2026-06-28T10:00:00Z', active_version: null, versions: [],
  };

  async function relireEn(status: number) {
    let statut = 200;
    fetchMock.mockImplementation((url: unknown) =>
      Promise.resolve(
        /\/api\/documents\/7(\?|$)/.test(String(url))
          ? reponse(statut, statut === 200 ? { data: FICHE } : { message: 'Erreur' })
          : reponse(200, { data: [] }),
      ));
    const client = rendre();
    expect((await screen.findAllByText('Titre foncier')).length).toBeGreaterThan(0);

    statut = status;
    await act(() => client.refetchQueries({ queryKey: ['documents', 'detail-with-versions', 7] }));
    expect(lecturesDuDocument()).toBe(2);
  }

  it('une panne (500) laisse la fiche à l\'écran', async () => {
    await relireEn(500);
    expect(screen.getAllByText('Titre foncier').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
  });

  it('un refus (403) la remplace', async () => {
    await relireEn(403);
    expect(await screen.findByText('Votre profil actif ne permet pas d\'ouvrir ce document.')).toBeInTheDocument();
    expect(screen.queryByText('Titre foncier')).toBeNull();
  });
});
