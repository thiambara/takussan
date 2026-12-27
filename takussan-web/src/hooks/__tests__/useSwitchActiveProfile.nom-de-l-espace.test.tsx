/**
 * TCK-3873 (P335.01) — le message de bascule nomme l'espace : l'agence, ou le rôle traduit quand le profil n'a
 * pas d'agence (« Prestataire »), jamais le code de l'API (`service_provider`).
 */
import { act, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CLE_PROFILS } from '@/lib/cache-d-espace';
import { doublerLApi } from '@/test/api-simulee';
import { rendreLeHook } from '@/test/rendu';
import { PROFILE_TYPES, type Profile, type ProfileType } from '@/types/profile';

const toast = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => toast }));
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const { useSwitchActiveProfile } = await import('@/hooks/useProfiles');

const api = doublerLApi().parDefaut({ data: [], meta: {} });

const profil = (type: ProfileType, agence: string | null): Profile => ({
  id: `${type}:2`,
  type,
  numeric_id: 2,
  agency_id: agence ? 7 : null,
  agency: agence ? { id: 7, name: agence, slug: 'a', kind: 'standard' } : undefined,
  status: 'active',
  created_at: null,
});

async function basculerVers(cible: Profile): Promise<unknown> {
  const liste = { data: [cible], meta: { active_profile_id: 'agent:9', count: 1 } };
  api.sur('GET', '/api/me/profiles', liste);
  api.sur('PATCH', '/api/me/active-profile', { data: cible });
  const { result, client } = rendreLeHook(() => useSwitchActiveProfile());
  client.setQueryData(CLE_PROFILS, liste);
  act(() => result.current.mutate(cible.id));
  await waitFor(() => expect(toast.add).toHaveBeenCalled());
  return toast.add.mock.calls[0]![0].title;
}

beforeEach(() => toast.add.mockReset());

describe('useSwitchActiveProfile — le nom de l’espace dans le message (TCK-3873)', () => {
  it('le prestataire, sans agence : « Prestataire »', async () => {
    expect(await basculerVers(profil('service_provider', null))).toBe('Espace basculé sur Prestataire');
  });

  it.each(PROFILE_TYPES)('%s sans agence : jamais le code du type', async (type) => {
    expect(await basculerVers(profil(type, null))).not.toContain(type);
  });

  it('avec une agence, son nom', async () => {
    expect(await basculerVers(profil('agent', 'Dakar Immo'))).toBe('Espace basculé sur Dakar Immo');
  });
});
