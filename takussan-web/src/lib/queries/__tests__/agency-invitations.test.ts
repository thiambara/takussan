// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockApiRequest = vi.fn();

vi.mock('@/lib/api', async () => {
  const reel = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return {
    ...reel,
    // `buildQueryString` reste le VRAI : c'est lui qu'on éprouve ici, à travers
    // l'URL qu'il produit. Ne bouchonner que le transport.
    apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  };
});

const { fetchPendingAgencyInvitations, resendInvitation, revokeInvitation } = await import(
  '@/lib/queries/agency-invitations'
);
const owners = await import('@/lib/queries/owners');

function urlAppelee(): string {
  return String(mockApiRequest.mock.calls[0][0]);
}

describe('agency-invitations', () => {
  beforeEach(() => {
    mockApiRequest.mockReset();
    mockApiRequest.mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, per_page: 10, total: 0 } });
  });

  it('lit /api/invitations avec un sparse fieldset, filter[status]=sent,expired et un tri', async () => {
    await fetchPendingAgencyInvitations('jeton');

    const url = urlAppelee();
    expect(url.startsWith('/api/invitations?')).toBe(true);
    const params = new URLSearchParams(url.split('?')[1]);
    expect(params.get('fields[invitations]')).toBe('id,email,phone,role,status,agency_id,expires_at,created_at');
    // TCK-368 (revue) — les DEUX états. Ne demander que `sent` faisait
    // s'évaporer l'invitation périmée dès que le cron la marquait, puis la
    // ré-invitation en posait une seconde.
    expect(params.get('filter[status]')).toBe('sent,expired');
    // La taille de page est ENVOYÉE, pas laissée au défaut du serveur : c'est
    // ce qui rend la pagination de la section vraie.
    expect(params.get('per_page')).toBe('10');
    expect(params.get('page')).toBe('1');
    expect(params.get('sort')).toBe('-created_at');
    expect(mockApiRequest.mock.calls[0][1]).toMatchObject({ token: 'jeton' });
  });

  // Vérification de 776dc214f (D6) — « En cours » et « Expirées » se partagent les sans-réponse au
  // sens de la purge : une `sent` à l'échéance passée est expirée (`filter[expired]`), jamais en cours.
  it('« En cours » demande filter[expired]=0, « Expirées » filter[expired]=1 sur les deux statuts', async () => {
    await fetchPendingAgencyInvitations('jeton', { statut: 'sent' });
    await fetchPendingAgencyInvitations('jeton', { statut: 'expired' });

    const [enCours, expirees] = mockApiRequest.mock.calls.map((c) => new URLSearchParams(String(c[0]).split('?')[1]));
    expect(enCours.get('filter[status]')).toBe('sent');
    expect(enCours.get('filter[expired]')).toBe('0');
    expect(expirees.get('filter[status]')).toBe('sent,expired');
    expect(expirees.get('filter[expired]')).toBe('1');
  });

  /**
   * Contrainte stricte du ticket. Le test porte sur l'URL RÉELLEMENT construite,
   * pas sur les paramètres passés à `buildQueryString` : c'est l'URL qui part.
   */
  it("n'envoie JAMAIS de filter[agency_id] — la portée vient du profil actif côté serveur", async () => {
    await fetchPendingAgencyInvitations('jeton', { page: 3, perPage: 25 });

    const url = urlAppelee();
    const params = new URLSearchParams(url.split('?')[1]);
    // ⚠ `agency_id` figure légitimement dans `fields[invitations]` — la colonne est
    // lue et rendue. C'est le FILTRE qui est interdit, pas le nom : chercher la
    // sous-chaîne nue rendrait ce test vert pour la mauvaise raison, ou rouge
    // pour aucune.
    expect(params.get('filter[agency_id]')).toBeNull();
    // TCK-2668 — et `filter[role]`, les rôles que suit l'Équipe (sans `tenant`).
    expect([...params.keys()].filter((k) => k.startsWith('filter['))).toEqual(['filter[status]', 'filter[role]']);
    expect(params.get('page')).toBe('3');
    expect(params.get('per_page')).toBe('25');
  });

  /**
   * AC5 — « aucun de ces appels n'est une re-déclaration de ce que `owners.ts`
   * expose déjà ». L'identité de fonction le prouve par exécution : deux
   * déclarations distinctes, même à corps identique, échoueraient ici.
   */
  it('réutilise les mutations de owners.ts au lieu de les redéclarer', () => {
    expect(resendInvitation).toBe(owners.resendInvitation);
    expect(revokeInvitation).toBe(owners.revokeInvitation);
  });
});
