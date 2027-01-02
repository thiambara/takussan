'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { appelBff } from '@/lib/bff';
import type { WizardDraft, WizardDraftResponse } from '@/types/wizard-draft';

/**
 * TCK-250 — Frontend hook for resumable wizard drafts.
 *
 * - On mount, fetches the user's current draft for `key` (404 → null).
 * - Exposes `save(step, data)` that PUTs to `/api/me/wizard-drafts/{key}`,
 *   debounced to coalesce rapid keystrokes (default 800ms — see ticket).
 * - Exposes `clear()` that DELETEs the draft (called on completion or
 *   explicit user abandon).
 *
 * The hook does NOT prescribe the shape of `data` — each consumer wizard
 * brings its own schema and validates it.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * TCK-465 — le sort de l'écriture est RENDU à l'appelant
 * ────────────────────────────────────────────────────────────────────────────
 *
 * `flush()` rendait `Promise<void>` et rangeait l'échec dans l'état `error` :
 * un appelant qui `await flush()` puis navigue ne pouvait pas distinguer
 * « c'est écrit » de « c'est perdu ». Le hook garde son état `error` — utile
 * pour un bandeau permanent — mais `flush()` rend désormais le RÉSULTAT de
 * l'écriture qu'il vient de provoquer.
 *
 * ⚠ Trois issues et non deux, et la troisième est celle qui fait mentir un
 * booléen : `flush()` peut n'avoir RIEN à envoyer (aucune frappe en attente).
 * Rendre `ok: true` dans ce cas serait affirmer un enregistrement sans preuve
 * — précisément l'inverse du défaut qu'on corrige. D'où {@link ecrit}, et d'où
 * {@link dernierEchecRef} : si la dernière sauvegarde débouncée a échoué et
 * qu'aucune réussite ne l'a remplacée depuis, un `flush()` sans rien à écrire
 * rend cet échec-là plutôt qu'un vert qu'il n'a pas mesuré.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * TCK-2331 (P08.05) — l'enregistrement automatique reprend au retour du réseau
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Une sauvegarde débouncée qui échouait pendant une coupure restait perdue tant
 * que la personne ne retapait rien. Le hook garde la dernière écriture échouée
 * ({@link aRejouerRef}) et la rejoue sur l'évènement `online` — sauf si une
 * écriture plus récente est en attente ou en vol, qui la remplace. Rien n'est
 * copié hors ligne : les valeurs vivent en mémoire, les photos aussi.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * TCK-3381 (P285.01) — un brouillon qui ne se lit pas n'est pas un brouillon vide
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Le `PUT` remplace le brouillon ENTIER. Une lecture en 500 passait pour « aucun brouillon » : l'écran s'ouvrait
 * vierge, et la première frappe effaçait tout. `save()` n'envoie donc rien tant que la lecture n'a rendu ni
 * brouillon ni 404, et l'appelant dit {@link UseWizardDraftResult.lectureEnEchec} (`EchecDuBrouillon`).
 */
export type UseWizardDraftOptions = {
  /** Debounce window for autosave in ms. Default 800ms (per TCK-250 spec). */
  debounceMs?: number;
  /** Skip the initial GET (e.g. when the consumer already has the draft). */
  skipInitialFetch?: boolean;
};

/**
 * Le sort d'une écriture de brouillon, tel que l'appelant peut le lire.
 *
 * - `{ ok: true, ecrit: true }`  — un PUT est parti et le serveur l'a accepté.
 * - `{ ok: true, ecrit: false }` — il n'y avait rien à écrire, et rien d'échoué
 *   auparavant. Le brouillon connu du serveur est à jour ; personne n'a rien
 *   promis de plus.
 * - `{ ok: false, error }`       — l'écriture a échoué, ou la dernière écriture
 *   débouncée avait échoué sans qu'une réussite la remplace.
 */
export type ResultatEcritureBrouillon =
  | { ok: true; ecrit: boolean }
  | { ok: false; ecrit: boolean; error: Error };

