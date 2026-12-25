'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { useWizardDraft } from '@/hooks/useWizardDraft';
import { serialiserEtatBrouillon, useAutosaveBrouillon } from '@/hooks/useAutosaveBrouillon';
import { fieldDensityScope } from '@/components/ui/field-density';
import { EchecDuBrouillon } from './EchecDuBrouillon';

/**
 * TCK-250 — Generic resumable wizard.
 *
 * Renders a multi-step form shell with:
 * - un RAIL D'ÉTAPES vertical à partir de `lg`, remplacé sous cette largeur par
 *   un compteur et une barre — jamais les deux à la fois : la coque affichait
 *   une barre de progression ET des pastilles numérotées, qui disaient la même
 *   chose deux fois, au-dessus d'un titre d'étape qui la disait une troisième,
 * - per-step body provided by the consumer (via `steps[i].render`),
 * - bottom Précédent / Suivant / Terminer navigation,
 * - silent autosave (debounced 800ms by default — see `useWizardDraft`),
 * - "progress saved" toast when navigating away mid-flow.
 *
 * ⚠ La liste d'étapes était HORIZONTALE et `flex-wrap` : son pli dépendait de la
 * longueur des traductions, donc il ne tombait pas au même endroit en `fr`, `en`
 * et `wo`. En colonne, il n'y a plus de pli à placer. Les animations d'entrée
 * réemploient `.wizard-step-in-*` (TCK-464) — dont la garde
 * `prefers-reduced-motion` de `globals.css` nomme déjà les classes.
 *
 * The consumer owns the data shape (`TData`) and per-step validation
 * (`steps[i].canAdvance`). The component is intentionally form-library
 * agnostic — wire it to `react-hook-form`, `zod`, plain state, anything.
 *
 * Drafts MUST NOT contain sensitive data (passwords, tokens) — that
 * contract is enforced at the consumer level.
 */
export type WizardStep<TData> = {
  /** Stable id, used for ARIA + step badges. */
  id: string;
  /** i18n title shown in the step badge and tooltip. */
  title: string;
  /** Optional subtitle shown under the page title. */
  subtitle?: string;
  /** Renders the step body. Receives the current draft data + a setter. */
  render: (api: { data: TData; setData: (next: TData) => void }) => React.ReactNode;
  /** Optional gate — return false to disable the "Suivant" button. */
  canAdvance?: (data: TData) => boolean;
};

export type WizardReprenableProps<TData> = {
  /** Logical wizard key (e.g. `host-individual-wizard`). Must be stable per user/wizard. */
  storageKey: string;
  /** Initial data when no draft is on the server yet (skeleton, not user input). */
  initialData: TData;
  /** Ordered list of steps. Must contain at least one entry. */
  steps: WizardStep<TData>[];
  /** Called after the last step completes. Receives the final data. */
  onComplete: (data: TData) => void | Promise<void>;
  /** Optional debounce window for autosave. Defaults to 800ms. */
  debounceMs?: number;
  /** Optional class name applied to the root container. */
  className?: string;
  /**
   * TCK-566 — remet un brouillon RELU dans la forme que l'assistant écrit
   * aujourd'hui, avant qu'il ne soit affiché ou comparé à l'état vierge.
   *
   * Un brouillon enregistré sous un ancien comportement n'a pas la forme
   * actuelle : l'assistant hôte amorçait le téléphone avec l'indicatif comme
   * VALEUR (`+221`), et les champs libres d'avant acceptaient `771234567` ou
   * `780143710+221`. Seul `initialData` passait par la normalisation ; le
   * brouillon, lui, était réinjecté brut — un fantôme `+221` ne se reconnaissait
   * donc jamais comme vierge (il restait sur le tableau de bord jusqu'à sa purge
   * à 90 jours), et un numéro national laissait « Envoyer le code » inactif sans
   * explication. Doit être pure et idempotente.
   */
  relireBrouillon?: (data: TData) => TData;
  /**
   * TCK-2613 — l'étape où l'assistant s'ouvre, jugée sur les données relues (brouillon fusionné, ou état
   * initial) et sur l'étape que le brouillon disait (`0` sans brouillon). Le numéro déjà vérifié saute l'étape
   * du code ; un brouillon d'un assistant d'avant, plus long, est ramené dans les bornes. Pure.
   *
   * ⚠ L'état vierge (TCK-566) est figé à CETTE étape : un assistant ouvert à l'étape 2 sans rien saisir
   * n'écrit aucun brouillon.
   */
  etapeImposee?: (data: TData, etapeLue: number) => number;
  /**
   * TCK-2613 — la page rend l'étape et ses gestes (la coque d'entrée porte l'avancement et le pied) : ni rail,
   * ni titre d'étape, ni Précédent / Suivant ici. Le brouillon et ses gardes restent ceux de l'assistant.
   */
  presentation?: (api: PresentationDEtape<TData>) => ReactNode;
};

