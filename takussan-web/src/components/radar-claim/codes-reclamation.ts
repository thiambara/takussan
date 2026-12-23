/**
 * TCK-2390 — les codes que la page publique de réclamation (`/api/radar/claims/{jeton}`) reçoit, et la clé de leur
 * libellé sous `radarClaim.errors`. Les cinq premiers ne sont pas des messages mais des ÉTATS de la page (le lien ne
 * sert pas, ou plus) : `RadarClaimReception` les rend en page entière ; leur clé est celle de la description de cet état.
 *
 * Les refus de la connexion par téléphone que la confirmation relaie (`phone_code_invalid`, `account_locked`,
 * `account_blocked`) sont à part, dans {@link REFUS_DU_CODE} : ce ne sont pas des codes `radar.*`.
 */
export const ERREURS_RECLAMATION_RADAR: Readonly<Record<string, string>> = {
  'radar.claim.invalid': 'invalid',
  'radar.claim.expired': 'expired',
  'radar.claim.revoked': 'revoked',
  // TCK-3185 — le numéro purgé à 90 jours : la page est morte, sauf pour le refus.
  'radar.claim.purged': 'revoked',
  'radar.claim.unavailable': 'unavailable',
  'radar.claim.account_unavailable': 'accountUnavailable',
  'radar.claim.terms_outdated': 'termsOutdated',
  'radar.claim.listing_unavailable': 'listingUnavailable',
  'radar.claim.nothing_selected': 'nothingSelected',
  'radar.claim.login_required': 'loginRequired',
  'radar.claim.wrong_account': 'wrongAccount',
  'radar.claim.account_changed': 'accountChanged',
  'radar.claim.support_required': 'supportRequired',
  // TCK-2394 (ADR-0079) — un mandat posé après la reprise (TCK-2421), sur un annonceur délié de son compte.
  'radar.claim.under_mandate': 'underMandate',
  // Sous le champ en cause (`fields` du corps) ; ce libellé ne sert que sans champ nommé.
  'radar.claim.name_contains_phone': 'nameContainsPhone',
  // TCK-2421 — un bien sous mandat porte de la gestion : la reprise passe par le support.
  'radar.claim.mandate_support_required': 'mandateSupportRequired',
  // TCK-2421 — son espace n'est pas actif (suspendu ou inactif) : ses biens restent sous mandat, en ligne.
  'radar.claim.space_suspended': 'spaceSuspended',
  // TCK-3193 — sous mandat, son agence attend sa première vérification : ses biens restent sous mandat, en ligne.
  'radar.claim.space_unverified': 'spaceUnverified',
  // TCK-3195 — hors mandat, la même attente : rien ne s'y publie encore ; un texte sans mandat.
  'radar.claim.agency_unverified': 'agencyUnverified',
  // TCK-2446 — hors mandat, son espace n'est pas actif : rien ne s'y publierait ; un texte sans mandat.
  'radar.claim.space_unavailable': 'spaceUnavailable',
};

export const REFUS_DU_CODE: Readonly<Record<string, string>> = {
  phone_code_invalid: 'codeInvalid',
  account_locked: 'locked',
  account_blocked: 'accountUnavailable',
};
