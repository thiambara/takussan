/** TCK-3310 (P278.09) — la page passe à l'aperçu ce que le compte dit de son numéro : vérifié, et sur WhatsApp. */
import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';

const COMPTE = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'fr', getTranslations: async () => (cle: string) => cle }));
vi.mock('@/lib/profil/faits-du-sommaire', () => ({ faitsDuSommaire: async () => ({ user: COMPTE.current, profils: null }) }));
vi.mock('@/lib/profil/faits-publics-de-la-fiche', () => ({ faitsPublicsDeLaFiche: async () => null }));
vi.mock('@/lib/profil/sommaire', () => ({ profilDAgent: () => null }));
vi.mock('@/components/profile/sommaire/SectionDuProfil', () => ({ SectionDuProfil: () => null }));
vi.mock('@/components/profile/ProfileAgentDirectorySection', () => ({ ProfileAgentDirectorySection: () => null }));

import type { CompteDeLaFiche } from '@/components/profile/fiche/ApercuDeLaFiche';
import ProfilePublicProfilePage from '../page';

async function compteTransmis(compte: Record<string, unknown>): Promise<CompteDeLaFiche> {
  COMPTE.current = { full_name: 'Sokhna Sène', phone: '+221770000101', phone_verified_at: '2026-01-10T09:00:00+00:00', ...compte };
  const page = (await ProfilePublicProfilePage()) as ReactElement<{ children: ReactElement<{ compte: CompteDeLaFiche }> }>;
  return page.props.children.props.compte;
}

describe('la page « Fiche publique »', () => {
  it.each([
    [true, true],
    [false, false],
    [null, false],
    [undefined, false],
  ])('phone_whatsapp %s : sur WhatsApp %s, sans changer le numéro vérifié', async (phone_whatsapp, attendu) => {
    expect(await compteTransmis({ phone_whatsapp })).toMatchObject({ telephoneVerifie: true, surWhatsApp: attendu });
  });
});
