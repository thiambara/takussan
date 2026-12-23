/**
 * TCK-600 (ADR-0055 §6) — AC5g : la bannière lit la session sur le serveur du front, jamais dans un
 * stockage du navigateur (elle lisait `localStorage['takussan.impersonation']`, jeton compris).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { IMPERSONATION_MARKER_COOKIE } from '@/lib/impersonation';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { ImpersonationBanner } from '../ImpersonationBanner';

const api = doublerLApi();
const COURANTE = '/api/impersonation/current';
const FIN = '/api/impersonation/stop';
const UNE_MINUTE = 60_000;

const session = () => ({
  data: {
    session_id: 7,
    impersonator: { id: 1, name: 'Ibrahima Fall' },
    target: { id: 42, name: 'Awa Diop' },
    expires_at: new Date(Date.now() + 10 * UNE_MINUTE).toISOString(),
    remaining_seconds: 10 * 60,
    read_only: true,
  },
});

const poserLeTemoin = () => {
  document.cookie = `${IMPERSONATION_MARKER_COOKIE}=1; path=/`;
};
const retirerLeTemoin = () => {
  document.cookie = `${IMPERSONATION_MARKER_COOKIE}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
};

const assign = vi.fn();
const locationOriginale = window.location;

/** Avance l'horloge simulée, puis laisse le réseau simulé répondre. */
async function avancer(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await api.auRepos();
}

describe('<ImpersonationBanner>', () => {
  beforeEach(() => {
    assign.mockClear();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...locationOriginale, assign } });
    api.sur('POST', FIN, { data: { session_id: 7 } });
  });
  afterEach(() => {
    vi.useRealTimers();
    retirerLeTemoin();
    Object.defineProperty(window, 'location', { configurable: true, value: locationOriginale });
  });

  it("hors session, ne rend rien et n'interroge rien", async () => {
    rendre(<ImpersonationBanner />);
    await api.auRepos();

    expect(screen.queryByTestId('impersonation-banner')).not.toBeInTheDocument();
    expect(api.appels()).toEqual([]);
    expect(assign).not.toHaveBeenCalled();
  });

  it('pendant une session : cible, lecture seule, heure de fin ; « Quitter » termine et revient à la fiche', async () => {
    poserLeTemoin();
    api.sur('GET', COURANTE, session());
    rendre(<ImpersonationBanner />);

    const banniere = await screen.findByTestId('impersonation-banner');
    expect(banniere).toHaveTextContent('Lecture seule');
    expect(banniere).toHaveTextContent('Awa Diop');
    expect(banniere).toHaveTextContent(/\d{2}:\d{2}/);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Quitter' }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/super-admin/users/42'));
    expect(api.appels(FIN)).toHaveLength(1);
  });

  it("une session que le serveur ne connaît déjà plus à la première lecture ne s'affiche pas", async () => {
    poserLeTemoin();
    api.refuser('GET', COURANTE, 404, { code: 'impersonation.no_session' });
    rendre(<ImpersonationBanner />);
    await api.auRepos();

    expect(screen.queryByTestId('impersonation-banner')).not.toBeInTheDocument();
  });

  // TCK-3174 (P254.02) — la session peut finir hors de cet écran (cible bloquée, sessions révoquées) :
  // l'opérateur ne reste pas devant les données de la cible sans bannière.
  describe('la session finit sans que l’opérateur la quitte', () => {
    const monterUneSession = async () => {
      vi.useFakeTimers();
      poserLeTemoin();
      // Comme le serveur : la durée restante décroît d'une lecture à l'autre.
      const fin = Date.now() + 10 * UNE_MINUTE;
      api.sur('GET', COURANTE, () => ({
        data: { ...session().data, remaining_seconds: Math.max(0, Math.floor((fin - Date.now()) / 1000)) },
      }));
      rendre(<ImpersonationBanner />);
      await avancer(0);
      expect(screen.getByTestId('impersonation-banner')).toBeInTheDocument();
    };

    it('fermée par le serveur (404 à la relecture) : retour à la fiche de la cible, une fois', async () => {
      await monterUneSession();
      api.refuser('GET', COURANTE, 404, { code: 'impersonation.no_session' });
      await avancer(UNE_MINUTE + 1_000);
      await avancer(5 * UNE_MINUTE);

      expect(assign.mock.calls).toEqual([['/super-admin/users/42']]);
    });

    it('témoin échu avant la minuterie : même retour', async () => {
      await monterUneSession();
      retirerLeTemoin();
      await avancer(UNE_MINUTE + 1_000);

      expect(assign.mock.calls).toEqual([['/super-admin/users/42']]);
    });

    it('une panne de lecture (502) ne dit pas la session finie : la bannière reste', async () => {
      await monterUneSession();
      api.refuser('GET', COURANTE, 502, { code: 'server_error' });
      await avancer(2 * UNE_MINUTE);

      expect(screen.getByTestId('impersonation-banner')).toBeInTheDocument();
      expect(assign).not.toHaveBeenCalled();
    });

    // TCK-3178 (P254.06) — un poste en avance de vingt minutes fermait la session dès son ouverture.
    it('l’horloge du poste ne décide pas de la fin : la durée restante du serveur, seule', async () => {
      vi.useFakeTimers();
      poserLeTemoin();
      const ouverte = session();
      ouverte.data.expires_at = new Date(Date.now() - 10 * UNE_MINUTE).toISOString();
      api.sur('GET', COURANTE, ouverte);
      rendre(<ImpersonationBanner />);
      await avancer(0);
      await avancer(5_000);

      expect(screen.getByTestId('impersonation-banner')).toBeInTheDocument();
      expect(api.appels(FIN)).toHaveLength(0);

      ouverte.data.remaining_seconds = 0;
      api.sur('GET', COURANTE, ouverte);
      await avancer(UNE_MINUTE);
      await avancer(0);
      expect(assign).toHaveBeenCalledWith('/super-admin/users/42');
    });

    it('à l’échéance : la session se ferme et l’opérateur revient à la fiche', async () => {
      await monterUneSession();
      await avancer(10 * UNE_MINUTE + 1_000);

      expect(api.appels(FIN)).toHaveLength(1);
      expect(assign).toHaveBeenCalledWith('/super-admin/users/42');
    });
  });
});
