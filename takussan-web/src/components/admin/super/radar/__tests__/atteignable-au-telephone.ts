/**
 * TCK-3062, TCK-3066, TCK-3068 — au téléphone, la fiche se recompose (maquettes `ReponseTelephone`,
 * `FicheTelephone`, `PublicationTelephone`) sans perdre un geste du bureau : chaque geste reste dans le document et
 * aucune classe ne le cache sous `md` (390 px).
 *
 * jsdom n'applique pas Tailwind : ce qui se vérifie ici est le CONTRAT des classes — ni le geste ni un de ses ancêtres
 * ne porte une classe qui le masque à 390 px (`hidden`, `sr-only`, `invisible`, ou leur forme `max-<seuil>:`). La
 * preuve au navigateur (boîte non vide à 390 px) est dans la `## Livraison` des tickets.
 */

/** Une classe qui masque un élément à 390 px : sans préfixe, ou sous `max-sm` … `max-2xl` (toutes couvrent 390 px). */
const MASQUE_AU_TELEPHONE = /^(?:max-(?:sm|md|lg|xl|2xl):)?(?:hidden|sr-only|invisible)$/;

/** La classe qui masque `element` (ou un de ses ancêtres jusqu'à `racine`) au téléphone, `null` s'il est visible. */
export function masqueAuTelephone(element: Element, racine: Element): string | null {
  for (let courant: Element | null = element; courant !== null; courant = courant.parentElement) {
    const classe = [...courant.classList].find((c) => MASQUE_AU_TELEPHONE.test(c));
    // TCK-3066 (clôture) — un conteneur replié au téléphone qui nomme son bouton (`data-deplie-par`) reste atteignable
    // si ce bouton est dans la page et visible : le geste est à un toucher, pas retiré.
    const deplieur = courant.getAttribute('data-deplie-par');
    if (classe && deplieur) {
      const bouton = racine.ownerDocument.getElementById(deplieur);
      if (bouton && racine.contains(bouton) && masqueAuTelephone(bouton, racine) === null) continue;
    }
    if (classe) return `${classe} sur <${courant.tagName.toLowerCase()}${courant.getAttribute('data-testid') ? ` data-testid="${courant.getAttribute('data-testid')}"` : ''}>`;
    if (courant === racine) break;
  }
  return null;
}

/** Les gestes (boutons, liens, champs) de `racine` qu'une classe masque au téléphone, nommés pour le message d'échec. */
export function gestesMasquesAuTelephone(racine: Element): string[] {
  // Un champ de fichier se cache par construction : son geste est le bouton qui l'ouvre, compté lui-même.
  return [...racine.querySelectorAll<HTMLElement>('button, a[href], input:not([type="file"]):not([type="hidden"]), select, textarea')]
    .map((geste) => {
      // ADR-0142 (amendement du 2026-12-03) — le retour d'une fiche monte dans la barre de la coque au téléphone
      // (`DeclarerEnTete forme="detail"`, prouvé par `SuperAdminShell.coque.test.tsx`) : le lien de la page s'y efface.
      if (geste.hasAttribute('data-repris-par-la-coque')) return null;
      const masque = masqueAuTelephone(geste, racine);
      return masque ? `« ${geste.getAttribute('aria-label') ?? geste.textContent?.trim() ?? geste.tagName} » — ${masque}` : null;
    })
    .filter((m): m is string => m !== null);
}
