'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

import { Disque, type Icone } from '@/components/accueil/pieces';
import { Vignette } from '@/components/visits/planification/PiecesDeLaPlanification';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * TCK-3852 (maquette `nd-agence` e) — les pièces du panneau « À faire » de l'admin d'agence. Au bureau, UN panneau :
 * une bande par file, puis ses rangées, qui commencent par leur délai (94 jours, 09:30, il y a 2 h). Au téléphone,
 * une ligne par file, son verbe à droite. Le bailleur et l'hôte gardent `pieces.tsx`.
 *
 * Un seul bouton plein par écran : le geste de la tête de file (`tete`). Au pointeur grossier, 44 px partout.
 */

/** Les gestes de droite ont tous la même largeur au moins : leur colonne tombe droit. */
const GESTE = 'h-8 min-w-24 px-3 text-ui font-semibold pointer-coarse:h-controle';

export const gesteDeRangee = (tete = false) => cn(buttonVariants({ variant: tete ? 'default' : 'secondary' }), GESTE);
export const gesteDiscret = cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'px-2 pointer-coarse:h-controle pointer-coarse:min-w-controle');
export const gesteDuTelephone = (tete = false) => cn(buttonVariants({ variant: tete ? 'default' : 'secondary', size: 'lg' }), 'min-w-22 flex-none px-3.5 font-semibold');

/* ───────────────────────────────────────────── Bureau ───────────────────────────────────────────── */

export interface LienDeLaFile {
  readonly href: string;
  /** « Voir les 10 autres », ou « Tout voir » quand la file n'en a pas d'autre. */
  readonly texte: string;
  /** Le même, avec le nom de la file : ce qu'entend un lecteur d'écran. */
  readonly nom: string;
}

