'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { PageHeader, type PageHeaderProps } from '@/components/console/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { routeDeConsole } from '@/lib/navigation/inventaire-console';
import { erreurRemplaceLEcran, natureDeLErreurDeConsole } from '@/lib/nature-de-l-erreur';
import { useTitresDeLaBarreDeConsole } from '@/components/layout/console/titre-de-la-barre';
import { cn } from '@/lib/utils';

import { ReserveeDeLaPage } from './GardeDePageDeConsole';
import { LectureIndisponible, type PanneDeLaPage } from './LectureIndisponible';
import { PageReservee } from './PageReservee';
import { SousNavigation } from './SousNavigation';

/** Les colonnes du squelette de lignes : celles du `SqueletteLignes` des maquettes (`f11-pieces`). */
const COLONNES_DU_SQUELETTE = ['w-5', 'flex-1', 'w-28', 'w-24', 'w-16'] as const;

/** L'état d'une lecture, tel qu'une requête TanStack le donne (`isPending`, `error`, `refetch`). */
export interface EtatDeLectureProps {
  readonly chargement: boolean;
  /** L'erreur BRUTE (`query.error`) : c'est elle qui sépare « Réservé » d'« indisponible ». `null` sinon. */
  readonly erreur?: unknown;
  /**
   * P284.04 (TCK-3372) — la dernière réponse (`query.data`). Obligatoire : sans elle, la brique ne distingue pas un
   * premier chargement en échec d'une relecture en panne, et efface la saisie en cours. `null` quand il n'y a rien à garder.
   */
  readonly donnee: unknown;
  /** Relance la lecture (« Réessayer »). */
  readonly onRetry?: () => void;
  /** `true` quand la lecture a réussi et n'a rien rendu : `etatVide` est montré à la place des enfants. */
  readonly vide?: boolean;
  readonly etatVide?: ReactNode;
  /** Ce qu'une panne dit : `lecture` (défaut) ou `compte` (une tuile, un compteur). */
  // TCK-3083 — `liste` : une table (« Liste momentanément indisponible »).
  readonly quoi?: 'lecture' | 'compte' | 'liste';
  /** Lot fidélité 5 — la panne telle que la maquette de la page la nomme (`LectureIndisponible`). */
  readonly panne?: PanneDeLaPage;
  readonly lignesDeSquelette?: number;
  readonly classeDeLigne?: string;
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * TCK-3037 (ADR-0142 § 2) — le `DataState` de la console : chargement → erreur → vide → contenu, dans cet ordre
 * (cf. `DataState`), mais avec les deux issues d'erreur que la console exige :
 *
 *  · un **refus de niveau** (403 `auth.super_admin_required`, `platform.ability_missing` — le geste a été retiré
 *    entre la garde et la lecture) rend l'état « Réservé » de la page courante ;
 *  · **toute autre erreur** rend « momentanément indisponible » et « Réessayer », en gris ; un 404, sans reprise.
 *
 * P284.04 (TCK-3372) — une panne ne remplace pas une réponse déjà lue (`donnee`) : la règle des fiches
 * (`erreurRemplaceLEcran`), écrite ici une fois pour toute la console. Un refus ou un 404 la remplace.
 *
 * Jamais `text-destructive`, jamais le `message` de l'API. Le `DataState` de `/app` reste ce qu'il est : ses
 * appelants n'ont pas à changer.
 */
export function EtatDeLecture({
  chargement,
  erreur = null,
  donnee,
  onRetry,
  vide = false,
  etatVide,
  quoi = 'lecture',
  panne,
  lignesDeSquelette = 5,
  classeDeLigne = 'h-12',
  children,
  className,
}: EtatDeLectureProps) {
  const chemin = usePathname();
  if (chargement) {
    // Passe des briques (2026-12-04) — une lecture de LIGNES (une table, une file : `classeDeLigne` sans rayon) se
    // charge comme le `SqueletteLignes` des maquettes : une carte à filet, une tête et des lignes de 40 px, des barres
    // à la forme des colonnes. Un squelette de tuiles ou de blocs (`rounded-xl`) garde ses blocs.
    if (!/\brounded-/.test(classeDeLigne)) {
      return (
        <div
          className={cn('overflow-hidden rounded-xl border border-border bg-card', className)}
          data-testid="etat-de-lecture-chargement"
          aria-hidden="true"
        >
          <div className="flex h-[2.5rem] items-center gap-5 border-b border-border px-4">
            {COLONNES_DU_SQUELETTE.map((c, i) => (
              <Skeleton key={i} className={cn('h-2 rounded', c === 'flex-1' ? 'w-20' : c)} />
            ))}
          </div>
          {Array.from({ length: lignesDeSquelette }).map((_, i) => (
            <div key={i} className="flex h-[2.5rem] items-center gap-5 border-b border-border px-4 last:border-b-0">
              {COLONNES_DU_SQUELETTE.map((c, j) => (
                <Skeleton key={j} className={cn('h-2.5 rounded', c)} />
              ))}
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className={cn('space-y-2', className)} data-testid="etat-de-lecture-chargement">
        {Array.from({ length: lignesDeSquelette }).map((_, i) => (
          <Skeleton key={i} className={classeDeLigne} aria-hidden="true" />
        ))}
      </div>
    );
  }
  if (erreurRemplaceLEcran({ isError: erreur !== null && erreur !== undefined, error: erreur, data: donnee })) {
    const nature = natureDeLErreurDeConsole(erreur);
    if (nature === 'reservee') {
      const page = routeDeConsole(chemin);
      return page ? <ReserveeDeLaPage page={page} /> : <PageReservee nomDeLaPage="" niveauRequis="super_admin" niveau={null} />;
    }
    return (
      <LectureIndisponible
        className={className}
        quoi={nature === 'introuvable' ? 'introuvable' : quoi}
        onRetry={onRetry}
        panne={panne}
      />
    );
  }
  if (vide && etatVide) return <>{etatVide}</>;
  return <>{children}</>;
}

interface PageDeConsoleProps
  extends Pick<PageHeaderProps, 'title' | 'description' | 'eyebrow' | 'actions' | 'fil' | 'bandeau'> {
  /**
   * Les onglets de page sous l'en-tête : `true` pour ceux de l'entrée courante (`<SousNavigation />`), un nœud pour
   * une rangée réglée (`<SousNavigation onglets={…} pastilles={…} />`). Absent : aucun.
   */
  readonly sousNavigation?: boolean | ReactNode;
  /** La lecture principale de la page. Un refus de niveau y remplace la page ENTIÈRE (en-tête compris) par « Réservé ». */
  readonly lecture?: Omit<EtatDeLectureProps, 'children' | 'className'>;
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * TCK-3037 (ADR-0142 § 2) — **le gabarit d'une page de la console**, pour les pages que les familles 9 à 13 refont :
 * l'en-tête (`PageHeader`), la `SousNavigation` facultative, puis le contenu derrière {@link EtatDeLecture}.
 *
 * La garde de page (coque et serveur) a déjà écarté l'opérateur sans le geste de la page ; `PageDeConsole` ne
 * couvre que ce qui arrive APRÈS : un geste retiré en cours de route (403 → « Réservé »), une panne (gris,
 * « Réessayer »).
 *
 * ```tsx
 * const lecture = useQuery(…);
 * <PageDeConsole title={t('title')} sousNavigation lecture={{ chargement: lecture.isPending, erreur: lecture.error, donnee: lecture.data, onRetry: () => lecture.refetch() }}>
 *   <Table … />
 * </PageDeConsole>
 * ```
 */
export function PageDeConsole({
  title,
  description,
  eyebrow,
  actions,
  fil,
  bandeau,
  sousNavigation,
  lecture,
  children,
  className,
}: PageDeConsoleProps) {
  const chemin = usePathname();
  const page = routeDeConsole(chemin);
  const titresDeLaBarre = useTitresDeLaBarreDeConsole();
  if (lecture?.erreur && natureDeLErreurDeConsole(lecture.erreur) === 'reservee' && page) {
    return <ReserveeDeLaPage page={page} />;
  }
  const dessous = sousNavigation === true ? <SousNavigation /> : sousNavigation || undefined;
  return (
    // ADR-0142 (amendement du 2026-12-03) — 18 px de la tête au contenu au bureau (`space-y-5`, ×0,9), comme la
    // maquette ; et, sous `md`, pas de titre que la barre du haut porte déjà (il reste aux lecteurs d'écran).
    // Les actions de l'en-tête restent toutes : seul le titre se masque.
    <div className={cn('space-y-5', className)}>
      <PageHeader
        title={title}
        description={description}
        eyebrow={eyebrow}
        actions={actions}
        fil={fil}
        bandeau={bandeau}
        dessous={dessous}
        console={{ titreSousLaBarre: typeof title === 'string' && titresDeLaBarre.includes(title) }}
      />
      {lecture ? <EtatDeLecture {...lecture}>{children}</EtatDeLecture> : children}
    </div>
  );
}
