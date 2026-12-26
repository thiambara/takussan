'use client';

import {
  keepPreviousData,
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
  type QueryKey,
} from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { useEffect, useRef } from 'react';
import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import { useAuth } from '@/context/AuthContext';
import { apiRequest, buildQueryString, type ApiError } from '@/lib/api';
import type { ApiResponse, PaginatedResponse, SpatieQueryParams } from '@/types/api';
import type {
  Conversation,
  ConversationContext,
  ConversationParticipant,
  Message,
  MessageVisibility,
  PropertyConversationResolution,
} from '@/types/message';
import { cheminApi, requete } from '@/lib/chemin-api';
import { FIL_QUERY_KEY } from '@/lib/queries/customer-timeline';
import { dernierLuAuServeur } from '@/lib/messages/ancreDuReleve';
import { useIntervalleDeRelecture } from '@/lib/temps-reel/hooks';
// TCK-2955 — les clés d'un fil vivent dans un module sans hook ; réexportées pour les appelants d'avant.
import {
  conversationContextQueryKey,
  messagesInfiniteQueryKey,
  sujetDuFil,
} from './conversations-cles';
export {
  contactsDuFilQueryKey,
  conversationContextQueryKey,
  conversationDetailQueryKey,
  messagesInfiniteQueryKey,
  nouveauxMessagesQueryKey,
  sujetDuFil,
} from './conversations-cles';
import {
  BOITE_EN_DIRECT,
  conversationListParams,
  filtresCanoniques,
  useBoiteEnDirect,
  type ConversationListPage,
  type FiltresDeLaListe,
} from './conversations-list';

// TCK-1042 (P70.07) — la liste des conversations vit dans son propre fichier : la pastille de la
// messagerie, montée par la coque de `/app`, l'importe de là sans embarquer les 37 exports de ce
// module (le bundler ne les élague pas).
export {
  CONVERSATION_PROPERTY_FIELDS,
  useConversations,
  type ConversationListPage,
  type FiltresDeLaListe,
  type UseConversationsParams,
} from './conversations-list';

/** TCK-1387 (P135.02) — taille d'une page de la liste de la messagerie. */
export const CONVERSATIONS_PAGE_SIZE = 30;

/**
 * TCK-1387 (P135.02) — la liste de la messagerie, par défilement infini comme le fil des messages
 * (`useMessagesInfinite`). Elle ne lisait que sa première page (30 fils) : les fils plus anciens
 * n'étaient atteignables par aucun geste.
 *
 * La clé commence par `['conversations', 'list']` : les invalidations des mutations (`useSendMessage`,
 * archivage, sourdine…) la visent déjà. Elle garde la cadence de 10 s de la liste ; TanStack relit
 * alors chaque page chargée, dans l'ordre.
 */
export function useConversationsInfinite(
  options: { refetchInterval?: number | false; filtres?: FiltresDeLaListe } = {},
) {
  const locale = useLocale();
  const { user, token } = useAuth();
  // TCK-2632 — les filtres entrent dans la clé, SOUS `['conversations', 'list']` : l'invalidation des
  // mutations (lu, envoi, sourdine) et la pastille visent ce préfixe. Pendant la frappe, la liste
  // précédente reste affichée (`placeholderData`) au lieu de retomber sur le squelette.
  const filtres = filtresCanoniques(options.filtres);
  // TCK-2955 (ADR-0129 § 2) — la liste se relit sur `boite.updated` ; ses 10 s ne sont plus que le filet
  // du mode dégradé (60 s quand le canal personnel est tenu).
  useBoiteEnDirect(['conversations', 'list', 'infinite'], Boolean(user));
  const intervalle = useIntervalleDeRelecture(options.refetchInterval ?? 10_000, user ? BOITE_EN_DIRECT : null);

  return useInfiniteQuery<ConversationListPage, ApiError, InfiniteData<ConversationListPage>, QueryKey, number>({
    queryKey: ['conversations', 'list', 'infinite', filtres],
    enabled: Boolean(user),
    initialPageParam: 1,
    staleTime: 0,
    refetchInterval: intervalle,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam, signal }) => {
      const qs = buildQueryString(conversationListParams(pageParam, CONVERSATIONS_PAGE_SIZE, filtres));
      return apiRequest<ConversationListPage>(cheminApi`/api/conversations${requete(qs)}`, {
        token: token ?? undefined,
        locale,
        signal,
      });
    },
    getNextPageParam: (lastPage) =>
      lastPage.meta.current_page < lastPage.meta.last_page ? lastPage.meta.current_page + 1 : undefined,
  });
}

/**
 * React Query hooks for Conversations and Messages (TCK-045).
 *
 * Temps réel (TCK-2955, ADR-0129) : le fil ouvert et la liste se relisent sur les SIGNAUX de leur sujet
 * (`useFilEnDirect`, `useBoiteEnDirect`) ; le `refetchInterval` d'avant (3 s pour le fil, 10 s pour la
 * liste) ne joue plus qu'en mode dégradé — 60 s quand le canal est tenu (`useIntervalleDeRelecture`).
 * The stale time is pushed down so new messages surface fast even when the user tabs back in.
 */

const MESSAGE_LIST_FIELDS: string[] = [
  'id',
  'conversation_id',
  'sender_id',
  'content',
  'type',
  'created_at',
];

/**
 * TCK-500 — « ce bien, ai-je déjà un fil dessus, et ai-je le droit d'écrire ? »
 *
 * Deux écrans la posent : la fiche du bien (pour décider si le bouton « Envoyer un message » a
 * un sens, et quoi ouvrir au clic) et la messagerie pleine page quand elle est atteinte depuis
 * un mobile avec `?property=<slug>`.
 *
 * ⚠️ **Lecture pure.** L'endpoint ne crée rien : la conversation naît du premier message, pas de
 * l'ouverture de l'écran. Le hook peut donc être monté sans conséquence.
 *
 * Gardée sur `user` comme `useConversations` : la route est `auth:sanctum`, et la fiche d'un bien
 * est massivement vue par des visiteurs anonymes — sans cette garde, chaque visite publique
 * partirait chercher un 401.
 */