export function LienDeFile({ lien, className }: { readonly lien: LienDeLaFile; readonly className?: string }) {
  return (
    <Link
      href={lien.href}
      aria-label={lien.nom}
      className={cn('inline-flex flex-none items-center gap-0.5 whitespace-nowrap rounded text-ui font-medium text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring', className)}
    >
      {lien.texte}
      <ChevronRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
}

/** Une file : sa bande de titre, son compte, son lien, puis ses rangées. */
export function FileDuPanneau({
  titre,
  compte,
  lien,
  children,
}: {
  readonly titre: string;
  readonly compte?: number;
  readonly lien?: LienDeLaFile;
  readonly children: ReactNode;
}) {
  return (
    <section data-slot="file-a-faire" aria-label={titre}>
      <div className="flex h-9 items-center gap-2 border-b border-border bg-muted/40 px-4 pointer-coarse:h-controle">
        <h3 className="text-sm font-semibold">{titre}</h3>
        {compte !== undefined ? (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-secondary px-1.5 text-legende font-semibold tabular-nums text-primary-deep">{compte}</span>
        ) : null}
        {lien ? <LienDeFile lien={lien} className="ml-auto pointer-coarse:h-controle" /> : null}
      </div>
      <ul className="divide-y divide-border">{children}</ul>
    </section>
  );
}

/** Une rangée : le délai (à défaut l'icône de la file), la photo d'un bien, deux lignes, les gestes. */
export function RangeeDuPanneau({
  quand,
  suite,
  icone,
  vignette,
  titre,
  detail,
  gestes,
}: {
  readonly quand?: string | null;
  /** Sous le délai : le jour d'une visite. */
  readonly suite?: string | null;
  readonly icone: Icone;
  readonly vignette?: string | null;
  readonly titre: string;
  readonly detail: string;
  readonly gestes: ReactNode;
}) {
  return (
    <li data-slot="rangee-a-faire" className="flex min-h-14 items-center gap-3 px-4 py-1.5">
      <div className="w-21 flex-none leading-tight">
        {quand ? (
          <>
            <p className="text-ui font-medium tabular-nums">{quand}</p>
            {suite ? <p className="mt-0.5 text-detail text-muted-foreground">{suite}</p> : null}
          </>
        ) : (
          <Disque icone={icone} className="size-8" />
        )}
      </div>
      {vignette !== undefined ? <Vignette src={vignette} className="size-9 rounded-md" /> : null}
      <div className="min-w-0 flex-1 leading-tight">
        <p className="line-clamp-2 text-sm font-semibold">{titre}</p>
        <p className="mt-0.5 line-clamp-2 text-ui text-muted-foreground">{detail}</p>
      </div>
      <div className="flex flex-none items-center gap-1">{gestes}</div>
    </li>
  );
}

/* ───────────────────────────────────────────── Téléphone ───────────────────────────────────────────── */

export function LigneDuTelephone({
  vignette,
  titre,
  detail,
  quand,
  href,
  action,
}: {
  readonly vignette?: string | null;
  readonly titre: string;
  readonly detail: string;
  readonly quand?: string | null;
  /** L'objet de la ligne : son titre y mène (chevron), et toute la zone de texte avec lui. */
  readonly href?: string;
  readonly action: ReactNode;
}) {
  return (
    <li data-slot="ligne-a-faire" className="flex min-h-17 items-center gap-3 px-4 py-3">
      <div className="relative flex min-w-0 flex-1 items-start gap-3">
        {vignette !== undefined ? <Vignette src={vignette} className="size-10 rounded-lg" /> : null}
        <div className="min-w-0 flex-1">
          <p className="text-corps font-semibold">
            {href ? (
              <Link href={href} className="inline-flex items-center gap-0.5 rounded outline-none before:absolute before:inset-0 focus-visible:ring-3 focus-visible:ring-ring">
                {titre}
                <ChevronRight className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
              </Link>
            ) : (
              titre
            )}
          </p>
          <p className="text-sm tabular-nums text-muted-foreground">{detail}</p>
          {quand ? <p className="text-detail text-muted-foreground">{quand}</p> : null}
        </div>
      </div>
      {action}
    </li>
  );
}

/* ───────────────────────────────────────────── Chargement ───────────────────────────────────────────── */

const BARRE = 'block animate-pulse rounded bg-muted';

export function RangeeEnLecture() {
  return (
    <div data-slot="squelette-de-rangee" className="flex min-h-14 items-center gap-3 px-4 py-1.5 pointer-coarse:min-h-15">
      <span className="w-21 flex-none">
        <span className={cn(BARRE, 'h-3 w-14')} />
      </span>
      <span className="flex-1 space-y-2">
        <span className={cn(BARRE, 'h-3 w-2/5')} />
        <span className={cn(BARRE, 'h-3 w-3/5')} />
      </span>
      <span className="h-8 w-24 flex-none animate-pulse rounded-lg bg-muted pointer-coarse:h-controle" />
    </div>
  );
}

/** La place des impayés au bureau pendant leur lecture : arrivés après les autres files, ils ne les poussent pas. */
export function ImpayesEnLecture() {
  return (
    <div data-slot="squelette-des-impayes" aria-hidden="true">
      <div className="flex min-h-16 items-center gap-3 bg-muted/40 px-4 py-2">
        <span className="w-21 flex-none space-y-2">
          <span className={cn(BARRE, 'h-3 w-14')} />
          <span className={cn(BARRE, 'h-2.5 w-16')} />
        </span>
        <span className="flex-1 space-y-2">
          <span className={cn(BARRE, 'h-4 w-1/3')} />
          <span className={cn(BARRE, 'h-3 w-3/5')} />
        </span>
        <span className="h-8 w-24 flex-none animate-pulse rounded-lg bg-muted pointer-coarse:h-controle" />
      </div>
      <div className="border-t border-border">
        <RangeeEnLecture />
      </div>
    </div>
  );
}

/** La forme du panneau pendant sa lecture : les impayés, puis deux files. */
export function PanneauEnLecture() {
  return (
    <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" aria-hidden="true">
      <ImpayesEnLecture />
      {[2, 3].map((n) => (
        <div key={n} data-slot="squelette-de-file">
          <div className="flex h-9 items-center border-b border-border bg-muted/40 px-4 pointer-coarse:h-controle">
            <span className={cn(BARRE, 'h-3 w-32')} />
          </div>
          <div className="divide-y divide-border">
            {Array.from({ length: n }, (_, i) => (
              <RangeeEnLecture key={i} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Au téléphone : les lignes des autres files, sous la carte des impayés. */
export function LignesEnLecture() {
  return (
    <div data-slot="squelette-de-lignes" className="divide-y divide-border rounded-2xl border border-border bg-card" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex min-h-17 items-center gap-3 px-4 py-3">
          <span className="flex-1 space-y-2">
            <span className={cn(BARRE, 'h-3.5 w-3/5')} />
            <span className={cn(BARRE, 'h-3 w-4/5')} />
          </span>
          <span className="h-11 w-22 flex-none animate-pulse rounded-lg bg-muted" />
        </div>
      ))}
    </div>
  );
}
