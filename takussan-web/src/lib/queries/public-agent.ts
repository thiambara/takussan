import { cache } from 'react';

import { ApiError, apiFetch } from '@/lib/api';
import type { PublicReview } from '@/components/public/profile/ReviewsSection';
import type { PropertyListItem } from '@/types/property';
import { cheminApi } from '@/lib/chemin-api';

export interface AgentStats {
  rent_count: number;
  sale_count: number;
  cities: number;
  years: number | null;
}

export interface AgentDto {
  id: number;
  slug: string;
  full_name: string;
  /**
   * TCK-573 — comment la personne est présentée : `agent` pour un professionnel d'agence,
   * `owner` pour un propriétaire. `/agents/{slug}` sert les deux (TCK-436, option b).
   */
  public_role: 'agent' | 'owner';
  /**
   * TCK-2506 — `false` pour un propriétaire qui n'a pas choisi l'annuaire : sa fiche reste servie
   * (une de ses annonces y mène) mais en `noindex`, sans données structurées. Absent vaut « oui ».
   */
  indexable?: boolean;
  /**
   * TCK-2519 — présent seulement quand l'adresse demandée n'est pas la canonique (ancien slug au
   * nom, `username`, autre casse) : la page redirige, de façon permanente, vers `/agents/<canonical_slug>`.
   */
  canonical_slug?: string;
  bio?: string | null;
  // TCK-441 — `email` N'EST PLUS servi par l'API : c'est l'adresse de CONNEXION de l'agent, et
  // elle a quitté la charge publique. Le contact passe par le formulaire anonyme de
  // `ContactSheet`, sans compte à créer.
  // TCK-3324 — absent de la fiche d'un propriétaire : l'API ne le sert que pour un agent.
  phone?: string | null;
  /**
   * TCK-633 (lot C, tour 3) — le numéro principal est-il vérifié ? L'API ne sert `phone` que
   * vérifié (D10) ; la page ne le publie qu'à `true`, et un champ absent vaut « non ».
   */
  phone_verified?: boolean;
  /**
   * TCK-2576 — le numéro publié est-il déclaré WhatsApp ? Servi AVEC `phone` seulement (absent pour un
   * numéro non vérifié) ; un champ absent vaut « non ».
   */
  phone_whatsapp?: boolean;
  city?: string | null;
  preferred_language?: string | null;
  specialty?: string | null;
  /** TCK-1321 (P117.03) — zones saisies à l'assistant de l'agent, affichées à côté de `specialty`. */
  intervention_zones?: string[];
  years_of_experience?: number | null;
  avatar_url: string | null;
  /** TCK-2518 — prénom et nom séparés : la fiche d'un propriétaire n'en montre que l'initiale (TCK-2523). */
  first_name?: string | null;
  last_name?: string | null;
  /** TCK-2518 — codes de langue (`fr`, `wo`…), filtrés sur `directory.languages` par l'API. */
  languages?: string[];
  /** TCK-2518 — les quartiers servis, nom compris : une donnée du référentiel, pas un libellé. */
  neighborhoods?: { id: number; name: string }[];
  /** TCK-2518 — médiane en minutes ; `null` sous le seuil ou quand elle tombe sur l'infini. */
  median_response_minutes?: number | null;
  /** Le rattachement de la PERSONNE (son profil d'agent) : nul pour un propriétaire. */
  agency: { id: number; name: string; slug: string } | null;
  /**
   * TCK-2574 — l'agence qui GÈRE ses biens publics : la plus fréquente parmi ceux qui en ont une
   * (à égalité, la plus ancienne), `null` sans aucune. Même règle que l'annuaire. C'est à elle que
   * la fiche d'un propriétaire renvoie le contact.
   */
  managing_agency?: { id: number; name: string; slug: string } | null;
  portfolio_count: number;
  portfolio_total: number;
  portfolio: PropertyListItem[];
  stats?: AgentStats;
  reviews?: {
    average: number | null;
    count: number;
    recent: PublicReview[];
  };
}

/**
 * Ce que la fiche publique d'agent a obtenu du serveur — **trois issues, jamais deux** (TCK-438).
 *
 * Jumelle stricte de {@link import('./public-agency').ResultatFicheAgence} : même défaut d'origine
 * (`catch { return null }` puis `notFound()`), même incident mesuré le 2026-08-27 (une API arrêtée
 * faisait rendre 404 à `/fr/agents/dakar-immo-agent-1`, un agent qui existe), même remède. Le
 * raisonnement complet est dans le module d'agence, écrit une seule fois ; il n'est pas recopié
 * ici pour qu'il n'y ait qu'un endroit à corriger.
 */
export type ResultatFicheAgent =
  | { readonly etat: 'trouve'; readonly agent: AgentDto }
  | { readonly etat: 'introuvable' }
  | { readonly etat: 'indisponible' };

/**
 * L'agent public d'un slug, **une seule fois par requête HTTP** — `cache()` mémoïse pour la durée
 * du rendu, si bien que `generateMetadata` et la page partagent un unique aller-retour.
 *
 * ⚠️ La locale est un ARGUMENT : elle entre dans la clé de mémoïsation, et `apiFetch` la devinerait
 * sinon depuis `document.cookie`, absent en rendu serveur.
 */
export const getAgent = cache(async (slug: string, locale: string): Promise<ResultatFicheAgent> => {
  try {
    const res = await apiFetch<{ data: AgentDto }>(
      cheminApi`/public/agents/${slug}`,
      undefined,
      { locale },
    );
    return { etat: 'trouve', agent: res.data };
  } catch (err: unknown) {
    if (err instanceof ApiError && err.status === 404) return { etat: 'introuvable' };

    console.error(`[fiche agent] ${slug} : `, err);
    return { etat: 'indisponible' };
  }
});