export function propertyConversationQueryKey(slug: string | null): QueryKey {
  return ['conversations', 'property', slug];
}

export function usePropertyConversation(slug: string | null, options: { enabled?: boolean } = {}) {
  const { user } = useAuth();
  const enabled = (options.enabled ?? true) && Boolean(user) && Boolean(slug);

  return useApiQuery<ApiResponse<PropertyConversationResolution>>(
    propertyConversationQueryKey(slug),
    cheminApi`/api/public/properties/${slug}/conversation`,
    { enabled, staleTime: 30_000 },
  );
}

export function useConversation(id: number | null | undefined) {
  const spatieParams: SpatieQueryParams = {
    include: ['property', 'participants'],
  };

  return useApiQuery<ApiResponse<Conversation>>(
    ['conversations', 'detail', id],
    cheminApi`/api/conversations/${id ?? 0}`,
    {
      params: spatieParams,
      enabled: Boolean(id),
    },
  );
}

// TCK-2632 — la clé de la colonne de contexte d'un fil : `conversations-cles.ts` (TCK-2955).

export function useConversationContext(id: number | null | undefined, options: { enabled?: boolean } = {}) {
  return useApiQuery<ApiResponse<ConversationContext>>(
    conversationContextQueryKey(id),
    cheminApi`/api/conversations/${id ?? 0}/context`,
    { enabled: (options.enabled ?? true) && Boolean(id), staleTime: 60_000 },
  );
}

/**
 * Cursor-paginated history. The first page (no cursor) returns the newest
 * `MESSAGES_PAGE_SIZE` messages, and each subsequent `fetchNextPage` sends
 * `before_id = <oldest loaded id>` to load older history. The list is kept
 * newest-first inside each page; `ChatView`'s `groupMessagesByDay` re-sorts
 * ascending for rendering.
 *
 * Polling for new messages lives in `useNewMessagesPolling` — it merges its
 * result back into this query's cache via `setQueryData`. That way the
 * infinite query is the single source of truth and polling never re-fetches
 * already-loaded history.
 */
export const MESSAGES_PAGE_SIZE = 30;

export type MessagesPage = {
  data: Message[];
  meta: {
    has_more: boolean;
    /** P252.01 — page 0 seulement, jamais rendu par l'API : mes envois que le serveur n'a pas encore rendus (`ancreDuReleve`). */
    envoyes?: readonly number[];
  };
};

// La clé des pages chargées du fil : `messagesInfiniteQueryKey`, dans `conversations-cles.ts` (TCK-2955).

export function useMessagesInfinite(conversationId: number | null | undefined) {
  const locale = useLocale();
  const { token } = useAuth();

  return useInfiniteQuery<MessagesPage, ApiError, InfiniteData<MessagesPage>, QueryKey, number | undefined>({
    queryKey: messagesInfiniteQueryKey(conversationId),
    enabled: Boolean(conversationId),
    initialPageParam: undefined,
    staleTime: 0,
    queryFn: async ({ pageParam, signal }) => {
      const params: SpatieQueryParams = {
        // P100.05 (TCK-1186) — `fields` inerte : les messages sont lus à la main par `ConversationController`,
        // sans `buildQuery` (`Message::$queryFields` vide).
        fields: { messages: MESSAGE_LIST_FIELDS },
        include: ['sender', 'attachments'],
        per_page: MESSAGES_PAGE_SIZE,
        extra: pageParam != null ? { before_id: pageParam } : undefined,
      };
      const qs = buildQueryString(params);
      const path = cheminApi`/api/conversations/${conversationId}/messages${requete(qs)}`;
      return apiRequest<MessagesPage>(path, {
        token: token ?? undefined,
        locale,
        signal,
      });
    },
    getNextPageParam: (lastPage) => {
      if (!lastPage.meta.has_more || lastPage.data.length === 0) return undefined;
      return lastPage.data[lastPage.data.length - 1]!.id;
    },
  });
}

/**
 * Merge fresh messages (typically from `after_id` polling or the response of
 * `useSendMessage`) into `pages[0]` of the infinite-query cache, deduped by
 * `id`, preserving newest-first ordering.
 *
 * P252.01 (TCK-3104) — `envoi` : la réponse d'un envoi, que l'ancre du relevé ignore (`meta.envoyes`) jusqu'à ce
 * qu'une lecture la rende ; un message d'autrui écrit juste avant elle est ainsi encore demandé.
 */
export function mergeNewMessages(
  cache: InfiniteData<MessagesPage> | undefined,
  incoming: readonly Message[],
  { envoi = false }: { envoi?: boolean } = {},
): InfiniteData<MessagesPage> | undefined {
  if (!cache) return cache;
  if (incoming.length === 0) return cache;

  const knownIds = new Set<number>();
  for (const page of cache.pages) {
    for (const m of page.data) knownIds.add(m.id);
  }

  const additions = incoming.filter((m) => !knownIds.has(m.id));
  const firstPage = cache.pages[0] ?? { data: [], meta: { has_more: false } };
  const avant = firstPage.meta.envoyes ?? [];
  const envoyes = envoi
    ? [...avant, ...additions.map((m) => m.id)]
    : avant.filter((id) => !incoming.some((m) => m.id === id));
  if (additions.length === 0 && envoyes.length === avant.length) return cache;

  const { envoyes: _relus, ...meta } = firstPage.meta;
  const nextFirstPage: MessagesPage = {
    ...firstPage,
    // Newest-first: largest id at index 0 — un message relu peut précéder un envoi déjà là.
    data: [...additions, ...firstPage.data].sort((x, y) => y.id - x.id),
    meta: envoyes.length > 0 ? { ...meta, envoyes } : meta,
  };

  return {
    ...cache,
    pages: [nextFirstPage, ...cache.pages.slice(1)],
  };
}

