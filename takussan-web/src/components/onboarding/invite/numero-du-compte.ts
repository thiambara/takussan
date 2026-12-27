import { INDICATIF_PAR_DEFAUT, recomposerTelephone, relireTelephoneBrouillon } from '@/lib/phone';

/**
 * Le bloc `phone` du brouillon des trois assistants d'invité (bailleur, agent, prestataire). « Devenir hôte » lit les deux
 * fonctions avec l'indicatif géolocalisé (P340.02).
 */
export interface NumeroDInvite {
  readonly number: string;
  readonly code: string;
  readonly verified: boolean;
}

interface CompteAvecNumero {
  readonly phone?: string | null;
  readonly phone_verified_at?: string | null;
}

/** Le numéro tel que le COMPTE le porte : l'état d'ouverture d'un assistant. */
export function numeroDuCompte(user: CompteAvecNumero | null, indicatif: string = INDICATIF_PAR_DEFAUT): NumeroDInvite {
  return {
    // TCK-566 — remis en E.164 : le champ affiche l'indicatif en préfixe et ne porte que la suite.
    number: user?.phone ? recomposerTelephone(user.phone, indicatif) : '',
    code: '',
    verified: Boolean(user?.phone_verified_at),
  };
}

/**
 * P305.04 (TCK-3589) — ce qu'un brouillon relu garde du numéro : la SAISIE, jamais la vérification. Seul le compte
 * dit si son numéro est vérifié : un brouillon « non vérifié » fermait l'écran 2 à qui l'avait vérifié ailleurs, un
 * brouillon « vérifié » l'ouvrait à qui en avait changé. Le numéro vérifié du compte l'emporte sur la saisie.
 */
export function reprendreLeNumero(
  brouillon: { readonly number?: unknown } | undefined,
  compte: NumeroDInvite,
  indicatif: string = INDICATIF_PAR_DEFAUT,
): NumeroDInvite {
  if (compte.verified) return compte;
  // TCK-566 — un numéro écrit par l'ancien champ libre repasse par la même normalisation ; TCK-1362 — le code d'un
  // brouillon d'avant ne survit pas à la relecture.
  return { number: relireTelephoneBrouillon(brouillon?.number, indicatif), code: '', verified: false };
}
