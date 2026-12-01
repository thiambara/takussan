import {
  type LieuDto,
  ancienLieuRedirigeable,
  cheminDepuisLaVille,
  cheminDuLieu,
  estContrat,
  slugDeNom,
} from './lieux';

/**
 * TCK-3028 (ADR-0141 § 1) — les deux redirections PERMANENTES des pages de lieu, posées par le proxy (lui seul
 * rend un 301 littéral : `permanentRedirect` de Next rend 308) :
 *
 * 1. l'ancienne URL `/{langue}/properties?city=…[&location=…][&contract_type=…][&type=…]` SANS autre paramètre
 *    → 301 vers `/{langue}/places/…` ; avec un autre paramètre, elle reste (cf. `ancienLieuRedirigeable`) ;
 * 2. un quartier fusionné `/{langue}/places/{ville}/{ancien}[/…]` → 301 vers sa cible.
 *
 * Le proxy n'appelle ceci que pour un DOCUMENT (ni requête RSC, ni préchargement) : quand un visiteur choisit
 * une ville dans les filtres de `/properties`, `useSearch` pousse `?city=…` par navigation client — il reste
 * dans la recherche. Toute panne, tout délai, tout lieu non résolu LAISSE PASSER : on ne redirige jamais
 * vers une page que l'API n'a pas confirmée.
 *
 * `lire` est la lecture de `GET /api/public/places/{…}` : le lieu, `null` sur 404, `'panne'` sinon.
 */
export type LectureDeLieu = (ville: string, quartier: string | null) => Promise<LieuDto | null | 'panne'>;

/** Le chemin (sans langue) où rediriger une ancienne URL de liste, ou `null` : elle reste servie. */
export async function cibleDeLAncienneUrl(params: URLSearchParams, lire: LectureDeLieu): Promise<string | null> {
  const ancien = ancienLieuRedirigeable(params);
  if (!ancien) return null;

  const slugVille = slugDeNom(ancien.ville);
  if (slugVille === '') return null;
  const ville = await lire(slugVille, null);
  if (ville === null || ville === 'panne' || ville.type !== 'city') return null;

  let chemin = cheminDepuisLaVille(ville, { ville: ancien.ville, quartier: ancien.quartier });
  if (!chemin && ancien.quartier && cheminDepuisLaVille(ville, { ville: ancien.ville })) {
    // Un quartier absent des quartiers approuvés : peut-être un ancien nom FUSIONNÉ, dont le slug se devine.
    const slugQuartier = slugDeNom(ancien.quartier);
    if (slugQuartier !== '' && !estContrat(slugQuartier)) {
      const quartier = await lire(ville.slug, slugQuartier);
      if (quartier && quartier !== 'panne' && quartier.type === 'neighborhood') {
        chemin = quartier.canonical
          ? { ville: quartier.canonical.city, quartier: quartier.canonical.neighborhood }
          : { ville: quartier.city?.slug ?? ville.slug, quartier: quartier.slug };
      }
    }
  }
  if (!chemin) return null;
  return cheminDuLieu({ ...chemin, ...(ancien.contrat ? { contrat: ancien.contrat } : {}), ...(ancien.type ? { type: ancien.type } : {}) });
}

/** `/{langue}/places/{ville}/{quartier}[/…]` : ce qu'il faut demander à l'API pour juger d'une fusion. */
const CHEMIN_DE_QUARTIER = /^\/(fr|en|wo)\/places\/([a-z0-9-]{1,200})\/([a-z0-9-]{1,200})((?:\/[a-z0-9-]{1,200}){0,2})$/;

/** Le chemin (AVEC langue) de la cible d'un quartier fusionné, ou `null` : pas de redirection. */
export async function cibleDuQuartierFusionne(pathname: string, lire: LectureDeLieu): Promise<string | null> {
  const m = CHEMIN_DE_QUARTIER.exec(pathname);
  if (!m) return null;
  const [, langue, ville, quartier, suite = ''] = m;
  if (estContrat(quartier!)) return null;
  const lieu = await lire(ville!, quartier!);
  if (!lieu || lieu === 'panne' || !lieu.canonical) return null;
  const cible = `/${langue}${cheminDuLieu({ ville: lieu.canonical.city, quartier: lieu.canonical.neighborhood })}${suite}`;
  return cible === pathname ? null : cible;
}
