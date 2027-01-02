'use client';

import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApiQuery';
import { useAuth } from '@/context/AuthContext';
import { useIntervalleDeRelecture, useSignal } from '@/lib/temps-reel/hooks';
import type { PaginatedResponse, SpatieQueryParams } from '@/types/api';
import type { Conversation, FileDuFil } from '@/types/message';

/**
 * TCK-1042 (P70.07) — séparé de `conversations.ts`, qui le réexporte : la pastille de la
 * messagerie (`useUnreadCount`) est montée par la coque de `/app`, et importer `conversations.ts`
 * y faisait entrer ses 37 exports, que le bundler n'élague pas (mesuré sur le JS de
 * `/app/overview`).
 */

export const CONVERSATION_LIST_FIELDS: string[] = [
  'id',
  'subject',
  'property_id',
  'type',
  'status',
  'last_message_at',
  'last_message_preview',
  'updated_at',
  // TCK-2968 — la boîte de pilotage (TCK-2967) : la file du lecteur, ses dates, ses attendus, et qui suit le fil.
  'file',
  'attend_depuis',
  'en_attente_de',
  'snoozed_until',
  'handled_at',
  'assigned_to',
  // TCK-2973 (TCK-2971) — la file « Retard » et la ligne d'engagement de la rangée.
  'retard_depuis',
  'engagement',
];

/**
 * Colonnes du bien attaché à une conversation (TCK-336).
 *
 * Constante EXPORTÉE et non deux littéraux recopiés : `property-fields.coverage.test.ts`
 * la compare aux clés que `ConversationList` et `ChatView` lisent réellement, et une garde
 * ne peut pas comparer ce qui n'a pas de nom.
 *
 * ⚠ `main_photo_url` — que les deux composants affichent — n'y figure pas et ne peut pas
 * y figurer : c'est un attribut calculé (media library), pas une colonne. Mesuré le
 * 2026-08-21 : `GET /api/properties?fields[properties]=id,title,main_photo_url` rend
 * **400 InvalidFieldQuery**. Le contrat de TCK-336 est donc que `PropertyResource` le
 * serve INCONDITIONNELLEMENT, quel que soit `fields[]`.
 */
export const CONVERSATION_PROPERTY_FIELDS: string[] = ['id', 'title', 'slug'];

/**
 * TCK-1387 (P135.02) — `meta.unread_total` : les non-lus de TOUTE la liste du lecteur, hors fils en
 * sourdine, comptés par l'API. La pastille le lit au lieu d'additionner les `unread_count` de la
 * page, qui ignoraient les fils au-delà des 30 premiers.
 */
export type ConversationListPage = PaginatedResponse<Conversation> & {
  meta: PaginatedResponse<Conversation>['meta'] & {
    unread_total?: number;
    /**
     * TCK-2630 — les comptes des puces « Tous · Non lus · Groupes », sur toute la liste hors archives
     * et SANS les filtres de la requête : ils ne bougent pas quand une puce ou la recherche filtre.
     * `unread` compte des FILS (sourdine comprise), là où `unread_total` compte des messages.
     */
    counts?: {
      all: number;
      unread: number;
      group: number;
      /** TCK-2967 (ADR-0128 § 7) — les comptes des puces de pilotage, sur la même base que `all`. */
      vous?: number;
      /** TCK-2973 (TCK-2971) — la puce « Retard ». */
      retard?: number;
      attente?: number;
      rappel?: number;
    };
    /**
     * TCK-2967 — la pastille de l'onglet Messages : les fils « À vous » hors sourdine et hors archives
     * (TCK-2968 la lit à la place de `unread_total`). Le lot 3 y ajoutera les engagements en retard.
     */
    gestes?: number;
  };
};

/**
 * TCK-2632 — les filtres de la liste, appliqués par le SERVEUR (TCK-2630), jamais sur la page
 * chargée : `filter[search]` (nom d'un membre, titre ou référence du bien, sujet ; la casse se
 * replie, pas les accents ; moins de 2 caractères : ignorée), `filter[unread]`, `filter[type]`,
 * `filter[participant]` (les fils où cette personne est membre actuel — restreint la liste de
 * l'appelant, ne l'élargit jamais).
 */
/**
 * TCK-2955 (ADR-0129 § 2) — la boîte en direct : le canal personnel de la session, filtré sur
 * `boite.updated` (la liste ou le compteur d'une personne a changé — un message, une lecture, un ajout ou
 * un retrait). Chaque lecture de la boîte s'y abonne À CÔTÉ de sa requête : c'est ce qui la fait passer à
 * la relecture de sécurité de 60 s quand le canal est tenu (`useIntervalleDeRelecture`).
 */
export const BOITE_EN_DIRECT = { personnel: ['boite.updated'] } as const;

/**
 * TCK-2955 — relit `cle` à chaque `boite.updated` (et à la reconnexion), sans annuler une lecture déjà en
 * cours (`cancelRefetch: false`) : plusieurs écrans abonnés à la même clé ne font qu'une requête.
 * `actif` faux : rien n'est abonné (un observateur passif, une lecture désactivée).
 */
export function useBoiteEnDirect(cle: QueryKey, actif: boolean): void {
  const queryClient = useQueryClient();
  useSignal(actif ? BOITE_EN_DIRECT : null, () => {
    void queryClient.invalidateQueries({ queryKey: cle }, { cancelRefetch: false });
  });
}

export type FiltresDeLaListe = {
  readonly recherche?: string;
  readonly nonLus?: boolean;
  readonly type?: 'direct' | 'group';
  readonly participant?: number;
  /** TCK-2968 — la file de pilotage (`filter[file]`, TCK-2967), jugée par le SERVEUR. */
  readonly file?: FileDuFil;
};

