'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

import { cheminMesurable, referentExterne, urlMesuree } from '@/lib/mesure-audience/chemins';

/**
 * TCK-3024 (ADR-0141 § 6) — la mesure d'audience du site public, par Umami auto-hébergé.
 *
 * Monté par le layout du groupe public, et seulement quand la configuration est posée
 * (`configurationMesureAudience()`). Trois garanties, chacune éprouvée par
 * `__tests__/MesureAudience.test.tsx` :
 *
 * 1. **Rien hors de la surface publique.** Le traqueur est chargé SANS suivi automatique
 *    (`data-auto-track="false"`) : il n'enveloppe pas `history.pushState` et n'envoie rien seul.
 *    Chaque page vue part d'ici, après {@link cheminMesurable}. Une navigation douce vers `/app` ou
 *    une page à jeton n'envoie rien — même quand le script, chargé sur `/fr`, reste dans la page — et
 *    une page à jeton où l'on atterrit ne charge pas le script.
 * 2. **Rien d'identifiant dans ce qui part.** Le chemin et les seuls `utm_*` ; le référent réduit à
 *    l'origine d'un site extérieur, une seule fois par document. Aucun cookie : le traqueur n'en pose
 *    pas et n'écrit rien sur l'appareil (il ne LIT que `localStorage['umami.disabled']`, le
 *    désengagement d'Umami) ; `data-do-not-track` respecte « Do Not Track ».
 * 3. **Rien sur le LCP.** L'injection attend l'événement `load`, puis un moment d'inactivité.
 */

type Umami = {
  readonly track: (charge: (proprietes: Record<string, unknown>) => Record<string, unknown>) => unknown;
};

declare global {
  interface Window {
    umami?: Umami;
  }
}

export const ID_DU_SCRIPT_DE_MESURE = 'mesure-audience-umami';

interface MesureAudienceProps {
  readonly src: string;
  readonly siteId: string;
  /** L'hôte du site (`www.takussan.com`) : le traqueur se tait sur tout autre hôte. */
  readonly domaine: string;
}

let traqueur: Promise<Umami | null> | null = null;
let referentDejaEnvoye = false;

/** Remet l'état du module à zéro — tests seulement. */
export function reinitialiserMesureAudiencePourLesTests(): void {
  traqueur = null;
  referentDejaEnvoye = false;
}

/** Après `load`, puis à l'inactivité : le script ne dispute jamais le premier affichage. */
function apresLeChargement(lancer: () => void): void {
  const auRepos = () => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(lancer, { timeout: 5000 });
    else window.setTimeout(lancer, 2000);
  };
  if (document.readyState === 'complete') auRepos();
  else window.addEventListener('load', auRepos, { once: true });
}

function chargerLeTraqueur({ src, siteId, domaine }: MesureAudienceProps): Promise<Umami | null> {
  if (window.umami) return Promise.resolve(window.umami);
  if (traqueur) return traqueur;
  traqueur = new Promise((resoudre) => {
    apresLeChargement(() => {
      const script = document.createElement('script');
      script.id = ID_DU_SCRIPT_DE_MESURE;
      script.src = src;
      script.async = true;
      // Sans identifiants : un cookie que le mandataire (Cloudflare) poserait sur la réponse n'est pas gardé.
      script.crossOrigin = 'anonymous';
      script.dataset.websiteId = siteId;
      script.dataset.autoTrack = 'false';
      script.dataset.doNotTrack = 'true';
      script.dataset.excludeSearch = 'true';
      script.dataset.excludeHash = 'true';
      if (domaine) script.dataset.domains = domaine;
      script.onload = () => resoudre(window.umami ?? null);
      // Un bloqueur de publicité, une instance absente : la page n'en sait rien.
      script.onerror = () => resoudre(null);
      document.head.appendChild(script);
    });
  });
  return traqueur;
}

export function MesureAudience({ src, siteId, domaine }: MesureAudienceProps) {
  const pathname = usePathname();

  useEffect(() => {
    if (!cheminMesurable(pathname)) return;
    let annule = false;
    void chargerLeTraqueur({ src, siteId, domaine }).then((umami) => {
      // `annule` : la page a changé pendant le chargement différé — l'effet de la nouvelle page décide.
      if (annule || !umami || !pathname) return;
      const chemin = pathname;
      const referrer = referentDejaEnvoye ? '' : referentExterne(document.referrer, window.location.origin);
      referentDejaEnvoye = true;
      umami.track((proprietes) => ({
        ...proprietes,
        url: urlMesuree(chemin, window.location.search),
        referrer,
        // Jamais le titre : après une navigation douce depuis une page à jeton, il peut être encore le sien.
        title: '',
      }));
    });
    return () => {
      annule = true;
    };
  }, [pathname, src, siteId, domaine]);

  return null;
}