/** TCK-2613 — ce que l'assistant donne à la page qui rend l'étape elle-même. */
export type PresentationDEtape<TData> = {
  /** L'index de l'étape affichée, à partir de 0. */
  readonly etape: number;
  readonly total: number;
  /** Faux tant que le brouillon serveur n'est pas relu : `corps` est alors `null`. */
  readonly pret: boolean;
  /** Le rendu de l'étape courante (`steps[etape].render`). */
  readonly corps: ReactNode;
  readonly data: TData;
  readonly setData: (next: TData) => void;
  readonly peutAvancer: boolean;
  readonly derniere: boolean;
  /** Un brouillon existe côté serveur : l'écran peut dire que les réponses sont enregistrées (P305.03). */
  readonly brouillonEnregistre: boolean;
  /** Une finalisation est en cours. */
  readonly enCours: boolean;
  /** Le geste de l'étape : passer à la suivante, ou finaliser sur la dernière (écriture lue, `onComplete`, effacement). */
  readonly suivant: () => Promise<void>;
  readonly precedent: () => void;
  /**
   * Aller à une étape sans relire `canAdvance` : la garde rendue AVANT un `setData` (le numéro qu'on vient de
   * vérifier) ne voit pas encore la donnée neuve.
   */
  readonly allerA: (etape: number) => void;
};

// Deep-merge a persisted draft over the initial skeleton. Recurses into plain
// objects so nested defaults survive partial drafts; treats null leaves as
// "missing" and falls back to the initial value (React controlled inputs
// reject value={null}).
//
// TCK-574 — `''` n'est PAS absent : c'est un champ pré-rempli que la personne a
// vidé, et l'API le rend tel quel depuis TCK-574. Seuls les `null` des
// brouillons écrits avant (quand `ConvertEmptyStringsToNull` réécrivait `''`)
// retombent sur la valeur initiale.
function mergeDraft<T>(base: T, patch: Partial<T> | null | undefined): T {
  if (patch === null || patch === undefined) return base;
  if (
    typeof base !== 'object' ||
    base === null ||
    Array.isArray(base) ||
    typeof patch !== 'object' ||
    Array.isArray(patch)
  ) {
    return (patch as T) ?? base;
  }
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const key of Object.keys(patch as Record<string, unknown>)) {
    const next = (patch as Record<string, unknown>)[key];
    if (next === null) continue;
    out[key] = mergeDraft(
      (base as Record<string, unknown>)[key] as unknown,
      next as never,
    );
  }
  return out as T;
}

/**
 * TCK-2613 — la page rend l'étape dans SON composant : appelée pendant le rendu de l'assistant, la fonction recevait
 * des gestes qui lisent des références (`finalisationRef`), ce que le compilateur React refuse (`react-hooks/refs`).
 */
function RenduDeLaPage<TData>({ rendre, api }: { readonly rendre: (api: PresentationDEtape<TData>) => ReactNode; readonly api: PresentationDEtape<TData> }) {
  return <>{rendre(api)}</>;
}

