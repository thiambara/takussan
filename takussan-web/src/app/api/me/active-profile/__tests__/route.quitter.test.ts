// @vitest-environment node
/** TCK-3210 (P262.04) — quitter un espace perdu : le profil sort du cookie, sans aucun appel à l'API. */
import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { DELETE } from '../route';

describe('DELETE /api/me/active-profile', () => {
  it('efface le cookie du profil actif', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const reponse = await DELETE(new NextRequest('http://localhost/api/me/active-profile', { method: 'DELETE' }));
    expect(reponse.status).toBe(204);
    expect(reponse.headers.get('set-cookie')).toMatch(/^active_profile_id=;.*(Max-Age=0|Expires=Thu, 01 Jan 1970)/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
