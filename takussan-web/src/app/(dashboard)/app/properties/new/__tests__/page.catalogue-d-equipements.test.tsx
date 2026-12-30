import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

/**
 * TCK-3382 (P286.02) — la page dit à l'assistant que le catalogue d'équipements n'a pas pu être lu (`null`), au lieu
 * de lui passer un catalogue vide.
 */
const lecture = vi.hoisted(() => ({ resultat: null as unknown }));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/access/pages-admin-server', () => ({ capacitesDuProfilActif: async () => ['properties.create'] }));
vi.mock('@/app/actions/auth', () => ({ getMeAction: async () => ({ id: 1, roles: ['agent'] }) }));
vi.mock('@/app/actions/admin-tags', () => ({ fetchTagsAction: async () => lecture.resultat }));
vi.mock('@/app/actions/dashboard-properties', () => ({ fetchListingQuotaAction: async () => null }));
vi.mock('@/components/property-form/PropertyWizard', () => ({
  PropertyWizard: ({ tags }: { tags: readonly unknown[] | null }) => <p>{tags === null ? 'illisible' : `${tags.length} équipement(s)`}</p>,
}));

const { default: Page } = await import('../page');

describe('/app/properties/new — le catalogue d’équipements', () => {
  it.each([
    ['lu', { ok: true, data: { data: [{ id: 1 }] } }, '1 équipement(s)'],
    ['lu et vide', { ok: true, data: { data: [] } }, '0 équipement(s)'],
    ['en échec', { ok: false, message: 'panne' }, 'illisible'],
  ])('%s', async (_cas, resultat, attendu) => {
    lecture.resultat = resultat;
    render(await Page());
    expect(screen.getByText(attendu)).toBeInTheDocument();
  });
});
