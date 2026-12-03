import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchAdminAiProviders, fetchAdminAiUsages } from '@/lib/queries/super-admin';
import { withIntl } from '@/test/intl';
import type { PlatformSetting } from '@/types/super-admin';
import { SettingField } from '../../platform-settings'; // TCK-3075 — la section a laissé place à la page, le champ reste

vi.mock('@/lib/queries/super-admin', () => ({
  fetchAdminAiUsages: vi.fn(),
  fetchAdminAiProviders: vi.fn(),
  patchAdminAiUsage: vi.fn(),
  patchPlatformSettings: vi.fn(),
}));

/** TCK-2979 (ADR-0131 § 8) — la console IA nomme les usages du copilote et liste le rôle `transcription`. */

const rendre = (ui: ReactElement) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(withIntl(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>));
};

describe('console IA du copilote (TCK-2979)', () => {
  beforeEach(() => {
    vi.mocked(fetchAdminAiProviders).mockReset().mockResolvedValue({ data: [] });
  });

  // TCK-3078 — les libellés des usages du copilote et le rôle `transcription` sont prouvés par `ia.tck-3078.test.tsx`
  // (AC5 : tout usage a son libellé français, la clé en petit).

  it('le plafond IA par agence des Paramètres plateforme montre son équivalent en XOF, au taux de la console', async () => {
    vi.mocked(fetchAdminAiUsages).mockReset().mockResolvedValue({ data: [], meta: { usd_to_xof: '600' } });
    const plafond: PlatformSetting = {
      key: 'ai.daily_budget_per_agency_usd', category: 'ai', type: 'decimal', value: '1.5', default_value: null, options: null,
      nullable: true, public: false, requires_restart: false, updated_at: null, updated_by: null,
    };
    rendre(<SettingField setting={plafond} value={plafond.value} onChange={() => {}} />);

    expect(await screen.findByText(/≈ 900\s*F\s*CFA/)).toBeInTheDocument();
  });
});
