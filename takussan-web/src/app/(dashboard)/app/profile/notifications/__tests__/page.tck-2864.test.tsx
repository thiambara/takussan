import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

/**
 * TCK-2864 (AC7) — la page des préférences passe à l'écran la persona de la coque (profil actif).
 * TCK-3875 (P335.03) — et, après elle, celles des rôles dérivés du compte (locataire, client).
 */
const FAITS = vi.hoisted(() => ({ courant: null as unknown }));
vi.mock('@/lib/profil/faits-du-sommaire', () => ({ faitsDuSommaire: async () => FAITS.courant }));
vi.mock('@/components/profile/sommaire/SectionDuProfil', () => ({
  SectionDuProfil: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));
vi.mock('@/components/profile/NotificationPreferencesMatrix', () => ({
  NotificationPreferencesMatrix: ({ personas }: { personas: readonly string[] }) => <div data-slot="matrice" data-personas={personas.join(' ')} />,
}));
vi.mock('next-intl/server', () => ({ getTranslations: async () => (k: string) => k }));

const { default: Page } = await import('../page');

const faits = (roles: string[], profilActif: string | null) => ({
  user: { roles, phone: null, phone_verified_at: null, two_factor_enabled: true, listed_in_public_directory: false, timezone: null },
  profils: [],
  profilActif,
});

describe('/app/profile/notifications — la persona (TCK-2864)', () => {
  it.each<[string[], string | null, string]>([
    [['agent', 'owner'], 'agent:1', 'agent'],
    [['service_provider', 'customer', 'tenant'], 'service_provider:5', 'prestataire locataire client'],
    [['service_provider', 'customer'], 'service_provider:5', 'prestataire client'],
    [['agent', 'owner'], 'owner:2', 'bailleur'],
    [['tenant', 'customer'], null, 'locataire client'],
    // ADR-0144 § 4 — le super-admin est filtré comme tout compte : `client` sans profil d'agence.
    [['super_admin', 'customer'], null, 'client'],
  ])('%j sous %s → %s', async (roles, actif, attendue) => {
    FAITS.courant = faits(roles, actif);
    const { container } = render(await Page());
    expect(container.querySelector('[data-slot="matrice"]')).toHaveAttribute('data-personas', attendue);
  });
});