/**
 * Polls `?after_id=<anchorId>` every 3 s when the tab is visible and feeds
 * the returned messages into the infinite-query cache. Pass `ancreDuReleve(…)`
 * as `anchorId`: the highest id the SERVER returned, never my own send.
 */
export function useNewMessagesPolling(
  conversationId: number | null | undefined,
  anchorId: number | null,
  options: { enabled?: boolean } = {},
) {
  const queryClient = useQueryClient();
  const enabled = (options.enabled ?? true) && Boolean(conversationId) && anchorId != null;
  // TCK-2955 (ADR-0129 § 2) — le fil ouvert se relit sur `message.created` (`useFilEnDirect`) ; ses 3 s ne
  // sont plus que le filet du mode dégradé (60 s quand le canal du fil est tenu).
  const intervalle = useIntervalleDeRelecture(3_000, conversationId ? sujetDuFil(conversationId) : null);

  const query = useApiQuery<{ data: Message[] }>(
    // `nouveauxMessagesQueryKey(id)` + l'ancre : la viser sans l'ancre relit les messages neufs (TCK-2955).
    ['conversations', conversationId, 'messages', 'live', anchorId],
    cheminApi`/api/conversations/${conversationId ?? 0}/messages`,
    {
      enabled,
      params: {
        // P100.05 (TCK-1186) — `fields` inerte : les messages sont lus à la main par `ConversationController`,
        // sans `buildQuery` (`Message::$queryFields` vide).
        fields: { messages: MESSAGE_LIST_FIELDS },
        include: ['sender', 'attachments'],
        extra: anchorId != null ? { after_id: anchorId } : undefined,
      },
      refetchInterval: enabled ? intervalle : false,
      staleTime: 0,
    },
  );

  useEffect(() => {
    if (!conversationId) return;
    const incoming = query.data?.data;
    if (!incoming || incoming.length === 0) return;
    queryClient.setQueryData<InfiniteData<MessagesPage>>(
      messagesInfiniteQueryKey(conversationId),
      (cache) => mergeNewMessages(cache, incoming),
    );
  }, [conversationId, query.data, queryClient]);

  return query;
}

/**
 * Reprise du 2026-09-24 — marque LU le fil affiché, à l'ouverture puis à chaque message plus
 * récent qui y arrive tant que l'onglet est visible. `PUT /read` existait côté API et n'était
 * appelé nulle part : `last_read_at` n'avançait que lorsqu'on ÉCRIVAIT, si bien qu'un fil lu sans
 * réponse restait « non lu » pour toujours, et que les accusés de lecture ne voyaient jamais la
 * lecture. La liste est ensuite invalidée : la pastille globale (`useUnreadCount`) suit.
 *
 * Un seul appel par couple (fil, dernier message) ; un échec le laisse rejouable au prochain rendu.
 *
 * P252.04 (TCK-3106) — « Lu » veut dire affiché : l'appel dit jusqu'où (`last_seen_message_id`). Un message arrivé
 * depuis reste non lu, et son auteur ne voit pas « Lu ».
 */
export function useMarkConversationRead(
  conversationId: number | null | undefined,
  dernierAffiche: number | null,
  options: { enabled?: boolean } = {},
) {
  const { token } = useAuth();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const dejaMarque = useRef<string | null>(null);
  const enabled = options.enabled ?? true;

  useEffect(() => {
    if (!enabled || !conversationId || dernierAffiche == null || !token) return;
    const cle = `${conversationId}:${dernierAffiche}`;
    if (dejaMarque.current === cle) return;
    dejaMarque.current = cle;
    apiRequest(cheminApi`/api/conversations/${conversationId}/read`, {
      method: 'PUT',
      token,
      locale,
      body: { last_seen_message_id: dernierAffiche },
    })
      .then(() => queryClient.invalidateQueries({ queryKey: ['conversations', 'list'] }))
      .catch(() => {
        if (dejaMarque.current === cle) dejaMarque.current = null;
      });
  }, [conversationId, dernierAffiche, enabled, locale, queryClient, token]);
}

export type SendMessagePayload = {
  content: string;
  /**
   * TCK-2968 — `team` : une note d'équipe (TCK-2965), que seul le personnel de l'agence du fil lit. Absente,
   * le message part au fil entier (`all`).
   */
  visibility?: MessageVisibility;
  /** TCK-2968 — les comptes mentionnés (TCK-2966), dix au plus ; la mention s'écrit `@Prénom Nom` dans `content`. */
  mentions?: number[];
};

/**
 * P252.04 (TCK-3106) — jusqu'où répondre marque le fil lu : le dernier message affiché au PREMIER essai, gardé tant
 * que l'envoi n'a pas réussi. La clé d'idempotence l'est aussi, et l'API refuse (422 `idempotency.key_reused`) une
 * clé rejouée avec un autre corps : un message arrivé entre deux essais ferait perdre le second. `undefined` (rien
 * lu au serveur) : le champ ne part pas.
 */
function useDernierAfficheDeLEssai(conversationId: number) {
  const queryClient = useQueryClient();
  const essai = useRef<{ readonly fil: number; readonly id: number | undefined } | null>(null);
  return {
    lire: (): number | undefined => {
      if (essai.current?.fil !== conversationId) {
        const pages = queryClient.getQueryData<InfiniteData<MessagesPage>>(messagesInfiniteQueryKey(conversationId));
        essai.current = { fil: conversationId, id: dernierLuAuServeur(pages) ?? undefined };
      }
      return essai.current.id;
    },
    clore: () => {
      essai.current = null;
    },
  };
}

