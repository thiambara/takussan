import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * TCK-3079 — la page serveur de Rapports › Vitesse du site : `<title>` « Vitesse du site · Console Takussan » (lu dans
 * le vrai dictionnaire `fr`), la garde de page AVANT toute lecture (TCK-3037), et la lecture serveur amorcée sous la
 * clé du navigateur.
 */
const garde = vi.hoisted(() => ({ reservee: null as unknown }));
const lecture = vi.hoisted(() => ({ lire: vi.fn() }));

vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => garde.reservee }));
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));
vi.mock('@/lib/queries/super-admin-web-vitals-server', () => ({ lireSignauxWeb: lecture.lire }));
vi.mock('@/components/admin/super/SignauxWebDesVisiteurs', () => ({ VitesseDuSite: () => <div data-testid="vitesse" /> }));

const page = await import('../page');

beforeEach(() => {
  garde.reservee = null;
  lecture.lire.mockReset();
  lecture.lire.mockResolvedValue([]);
});

describe('/super-admin/web-vitals (TCK-3079)', () => {
  it('<title> « Vitesse du site · Console Takussan »', async () => {
    expect((await page.generateMetadata()).title).toBe('Vitesse du site · Console Takussan');
  });

  it('lit les mesures avec le jeton de l’opérateur et rend l’onglet', async () => {
    render(await page.default());
    expect(screen.getByTestId('vitesse')).toBeInTheDocument();
    expect(lecture.lire).toHaveBeenCalledWith('jeton-operateur');
  });

  it('sans le geste de la page : « Réservé », et rien de lu', async () => {
    garde.reservee = <p data-testid="reservee" />;
    render(await page.default());
    expect(screen.getByTestId('reservee')).toBeInTheDocument();
    expect(screen.queryByTestId('vitesse')).toBeNull();
    expect(lecture.lire).not.toHaveBeenCalled();
  });
});