export type UseWizardDraftResult<TData> = {
  /** True while the initial fetch is in flight. */
  isLoading: boolean;
  /** True while a save request is being sent. */
  isSaving: boolean;
  /** The most recent error from save/load, or null. */
  error: Error | null;
  /**
   * TCK-3381 — la lecture du brouillon a échoué (autrement qu'en 404) : `draft` vaut `null` sans rien prouver. À lire
   * avant de se dire hydraté.
   */
  lectureEnEchec: Error | null;
  /** Relit le brouillon après un échec : `isLoading` repasse à vrai. */
  relire: () => void;
  /** The draft as last known by the server, or null if none yet. */
  draft: WizardDraft<TData> | null;
  /**
   * Schedule a save. Calls within `debounceMs` of each other coalesce into
   * a single PUT carrying the latest payload. Resolves when the actual
   * network request finishes (or immediately for the coalesced calls that
   * were superseded — they no-op and resolve undefined).
   *
   * Sans effet tant que le brouillon n'a pas été lu (TCK-3381).
   */
  save: (step: number, data: TData) => void;
  /**
   * Force an immediate flush of any pending debounced save. Useful before
   * navigating away or unmounting. Resolves once the in-flight PUT settles,
   * **avec le sort de cette écriture** (TCK-465) — un appelant qui s'apprête à
   * quitter la page doit pouvoir ne PAS la quitter.
   */
  flush: () => Promise<ResultatEcritureBrouillon>;
  /**
   * Delete the draft on the server and reset local state. Ne lève pas : rend `false` si le DELETE a
   * échoué (le brouillon vit toujours côté serveur, et le bandeau le reproposera), `true` sinon —
   * P237.04 (TCK-2371). L'échec reste aussi dans `error`.
   */
  clear: () => Promise<boolean>;
};

