import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { AptitudesDuBien } from '@/lib/biens/gestes-du-bien';
import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { TOUS_LES_GESTES_DU_BIEN } from '@/test/gestes-du-bien';
import { rendre } from '@/test/rendu';
import type { PropertyDetail, PropertyListItem } from '@/types/property';
import { PropertyHeaderActions } from '../PropertyHeaderActions';
import { PropertyRowActions } from '../PropertyRowActions';

/**
 * TCK-587 (ADR-0031 §3), TCK-3129 (P257.03, ADR-0139) — les menus d'un bien n'offrent que ce que l'API accorde,
 * lu dans `abilities`. Ils lisaient deux capacités du profil : l'agent sans `properties.update_any` se voyait offrir
 * « Modifier », « Dupliquer », les statuts et « Archiver » sur le bien d'un collègue, autant de 403.
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/dashboard-properties', () => ({
  deletePropertyAction: vi.fn(),
  duplicatePropertyAction: vi.fn(),
  updatePropertyStatusAction: vi.fn(),
  updatePropertyVisibilityAction: vi.fn(),
}));
vi.mock('@/components/ui/toast', async (original) => ({
  ...(await original<typeof import('@/components/ui/toast')>()),
  useToast: () => ({ add: vi.fn() }),
}));

const api = doublerLApi();
api.sur('GET', '/api/me/capabilities', { data: { agency_id: 1, capabilities: [] } });

const A = fr.propertyDashboard.actions;
const STATUT = fr.property.status;
const BIEN = { id: 47, title: 'Studio à Ouakam', slug: 'studio-ouakam', status: 'draft', visibility: 'private' };
const NOM_DU_MENU = (nom: string) => nom === A.more || nom === A.moreFor.replace('{title}', BIEN.title);

type Champs = { readonly abilities?: AptitudesDuBien; readonly status?: string; readonly visibility?: string };
const MENUS = {
  'ligne de la liste': (plus: Champs) => <PropertyRowActions property={{ ...BIEN, ...plus } as unknown as PropertyListItem} layout="menu" />,
  'en-tête de la fiche': (plus: Champs) => <PropertyHeaderActions property={{ ...BIEN, ...plus } as unknown as PropertyDetail} />,
};

async function entrees(): Promise<string[]> {
  await userEvent.setup().click(screen.getByRole('button', { name: NOM_DU_MENU }));
  return (await screen.findAllByRole('menuitem')).map((el) => el.textContent ?? '');
}

describe.each(Object.entries(MENUS))('menu « %s »', (nom, menu) => {
  const modifier = nom === 'ligne de la liste' ? [A.edit] : [];

  it('l’agent sur le bien d’un collègue : « Publier » seul, sans titre de section vide', async () => {
    rendre(menu({ abilities: { publish: true } }));

    expect(await entrees()).toEqual([A.publish]);
    expect(screen.queryByText(A.statusHeading)).toBeNull();
    expect(screen.queryByRole('separator')).toBeNull();
  });

  it('le bailleur sur son bien : il modifie, sans mettre au catalogue ni supprimer', async () => {
    rendre(menu({ abilities: { update: true, duplicate: true, change_status: true, archive: true } }));

    const items = await entrees();
    expect(items).toEqual(expect.arrayContaining([...modifier, A.duplicate, STATUT.rented, A.archive]));
    for (const absent of [A.publish, A.unpublish, STATUT.available, STATUT.published, A.delete]) expect(items).not.toContain(absent);
  });

  it('tous les gestes accordés : tous offerts, « Dépublier » seulement sur un bien public', async () => {
    const { unmount } = rendre(menu({ abilities: TOUS_LES_GESTES_DU_BIEN }));
    const prive = await entrees();
    expect(prive).toEqual(expect.arrayContaining([...modifier, A.publish, A.duplicate, STATUT.available, A.archive, A.delete]));
    expect(prive).not.toContain(A.unpublish);
    unmount();

    rendre(menu({ abilities: TOUS_LES_GESTES_DU_BIEN, visibility: 'public' }));
    const enLigne = await entrees();
    expect(enLigne).toContain(A.unpublish);
    expect(enLigne).not.toContain(A.publish);
  });

  it('P257.04 — un bien loué : ni « Publier » ni « Dépublier », et « Disponible » le remet au catalogue', async () => {
    rendre(menu({ abilities: { ...TOUS_LES_GESTES_DU_BIEN, publish: false, unpublish: false }, status: 'rented' }));

    const items = await entrees();
    expect(items).not.toContain(A.publish);
    expect(items).not.toContain(A.unpublish);
    expect(items).toContain(STATUT.available);
  });

  it.each([['aucun geste accordé', {}], ['aptitudes non servies', undefined]])('%s : pas de menu', (_cas, abilities) => {
    rendre(menu({ abilities }));
    expect(screen.queryByRole('button', { name: NOM_DU_MENU })).toBeNull();
  });
});
