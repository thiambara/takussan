/**
 * TCK-3345 (P277.01, ADR-0055 § 6, amendement du 2026-12-23) — le jeton d'impersonation est en `SameSite=Strict` : une
 * navigation partie d'un autre site ne le porte pas. Le témoin, en `Lax`, l'accompagne et dit qu'une session est
 * ouverte : l'espace applicatif ne prend alors JAMAIS le jeton de l'opérateur.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

let biscuits: Record<string, string> = {};
const magasin = { get: (nom: string) => (nom in biscuits ? { name: nom, value: biscuits[nom] } : undefined) };
vi.mock('next/headers', () => ({ cookies: async () => magasin, headers: async () => new Headers() }));

import { jetonEspaceApplicatif, profilActifEspaceApplicatif } from '@/lib/impersonation';
import { estEnImpersonation, getActiveProfileId, getOperatorToken, getToken } from '@/lib/session';

beforeEach(() => {
  biscuits = { auth_token: 'operateur', active_profile_id: 'agent:3' };
});

describe('témoin de session sans jeton d\'impersonation', () => {
  beforeEach(() => {
    biscuits.impersonation_active = '1';
  });

  it('l\'espace applicatif n\'a ni jeton ni profil actif de l\'opérateur', async () => {
    expect(await getToken()).toBeUndefined();
    expect(jetonEspaceApplicatif(magasin)).toBeUndefined();
    expect(await getActiveProfileId()).toBeUndefined();
    expect(profilActifEspaceApplicatif(magasin)).toBeUndefined();
    expect(await estEnImpersonation()).toBe(true);
  });

  it('la console garde le jeton de l\'opérateur', async () => {
    expect(await getOperatorToken()).toBe('operateur');
  });
});

it('session complète : le jeton de la cible ; hors session : celui de la personne', async () => {
  expect(await getToken()).toBe('operateur');
  expect(profilActifEspaceApplicatif(magasin)).toBe('agent:3');
  biscuits = { ...biscuits, impersonation_active: '1', impersonation_token: 'cible' };
  expect(await getToken()).toBe('cible');
  expect(jetonEspaceApplicatif(magasin)).toBe('cible');
});
