import { cache } from 'react';

import { apiFetch } from '@/lib/api';
import type { SearchResult } from '@/types/search';
import { cheminApi } from '@/lib/chemin-api';

/**
 * TCK-3019 (ADR-0141, socle) — la durée de vie d'une recherche PARTAGÉE dans le cache de données de
 * Next. Courte, et c'est délibéré : la liste n'a pas d'invalidation signée (un bien publié, retiré ou
 * dont le prix change ne prévient pas le front, contrairement à la fiche, ADR-0052), donc cette durée
 * EST le retard maximal d'un changement du catalogue sur une page en cache. Une minute borne ce retard
 * à ce qu'un visiteur ne remarque pas, tout en ramenant un robot qui repasse la même URL à un appel par
 * minute et par langue. La rotation des emplacements sponsorisés (`seed_hour`, à l'heure) n'en souffre
 * pas : la réponse porte l'heure de graine qu'elle a servie, et la suite la reprend (TCK-1008).
 */
export const FRAICHEUR_RECHERCHE_SECONDES = 60;

/** L'étiquette des recherches partagées : de quoi les expirer toutes, le jour où une invalidation existera. */
export const ETIQUETTE_RECHERCHE_PUBLIQUE = 'recherche-publique';

/**
 * Les critères qui font d'une page 1 une « recherche » au sens du journal de l'API —
 * `SearchJournal::CRITERIA_KEYS` (ADR-0088), recopiés. ⚠ Copie d'une règle de l'API : si elle change
 * là-bas, la reporter ici (la table de `cache-de-la-liste-et-de-l-accueil.test.ts` la confronte).
 */
const CRITERES_JOURNALISES = [
  'contract_type', 'type', 'rent_period', 'city', 'cities', 'region', 'location', 'locations',
  'price_min', 'price_max', 'bedrooms', 'bathrooms', 'area_min', 'area_max',
  'furnished', 'featured', 'floor_number', 'title_type', 'condition', 'tags',
] as const;

const NON_BOOLEENS = new Set(['false', '0', 'off', 'no']);

function renseigne(requete: URLSearchParams, cle: string): boolean {
  return requete.getAll(cle).some((v) => v.trim() !== '');
}

/**
 * TCK-3019 — vrai si l'API JOURNALISE cette recherche, au sens de `SearchJournal::recordPublicSearch()`
 * puis `record()` : la page 1, sans `placements=false`, hors des biens d'une agence, d'un agent ou des
 * nouveautés (`agency`, `agent`, `published_after`), avec une saisie ou au moins un critère.
 *
 * Une telle recherche est PERSONNELLE : le journal compte le visiteur distinct par son IP et écarte les
 * robots par leur agent. Servie depuis un cache partagé, elle compterait une recherche par
 * revalidation, venue de l'IP du serveur front, sous l'agent de Node — un robot y passerait pour un
 * humain. Elle reste donc rendue pour le visiteur (contrainte « ce qui est personnel reste hors du
 * cache » du ticket).
 *
 * Volontairement large (une saisie que l'API refuserait de journaliser, trop longue par exemple, compte
 * ici comme journalisée) : se tromper dans ce sens coûte un appel, dans l'autre une donnée du Radar.
 */
export function rechercheJournalisee(requete: URLSearchParams): boolean {
  const page = requete.get('page');
  if (page !== null && page.trim() !== '' && page.trim() !== '1') return false;
  const placements = requete.get('placements');
  if (placements !== null && NON_BOOLEENS.has(placements.trim().toLowerCase())) return false;
  if (renseigne(requete, 'agency') || renseigne(requete, 'agent') || renseigne(requete, 'published_after')) {
    return false;
  }
  if (renseigne(requete, 'q') || renseigne(requete, 'search')) return true;
  return CRITERES_JOURNALISES.some((cle) => renseigne(requete, cle));
}

/** Ce qui ouvrirait un espace de clés sans borne : une saisie libre, une position ou un cadre de carte. */
const CLES_NON_BORNEES = ['q', 'search', 'lat', 'lng', 'radius_km', 'lat_min', 'lat_max', 'lng_min', 'lng_max'] as const;

