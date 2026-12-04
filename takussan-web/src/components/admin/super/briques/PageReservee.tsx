import Link from 'next/link';
import { ArrowLeft, Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { buttonVariants } from '@/components/ui/button';
import type { PlatformLevel } from '@/lib/platform-abilities';
import { cn } from '@/lib/utils';

import { PastilleDeNiveau } from './PastilleDeNiveau';

interface PageReserveeProps {
  /** Le nom de la page refusée, déjà traduit (« Reversements ») : le surtitre. */
  readonly nomDeLaPage: string;
  /** Le niveau le plus bas qui l'ouvre (`niveauRequis`, lu dans `minimum_levels`) : il choisit la phrase. */
  readonly niveauRequis: PlatformLevel;
  /** Le niveau de l'opérateur ; `null` quand aucun n'a pu être lu. */
  readonly niveau: PlatformLevel | null;
  // TCK-3068 — le retour vers la page d'où l'on vient (la fiche de l'annonceur pour « Publier pour lui »), à la place
  // de « Retour à l'accueil ». Absent : l'accueil, comme avant.
  readonly retour?: { readonly href: string; readonly libelle: string };
  readonly className?: string;
}

/**
 * TCK-3037 (ADR-0142 § 2) — **l'état « Réservé »** : ce qu'une page de la console rend à un opérateur dont le niveau
 * ne l'ouvre pas, à la place de son contenu, dans la coque (la navigation reste : un geste pour repartir).
 *
 * Maquette `console-entree`, approche a, écran « Page réservée (Support sur Reversements) » : pastille ronde de
 * 48 px à cadenas, surtitre = nom de la page, phrase du niveau requis, « Votre niveau : » + pastille, bouton
 * primaire « Retour à l'accueil ». Jamais rouge, jamais le `message` de l'API : ce n'est pas une erreur, c'est une
 * porte.
 *
 * Sans `'use client'` : la garde serveur (`garderPageDeConsole`), la garde de la coque (`GardeDePageDeConsole`) et
 * `PageDeConsole` (un 403 de niveau tardif) rendent la même.
 */
export function PageReservee({ nomDeLaPage, niveauRequis, niveau, retour, className }: PageReserveeProps) {
  const t = useTranslations('superAdmin.briques.reservee');
  return (
    <section
      data-testid="page-reservee"
      aria-labelledby="page-reservee-titre"
      className={cn('flex flex-col items-center px-2 pt-24 pb-16 text-center max-md:pt-18 md:px-6', className)}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground"
      >
        <Lock className="size-5" strokeWidth={1.75} />
      </span>
      <p className="mt-4 text-ui font-medium text-muted-foreground">{nomDeLaPage}</p>
      <h1
        id="page-reservee-titre"
        className="mt-1 max-w-md font-display text-affiche-22 leading-tight font-semibold tracking-titre text-balance text-foreground"
      >
        {t(`titre.${niveauRequis}`)}
      </h1>
      <p className="mt-2 flex items-center gap-1.5 text-[0.875rem] leading-normal text-muted-foreground">
        {t('votreNiveau')} {niveau ? <PastilleDeNiveau niveau={niveau} /> : <span>{t('sansNiveau')}</span>}
      </p>
      <Link href={retour?.href ?? '/super-admin'} // Maquette : 32 px de haut et 13 px aux deux densités, marges et rayon sur l'échelle (12/8 px, ×0,9 au bureau).
        className={cn(buttonVariants({ variant: 'default' }), 'mt-6 h-[2rem] gap-1.5 rounded-[calc(var(--spacing)*2)] px-3 text-ui')}>
        {retour?.libelle ?? t('retour')}
      </Link>
    </section>
  );
}

interface CarteReserveeProps {
  /** Le titre de la sous-page (« Publier pour un annonceur »), déjà traduit : la tête au bureau, la barre au téléphone. */
  readonly titre: string;
  /** La phrase de la carte (« Publier pour un annonceur est réservé aux super‑administrateurs. »), déjà traduite. */
  readonly phrase: string;
  readonly niveau: PlatformLevel | null;
  /** La fiche d'où l'on vient : le lien de la tête et celui de la carte. */
  readonly retour: { readonly href: string; readonly libelle: string };
}

/**
 * Clôture du 2026-12-04 (ADR-0142, amendement) — **l'état « Réservé » d'une SOUS-PAGE de fiche** (`/radar/advertisers/4/
 * publish` pour le support) : la page garde sa tête (lien de retour, titre) et le refus est une CARTE dessous —
 * maquette `console-f12-publication` a-3 (`Reserve` de `f12-pieces`) : carte `muted/40` bordée, cadenas de 44 px sur
 * `card`, phrase 15/600, « Votre niveau : » + pastille, lien `primary` vers la fiche. Au téléphone, la tête est dans
 * la barre de la coque (détail, sans onglets) : seule la carte reste. Aucune requête de la page refusée ne part — la
 * garde de la coque la rend à sa place, et le titre est générique (le nom de l'annonceur exigerait une lecture).
 */
export function CarteReservee({ titre, phrase, niveau, retour }: CarteReserveeProps) {
  const t = useTranslations('superAdmin.briques.reservee');
  return (
    <section data-testid="page-reservee" data-forme="carte" aria-labelledby="page-reservee-titre">
      {/* `data-fil-de-console` : la coque remonte le haut du contenu à 21,6 px, comme la tête de la maquette (`pt-6`). */}
      <div className="max-md:sr-only" data-fil-de-console="">
        <Link href={retour.href} className="inline-flex items-center gap-1.5 text-ui text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden="true" />
          {retour.libelle}
        </Link>
        <h1 id="page-reservee-titre" className="mt-2 font-display text-2xl font-semibold tracking-titre text-foreground">
          {titre}
        </h1>
      </div>
      <div className="flex flex-col items-center rounded-xl border border-border bg-muted/40 px-6 py-14 text-center md:mt-6">
        <span aria-hidden="true" className="inline-flex size-11 items-center justify-center rounded-full bg-card text-muted-foreground">
          <Lock className="size-5" strokeWidth={1.75} />
        </span>
        <p className="mt-4 max-w-md text-corps leading-snug font-semibold text-foreground">{phrase}</p>
        <p className="mt-2 flex items-center gap-1.5 text-ui text-muted-foreground">
          {t('votreNiveau')} {niveau ? <PastilleDeNiveau niveau={niveau} /> : <span>{t('sansNiveau')}</span>}
        </p>
        <Link href={retour.href} className="mt-5 text-ui font-medium text-primary hover:underline">
          ← {retour.libelle}
        </Link>
      </div>
    </section>
  );
}
