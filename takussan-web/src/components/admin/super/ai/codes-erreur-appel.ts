import { ApiError } from '@/lib/api';

/**
 * TCK-2399 — les codes `ai.*` qu'écrit `App\Services\Ai\AiErrorCode` quand un appel au modèle
 * échoue : test de connexion d'un fournisseur et évaluation d'un candidat. Libellés sous
 * `superAdmin.pages.ai.callErrors`. Un code absent d'ici s'affiche brut, jamais masqué.
 */
export const ERREURS_APPEL_IA: Record<string, string> = {
  'ai.provider_timeout': 'providerTimeout',
  'ai.provider_rate_limited': 'providerRateLimited',
  'ai.provider_credits': 'providerCredits',
  'ai.provider_unavailable': 'providerUnavailable',
  'ai.provider_auth': 'providerAuth',
  'ai.request_rejected': 'requestRejected',
  'ai.response_invalid': 'responseInvalid',
  'ai.response_truncated': 'responseTruncated',
  'ai.response_filtered': 'responseFiltered',
  'ai.unexpected': 'unexpected',
  'ai.provider_key_missing': 'providerKeyMissing',
  'ai.provider_host_not_allowed': 'providerHostNotAllowed',
  'ai.provider_redirected': 'providerRedirected',
  'ai.provider_unreachable': 'providerUnreachable',
  'ai.provider_unknown': 'providerUnknown',
  'ai.evaluation_usage_disabled': 'evaluationUsageDisabled',
};

/** Le refus du cliquet : un modèle évalué sous la référence ne s'affecte, ni ne se force (P274.04), qu'avec un motif. */
export function exigeUnMotif(error: unknown): boolean {
  return error instanceof ApiError
    && error.status === 422
    && error.codeMetier === 'ai.evaluation_below_baseline';
}
