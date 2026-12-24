import { describe, expect, it, vi } from 'vitest';

/** TCK-3392 (P286.07) — des étiquettes en échec partent « illisibles » (`null`) au pipeline, jamais comme une liste vide. */
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/app/actions/auth', () => ({ getMeAction: async () => ({ id: 1, roles: ['agent'], agency_id: null }) }));
vi.mock('@/lib/session', () => ({ getToken: async () => 'jeton' }));
vi.mock('@/lib/access/pages-admin-server', () => ({ capacitesDuProfilActif: async () => [] }));
const fetchCrmTags = vi.hoisted(() => vi.fn());
vi.mock('@/lib/queries/customers', () => ({ fetchCrmTags }));
vi.mock('@/components/pipeline/PageDuPipeline', () => ({ PageDuPipeline: () => null }));

import Page from '../page';

const etiquettes = async () => ((await Page()) as { props: { crmTags: unknown } }).props.crmTags;

describe('/app/crm/pipeline — les étiquettes', () => {
  it('lues et vides : une liste vide ; en échec : `null`', async () => {
    fetchCrmTags.mockResolvedValue([]);
    expect(await etiquettes()).toEqual([]);
    fetchCrmTags.mockRejectedValue(new Error('panne'));
    expect(await etiquettes()).toBeNull();
  });
});
