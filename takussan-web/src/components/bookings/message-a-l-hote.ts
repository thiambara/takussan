/**
 * TCK-3994 (P340.06) — le message à l'hôte pendant un détour par la connexion : session expirée à l'envoi, ou connexion
 * par numéro éteinte. L'adresse de retour garde le bien, les dates et les personnes ; le message n'a rien à faire dans une
 * adresse. Gardé dans l'onglet, pour ce bien seulement, et oublié dès qu'il est repris.
 */
const CLE = 'takussan:message-a-l-hote';

export function garderLeMessage(bien: number, message: string): void {
  try {
    if (message.trim() === '') window.sessionStorage.removeItem(CLE);
    else window.sessionStorage.setItem(CLE, JSON.stringify({ bien, message }));
  } catch {
    // Stockage indisponible (bloqué, plein) : le message est à retaper, comme avant.
  }
}

/** Le message gardé pour ce bien, qu'il oublie en le rendant ; `null` s'il n'y en a pas. Celui d'un autre bien reste. */
export function reprendreLeMessage(bien: number): string | null {
  try {
    const garde: unknown = JSON.parse(window.sessionStorage.getItem(CLE) ?? 'null');
    if (typeof garde !== 'object' || garde === null) return null;
    const { bien: sien, message } = garde as Record<string, unknown>;
    if (sien !== bien || typeof message !== 'string') return null;
    window.sessionStorage.removeItem(CLE);
    return message;
  } catch {
    return null;
  }
}
