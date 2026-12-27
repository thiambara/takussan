'use client';

import { useEffect, useRef } from 'react';

import { positionVerticale } from '@/hooks/useVerrouDeDefilement';
import { lireCle, lireOuPoserCle, memoriser, relire, urlCourante } from '@/lib/position-par-entree';

/**
 * Restauration du défilement au retour arrière — TCK-335, étape 4.
 *
 * ## Le défaut, mesuré au navigateur
 *
 * `/properties?city=Dakar&bedrooms=3` → défiler à 1 200 px → cliquer une fiche →
 * Précédent : l'URL revient, les filtres reviennent, **le défilement est à 0 px**.
 * L'utilisateur qui parcourait la 12e annonce repart du haut.
 *
 * ## La cause, diagnostiquée — et ce n'est PAS « Next remet à zéro »
 *
 * En traversée d'historique, Next ne reprend pas la main sur le défilement :
 * `completeTraverseNavigation` reconduit `focusAndScrollRef` sans créer de `scrollRef`
 * actif, donc le `scrollTop = 0` de `layout-router` ne s'exécute jamais. C'est la
 * restauration **native du navigateur** qui opère — et elle opère trop tôt, sur un
 * document au tiers de sa hauteur cible : la branche de chargement de
 * `PropertiesDiscoveryPage` rend 10 squelettes là où la réponse porte 30 résultats
 * (`useSearch`, `per_page=30`). Un `scrollTo(0, 1200)` sur un document de 400 px
 * **est écrêté à 0**, silencieusement, et le navigateur ne réessaie pas.
 *
 * D'où la forme du correctif : ce hook ne restaure pas au montage, il restaure
 * **après le commit des résultats**, quand le document a enfin sa hauteur.
 *
 * ## L'identité d'une entrée d'historique
 *
 * La position se mémorise **par entrée d'historique**, jamais par URL seule : deux
 * recherches successives partagent la même URL de page, et restaurer la position de
 * l'une dans l'autre serait un second mensonge.
 *
 * ⚠ **Le routeur App de Next 16 n'écrit AUCUNE clé dans `history.state`** — vérifié
 * dans `node_modules/next/dist/client/components/app-router.js` : il n'y pose que
 * `__NA` et `__PRIVATE_NEXTJS_INTERNALS_TREE`. Le `history.state.key` du routeur
 * Pages n'existe plus ici. On le lit d'abord s'il est présent (au cas où), puis on
 * retombe sur une clé à nous, posée par `replaceState`.
 *
 * ⚠️ **Elle NE survit PAS à un `router.push`** — mesuré au navigateur le 2026-09-23
 * (TCK-557). Ce paragraphe affirmait le contraire : `preserveCustomHistoryState` vaut
 * `true` à l'état initial, mais une navigation le remet à `false`
 * (`segment-cache/navigation.js`, deux affectations sur trois), et l'entrée poussée
 * arrive avec un état neuf, sans notre clé. Conséquence mesurée : une page 2 atteinte par
 * la pagination n'enregistrait rien, et le retour depuis une fiche repartait de 0. La clé
 * se relit donc à chaque décision (`pret`), et se pose sur l'entrée qui n'en a pas.
 *
 * La position mémorise **aussi son URL**, et n'est restaurée que si l'URL courante
 * lui correspond. C'est ce qui distingue un vrai retour arrière (même entrée, même
 * URL → on restaure) d'un changement de filtre (`router.replace`, même entrée,
 * URL différente → nouveaux résultats, on repart du haut, ce qui est correct).
 *
 * @param pret le signal « les résultats sont peints ». `false` tant que la page rend
 *             des squelettes ; `true` au commit qui porte les résultats.
 */

/** Tolérance en pixels : sous ce seuil, on considère que la position est atteinte. */
const TOLERANCE = 2;

/**
 * TCK-2499 — la clé de l'entrée d'historique COURANTE, posée si elle manque : la même que celle qui
 * range la position, pour qu'un état de la liste (les pages déjà chargées par « Voir N biens de
 * plus ») se retrouve au retour arrière sur la même entrée, et jamais sur une nouvelle.
 */
