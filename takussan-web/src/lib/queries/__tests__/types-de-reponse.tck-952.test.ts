import { describe, expect, expectTypeOf, it } from 'vitest';
import { useUpdateParticipantRole } from '@/lib/queries/conversations';
import { archiverDesBiens } from '@/lib/queries/catalogue-des-biens'; // TCK-3053
import type { ApiResponse } from '@/types/api';
import type { Conversation } from '@/types/message';

/**
 * TCK-952 (P45.03) — deux types de réponse alignés sur ce que l'API rend.
 *
 * La garde vit dans `npx tsc --noEmit` : `expectTypeOf` ne s'exécute pas, il échoue à la
 * compilation quand les deux types divergent.
 *
 * - `PATCH api/conversations/{id}/participants/{user}` rend `data` = une `ConversationResource`
 *   entière (`ConversationParticipantController::update`), pas `{ user_id, role }`.
 * - `POST api/admin/properties/bulk-archive` rend un résultat PAR BIEN, `{ id, ok, code }`
 *   (`PropertyCatalogController::bulkArchive`, TCK-3053 — avant : `failed` en liste `{ id, reason }`).
 */
type ReponseDuRole = NonNullable<ReturnType<typeof useUpdateParticipantRole>['data']>;
type ReponseDeLArchivage = Awaited<ReturnType<typeof archiverDesBiens>>;

export function typesDeReponse() {
  expectTypeOf<ReponseDuRole>().toEqualTypeOf<ApiResponse<Conversation>>();
  expectTypeOf<ReponseDeLArchivage['data'][number]>().toEqualTypeOf<{ readonly id: number; readonly ok: boolean; readonly code: string | null }>();
}

describe('types de réponse alignés sur l’API (TCK-952)', () => {
  it('la garde vit dans `tsc --noEmit`, pas ici', () => {
    expect(typeof typesDeReponse).toBe('function');
  });
});
