import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as comptes from '@/test/bailleurs-doubles';

/** Le personnel aussi bailleur, dans son espace de bailleur d'une agence standard — et personne d'autre. */
const lectures = vi.hoisted(() => ({ agence: vi.fn(), jeton: 'jeton' as string | null }));
vi.mock('@/lib/session', () => ({ getToken: async () => lectures.jeton }));
vi.mock('@/lib/access/server-guards', () => ({ resolveAgencyOrNull: lectures.agence }));

import { dansSonEspaceDeBailleur } from '../espace-de-bailleur';

beforeEach(() => {
  lectures.jeton = 'jeton';
  lectures.agence.mockReset().mockResolvedValue({ id: 7, kind: 'standard' });
});

describe('dansSonEspaceDeBailleur', () => {
  it('l’agent aussi bailleur : sous son profil propriétaire seulement', async () => {
    expect(await dansSonEspaceDeBailleur(comptes.AGENT_EN_BAILLEUR)).toBe(true);
    expect(await dansSonEspaceDeBailleur(comptes.AGENT_EN_AGENT)).toBe(false);
  });

  it('l’admin aussi bailleur d’une agence standard : sous son profil propriétaire seulement', async () => {
    expect(await dansSonEspaceDeBailleur(comptes.ADMIN_EN_BAILLEUR)).toBe(true);
    expect(await dansSonEspaceDeBailleur(comptes.ADMIN_EN_ADMIN)).toBe(false);
  });

  it('l’hôte (agence individual) n’a qu’un espace', async () => {
    lectures.agence.mockResolvedValue({ id: 7, kind: 'individual' });
    expect(await dansSonEspaceDeBailleur(comptes.ADMIN_EN_BAILLEUR)).toBe(false);
  });

  it('une agence illisible, ou aucun jeton : rien ne change', async () => {
    lectures.agence.mockResolvedValue(null);
    expect(await dansSonEspaceDeBailleur(comptes.ADMIN_EN_BAILLEUR)).toBe(false);
    lectures.agence.mockResolvedValue({ id: 7, kind: 'standard' });
    lectures.jeton = null;
    expect(await dansSonEspaceDeBailleur(comptes.ADMIN_EN_BAILLEUR)).toBe(false);
  });

  it('sans profil lisible, le personnel d’abord, comme l’API', async () => {
    expect(await dansSonEspaceDeBailleur({ ...comptes.AGENT_EN_BAILLEUR, active_profile_id: null })).toBe(false);
  });

  it('le bailleur seul et l’agent seul, sans même lire l’agence', async () => {
    expect(await dansSonEspaceDeBailleur(comptes.BAILLEUR_SEUL)).toBe(false);
    expect(await dansSonEspaceDeBailleur(comptes.AGENT_SEUL)).toBe(false);
    expect(lectures.agence).not.toHaveBeenCalled();
  });
});
