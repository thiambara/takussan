/**
 * P305.04 (TCK-3589), P340.02 (TCK-3938) — l'API refuse d'envoyer ou de juger un code pour un numéro DÉJÀ vérifié : vérifié
 * ailleurs entre-temps, ou par une première demande dont la réponse s'est perdue. Pour l'écran, c'est fait. (Un autre
 * numéro que celui du compte est refusé autrement : il demande la preuve de l'ancien.)
 */
export function numeroDejaVerifie(refus: object): boolean {
  return 'code' in refus && refus.code === 'phone.already_verified';
}
