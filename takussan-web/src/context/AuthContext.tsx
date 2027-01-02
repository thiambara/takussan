'use client';

import { createContext, useContext, useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  login as apiLogin,
  register as apiRegister,
  isTwoFactorChallenge,
  type LoginPayload,
  type LoginResponse,
  type RegisterPayload,
  type User,
} from '@/lib/auth';
import { DELAI_DECONNEXION_MS } from '@/lib/delais-deconnexion';
import { apiRequest } from '@/lib/api';
import { natureDeLErreur } from '@/lib/nature-de-l-erreur';
import { poserProfilActifNavigateur } from '@/lib/profil-actif-navigateur';
import { oublierLeCacheDEspace } from '@/lib/cache-d-espace';
import { oublierLesLecturesRecues } from '@/lib/lectures-recues';
import {
  getIds as getLocalFavoriteIds,
  clear as clearLocalFavorites,
  replace as replaceLocalFavorites,
  chargerAuPremierAbonne,
} from '@/lib/favoritesStore';
import { favoritesQueryKeys, fetchAllFavoritePropertyIds } from '@/lib/queries/favorites';
import { oublierLesPagesRecentes } from '@/lib/navigation/pages-recentes';

type AuthContextValue = {
  user: User | null;
  /**
   * Auth token (Sanctum). Exposed so client-side helpers like `useApiQuery`
   * can forward it to `Authorization: Bearer ...`. Prefer same-origin Next
   * route handlers for authenticated reads — they already read the HttpOnly
   * cookie server-side — but direct cross-origin calls need this token.
   */
  token: string | null;
  /**
   * TCK-2050 (P174.01) — le profil actif, que `apiRequest` pose en `X-Active-Profile-Hint` sur
   * tout appel authentifié du navigateur : le cookie `active_profile_id` du front n'atteint pas
   * l'API, qui est sur une autre origine. Reçu du layout racine, mis à jour par
   * `useSwitchActiveProfile` ; oublié à l'ouverture et à la fermeture d'une session, comme le
   * cookie (`set-token`, `logout`).
   */
  activeProfileId: string | null;
  setActiveProfileId: (id: string | null) => void;
  isLoading: boolean;
  setUser: (user: User | null) => void;
  /**
   * Relit `/api/auth/me`. Rend l'issue — les appelants qui l'ignorent n'ont rien à changer :
   * `ouverte` (utilisateur posé), `fermee` (401 : la session est morte, l'utilisateur est retiré),
   * `injoignable` (autre erreur, relais injoignable : l'utilisateur reste), `perimee` (une relecture
   * plus récente, ou une déconnexion, l'a remplacée). TCK-2508 : sur `fermee`, la page Favoris
   * appelle `logout()` pour purger le jeton, et passe à la vue de l'appareil.
   */
  refreshUser: () => Promise<IssueDeRelecture>;
  /**
   * TCK-3212 (P262.08) — la session est morte sous la personne : une relecture du compte a rendu 401, ou l'API a
   * révoqué le jeton. `null` après `logout`, qu'elle a demandé, et dès que le MÊME compte est de nouveau posé.
   * `SessionOuverte` en fait un écran qui recouvre la page.
   */
  sessionFermee: FermetureDeSession | null;
  /**
   * TCK-3720 (P316.04) — dit la session morte sans relire le compte : l'API vient d'en révoquer le jeton. Ce n'est pas
   * `logout`, que la personne demande et qui laisse la page sans chemin de retour.
   */
  fermerLaSession: (motif: MotifDeFermeture) => void;
  /**
   * Authenticate with email+password, persist the auth cookie via
   * `/api/auth/set-token`, and update the in-memory user. Returns the
   * authenticated user on success, or a `{ requires_2fa: true }` challenge
   * when 2FA is enabled — the caller must then re-submit with
   * `two_factor_code` / `recovery_code`.
   */
  login: (payload: LoginPayload) => Promise<LoginResponse & { challenge?: true }>;
  /**
   * Register a new account, persist the auth cookie, and update the
   * in-memory user. Returns the freshly created user.
   */
  register: (payload: RegisterPayload) => Promise<User>;
  /**
   * TCK-509 — ouvre la session CÔTÉ CLIENT à partir d'un jeton que l'API vient d'émettre : pose le
   * cookie httpOnly (`/api/auth/set-token`), vide le cache serveur client, puis expose le jeton et
   * l'utilisateur. Ne navigue pas.
   *
   * ⚠ **Tout chemin qui obtient un jeton passe par ici** — connexion, étape 2FA, inscription,
   * callback OAuth. Le jeton vit à deux endroits : le cookie, et l'état de ce contexte, initialisé
   * UNE fois par le layout racine, que la navigation douce ne remonte pas. Un écran qui poserait le
   * cookie lui-même laisserait le navigateur transmettre le jeton de la session précédente, ou
   * aucun — mesuré au navigateur le 2026-09-10, c'était le cas des trois écrans d'entrée. Gardé
   * par `__tests__/AuthContext.chemin-unique.test.ts`.
   */
  openSession: (token: string, user: User, expiresAt?: string) => Promise<void>;
  /**
   * Revoke the backend token, clear the auth cookies, and drop everything the session left on the
   * client — token, user, React Query cache, local favorites store (TCK-509). Does not navigate —
   * callers decide where to go next (the Navbar redirects to `/`). **La seule sortie** : le menu de `/app` et la `Navbar` passent par ici.
   */
  logout: () => Promise<void>;
};