/** La forme canonique des filtres : celle de la clé de requête (une saisie vide n'est pas un filtre). */
export function filtresCanoniques(filtres: FiltresDeLaListe = {}): FiltresDeLaListe {
  const recherche = filtres.recherche?.trim() ?? '';
  return {
    ...(recherche.length > 0 ? { recherche } : {}),
    ...(filtres.nonLus ? { nonLus: true } : {}),
    ...(filtres.type ? { type: filtres.type } : {}),
    ...(filtres.participant ? { participant: filtres.participant } : {}),
    // TCK-2968 — dans la clé de requête : sans lui, changer de puce rendrait la page d'une autre file.
    ...(filtres.file ? { file: filtres.file } : {}),
  };
}

/** Les paramètres d'une page de la liste, partagés par la pastille et le défilement infini. */
export function conversationListParams(
  page: number,
  perPage: number,
  filtres: FiltresDeLaListe = {},
): SpatieQueryParams {
  const f = filtresCanoniques(filtres);
  const filter = {
    ...(f.recherche ? { search: f.recherche } : {}),
    ...(f.nonLus ? { unread: '1' } : {}),
    ...(f.type ? { type: f.type } : {}),
    ...(f.participant ? { participant: String(f.participant) } : {}),
    // TCK-2968 — la file part au serveur, jamais filtrée sur la page reçue.
    ...(f.file ? { file: f.file } : {}),
  };
  return {
    ...(Object.keys(filter).length > 0 ? { filter } : {}),
    // P100.05 (TCK-1186) — `fields` inerte : `ConversationController::index` ne passe pas par `buildQuery`
    // (`Conversation::$queryFields` vide) ; il ne réduit pas la charge. Gardé pour déclarer ce que lit l'écran.
    fields: {
      conversations: CONVERSATION_LIST_FIELDS,
      properties: CONVERSATION_PROPERTY_FIELDS,
    },
    include: ['property', 'participants', 'last_message'],
    sort: ['-last_message_at'],
    page,
    per_page: perPage,
  };
}

// P150.05 (TCK-1286) — ni `status` ni `property_id` : `ConversationController::index` ne lit aucun
// `filter[…]` (il lit `?archived=`) ; un filtre « archivées » aurait rendu les actives sans le dire.
export type UseConversationsParams = {
  page?: number;
  per_page?: number;
};

export function useConversations(
  params: UseConversationsParams = {},
  options: { refetchInterval?: number | false; enabled?: boolean } = {},
) {
  // `/api/conversations` is auth-only (auth:sanctum). Gate at the source so no
  // caller (e.g. the globally-mounted ChatWidget badge) ever polls it for an
  // anonymous visitor. In authenticated contexts `user` is always set, so this
  // is a no-op there.
  const { user } = useAuth();
  const enabled = (options.enabled ?? true) && Boolean(user);

  const spatieParams = conversationListParams(params.page ?? 1, params.per_page ?? 30);
  // TCK-2955 — relue sur `boite.updated` ; les 10 s ne sont plus que le filet du mode dégradé.
  const cle: QueryKey = ['conversations', 'list', params];
  useBoiteEnDirect(cle, enabled);
  const intervalle = useIntervalleDeRelecture(options.refetchInterval ?? 10_000, enabled ? BOITE_EN_DIRECT : null);

  return useApiQuery<ConversationListPage>(
    cle,
    '/api/conversations',
    {
      params: spatieParams,
      enabled,
      refetchInterval: intervalle,
      staleTime: 0,
    },
  );
}

/**
 * TCK-1768 (P136.01) — la pastille des non-lus. Elle lisait la liste de la messagerie elle-même
 * (`include=property,participants,last_message`, 30 fils) toutes les 10 s, sur toute page
 * connectée, pour n'en garder que `meta.unread_total`. Décision du porteur (2026-10-22) : une
 * lecture étroite, une ligne sans `include`, à une cadence plus lente hors de `/app/messages` ;
 * la liste de la messagerie (`useConversationsInfinite`) garde ses 10 s.
 *
 * La clé reste sous `['conversations', 'list']` : marquer un fil lu (`useMarkConversationRead`)
 * invalide ce préfixe, et la pastille suit sans attendre son prochain tour.
 */
export const NonLusQueryKeys = {
  total: ['conversations', 'list', 'unread-total'] as const,
};

/** Hors de la messagerie : la cadence de la cloche des notifications (`NotificationBell`). */
export const CADENCE_NON_LUS_HORS_MESSAGERIE_MS = 30_000;
/** Dans la messagerie : la cadence de sa liste. */
export const CADENCE_NON_LUS_MESSAGERIE_MS = 10_000;

export function useNonLusTotal(options: { enabled?: boolean; refetchInterval: number }) {
  const { user } = useAuth();
  const enabled = (options.enabled ?? true) && Boolean(user);
  // TCK-2955 — le compteur suit `boite.updated` ; ses cadences (`CADENCE_NON_LUS_*`) ne sont plus que le
  // filet du mode dégradé. L'observateur passif (`enabled: false`, `AnnonceDesNonLus`) n'abonne rien.
  useBoiteEnDirect(NonLusQueryKeys.total, enabled);
  const intervalle = useIntervalleDeRelecture(options.refetchInterval, enabled ? BOITE_EN_DIRECT : null);

  return useApiQuery<ConversationListPage>(NonLusQueryKeys.total, '/api/conversations', {
    params: { per_page: 1 },
    enabled,
    refetchInterval: intervalle,
    // TCK-4105 — le compte arrivé avec la page ne se relit pas à son montage ; un geste l'invalide quand même.
    staleTime: 5_000,
  });
}