export function WizardReprenable<TData extends Record<string, unknown>>({
  storageKey,
  initialData,
  steps,
  onComplete,
  debounceMs = 800,
  className,
  relireBrouillon,
  etapeImposee,
  presentation,
}: WizardReprenableProps<TData>) {
  const t = useTranslations('wizardDrafts.component');
  const toast = useToast();
  const { draft, isLoading, lectureEnEchec, relire, save, flush, clear } = useWizardDraft<TData>(storageKey, {
    debounceMs,
  });

  const [stepIndex, setStepIndex] = useState(0);
  // La DIRECTION du dernier déplacement — elle porte le sens de l'animation
  // d'entrée (`.wizard-step-in-forward` / `-back`, TCK-464) : on avance,
  // l'étape entre par la droite ; on revient, par la gauche.
  // `null` au montage : l'étape affichée à l'arrivée (ou à la reprise) ne s'anime pas — une
  // entrée jouée au chargement ne signale aucun changement d'état, et ses 26 px de translation
  // élargissaient le viewport mobile (mesuré à 360 px : 10 px de défilement horizontal).
  const [direction, setDirection] = useState<'forward' | 'back' | null>(null);
  const [data, setData] = useState<TData>(initialData);
  const [hydrated, setHydrated] = useState(false);
  const [completing, setCompleting] = useState(false);
  // TCK-566 — l'état VIERGE, figé à l'hydratation : c'est ce que l'assistant
  // affiche à l'ouverture, avant toute saisie. `initialData` peut changer
  // ensuite (l'assistant hôte le recalcule quand `refreshUser()` rafraîchit
  // l'utilisateur) ; la référence, elle, ne doit pas bouger.
  const [etatVierge, setEtatVierge] = useState<string | null>(null);
  const [brouillonServeurExiste, setBrouillonServeurExiste] = useState(false);

  /**
   * ── TCK-483 — ce que le garde du toast de succès doit lire ───────────────────
   *
   * « Le brouillon a été effacé volontairement », et non « une finalisation est
   * en cours ». Les deux ne coïncident pas : `completing` retombe à `false` dans
   * le `finally` de `handleNext`, donc AVANT le démontage qu'une navigation de
   * fin de parcours provoque. Un `completing` simplement rendu lisible laisserait
   * donc passer le toast fautif exactement là où on veut l'éteindre.
   *
   * Le ref est armé à l'entrée du chemin de finalisation et désarmé si ce chemin
   * s'interrompt avant `clear()` — auquel cas le brouillon vit toujours, et une
   * sauvegarde ultérieure a bien lieu d'être annoncée.
   */
  const finalisationRef = useRef(false);

  // Hydratation de l'état local dès que le GET initial est résolu.
  //
  // TCK-316 — pendant le RENDU, pas dans un effet : l'effet affichait l'étape 0
  // avec les données initiales, puis sautait à l'étape reprise au tick suivant.
  // L'écriture converge (`hydrated` passe à `true` définitivement).
  // TCK-3381 — jamais sur une lecture en échec : `draft` y vaut `null` sans rien prouver.
  if (!hydrated && !isLoading && !lectureEnEchec) {
    setHydrated(true);
    // TCK-2613 — bornée : une étape imposée hors de la liste n'existe pas.
    const borner = (etape: number) => Math.max(0, Math.min(etape, steps.length - 1));
    const etapeVierge = borner(etapeImposee ? etapeImposee(initialData, 0) : 0);
    setEtatVierge(serialiserEtatBrouillon(etapeVierge, initialData));
    setBrouillonServeurExiste(Boolean(draft?.data));
    if (draft?.data) {
      const fusionne = mergeDraft(initialData, draft.data as Partial<TData>);
      const relu = relireBrouillon ? relireBrouillon(fusionne) : fusionne;
      setStepIndex(borner(etapeImposee ? etapeImposee(relu, draft.step) : draft.step));
      setData(relu);
    } else {
      setStepIndex(etapeVierge);
      // TCK-566 — `data` a été figé par `useState(initialData)` au MONTAGE. Si
      // `initialData` a changé depuis (l'utilisateur ou l'indicatif géolocalisé
      // arrivés pendant le GET du brouillon — l'étape n'est pas encore
      // affichée, rien n'a pu être saisi), l'état affiché différait de l'état
      // vierge calculé ci-dessus, et un brouillon s'écrivait sans aucune
      // saisie. L'un et l'autre partent désormais du MÊME `initialData`.
      setData(initialData);
    }
  }

  // Autosave on every change once we've hydrated. The debounce inside
  // `useWizardDraft` collapses bursts into a single PUT.
  //
  // ⚠ TCK-566 — plus « à chaque changement » sans condition : l'effet écrivait
  // l'état VIERGE dès l'hydratation, et ouvrir un assistant sans rien y saisir
  // créait une démarche « à reprendre » sur le tableau de bord. Un brouillon
  // n'existe plus que si l'état diffère de celui de l'ouverture ; revenir à cet
  // état le supprime (cf. `useAutosaveBrouillon`).
  const { brouillonAttendu } = useAutosaveBrouillon({
    hydrated,
    step: stepIndex,
    data,
    etatVierge,
    brouillonServeurExiste,
    save,
    clear,
  });

  // Toast a discreet "progress saved" message on unmount / page hide so
  // the user knows nothing was lost. We flush any pending debounce first.
  //
  // ── TCK-475, SITE 1 (démontage / départ de page) ────────────────────────────
  // Le toast partait sans jamais regarder le sort de l'écriture : un PUT refusé
  // (réseau coupé, session expirée, 5xx du proxy) affichait le même
  // « Progression sauvegardée » qu'un PUT accepté. `flush()` rend ce sort depuis
  // TCK-465 ; il ne restait qu'à le LIRE. On le lit ici.
  useEffect(() => {
    if (!hydrated) return;

    const handlePageHide = () => {
      void flush();
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      void flush().then((resultat) => {
        if (typeof window === 'undefined') return;
        if (!resultat.ok) {
          // Le remède n'est PAS le même que sur le chemin de finalisation : ici
          // la personne est déjà partie, on lui dit quoi retrouver en revenant.
          toast.add({
            title: t('saveFailedToastTitle'),
            description: t('saveFailedToastBody'),
            type: 'error',
          });
          return;
        }
        // Toast only when leaving via React unmount with pending work —
        // skip if we already cleared the draft (completion path).
        //
        // ⚠ TCK-483 — un REF, pas l'état. Cette fermeture appartient à un effet
        // dont la liste de dépendances est `[hydrated]` : elle capture donc
        // `completing` tel qu'il valait à l'hydratation — `false`, pour toujours.
        // Le garde était écrit, juste, et ne gardait rien.
        //
        // ⚠⚠ Et le remède n'est PAS d'ajouter `completing` aux dépendances :
        // mesuré sur un parcours complet (hydratation → finalisation →
        // démontage), `[hydrated, completing]` fait passer l'effet de 1 à 3
        // exécutions et ses nettoyages de 1 à 3 — donc trois `flush()`, et un
        // « Progression sauvegardée » qui part dès le clic sur *Terminer*, avant
        // que la personne n'ait quitté quoi que ce soit (deux sur le parcours).
        // Le ref laisse le compte à 1, et garde en prime le cas que la dépendance
        // ne couvre pas : le démontage qui SUIT la finalisation.
        //
        // ⚠ TCK-566 — ni quand RIEN n'a été saisi : annoncer « Progression
        // sauvegardée — vous pourrez reprendre » à qui n'a rien écrit, c'est le
        // message même de la fausse démarche que ce ticket supprime.
        if (!finalisationRef.current && brouillonAttendu()) {
          toast.add({ title: t('savedToastTitle'), description: t('savedToastBody'), type: 'success' });
        }
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  const totalSteps = steps.length;
  const current = steps[stepIndex];
  const progress = useMemo(
    () => Math.round(((stepIndex + 1) / totalSteps) * 100),
    [stepIndex, totalSteps],
  );

  const canAdvance = current.canAdvance ? current.canAdvance(data) : true;
  const isLast = stepIndex === totalSteps - 1;

  const handlePrevious = useCallback(() => {
    setDirection('back');
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  const handleNext = useCallback(async () => {
    if (!canAdvance) return;
    if (!isLast) {
      setDirection('forward');
      setStepIndex((i) => Math.min(totalSteps - 1, i + 1));
      return;
    }
    setCompleting(true);
    // TCK-483 — armé AVANT le premier `await` : le démontage peut survenir
    // pendant `onComplete` (une navigation) aussi bien qu'après.
    finalisationRef.current = true;
    try {
      // ── TCK-475, SITE 2 (finalisation) ──────────────────────────────────────
      // `flush()` était appelé pour son seul effet de bord, son sort jeté. Ce
      // site n'annonçait donc PAS un succès faux — il n'annonçait rien du tout,
      // ce qui est le même défaut d'un cran plus loin : l'échec enchaînait sur
      // `onComplete` puis sur `clear()`, qui DÉTRUIT le brouillon côté serveur.
      // Une écriture refusée ici dit que le réseau vient de refuser un PUT, et
      // `onComplete` emprunte exactement le même chemin. On s'arrête avant, en
      // disant quoi faire : le bouton reste là, la saisie reste en mémoire, et
      // le brouillon serveur — périmé mais présent — n'est pas supprimé.
      const resultat = await flush();
      if (!resultat.ok) {
        // TCK-483 — la finalisation n'a pas eu lieu : `clear()` n'est pas passé,
        // le brouillon serveur vit toujours. Le garde se désarme, sans quoi le
        // toast de sauvegarde resterait éteint pour le reste de la session.
        finalisationRef.current = false;
        toast.add({
          title: t('completionFailedToastTitle'),
          description: t('completionFailedToastBody'),
          type: 'error',
        });
        return;
      }
      await onComplete(data);
      // P237.04 (TCK-2371) — la démarche est close ; seul son brouillon a survécu au DELETE, et le
      // bandeau des démarches le reproposerait. Le dire, sans démentir la finalisation.
      if (!(await clear())) {
        toast.add({
          title: t('draftNotClearedToastTitle'),
          description: t('draftNotClearedToastBody'),
          type: 'warning',
        });
      }
    } finally {
      setCompleting(false);
    }
  }, [canAdvance, isLast, totalSteps, flush, onComplete, data, clear, toast, t]);

  const allerA = useCallback(
    (etape: number) => {
      setStepIndex((avant) => {
        const cible = Math.max(0, Math.min(etape, totalSteps - 1));
        setDirection(cible >= avant ? 'forward' : 'back');
        return cible;
      });
    },
    [totalSteps],
  );

  if (!hydrated && lectureEnEchec) return <EchecDuBrouillon erreur={lectureEnEchec} onRelire={relire} className={className} />;

  if (presentation) {
    return (
      <RenduDeLaPage
        rendre={presentation}
        api={{
          etape: stepIndex,
          total: totalSteps,
          pret: hydrated,
          corps: hydrated ? current.render({ data, setData }) : null,
          data,
          setData,
          peutAvancer: canAdvance && !completing,
          derniere: isLast,
          brouillonEnregistre: Boolean(draft?.data),
          enCours: completing,
          suivant: handleNext,
          precedent: handlePrevious,
          allerA,
        }}
      />
    );
  }

  return (
    <section
      aria-label={t('ariaLabel')}
      // Champs à 44 px dans TOUS les assistants (revue design 2026-09-16) : ils en faisaient 32,
      // sous le pouce, sur des écrans qu'on remplit d'abord au téléphone. La portée est posée
      // une fois ici, et chaque `Input` / `SelectTrigger` d'étape en hérite (TCK-468).
      {...fieldDensityScope()}
      className={cn(
        'mx-auto grid w-full max-w-4xl gap-8 lg:grid-cols-[calc(var(--spacing)*60)_minmax(0,1fr)] lg:gap-14',
        className,
      )}
    >
      {/* ── Rail d'étapes ─────────────────────────────────────────────────────
          Vertical, et c'est le point de la refonte : la liste était horizontale
          et `flex-wrap`, donc elle passait à la ligne dès que les intitulés
          étaient longs — « 1 VOUS PUBLIEZ EN TANT QUE… · 2 VOTRE ESPACE · 3
          MODE DE PAIEMENT » puis « 4 RÉCAPITULATIF » seul sur sa ligne. Un pli
          qui dépend de la LONGUEUR DES TRADUCTIONS se déplace à chaque locale :
          `wo` et `en` ne cassaient pas au même endroit que `fr`. En colonne, il
          n'y a plus de pli à placer. */}
      <aside className="hidden lg:block">
        <ol className="sticky top-8 flex flex-col">
          {steps.map((step, idx) => {
            const isActive = idx === stepIndex;
            const isDone = idx < stepIndex;
            const isLastBadge = idx === steps.length - 1;

            return (
              <li key={step.id} className="relative flex gap-3 pb-6 last:pb-0">
                {!isLastBadge ? (
                  <span
                    aria-hidden
                    className={cn(
                      'absolute left-[11px] top-6 h-[calc(100%-var(--spacing)*6)] w-px',
                      isDone ? 'bg-primary/40' : 'bg-border',
                    )}
                  />
                ) : null}

                <span
                  aria-hidden
                  className={cn(
                    'relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border text-[0.6875rem] font-medium tabular-nums',
                    'transition-colors duration-200 ease-out',
                    isActive && 'border-primary bg-primary text-primary-foreground',
                    isDone && 'border-primary/40 bg-primary/10 text-primary-deep',
                    !isActive && !isDone && 'border-border bg-card text-muted-foreground',
                  )}
                >
                  {isDone ? <Check className="size-3" /> : idx + 1}
                </span>

                <span
                  aria-current={isActive ? 'step' : undefined}
                  className={cn(
                    'pt-0.5 text-sm leading-snug transition-colors duration-200 ease-out',
                    isActive ? 'font-medium text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {step.title}
                </span>
              </li>
            );
          })}
        </ol>
      </aside>

      <div className="flex min-w-0 flex-col gap-7">
        {/* Compteur + barre : la version COMPACTE du rail, pour les largeurs où
            il n'a pas sa place. Les deux ne coexistent jamais — deux
            indicateurs de progression simultanés (barre + pastilles) disaient
            la même chose deux fois. */}
        <div className="flex flex-col gap-2 lg:hidden">
          <p className="text-sm font-medium text-muted-foreground tabular-nums">
            {t('progressAriaLabel', { current: stepIndex + 1, total: totalSteps })}
          </p>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-label={t('progressAriaLabel', { current: stepIndex + 1, total: totalSteps })}
            className="h-1 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out motion-reduce:transition-none"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <header className="flex flex-col gap-2">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-balance text-foreground sm:text-[calc(var(--spacing)*7)]">
            {current.title}
          </h2>
          {current.subtitle ? (
            <p className="max-w-[60ch] text-[calc(var(--spacing)*3.75)] leading-relaxed text-muted-foreground">
              {current.subtitle}
            </p>
          ) : null}
        </header>

        {/* Le corps d'étape n'est PLUS dans une carte : ses propres options en
            sont déjà (`ChoiceCard`), et une carte dans une carte n'a jamais de
            raison d'être. La clé de rendu porte l'étape, ce qui rejoue la
            transition d'entrée à chaque changement — un signal d'état, pas une
            décoration : 200 ms, et rien du tout en mouvement réduit. */}
        {/* La translation d'entrée ne doit jamais faire défiler la page : on la rogne à
            l'horizontale, avec 4 px de marge pour que les anneaux de focus restent entiers. */}
        <div className="-mx-1 overflow-x-clip px-1">
          <div
            key={current.id}
            className={
              direction === 'forward'
                ? 'wizard-step-in-forward'
                : direction === 'back'
                  ? 'wizard-step-in-back'
                  : undefined
            }
          >
            {!hydrated ? (
              <div role="status" aria-live="polite" className="flex flex-col gap-3">
                <span className="sr-only">{t('loading')}</span>
                <div className="h-11 w-full rounded-xl bg-muted motion-safe:animate-pulse" />
                <div className="h-11 w-full rounded-xl bg-muted motion-safe:animate-pulse" />
              </div>
            ) : (
              current.render({ data, setData })
            )}
          </div>
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-border pt-6">
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={handlePrevious}
            disabled={stepIndex === 0 || completing}
            className={cn('-ml-2.5 h-11 px-3', stepIndex === 0 && 'invisible')}
          >
            <ChevronLeft className="size-4" aria-hidden />
            {t('previous')}
          </Button>

          <Button
            type="button"
            size="lg"
            onClick={handleNext}
            disabled={!canAdvance || completing}
            className="h-11 min-w-32 px-5"
          >
            {isLast ? t('complete') : t('next')}
            {!isLast ? <ChevronRight className="size-4" aria-hidden /> : null}
          </Button>
        </footer>
      </div>
    </section>
  );
}