export function useSendMessage(conversationId: number) {
  const queryClient = useQueryClient();
  const affiche = useDernierAfficheDeLEssai(conversationId);
  return useApiMutation<ApiResponse<Message>, SendMessagePayload>(
    {
      path: cheminApi`/api/conversations/${conversationId}/messages`,
      method: 'POST',
      body: (message) => ({ ...message, last_seen_message_id: affiche.lire() }),
    },
    {
      // We deliberately do NOT invalidate the infinite messages query — that
      // would refetch every loaded page. Instead, prepend the new message to
      // page 0 of the cache so it shows up immediately.
      invalidate: [
        ['conversations', 'list'],
        ['conversations', 'detail', conversationId],
      ],
      // TCK-1398 (ADR-0072) — renvoyé après une réponse perdue, le message ne s'écrit qu'une fois.
      idempotence: true,
      onSuccess: (response) => {
        affiche.clore();
        queryClient.setQueryData<InfiniteData<MessagesPage>>(
          messagesInfiniteQueryKey(conversationId),
          (cache) => mergeNewMessages(cache, [response.data], { envoi: true }),
        );
      },
    },
  );
}

function poserLeDernierAffiche(corps: FormData, id: number | undefined): void {
  if (id !== undefined) corps.append('last_seen_message_id', String(id));
}

/**
 * TCK-592 (ADR-0038) — une note vocale : `type=audio`, le fichier `audio` et sa durée DÉCLARÉE.
 * Le contenu est posé par l'API (aperçu neutre pour la liste des conversations).
 */
export type SendVoiceNotePayload = {
  audio: Blob;
  duration: number;
};

export function useSendVoiceNote(conversationId: number) {
  const queryClient = useQueryClient();
  const affiche = useDernierAfficheDeLEssai(conversationId);
  return useApiMutation<ApiResponse<Message>, SendVoiceNotePayload>(
    {
      path: cheminApi`/api/conversations/${conversationId}/messages`,
      method: 'POST',
      formData: true,
      body: ({ audio, duration }) => {
        const fd = new FormData();
        fd.append('type', 'audio');
        fd.append('audio', audio, `note-vocale.${extensionAudio(audio.type)}`);
        fd.append('duration', String(duration));
        poserLeDernierAffiche(fd, affiche.lire());
        return fd;
      },
    },
    {
      invalidate: [
        ['conversations', 'list'],
        ['conversations', 'detail', conversationId],
      ],
      // TCK-1398 (ADR-0072) — renvoyé après une réponse perdue, le message ne s'écrit qu'une fois.
      idempotence: true,
      onSuccess: (response) => {
        affiche.clore();
        queryClient.setQueryData<InfiniteData<MessagesPage>>(
          messagesInfiniteQueryKey(conversationId),
          (cache) => mergeNewMessages(cache, [response.data], { envoi: true }),
        );
      },
    },
  );
}

/** TCK-2902 — exportée : le signalement d'une intervention nomme sa note vocale de la même façon. */
export function extensionAudio(mime: string): string {
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mp4') || mime.includes('aac') || mime.includes('m4a')) return 'm4a';
  if (mime.includes('mpeg')) return 'mp3';
  return 'webm';
}

// TCK-576 — `useCreateConversation` est retiré : il n'avait aucun appelant, et son corps typé
// (`recipient_id`, `initial_message`) ne correspondait à rien de ce que `POST /api/conversations`
// valide (`participants`, et une seule autre personne joignable depuis TCK-565). Un premier
// contact passe par la fiche publique d'un bien (`PublicPropertyController::contactMessage()`
// choisit lui-même le destinataire), un groupe par `useCreateGroupConversation`.

// TCK-683 (P13.03) — `useUploadAttachment` est retiré : il postait sur
// `/api/conversations/{c}/messages/{m}/attachments`, qu'aucune route de l'API ne sert, et n'avait
// aucun appelant. Le trombone de `ChatView`, qui visait la même route, est retiré avec lui.

// =============================================================================
// TCK-085 — Group conversations
// =============================================================================

export type CreateGroupConversationPayload = {
  type: 'group';
  subject: string;
  participants: number[];
  property_id?: number;
  lease_id?: number;
  // TCK-2372 (P250.03) — pas de `maintenance_request_id` : l'API le refuse (422) à un groupe créé à
  // la main. Le fil d'une intervention naît de son assignation.
};

export function useCreateGroupConversation() {
  return useApiMutation<ApiResponse<Conversation>, CreateGroupConversationPayload>(
    { path: '/api/conversations', method: 'POST' },
    { invalidate: [['conversations', 'list']] },
  );
}

/**
 * TCK-2632 — une conversation à UNE personne, créée au premier envoi : `POST /api/conversations`
 * sans `type` (directe), `participants` à une seule personne joignable (`MessagingReach`, la règle du
 * sélecteur), et le premier message dans `initial_message` — une seule requête. Rien ne part à
 * l'ouverture du brouillon.
 */
export type CreateDirectConversationPayload = {
  participants: [number];
  initial_message: string;
};

/**
 * TCK-2632 (AC4) — le fil à deux qui existe déjà avec cette personne, ou `null`. L'API crée un fil
 * NEUF à chaque `POST /api/conversations` directe, sans chercher l'existant : c'est au front de ne
 * pas en ouvrir un second. Le plus récent l'emporte (la liste est triée par dernier message) ; la
 * personne doit en être membre ACTUEL.
 */
export function filDirectAvec(conversations: readonly Conversation[], userId: number): number | null {
  const fil = conversations.find(
    (c) => c.type === 'direct' && (c.participants ?? []).some((p) => p.user_id === userId && !p.left_at),
  );
  return fil?.id ?? null;
}

/**
 * La recherche part au serveur (`filter[type]=direct`, `filter[participant]=<id>`) : l'API rend
 * les fils de l'appelant où cette personne est membre actuel, quelle que soit leur ancienneté — la
 * page chargée de la liste, elle, n'en montre que trente. Un identifiant, jamais un nom : deux
 * homonymes ne partagent pas un fil. `filDirectAvec` revérifie l'identifiant sur la réponse.
 *
 * Un fil que l'appelant a ARCHIVÉ est retrouvé aussi : sous `filter[participant]`, l'API rend les
 * archivés avec les autres (TCK-2632, décision b) — on rouvre le fil, marqué « Archivée » dans son
 * en-tête, au lieu d'en ouvrir un second.
 */