/**
 * TCK-3019 — vrai si la recherche se lit dans le cache de données PARTAGÉ (`partage`, sans IP ni agent,
 * la langue dans la clé par `Accept-Language`).
 *
 * Deux exclusions :
 * - la recherche journalisée (cf. {@link rechercheJournalisee}) ;
 * - une saisie libre ou une géométrie, même non journalisées : chaque appel partagé manqué compte dans
 *   l'UNIQUE seau `throttle:public-read` du serveur front (90/min, ADR-0052 §5), que la fiche partage
 *   aussi. Un robot qui égrène des saisies ou des cadres de carte ne doit pas pouvoir le vider pour tous.
 */
export function rechercheMiseEnCommun(requete: URLSearchParams): boolean {
  if (rechercheJournalisee(requete)) return false;
  return !CLES_NON_BORNEES.some((cle) => requete.has(cle));
}

/**
 * La recherche publique **exécutée par le serveur** — TCK-432.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * L'ARGUMENT EST UNE CHAÎNE, ET C'EST LA MÉMOÏSATION QUI L'EXIGE
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * `cache()` de React mémoïse par **identité** d'arguments. Deux `URLSearchParams` décrivant la même
 * requête sont deux objets distincts : passer l'objet ferait deux allers-retours là où la page en
 * veut un, et le second serait invisible — pas d'erreur, pas de test rouge, juste un appel de plus
 * par rendu. La clef passe donc en `string`, produite par `clefDeRecherche`, et deux appelants qui
 * décrivent la même requête partagent réellement la réponse.
 *
 * C'est ce qui rend gratuit le fait que `generateMetadata` et la page tirent toutes deux sur cette
 * fonction — même patron que `getProperty` (TCK-335).
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * **Rend `null` sur TOUTE panne, y compris un 422 — et c'est délibéré.**
 *
 * On pourrait vouloir distinguer ici, comme `getProperty` distingue `introuvable` d'`indisponible`.
 * Ce serait un second chemin pour une décision qui est **déjà prise ailleurs, mieux** : sur un 422,
 * `PropertiesDiscoveryPage` nomme le filtre fautif (`errors.<champ>`) et propose de le retirer
 * plutôt que d'effacer la recherche (TCK-346), et sur un 5xx elle garde les résultats précédents
 * (TCK-335). Reconstruire cet arbitrage côté serveur produirait deux écrans d'erreur pour une même
 * panne, dont un moins bon.
 *
 * `null` signifie donc exactement **« le serveur n'a rien à semer »** : le client refait l'appel et
 * reprend, sans une ligne de code en moins, le comportement d'avant TCK-432. Le prix est un
 * aller-retour perdu sur un chemin d'erreur ; le gain est qu'aucune branche de traitement d'erreur
 * n'existe en double.
 *
 * ⚠️ **La locale est un ARGUMENT, pas une déduction** — `apiFetch` la devine sinon depuis
 * `document.cookie`, absent en RSC, et rend `undefined` **en silence** : `type_label` et
 * `contract_type_label` sortiraient dans la langue du serveur.
 *
 * ⚠️ **Aucun `fields[properties]`, et c'est mesuré** — `search()` n'est pas bâti sur
 * `spatie/laravel-query-builder` ; le paramètre est inerte au octet près. Le relevé est dans le
 * docblock de `lib/recherche-publique.ts`. La restriction de charge utile réelle, `per_page`, est
 * portée par `parametresDeRecherche`.
 */
export const rechercherBiensPublics = cache(
  async (requete: string, locale: string): Promise<SearchResult | null> => {
    // TCK-3019 — en cache de données PARTAGÉ quand la réponse ne dépend que de l'URL et de la langue
    // (cf. `rechercheMiseEnCommun`) ; sinon rendue pour le visiteur, comme avant.
    const partage = rechercheMiseEnCommun(new URLSearchParams(requete));
    try {
      return await apiFetch<SearchResult>(
        cheminApi`/public/properties/search?${requete}`,
        partage
          ? ({
              next: { revalidate: FRAICHEUR_RECHERCHE_SECONDES, tags: [ETIQUETTE_RECHERCHE_PUBLIQUE] },
            } as RequestInit)
          : undefined,
        { locale, partage },
      );
    } catch (err: unknown) {
      // Au journal SERVEUR : utile au développeur, jamais au visiteur (principe non négociable n°5).
      console.error(`[liste publique] ?${requete} : `, err);
      return null;
    }
  },
);
