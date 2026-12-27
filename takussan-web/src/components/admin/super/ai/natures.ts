import type { AiModelKind, AiModelRole, AiProvider } from '@/types/super-admin';

export const NATURES = ['text', 'transcription', 'embedding'] as const satisfies readonly AiModelKind[];

/** P274.08 — la nature qu'un rôle demande à ses modèles (`AiModelRole::kind()`). */
export function natureDuRole(role: AiModelRole): AiModelKind {
  return role === 'transcription' || role === 'embedding' ? role : 'text';
}

/** Les modèles d'un fournisseur que ce rôle accepte. Une nature inconnue ne se cache pas : l'API tranchera. */
export function modelesPourLeRole(fournisseur: AiProvider | undefined, role: AiModelRole): string[] {
  return (fournisseur?.models ?? []).filter((m) => (fournisseur?.model_kinds?.[m] ?? natureDuRole(role)) === natureDuRole(role));
}

/** La nature proposée à l'ajout : celle des modèles du fournisseur s'il ne fait que des vecteurs, sinon du texte. */
export function natureParDefaut(fournisseur: AiProvider | undefined): AiModelKind {
  const natures = Object.values(fournisseur?.model_kinds ?? {});
  return natures.length > 0 && natures.every((n) => n === 'embedding') ? 'embedding' : 'text';
}
