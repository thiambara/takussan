import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SuperAdminRadarAdvertiserPage, { generateMetadata } from '../page';

// TCK-3037 — la garde de page serveur juge les gestes de l'opérateur ; ce fichier éprouve la page derrière elle.
const garde = vi.hoisted(() => ({ reponse: null as unknown }));
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => garde.reponse }));


/**
 * TCK-2388 — la page de la fiche annonceur : un identifiant qui n'est pas un entier positif est un 404,
 * avant tout rendu et tout appel ; sinon la fiche reçoit l'identifiant sous forme de nombre.
 */
const notFoundMock = vi.fn(() => {
  // `notFound()` de Next ne rend pas : il lève. Le mock fait pareil.
  throw new Error('NEXT_NOT_FOUND');
});

vi.mock('next/navigation', () => ({ notFound: () => notFoundMock() }));
vi.mock('next-intl/server', () => ({
  getTranslations: async (espace: string) => (cle: string) => `${espace}.${cle}`,
}));
const montee = vi.hoisted(() => ({ n: 0 }));
vi.mock('@/components/admin/super/radar/annonceur/RadarAdvertiserCard', () => ({
  RadarAdvertiserCard: ({ id, vue }: { id: number; vue?: unknown }) => {
    montee.n += 1;
    return <div data-testid="annonceur" data-id={id} data-type={typeof id} data-vue={JSON.stringify(vue ?? null)} />;
  },
}));

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe('/super-admin/radar/advertisers/[id] (TCK-2388)', () => {
  beforeEach(() => {
    notFoundMock.mockClear();
    garde.reponse = null;
  });

  it.each(['abc', '0', '-3', '1.5', '', '1e'])('« %s » → notFound, sans rendre la fiche', async (id) => {
    await expect(SuperAdminRadarAdvertiserPage(params(id))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it('un entier positif rend la fiche, avec un nombre', async () => {
    render(await SuperAdminRadarAdvertiserPage(params('42')));
    const fiche = screen.getByTestId('annonceur');
    expect(fiche).toHaveAttribute('data-id', '42');
    expect(fiche).toHaveAttribute('data-type', 'number');
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  // TCK-3062 — la vue des files d'où l'on vient passe à la fiche : « ← <file> » et « Annonceur n sur N › » la relisent.
  it('la file, la recherche et la page de l’adresse passent à la fiche', async () => {
    render(await SuperAdminRadarAdvertiserPage({ ...params('42'), searchParams: Promise.resolve({ queue: 'follow_up', q: ['77', 'x'], page: '3' }) }));
    expect(JSON.parse(screen.getByTestId('annonceur').getAttribute('data-vue')!)).toEqual({ file: 'follow_up', recherche: '77', page: 3 });
  });

  // TCK-3062 (AC6) — sans le geste, la garde serveur rend « Réservé » : la fiche n'est pas montée, rien n'est lu.
  it('sans le geste : « Réservé », jamais la fiche', async () => {
    garde.reponse = <p>Réservé</p>;
    montee.n = 0;
    render(await SuperAdminRadarAdvertiserPage(params('42')));
    expect(screen.getByText('Réservé')).toBeInTheDocument();
    expect(montee.n).toBe(0);
  });

  it('le titre de l\'onglet vient des messages de la fiche annonceur', async () => {
    expect(await generateMetadata()).toEqual({ title: 'superAdmin.pages.radar.advertiser.metaTitle' });
  });
});
