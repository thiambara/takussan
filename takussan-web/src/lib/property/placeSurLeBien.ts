import type { PropertyConversationResolution } from '@/types/message';

/**
 * TCK-3951 — ce que le compte connecté est pour ce bien, dit par l'API (`is_owner`,
 * `can_record_booking`) : son propriétaire, ou le personnel de l'agence, qui saisit pour un client.
 * `null` : tout autre compte, un visiteur, et **tant qu'on ne sait pas** — le bouton reste alors
 * offert, comme pour le contact (`peutContacterLeBien`), et l'API garde ses refus.
 */
export type PlaceSurLeBien = 'proprietaire' | 'personnel';

export function placeSurLeBien(
  resolution: Pick<PropertyConversationResolution, 'is_owner' | 'can_record_booking'> | null | undefined,
): PlaceSurLeBien | null {
  if (!resolution) return null;
  if (resolution.is_owner) return 'proprietaire';
  return resolution.can_record_booking ? 'personnel' : null;
}
