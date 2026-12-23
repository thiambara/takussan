/**
 * TCK-3152 (P260.07) — l'archive prête des quittances dit quand elle a été préparée, et « Préparer à nouveau »
 * en redemande une ; la télécharger reste un clic. Le reste du parcours est tenu par
 * `CustomerPayments.tout-telecharger.tck-2916.test.tsx`.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { ArchivePreparee } from '@/lib/documents/coffre';

import { ToutTelechargerLesQuittances } from '../ToutTelechargerLesQuittances';

const ARCHIVES = '/api/me/document-vault/archives';
const api = doublerLApi();

const PRETE: ArchivePreparee = {
  id: 'a1', folder: 'receipts:all', status: 'ready', error_code: null, entries_count: 64,
  expires_at: '2026-11-15T09:05:00+00:00', created_at: '2026-11-14T09:05:00+00:00',
  download_path: `${ARCHIVES}/a1/download?signature=x`,
};
const EN_COURS: ArchivePreparee = { ...PRETE, id: 'a2', status: 'pending', entries_count: null, expires_at: null, download_path: null };

const refaire = () => screen.findByRole('button', { name: 'Préparer à nouveau l’archive de vos quittances' });
const note = () => screen.getByTestId('note-de-l-archive-des-quittances');
const demandes = () => api.appels(ARCHIVES).filter((a) => a.methode === 'POST');

describe('ToutTelechargerLesQuittances — une archive déjà prête', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-14T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('dit la date et l’heure de sa préparation, et porte le geste secondaire sous le téléchargement', async () => {
    api.sur('GET', ARCHIVES, { data: [PRETE] });
    rendre(<ToutTelechargerLesQuittances />);

    const geste = await refaire();
    expect(geste).toHaveTextContent('Préparer à nouveau');
    expect(screen.getByTestId('tout-telecharger-les-quittances').nextElementSibling).toBe(geste);
    expect(geste.parentElement).toHaveClass('flex-col');
    expect(note()).toHaveTextContent('L’archive de vos quittances, préparée le 14 nov. à 09:05, est prête. Elle reste disponible 24 heures.');
  });

  it('« Préparer à nouveau » demande une archive neuve sans télécharger l’ancienne, puis le dit en préparation', async () => {
    let liste = [PRETE];
    api.sur('GET', ARCHIVES, () => ({ data: liste }));
    api.sur('POST', ARCHIVES, () => {
      liste = [EN_COURS];
      return { data: EN_COURS };
    });
    rendre(<ToutTelechargerLesQuittances />);
    fireEvent.click(await refaire());

    await waitFor(() => expect(demandes()).toHaveLength(1));
    expect(demandes()[0]?.corps).toEqual({ folder: 'receipts:all' });
    await waitFor(() => expect(note()).toHaveTextContent('l’archive se prépare'));
    expect(screen.queryByRole('button', { name: /Préparer à nouveau/ })).toBeNull();
    await api.auRepos();
    expect(api.appels(PRETE.download_path!.split('?')[0]!)).toHaveLength(0);
  });

  it('une demande refusée se dit, et l’archive prête reste offerte', async () => {
    api.sur('GET', ARCHIVES, { data: [PRETE] });
    api.refuser('POST', ARCHIVES, 500, { message: 'x' });
    rendre(<ToutTelechargerLesQuittances />);
    fireEvent.click(await refaire());

    expect(await screen.findByRole('alert')).toHaveTextContent('La préparation de l’archive n’a pas pu être demandée. Réessayez.');
    expect(screen.getByTestId('tout-telecharger-les-quittances')).toHaveTextContent('Télécharger l’archive');
    expect(await refaire()).toBeEnabled();
  });
});