/** Pourquoi la session s'est fermée : le jeton ne vaut plus, ou dix codes de second facteur ont été refusés. */
export type MotifDeFermeture = 'expiree' | 'codes-refuses';

export interface FermetureDeSession {
  readonly motif: MotifDeFermeture;
  /** TCK-3722 (P316.02) — le compte dont la page est recouverte : elle n'est rendue qu'à lui. */
  readonly compte: User | null;
}

export type IssueDeRelecture = 'ouverte' | 'fermee' | 'injoignable' | 'perimee';

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
  initialUser,
  initialToken,
  initialActiveProfileId,
  impersonation = false,
}: {
  children: React.ReactNode;
  initialUser?: User | null;
  initialToken?: string | null;
  initialActiveProfileId?: string | null;
  /**
   * TCK-2816 — le layout racine dit, par un booléen lu au serveur (cookie `httpOnly`), qu'une
   * impersonation est en cours. Jamais le jeton : sous impersonation, `initialToken` vaut `null`
   * (TCK-600, ADR-0055 §6). Il ne sert qu'à la règle de vidage ci-dessous.
   */
  impersonation?: boolean;
}) {
  const [user, setUser] = useState<User | null>(initialUser ?? null);
  const [token, setToken] = useState<string | null>(initialToken ?? null);
  const [fermeture, setFermeture] = useState<FermetureDeSession | null>(null);
  // TCK-2158 (P202.01) — le layout racine relit `/api/auth/me` à chaque rendu serveur
  // (`router.refresh()`, action serveur) : ce qu'il rend de NEUF fait foi, comme pour le profil
  // actif ci-dessous. Un utilisateur non nul se pose ; un jeton neuf se pose ; le compte ne se vide
  // que si le jeton disparaît aussi. Un `null` sous un jeton présent (échec ou délai de `/me`, cf.
  // `DELAI_ME_RACINE_MS`) garde le compte, comme TCK-1992. Tant que les propriétés ne changent
  // pas, ce que le client a posé (`setUser`, `openSession`, `logout`) reste.
  //
  // TCK-2816 — sous impersonation, le jeton est TOUJOURS nul : le signal du layout y tient lieu de
  // jeton présent, et un `null` (délai de `/me`) garde la cible. Un signal qui CHANGE (entrée ou
  // sortie d'impersonation) avec un `null` vide le compte : ni l'opérateur ne passe sous la cible,
  // ni la cible sous le jeton revenu de l'opérateur. Hors impersonation, le signal reste faux et
  // la règle de TCK-2158 s'applique telle quelle.
  const [compteDuLayout, setCompteDuLayout] = useState({
    user: initialUser ?? null,
    token: initialToken ?? null,
    impersonation,
  });
  if (
    (initialUser ?? null) !== compteDuLayout.user ||
    (initialToken ?? null) !== compteDuLayout.token ||
    impersonation !== compteDuLayout.impersonation
  ) {
    const nouvelUtilisateur = initialUser ?? null;
    const nouveauJeton = initialToken ?? null;
    const signalChange = impersonation !== compteDuLayout.impersonation;
    setCompteDuLayout({ user: nouvelUtilisateur, token: nouveauJeton, impersonation });
    if (nouveauJeton !== compteDuLayout.token) setToken(nouveauJeton);
    if (nouvelUtilisateur !== null) {
      setUser(nouvelUtilisateur);
      if (nouvelUtilisateur.id === fermeture?.compte?.id) setFermeture(null);
    } else if (signalChange || (nouveauJeton === null && !impersonation)) {
      setUser(null);
    }
  }
  // TCK-2050 (P174.01) — écrit dans le module que lit `apiRequest` dès le premier rendu, avant que
  // les requêtes des enfants partent (elles partent à l'abonnement, après le rendu).
  const [activeProfileId, setActiveProfileIdState] = useState<string | null>(() => {
    poserProfilActifNavigateur(initialActiveProfileId);
    return initialActiveProfileId ?? null;
  });
  // Le layout racine se rend de nouveau sur `router.refresh()` et après une action serveur qui
  // pose le cookie (les parcours d'accueil) : la valeur qu'il lit fait alors foi.
  const [profilDuLayout, setProfilDuLayout] = useState<string | null>(initialActiveProfileId ?? null);
  // TCK-2229 (P197.06) — rang des changements d'espace venus de la mise en page : l'effet plus bas
  // oublie le cache à chaque rang neuf, jamais pendant le rendu.
  const [changementsDuLayout, setChangementsDuLayout] = useState(0);
  if ((initialActiveProfileId ?? null) !== profilDuLayout) {
    const profilNeuf = initialActiveProfileId ?? null;
    setProfilDuLayout(profilNeuf);
    // Seulement un profil que le client ne tient pas déjà : après un changement par le menu,
    // `useSwitchActiveProfile` a posé le profil et oublié le cache avant son `router.refresh()`,
    // dont le rendu apporte ce même profil.
    if (profilNeuf !== activeProfileId) setChangementsDuLayout((n) => n + 1);
    setActiveProfileIdState(profilNeuf);
  }
  useLayoutEffect(() => {
    poserProfilActifNavigateur(activeProfileId);
  }, [activeProfileId]);
  const setActiveProfileId = useCallback((id: string | null) => {
    poserProfilActifNavigateur(id);
    setActiveProfileIdState(id);
  }, []);
  // TCK-1992 (P172.06) — plus de lecture initiale de `/api/auth/me` par le navigateur : le seul
  // monteur, la mise en page racine, passe toujours `initialUser` (`null` ou un utilisateur), et
  // cette lecture morte portait la même déconnexion sur 401 que `refreshUser`.
  const [isLoading, setIsLoading] = useState(false);
  // TCK-1992 (P172.03) — rang de la dernière demande de `refreshUser` : seule sa réponse
  // s'applique. `logout` l'avance aussi, pour qu'une relecture en vol ne remette pas un compte.
  const rangDemandeRef = useRef(0);
  const compteRef = useRef(user);
  useLayoutEffect(() => {
    compteRef.current = user;
  }, [user]);
  const wasAuthedRef = useRef(false);
  const queryClient = useQueryClient();
  useEffect(() => {
    if (changementsDuLayout === 0) return;
    void oublierLeCacheDEspace(queryClient);
  }, [changementsDuLayout, queryClient]);

  // Sync local (anonymous) favorites into the DB after login. Returns nothing
  // — the seed effect picks up the canonical IDs immediately after.
  const syncLocalFavorites = useCallback(async (authToken: string) => {
    const ids = getLocalFavoriteIds();
    if (ids.length === 0) return;
    await Promise.all(
      ids.map((property_id) =>
        apiRequest('/api/favorites', {
          method: 'POST',
          body: { property_id },
          token: authToken,
        }).catch(() => {
          // Already favorited or transient error — ignore.
        }),
      ),
    );
  }, []);

  // Single source of truth for the favorites store: when the user changes,
  // (a) on auth → fetch /api/favorites (at the store's first subscriber) and replace the store, (b) on logout
  // → clear the store. The store stays the canonical reactive cache that
  // the navbar popover, every <FavoriteButton>, and the detail page heart
  // all subscribe to.
  // TCK-1764 (P172.04) — l'effet dépend du compte et de son agence, pas de l'objet `user`, que
  // chaque `refreshUser()` remplace : la liste ne dépend que d'eux (`FavoriteController::index`,
  // `staffAgencyId()`), et relire tous les favoris pour le même compte ne rendait rien de neuf.
  const userId = user?.id ?? null;
  const userAgencyId = user?.agency_id ?? null;
  useEffect(() => {
    if (userId === null || !token) {
      if (wasAuthedRef.current) {
        clearLocalFavorites();
        wasAuthedRef.current = false;
      }
      return;
    }
    wasAuthedRef.current = true;

    // TCK-1826 (P136.05) — lus au premier abonné du magasin (cœur, compteur), pas au montage.
    let cancelled = false;
    const retirer = chargerAuPremierAbonne(() => {
      void (async () => {
        try {
          const ids = await fetchAllFavoritePropertyIds(token);
          if (cancelled) return;
          replaceLocalFavorites(ids);
          void queryClient.invalidateQueries({ queryKey: favoritesQueryKeys.all });
        } catch {
          // Best-effort — leave the store as-is on failure.
        }
      })();
    });
    return () => {
      cancelled = true;
      retirer();
    };
  }, [userId, userAgencyId, token, queryClient]);

  const handleSetUser = useCallback((u: User | null) => setUser(u), []);

  const fermerLaSession = useCallback((motif: MotifDeFermeture) => {
    // Toute relecture encore en vol est périmée : elle remettrait un compte sous un jeton mort.
    rangDemandeRef.current += 1;
    setIsLoading(false);
    setFermeture((avant) => ({ motif, compte: compteRef.current ?? avant?.compte ?? null }));
    setUser(null);
    // TCK-2846 — une session morte efface aussi les récents de la coque, comme « Se déconnecter ».
    oublierLesPagesRecentes();
    fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  }, []);

  const refreshUser = useCallback(async (): Promise<IssueDeRelecture> => {
    const rang = ++rangDemandeRef.current;
    const derniere = () => rang === rangDemandeRef.current;
    setIsLoading(true);
    try {
      const r = await fetch('/api/auth/me');
      if (!derniere()) return 'perimee';
      if (r.ok) {
        const u = await r.json();
        if (!derniere()) return 'perimee';
        setUser(u);
        return 'ouverte';
      }
      if (r.status === 401) {
        // TCK-1992 (P172.01) — seul un 401 dit la session morte. Toute autre erreur (API en
        // panne, lente, limitée, refus de second facteur) garde l'utilisateur en place.
        fermerLaSession('expiree');
        return 'fermee';
      }
      return 'injoignable';
    } catch {
      // Relais injoignable : rien ne dit que la session est close, l'utilisateur reste.
      return 'injoignable';
    } finally {
      if (derniere()) setIsLoading(false);
    }
  }, [fermerLaSession]);

  // TCK-3212 (P262.08) — le SEUL point qui réagit au 401 d'une lecture : il relit le compte, et c'est cette relecture
  // qui dit si la session est morte (un 401 propre à une route ne ferme rien). Les lectures refusées ensemble n'en
  // font partir qu'une. Sous impersonation, c'est la session prêtée qui expire, et `refreshUser` fermerait celle de
  // l'opérateur : la page suivante l'en fait sortir (`/api/auth/session-expired`).
  const connecte = userId !== null && !impersonation;
  useEffect(() => {
    if (!connecte) return;
    let enCours = false;
    return queryClient.getQueryCache().subscribe((evenement) => {
      if (evenement.type !== 'updated' || evenement.action.type !== 'error') return;
      if (enCours || natureDeLErreur(evenement.action.error) !== 'session') return;
      enCours = true;
      void refreshUser().finally(() => {
        enCours = false;
      });
    });
  }, [connecte, queryClient, refreshUser]);

  // TCK-589 — `expires_at` voyage avec le jeton : le cookie ne lui survit jamais.
  const persistToken = useCallback(async (next: string, expiresAt?: string) => {
    await fetch('/api/auth/set-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: next, expires_at: expiresAt }),
    });
  }, []);

  const openSession = useCallback(
    async (next: string, nextUser: User, expiresAt?: string) => {
      await persistToken(next, expiresAt);
      // Push anon favourites BEFORE seeding so the seed effect sees them.
      await syncLocalFavorites(next);
      // Rien de ce qui a été lu sous l'identité précédente — ou sans identité — ne sert la
      // nouvelle : les clés de requête ne portent pas l'identité, et une réponse encore fraîche
      // (5 min de `staleTime`) serait rendue telle quelle. Vidé AVANT de poser le jeton : les
      // composants montés reconstruisent leurs requêtes au rendu qui suit, sous le nouveau jeton.
      oublierLesLecturesRecues();
      queryClient.clear();
      // `set-token` vient d'effacer le cookie de profil actif : la nouvelle session n'en a aucun.
      setActiveProfileId(null);
      setToken(next);
      setUser(nextUser);
      setFermeture(null);
    },
    [persistToken, syncLocalFavorites, queryClient, setActiveProfileId],
  );

  const login = useCallback(
    async (payload: LoginPayload) => {
      const res = await apiLogin(payload);
      if (isTwoFactorChallenge(res)) {
        // Do not persist anything — the caller renders the 2FA step and
        // will re-invoke login() with `two_factor_code` or `recovery_code`.
        return res;
      }
      await openSession(res.token, res.user, res.expires_at);
      return res;
    },
    [openSession],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const { token: next, user: u, expires_at: expiresAt } = await apiRegister(payload);
      await openSession(next, u, expiresAt);
      return u;
    },
    [openSession],
  );

  const logout = useCallback(async () => {
    // TCK-1992 (P172.03) — toute relecture encore en vol est périmée.
    rangDemandeRef.current += 1;
    // TCK-1481 (P113.05) — l'attente du relais est bornée : sur une API figée, « Se déconnecter »
    // ne produisait rien de visible et la session restait ouverte dans l'onglet. Passé
    // `DELAI_DECONNEXION_MS`, l'état local se vide quand même (décision du porteur, 2026-10-22).
    const echeance = new AbortController();
    const minuteur = setTimeout(() => echeance.abort(), DELAI_DECONNEXION_MS);
    try {
      await fetch('/api/auth/logout', { method: 'POST', signal: echeance.signal });
    } catch {
      // Even if the network call fails, drop the in-memory session.
    } finally {
      clearTimeout(minuteur);
    }
    // La règle d'`openSession`, dans l'autre sens : le compte suivant n'hérite d'aucune réponse
    // mise en cache sous celui-ci. Les favoris locaux, eux, sont vidés par l'effet d'amorçage
    // ci-dessus dès que `user` repasse à `null` — c'est apprendre la déconnexion qui manquait.
    oublierLesLecturesRecues();
    queryClient.clear();
    // TCK-2846 — les récents de la coque (noms des fiches ouvertes) ne survivent pas à la session.
    oublierLesPagesRecentes();
    setActiveProfileId(null);
    setToken(null);
    setUser(null);
    setFermeture(null);
    setIsLoading(false);
  }, [queryClient, setActiveProfileId]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        activeProfileId,
        setActiveProfileId,
        isLoading,
        setUser: handleSetUser,
        refreshUser,
        // Un AUTRE compte posé par la mise en page ne rouvre pas la page du premier.
        sessionFermee: fermeture !== null && (user === null || user.id !== fermeture.compte?.id) ? fermeture : null,
        fermerLaSession,
        login,
        register,
        openSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

const noop = () => {};
const noopAsync = async () => {};
const noopThrow = async () => {
  throw new Error('AuthProvider is missing. Wrap the app tree in <AuthProvider>.');
};

/**
 * TCK-3722 (P316.02) — sous une session fermée, la page recouverte garde le compte qu'elle avait : bien des écrans se
 * démontent dès que `user` est nul, et leur saisie avec eux. Le reste du site (menu public, messagerie) lit le vrai.
 */
export function CompteDeLaPageRecouverte({ children }: { readonly children: React.ReactNode }) {
  const auth = useAuth();
  // Le fournisseur reste monté, session ouverte ou non : en changer démonterait la page.
  return (
    <AuthContext.Provider value={auth.sessionFermee ? { ...auth, user: auth.sessionFermee.compte } : auth}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  return (
    ctx ?? {
      user: null,
      token: null,
      activeProfileId: null,
      setActiveProfileId: noop,
      isLoading: false,
      setUser: noop,
      refreshUser: async () => 'injoignable' as const,
      sessionFermee: null,
      fermerLaSession: noop,
      login: noopThrow as AuthContextValue['login'],
      register: noopThrow as AuthContextValue['register'],
      openSession: noopThrow as AuthContextValue['openSession'],
      logout: noopAsync,
    }
  );
}