export function useTrouverLeFilDirect() {
  const locale = useLocale();
  const { token } = useAuth();
  const queryClient = useQueryClient();
  return async (personne: { id: number; name: string }): Promise<number | null> => {
    const filtres = filtresCanoniques({ type: 'direct', participant: personne.id });
    const qs = buildQueryString(conversationListParams(1, CONVERSATIONS_PAGE_SIZE, filtres));
    const page = await queryClient.fetchQuery({
      queryKey: ['conversations', 'list', 'fil-direct', personne.id],
      staleTime: 0,
      queryFn: ({ signal }) =>
        apiRequest<ConversationListPage>(cheminApi`/api/conversations${requete(qs)}`, {
          token: token ?? undefined,
          locale,
          signal,
        }),
    });
    return filDirectAvec(page.data, personne.id);
  };
}

export function useCreateDirectConversation() {
  return useApiMutation<ApiResponse<Conversation>, CreateDirectConversationPayload>(
    { path: '/api/conversations', method: 'POST' },
    { invalidate: [['conversations', 'list']] },
  );
}

export type AddParticipantsPayload = {
  user_ids: number[];
  role?: 'member' | 'admin';
};

export function useAddParticipants(conversationId: number) {
  return useApiMutation<ApiResponse<{ added_user_ids: number[] }>, AddParticipantsPayload>(
    {
      path: cheminApi`/api/conversations/${conversationId}/participants`,
      method: 'POST',
    },
    {
      invalidate: [
        ['conversations', 'detail', conversationId],
        ['conversations', conversationId, 'messages'],
        // La personne ajoutée n'est plus à proposer (TCK-565).
        ['conversations', conversationId, 'contacts'],
        // TCK-2748 — sa relation au contexte du fil (« Infos du groupe »).
        conversationContextQueryKey(conversationId),
      ],
    },
  );
}

export function useRemoveParticipant(conversationId: number) {
  const { user } = useAuth();
  return useApiMutation<ApiResponse<{ removed_user_id: number }>, { user_id: number }>(
    {
      path: ({ user_id }) =>
        cheminApi`/api/conversations/${conversationId}/participants/${user_id}`,
      method: 'DELETE',
    },
    {
      retirer: ({ variables: { user_id } }) => [
        { cle: ['conversations', 'detail', conversationId], dans: ['participants'], estElle: (p: ConversationParticipant) => p.user_id === user_id },
        // Quitter le groupe : la conversation part aussi de la liste.
        ...(user_id === user?.id ? [{ cle: ['conversations', 'list'], estElle: (c: Conversation) => c.id === conversationId }] : []),
      ],
      invalidate: [
        ['conversations', 'detail', conversationId],
        ['conversations', conversationId, 'messages'],
        // La personne retirée redevient à proposer (TCK-565).
        ['conversations', conversationId, 'contacts'],
        ['conversations', 'list'],
        // TCK-2748 — les relations au contexte du fil (« Infos du groupe »).
        conversationContextQueryKey(conversationId),
      ],
    },
  );
}

export type UpdateParticipantPayload = {
  user_id: number;
  role: 'member' | 'admin';
};

export function useUpdateParticipantRole(conversationId: number) {
  // TCK-952 — l'API rend la conversation entière (`ConversationResource`), pas le participant.
  return useApiMutation<ApiResponse<Conversation>, UpdateParticipantPayload>(
    {
      path: ({ user_id }) =>
        cheminApi`/api/conversations/${conversationId}/participants/${user_id}`,
      method: 'PATCH',
      body: ({ role }) => ({ role }),
    },
    {
      // Le rôle montré est celui de la lecture : il reviendrait à l'ancien.
      attendreLaRelecture: true,
      invalidate: [
        ['conversations', 'detail', conversationId],
        ['conversations', conversationId, 'messages'],
      ],
    },
  );
}

export function useRenameConversation(conversationId: number) {
  return useApiMutation<ApiResponse<Conversation>, { subject: string }>(
    {
      path: cheminApi`/api/conversations/${conversationId}`,
      method: 'PATCH',
    },
    {
      // Le champ du nom se remplit de la lecture : il remontrerait l'ancien.
      attendreLaRelecture: true,
      invalidate: [
        ['conversations', 'detail', conversationId],
        ['conversations', 'list'],
        ['conversations', conversationId, 'messages'],
      ],
    },
  );
}

/**
 * TCK-2860 — « Marquer comme non lue » (`PUT …/unread`, TCK-2859) : le lecteur recule son
 * `last_read_at` juste avant le dernier message d'un autre. La liste (pastille, compteur « Non lus »)
 * et la pastille globale suivent par l'invalidation de `['conversations', 'list']`.
 *
 * Le fil reste ouvert : `useMarkConversationRead` ne le remarque lu qu'au PROCHAIN message (un appel
 * par couple fil/dernier message) — ouvrir à nouveau le fil, ou en recevoir un, le relit.
 */
export function useMarkConversationUnread(conversationId: number) {
  return useApiMutation<ApiResponse<{ conversation_id: number; last_read_at: string | null }>, void>(
    {
      path: cheminApi`/api/conversations/${conversationId}/unread`,
      method: 'PUT',
      body: () => undefined,
    },
    {
      invalidate: [
        ['conversations', 'list'],
        ['conversations', 'detail', conversationId],
      ],
    },
  );
}