export function useWizardDraft<TData = Record<string, unknown>>(
  key: string,
  options: UseWizardDraftOptions = {},
): UseWizardDraftResult<TData> {
  const { debounceMs = 800, skipInitialFetch = false } = options;

  const [isLoading, setIsLoading] = useState(!skipInitialFetch);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [draft, setDraft] = useState<WizardDraft<TData> | null>(null);
  const [lectureEnEchec, setLectureEnEchec] = useState<Error | null>(null);
  const [tentative, setTentative] = useState(0);

  // Holds the most recent payload requested while a debounce timer is alive.
  const pendingRef = useRef<{ step: number; data: TData } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Promise resolver for the current debounce window — `flush()` awaits it.
  const flushResolversRef = useRef<Array<() => void>>([]);
  /**
   * La dernière écriture ayant ÉCHOUÉ et qu'aucune réussite n'a remplacée
   * depuis (TCK-465). C'est ce qui permet à `flush()` sans rien en attente de
   * rendre un échec au lieu d'un vert qu'il n'a pas mesuré.
   */
  const dernierEchecRef = useRef<Error | null>(null);
  /** TCK-2331 — la charge de la dernière écriture échouée, à rejouer au retour du réseau. */
  const aRejouerRef = useRef<{ step: number; data: TData } | null>(null);
  /** Les écritures en vol : une plus récente que l'échec le remplacera, on ne rejoue pas par-dessus. */
  const enVolRef = useRef(0);
  /** Leur fin : `clear()` l'attend, un PUT arrivé après le DELETE recréerait le brouillon (TCK-3976). */
  const ecrituresRef = useRef(new Set<Promise<unknown>>());
  /** TCK-3381 — le brouillon a été lu (404 compris) : sans cela, rien ne s'écrit. */
  const luRef = useRef(skipInitialFetch);
  const echecDeLectureRef = useRef<Error | null>(null);

  // TCK-316 — la remise à zéro « nouvelle clé, on recharge » se fait pendant le
  // RENDU, pas au début de l'effet. `setIsLoading(true)` y était de toute façon
  // redondant au montage (`useState(!skipInitialFetch)` l'a déjà posé) ; il ne
  // servait qu'au changement de `key`, et le payer par un rendu en cascade à
  // CHAQUE exécution de l'effet était le prix fort pour ce seul cas. L'écriture
  // converge : `fetchedKey` rattrape `key` et n'y revient pas.
  const [fetchedKey, setFetchedKey] = useState<string | null>(null);
  if (!skipInitialFetch && fetchedKey !== key) {
    setFetchedKey(key);
    setIsLoading(true);
    setError(null);
    setLectureEnEchec(null);
  }

  // Initial fetch — runs once per `key`, and again on `relire()`.
  useEffect(() => {
    luRef.current = skipInitialFetch;
    echecDeLectureRef.current = null;
    if (skipInitialFetch) return;
    let cancelled = false;

    void (async () => {
      try {
        const body = await appelBff<WizardDraftResponse<TData>>(`/api/me/wizard-drafts/${encodeURIComponent(key)}`);
        if (cancelled) return;
        luRef.current = true;
        setDraft(body.data);
      } catch (err) {
        if (cancelled) return;
        // Aucun brouillon (404) : un état, pas une erreur.
        if (err instanceof ApiError && err.status === 404) {
          luRef.current = true;
          setDraft(null);
          return;
        }
        const echec = err instanceof Error ? err : new Error(String(err));
        echecDeLectureRef.current = echec;
        setLectureEnEchec(echec);
        setError(echec);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [key, skipInitialFetch, tentative]);

  const relire = useCallback(() => {
    setIsLoading(true);
    setError(null);
    setLectureEnEchec(null);
    setTentative((n) => n + 1);
  }, []);

  const envoyer = useCallback(
    async (payload: { step: number; data: TData }): Promise<ResultatEcritureBrouillon> => {
      setIsSaving(true);
      setError(null);
      enVolRef.current += 1;
      try {
        const body = await appelBff<WizardDraftResponse<TData>>(`/api/me/wizard-drafts/${encodeURIComponent(key)}`, {
          method: 'PUT',
          body: payload,
        });
        setDraft(body.data);
        dernierEchecRef.current = null;
        aRejouerRef.current = null;
        return { ok: true, ecrit: true };
      } catch (err) {
        const erreur = err instanceof Error ? err : new Error(String(err));
        setError(erreur);
        // ⚠ Un ref et non le seul état : `flush()` est appelé dans le même tour
        // que l'échec d'une sauvegarde débouncée, avant que React n'ait re-rendu.
        // Lire `error` là serait lire la valeur d'avant.
        dernierEchecRef.current = erreur;
        aRejouerRef.current = payload;
        return { ok: false, ecrit: true, error: erreur };
      } finally {
        enVolRef.current -= 1;
        setIsSaving(false);
      }
    },
    [key],
  );

  const performSave = useCallback(
    (payload: { step: number; data: TData }): Promise<ResultatEcritureBrouillon> => {
      // TCK-4102 — une écriture à la fois : le `PUT` remplace le brouillon entier, et sur un réseau lent deux envois
      // simultanés pouvaient arriver dans le désordre. Le plus ancien restait alors, sans erreur affichée.
      const precedentes = [...ecrituresRef.current];
      const ecriture = precedentes.length === 0 ? envoyer(payload) : Promise.all(precedentes).then(() => envoyer(payload));
      ecrituresRef.current.add(ecriture);
      return ecriture.finally(() => ecrituresRef.current.delete(ecriture));
    },
    [envoyer],
  );

  const flush = useCallback(async (): Promise<ResultatEcritureBrouillon> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const payload = pendingRef.current;
    pendingRef.current = null;
    const resolvers = flushResolversRef.current;
    flushResolversRef.current = [];
    // TCK-4102 — une écriture déjà partie n'a pas encore de sort : répondre avant elle dirait « tout va bien » sans le savoir.
    if (!payload) await Promise.all(ecrituresRef.current);
    // Brouillon illisible : la saisie n'est écrite nulle part, ce n'est pas « rien à écrire » (TCK-3381).
    const echecAnterieur = dernierEchecRef.current ?? echecDeLectureRef.current;
    const resultat: ResultatEcritureBrouillon = payload
      ? await performSave(payload)
      : echecAnterieur
        ? { ok: false, ecrit: false, error: echecAnterieur }
        : { ok: true, ecrit: false };
    resolvers.forEach((r) => r());
    return resultat;
  }, [performSave]);

  const save = useCallback(
    (step: number, data: TData): void => {
      if (!luRef.current) return;
      pendingRef.current = { step, data };
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        const payload = pendingRef.current;
        pendingRef.current = null;
        const resolvers = flushResolversRef.current;
        flushResolversRef.current = [];
        if (payload) {
          void performSave(payload).then(() => resolvers.forEach((r) => r()));
        } else {
          resolvers.forEach((r) => r());
        }
      }, debounceMs);
    },
    [debounceMs, performSave],
  );

  const clear = useCallback(async (): Promise<boolean> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingRef.current = null;
    // Une par une, jamais levées : `envoyer` rend son sort.
    await Promise.all(ecrituresRef.current);
    // Le brouillon est en train de disparaître : un échec d'écriture antérieur
    // n'a plus rien à signaler. Le laisser ferait rendre `ok: false` au
    // `flush()` d'un parcours suivant, sur une donnée qui n'existe plus.
    dernierEchecRef.current = null;
    aRejouerRef.current = null;
    setIsSaving(true);
    setError(null);
    try {
      await appelBff(`/api/me/wizard-drafts/${encodeURIComponent(key)}`, { method: 'DELETE' });
      setDraft(null);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err : new Error(String(err)));
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [key]);

  // TCK-2331 — au retour du réseau, la dernière écriture échouée repart, si rien de plus récent
  // n'est en attente ni en vol.
  useEffect(() => {
    const reprendre = () => {
      const payload = aRejouerRef.current;
      if (!payload || pendingRef.current || enVolRef.current > 0) return;
      void performSave(payload);
    };
    window.addEventListener('online', reprendre);
    return () => window.removeEventListener('online', reprendre);
  }, [performSave]);

  // Cleanup on unmount: cancel any pending debounce. We intentionally do NOT
  // auto-flush here — flushing should be an explicit consumer choice
  // (typically via `flush()` in a `beforeunload` handler).
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return { isLoading, isSaving, error, lectureEnEchec, relire, draft, save, flush, clear };
}