export function cleDeLEntreeCourante(): string {
  return lireOuPoserCle();
}

export function useScrollRestoration(pret: boolean): void {
  const cleRef = useRef<string | null>(null);
  /** Jeton `clé|url` déjà traité — empêche de restaurer deux fois le même commit. */
  const dejaTraite = useRef<string | null>(null);
  /**
   * L'enregistrement n'ouvre qu'une fois la restauration DÉCIDÉE. Sans ce verrou, le
   * `scrollTo(0, 0)` que le navigateur (ou le routeur) applique avant notre restauration
   * produirait un événement `scroll` qui écraserait la position mémorisée par 0 — le hook
   * effacerait la donnée dont il a besoin, une frame avant de s'en servir.
   */
  const enregistrementOuvert = useRef(false);

  useEffect(() => {
    cleRef.current = lireOuPoserCle();

    // On prend la main sur la restauration native : c'est elle qui écrête à 0 (cf. l'en-tête).
    // La valeur précédente est rendue au démontage — le réglage est global au document.
    const restaurationPrecedente = window.history.scrollRestoration;
    try {
      window.history.scrollRestoration = 'manual';
    } catch {
      // Non implémenté (jsdom, vieux navigateurs) : la restauration native reste en place,
      // notre restauration post-commit passe simplement après elle.
    }

    let planifie = false;
    const enregistrer = () => {
      planifie = false;
      if (!enregistrementOuvert.current) return;
      // Si la clé courante n'est plus celle que la dernière décision a retenue, l'entrée a changé
      // (navigation poussée, pas encore décidée) : ce défilement ne lui appartient pas encore.
      const courante = cleRef.current;
      if (!courante || lireCle() !== courante) return;
      // TCK-551 — pas `window.scrollY` : sous le verrou du menu mobile (`body` en `position: fixed`),
      // il vaut 0, et le `scroll` que la pose émet écrivait ce 0 ici. Une sortie menu ouvert (geste
      // retour d'Android, rechargement) perdait alors la position de la liste — mesuré.
      memoriser(courante, { y: positionVerticale(), url: urlCourante() });
    };
    const surDefilement = () => {
      if (planifie) return;
      planifie = true;
      window.requestAnimationFrame(enregistrer);
    };

    window.addEventListener('scroll', surDefilement, { passive: true });
    return () => {
      window.removeEventListener('scroll', surDefilement);
      try {
        window.history.scrollRestoration = restaurationPrecedente ?? 'auto';
      } catch {
        // idem
      }
    };
  }, []);

  useEffect(() => {
    if (!pret) return;
    // TCK-557 — la clé se relit (et se pose) sur l'entrée COURANTE à chaque décision, pas une
    // fois au montage : une entrée poussée par `router.push` arrive sans clé (cf. l'en-tête), et
    // garder celle du montage attribuait la page 2 à l'entrée de la page 1.
    const cle = lireOuPoserCle();
    cleRef.current = cle;

    const url = urlCourante();
    const jeton = `${cle}|${url}`;
    if (dejaTraite.current === jeton) return;
    dejaTraite.current = jeton;

    const position = relire(cle);
    // Une fois la décision prise, le défilement de l'utilisateur redevient la source de vérité.
    enregistrementOuvert.current = true;

    if (!position || position.url !== url || position.y <= 0) return;

    // Le commit des résultats vient d'avoir lieu : le document a sa hauteur cible. On tente
    // tout de suite, puis UNE fois de plus à la frame suivante — la mise en page peut n'être
    // pas encore stabilisée. Deux tentatives, pas une boucle : une boucle qui poursuit une
    // hauteur qui ne viendra jamais se battrait contre l'utilisateur qui défile.
    const aller = () => window.scrollTo(0, position.y);
    aller();
    const image = window.requestAnimationFrame(() => {
      if (Math.abs(window.scrollY - position.y) > TOLERANCE) aller();
    });
    return () => window.cancelAnimationFrame(image);
  }, [pret]);
}
