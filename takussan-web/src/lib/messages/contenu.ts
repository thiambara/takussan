import { msgValidation } from '@/lib/schemas/messages';

/** La longueur d'un message (`docs/models-spec.md#20-message-`). */
export const CONTENU_MAX = 4000;

/**
 * TCK-4105 — la règle du champ d'écriture, sans zod : elle était sa seule raison d'être dans le JavaScript de la
 * messagerie (35 Ko gzip). `schemas.test.ts` la tient égale à `sendMessageSchema`.
 */
export function contenuAEnvoyer(saisie: string): { readonly content: string } | { readonly refus: string } {
  const content = saisie.trim();
  if (content.length === 0) return { refus: msgValidation('message.bodyRequired') };
  if (content.length > CONTENU_MAX) return { refus: msgValidation('message.bodyTooLong', { max: String(CONTENU_MAX) }) };
  return { content };
}