/**
 * TCK-2968 (ADR-0128 § 7) — les gestes de la boîte de pilotage (TCK-2967), sur un fil désigné par les
 * variables (une rangée de la liste n'a pas de hook à elle) :
 *  - « Traité » (`PUT|DELETE …/handled`) et « Rappelez-le-moi » (`PUT|DELETE …/snooze`, `until` futur) :
 *    propres au lecteur ;
 *  - « Confier » (`PUT …/assignee`, `user_id` ou `null`) : une salle ou un groupe, par le personnel.
 *
 * Chacun relit la liste (`['conversations', 'list']`) : la file, les comptes des puces et la pastille
 * (`meta.gestes`, sous la même clé) suivent sans attendre le signal `boite.updated`.
 */
export function useGestesDeLaBoite() {
  const invalidate = [['conversations', 'list']] as const;
  const traiter = useApiMutation<ApiResponse<{ conversation_id: number; handled_at: string | null }>, { id: number }>(
    { path: ({ id }) => cheminApi`/api/conversations/${id}/handled`, method: 'PUT', body: () => undefined },
    { invalidate: [...invalidate] },
  );
  const annulerTraite = useApiMutation<ApiResponse<{ conversation_id: number; handled_at: null }>, { id: number }>(
    { path: ({ id }) => cheminApi`/api/conversations/${id}/handled`, method: 'DELETE', body: () => undefined },
    { invalidate: [...invalidate] },
  );
  const rappeler = useApiMutation<ApiResponse<{ conversation_id: number; snoozed_until: string }>, { id: number; until: string }>(
    { path: ({ id }) => cheminApi`/api/conversations/${id}/snooze`, method: 'PUT', body: ({ until }) => ({ until }) },
    { invalidate: [...invalidate] },
  );
  const ramener = useApiMutation<ApiResponse<{ conversation_id: number; snoozed_until: null }>, { id: number }>(
    { path: ({ id }) => cheminApi`/api/conversations/${id}/snooze`, method: 'DELETE', body: () => undefined },
    { invalidate: [...invalidate] },
  );
  const confier = useApiMutation<
    ApiResponse<{ conversation_id: number; assigned_to: { id: number; name: string } | null }>,
    { id: number; userId: number | null }
  >(
    { path: ({ id }) => cheminApi`/api/conversations/${id}/assignee`, method: 'PUT', body: ({ userId }) => ({ user_id: userId }) },
    { invalidate: ({ variables }) => [[...invalidate[0]], ['conversations', 'detail', variables.id]] },
  );
  return { traiter, annulerTraite, rappeler, ramener, confier };
}

/** TCK-2859 — les motifs d'un signalement (`ReportConversationRequest`). */
export const MOTIFS_DE_SIGNALEMENT = ['spam', 'harassment', 'fraud', 'inappropriate', 'other'] as const;
export type MotifDeSignalement = (typeof MOTIFS_DE_SIGNALEMENT)[number];

/**
 * TCK-2860 — « Signaler la conversation » (`POST …/reports`, TCK-2859) : 201, ou 409
 * `conversation.already_reported` quand l'appelant l'a déjà signalée (l'appelant le dit).
 */
export function useReportConversation(conversationId: number) {
  return useApiMutation<
    ApiResponse<{ id: number; conversation_id: number; reason: MotifDeSignalement; comment: string | null; created_at: string }>,
    { reason: MotifDeSignalement; comment?: string }
  >({
    path: cheminApi`/api/conversations/${conversationId}/reports`,
    method: 'POST',
  });
}

/**
 * TCK-2860 — « Ajouter un participant » à un fil DIRECT (ADR-0114, TCK-2859) : la même route que
 * l'ajout à un groupe, mais qui rend 201 avec le NOUVEAU groupe (l'appelant, l'autre partie, les
 * ajoutés ; sans l'historique). Distinct de `useAddParticipants`, dont la réponse est
 * `{conversation_id, added_user_ids}`. Un double envoi crée deux groupes : l'appelant désactive le
 * bouton pendant l'envoi.
 */
export function useElargirLeFilDirect(conversationId: number) {
  return useApiMutation<ApiResponse<Conversation>, { user_ids: number[] }>(
    {
      path: cheminApi`/api/conversations/${conversationId}/participants`,
      method: 'POST',
    },
    { invalidate: [['conversations', 'list']] },
  );
}

export function useToggleMute(conversationId: number) {
  return useApiMutation<ApiResponse<{ is_muted: boolean }>, { is_muted: boolean }>(
    {
      path: cheminApi`/api/conversations/${conversationId}/mute`,
      method: 'PUT',
    },
    {
      // L'interrupteur montre la lecture : il reviendrait à l'ancien réglage.
      attendreLaRelecture: true,
      invalidate: [
        ['conversations', 'detail', conversationId],
        ['conversations', 'list'],
      ],
    },
  );
}

/**
 * TCK-2632 — une photo ou un PDF (TCK-2631) : `type = image | document`, le fichier dans `file`
 * (un seul par message), la légende dans `content`, facultative — absente, le champ ne part pas.
 * La même route que le texte et la note vocale : `/conversations/{id}/messages`, JAMAIS
 * `/messages/{m}/attachments`, qu'aucune route ne sert (TCK-683).
 */
export type SendAttachmentPayload = {
  file: File;
  type: 'image' | 'document';
  content?: string;
};

export function useSendAttachment(conversationId: number) {
  const queryClient = useQueryClient();
  const affiche = useDernierAfficheDeLEssai(conversationId);
  return useApiMutation<ApiResponse<Message>, SendAttachmentPayload>(
    {
      path: cheminApi`/api/conversations/${conversationId}/messages`,
      method: 'POST',
      formData: true,
      body: ({ file, type, content }) => {
        const fd = new FormData();
        fd.append('type', type);
        fd.append('file', file, file.name);
        const legende = content?.trim();
        if (legende) fd.append('content', legende);
        poserLeDernierAffiche(fd, affiche.lire());
        return fd;
      },
    },
    {
      invalidate: [
        ['conversations', 'list'],
        ['conversations', 'detail', conversationId],
      ],
      idempotence: true,
      onSuccess: (response) => {
        affiche.clore();
        queryClient.setQueryData<InfiniteData<MessagesPage>>(
          messagesInfiniteQueryKey(conversationId),
          (cache) => mergeNewMessages(cache, [response.data], { envoi: true }),
        );
      },
    },
  );
}

