import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SuperAdminRadarAdvertisersPage, { generateMetadata } from '../page';

// TCK-3037 — la garde de page serveur juge les gestes de l'opérateur ; ce fichier éprouve la page derrière elle.
const garde = vi.hoisted(() => ({ reponse: null as unknown }));
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => garde.reponse }));

/** TCK-2388 — la page des files d'annonceurs : elle rend la liste, et son titre vient des messages des files. */
vi.mock('next-intl/server', () => ({
  getTranslations: async (espace: string) => (cle: string) => `${espace}.${cle}`,
}));
const montee = vi.hoisted(() => ({ n: 0 }));
vi.mock('@/components/admin/super/radar/annonceur/RadarAdvertiserList', () => ({
  RadarAdvertiserList: () => {
    montee.n += 1;
    return <div data-testid="liste-annonceurs" />;
  },
}));

describe('/super-admin/radar/advertisers (TCK-2388)', () => {
  it('rend la liste des files', async () => {
    garde.reponse = null;
    render(await SuperAdminRadarAdvertisersPage());
    expect(screen.getByTestId('liste-annonceurs')).toBeInTheDocument();
  });

  // TCK-3061 (AC4) — sans le geste, « Réservé » à la place de la liste : la liste n'est pas montée, rien n'est lu.
  it('sans le geste : l’état « Réservé » de la garde, jamais la liste', async () => {
    garde.reponse = <p>Réservé</p>;
    montee.n = 0;
    render(await SuperAdminRadarAdvertisersPage());
    expect(screen.getByText('Réservé')).toBeInTheDocument();
    expect(screen.queryByTestId('liste-annonceurs')).toBeNull();
    expect(montee.n).toBe(0);
  });

  it('le titre de l’onglet vient des messages des files d’annonceurs', async () => {
    expect(await generateMetadata()).toEqual({ title: 'superAdmin.pages.radar.advertisers.metaTitle' });
  });
});