/**
 * TCK-2632 — appeler ou ouvrir WhatsApp depuis l'en-tête d'un fil est un GESTE DE CONTACT de la fiche
 * du client (famille 5, `POST /api/customers/{id}/contacts`) : il compte pour le délai de première
 * réponse. Le geste part au clic ; son échec n'empêche ni l'appel ni WhatsApp, qui sont déjà ouverts.
 */
export function useConsignerGesteDuClient() {
  return useApiMutation<void, { id: number; channel: 'call' | 'whatsapp' }>(
    {
      path: ({ id }) => cheminApi`/api/customers/${id}/contacts`,
      method: 'POST',
      body: ({ channel }) => ({ channel }),
    },
    // TCK-3900 — le fil du client raconte ce contact, comme depuis la liste des clients (`useEnregistrerContactClient`).
    { invalidate: ({ variables: { id } }) => [FIL_QUERY_KEY.tout(id)] },
  );
}

// =============================================================================
// TCK-565 — choisir les participants et le contexte d'un groupe PAR LEUR NOM
// =============================================================================

/**
 * TCK-2745 / TCK-2830 — la relation d'une personne avec l'appelant, calculée par l'API
 * (`MessagingRelation`) : le front ne la rejoue pas, il range et il nomme.
 */
export type MessagingRelation = 'client' | 'equipe' | 'proprietaire' | 'prestataire';

/**
 * Une section de « Nouvelle conversation », lue par `filter[relation]` côté serveur. `autre` est un
 * code de FILTRE seulement (TCK-2830) : aucune relation forte, donc un prestataire ou personne.
 */
export type SectionDeContacts = 'client' | 'equipe' | 'proprietaire' | 'autre';

/** La ligne de détail, en DONNÉES (jamais une phrase) : le texte se compose ici (principe 5). */
export type MessagingContactDetail =
  | { property: { title: string; city: string | null } | null }
  | { role: 'agent' | 'admin' }
  | { properties_count: number };

/**
 * Une personne joignable, telle que `GET /api/conversations/contacts` la rend
 * (`MessagingContactResource` côté API : le nom et l'avatar, jamais les coordonnées). `relation`
 * et `detail` arrivent avec TCK-2745 ; facultatifs ici, parce qu'un contact choisi ailleurs (une
 * puce, un brouillon) peut être construit sans eux.
 */
export type MessagingContact = {
  id: number;
  name: string;
  avatar_url: string | null;
  relation?: MessagingRelation | null;
  detail?: MessagingContactDetail | null;
};

/**
 * Colonnes lues par le sélecteur de participants. `name` est dérivé côté API de ces deux
 * colonnes : sans elles dans le sparse fieldset, il sortirait vide.
 */
export const MESSAGING_CONTACT_FIELDS: string[] = ['id', 'first_name', 'last_name'];

/** Une page du sélecteur. Au-delà, on affine la recherche — la liste le dit. */
export const MESSAGING_CONTACTS_PER_PAGE = 20;

/**
 * Retour testeur du 2026-09-23 (M12) : « Où un utilisateur verrait-il son ID ? » — l'assistant
 * « Nouveau groupe » demandait un identifiant numérique. Ce hook sert le sélecteur par nom qui le
 * remplace.
 *
 * ⚠️ La recherche est SERVEUR (`filter[search]`, Meilisearch côté API) et le périmètre aussi : la
 * liste ne contient que des personnes que le serveur acceptera (`MessagingReach`).
 * Filtrer côté client une liste déjà tronquée redirait le défaut que TCK-363 a soldé ailleurs.
 *
 * `conversationId` — pour COMPLÉTER un groupe existant. La liste vient alors de
 * `/api/conversations/{id}/contacts`, qui lit la règle avec ce groupe, exactement comme l'ajout
 * (`AddParticipantsRequest`) : l'équipe de l'agence de son bien y figure, ses membres actuels non.
 * Lire la liste d'un NOUVEAU groupe à cet endroit proposait des personnes que l'ajout refusait.
 */
export function useMessagingContacts(
  search: string,
  options: {
    enabled?: boolean;
    conversationId?: number;
    exclude?: readonly number[];
    /** TCK-2830 — une section : `filter[relation]`, et pour les clients `sort=-last_exchange_at`. */
    section?: SectionDeContacts;
  } = {},
) {
  const { user } = useAuth();
  const terme = search.trim();
  const { conversationId, section } = options;
  // TCK-973 (P51.06) — les personnes déjà choisies, retirées par l'API AVANT la pagination : le
  // total et la page ne comptent plus qu'elles. Triées, pour qu'un même ensemble fasse une même clé.
  const exclus = [...new Set(options.exclude ?? [])].sort((a, b) => a - b);
  const filter: Record<string, string | number[]> = {};
  if (terme) filter.search = terme;
  if (exclus.length > 0) filter.exclude = exclus;
  if (section) filter.relation = section;
  const params: SpatieQueryParams = {
    fields: { users: MESSAGING_CONTACT_FIELDS },
    filter,
    per_page: MESSAGING_CONTACTS_PER_PAGE,
    // « Clients récents » : par dernier échange, tri du SERVEUR (`LastExchangeSort`, TCK-2745).
    ...(section === 'client' ? { sort: '-last_exchange_at' } : {}),
  };

  return useApiQuery<PaginatedResponse<MessagingContact>>(
    conversationId
      ? ['conversations', conversationId, 'contacts', terme, exclus, section ?? null]
      : ['conversations', 'contacts', terme, exclus, section ?? null],
    conversationId
      ? cheminApi`/api/conversations/${conversationId}/contacts`
      : '/api/conversations/contacts',
    {
      params,
      enabled: (options.enabled ?? true) && Boolean(user),
      staleTime: 30_000,
      // Garder la liste précédente pendant la frappe : sans cela, chaque caractère la viderait
      // puis la remplirait, et le popup sauterait.
      placeholderData: (precedent) => precedent,
    },
  );
}

/**
 * TCK-576 — le bien et le bail d'un groupe se CHERCHENT par leur nom.
 *
 * TCK-565 (M11) les avait fait choisir dans deux listes, au lieu de deux identifiants numériques.
 * Ces listes lisaient `/api/properties` et `/api/leases`, plafonnées à 100 et sans recherche :
 * mesuré le 2026-09-24, 106 des 206 biens d'un agent de démo et 46 de ses 146 baux ne pouvaient
 * pas être choisis. Le `filter[search]` de `/api/properties` ne les aurait pas rendus atteignables
 * non plus : il passe par Meilisearch, qui n'indexe que les biens publics et publiés — un
 * brouillon ou un bien privé y est introuvable (« Espace de bureau à Mbour », id 145, mesuré).
 *
 * D'où deux routes de la messagerie, `/api/conversations/context/{properties,leases}` : recherche
 * SQL sur le titre et la référence, périmètre = ce que la création d'un groupe accepte (les
 * policies `view`), liste blanche étroite. Côté écran, `GroupContextPicker`.
 */
export const GROUP_CONTEXT_PROPERTY_FIELDS: string[] = ['id', 'title', 'reference_number'];
export const GROUP_CONTEXT_LEASE_FIELDS: string[] = ['id', 'reference_number', 'property_id'];
/** Une page du sélecteur, comme celui des participants. Au-delà, on affine la recherche. */
export const GROUP_CONTEXT_PER_PAGE = 20;

export type GroupContextProperty = { id: number; title: string; reference_number: string | null };
export type GroupContextLease = {
  id: number;
  reference_number: string;
  property_id: number;
  property?: GroupContextProperty | null;
};

/**
 * TCK-3894 — `conversationId` : ne rendre que les biens que l'agence de CE fil gère (« Proposer un créneau »).
 * Sans lui, tous les biens de la personne, les siens compris (groupes, « Partager un bien »).
 */
export function useGroupPropertyOptions(search: string, options: { enabled?: boolean; conversationId?: number } = {}) {
  const terme = search.trim();
  const { conversationId } = options;
  return useApiQuery<PaginatedResponse<GroupContextProperty>>(
    ['conversations', 'group-context', 'properties', terme, conversationId ?? null],
    '/api/conversations/context/properties',
    {
      params: {
        fields: { properties: GROUP_CONTEXT_PROPERTY_FIELDS },
        filter: { ...(terme ? { search: terme } : {}), ...(conversationId === undefined ? {} : { conversation_id: conversationId }) },
        per_page: GROUP_CONTEXT_PER_PAGE,
      },
      enabled: options.enabled ?? true,
      staleTime: 60_000,
      // Même raison que `useMessagingContacts` : garder la liste pendant la frappe.
      placeholderData: (precedent) => precedent,
    },
  );
}

/**
 * Les baux, restreints au bien choisi s'il y en a un. La clé porte le bien en position 3 — lue par
 * `placeholderData` ci-dessous : ne pas la réordonner sans elle.
 */
export function useGroupLeaseOptions(
  propertyId: number | null,
  search: string,
  options: { enabled?: boolean } = {},
) {
  const terme = search.trim();
  const filter: Record<string, string | number> = {};
  if (propertyId) filter.property_id = propertyId;
  if (terme) filter.search = terme;
  return useApiQuery<PaginatedResponse<GroupContextLease>>(
    ['conversations', 'group-context', 'leases', propertyId, terme],
    '/api/conversations/context/leases',
    {
      params: {
        fields: { leases: GROUP_CONTEXT_LEASE_FIELDS, properties: GROUP_CONTEXT_PROPERTY_FIELDS },
        filter,
        include: ['property'],
        per_page: GROUP_CONTEXT_PER_PAGE,
      },
      enabled: options.enabled ?? true,
      staleTime: 60_000,
      // ⚠ La liste précédente ne se garde que pour le MÊME bien (réparation 1, 2026-09-24). Gardée
      // sans condition, elle montrait — cliquables — les baux de tous les biens, ou d'un autre
      // bien, tant que la requête du bien choisi était en vol : mesuré à 2,5 s de latence, le
      // groupe partait avec la villa d'Almadies et un bail de Mbour. Pendant la frappe (même bien,
      // autre terme), la garder évite que le popup saute ; au changement de bien, l'écran dit
      // « Recherche… » plutôt que de proposer ce qu'il ne faut pas.
      placeholderData: (precedent, requetePrecedente) =>
        requetePrecedente?.queryKey[3] === propertyId ? precedent : undefined,
    },
  );
}

/**
 * TCK-2589 — « Écrire » sur la fiche client : le compte `userId` accepterait-il une directe du
 * lecteur ? Le SERVEUR le dit (`filter[id]` de `GET /api/conversations/contacts`, la règle même
 * de `StoreConversationRequest`, `MessagingReach`) : le personnel ne joint le compte d'un client que
 * par un fil existant ou un lien CRM, et un geste qui finirait en 422 ne se montre pas. `false` tant
 * que la réponse n'est pas là, et sans compte.
 */
export function useEstJoignable(userId: number | null): boolean {
  const { user } = useAuth();
  const { data } = useApiQuery<PaginatedResponse<MessagingContact>>(
    ['conversations', 'contacts', 'joignable', userId],
    '/api/conversations/contacts',
    {
      params: { fields: { users: ['id'] }, filter: { id: String(userId ?? '') }, per_page: 1 },
      enabled: userId !== null && Boolean(user),
      staleTime: 60_000,
    },
  );
  return userId !== null && (data?.data ?? []).some((c) => c.id === userId);
}
