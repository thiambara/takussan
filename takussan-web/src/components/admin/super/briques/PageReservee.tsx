import Link from 'next/link';
import { ArrowLeft, Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { PageHeader } from '@/components/console/PageHeader';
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
  // de « Revenir à l'accueil ». Absent : l'accueil, comme avant.
  readonly retour?: { readonly href: string; readonly libelle: string };
  readonly className?: string;
}

/**
 * TCK-3037 (ADR-0142 § 2) — **l'état « Réservé »** : ce qu'une page de la console rend à un opérateur dont le niveau
 * ne l'ouvre pas, à la place de son contenu, dans la coque (la navigation reste : un geste pour repartir).
 *
 * Maquette `console-entree`, approche a, écran « Page réservée (Support sur Reversements) » : pastille ronde de
 * 48 px à cadenas, surtitre = nom de la page, phrase du niveau requis, « Votre niveau : » + pastille, bouton
 * primaire « Revenir à l'accueil ». Jamais rouge, jamais le `message` de l'API : ce n'est pas une erreur, c'est une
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
      // Lot fidélité 5 — le haut de la maquette (`Reservee`, `pt-24` sous la barre, sans autre marge) : la coque pose
      // déjà 16 px au téléphone (`py-4`), 32 px de `md` à `lg` (`md:py-8`) et 25,2 au bureau (`lg:pt-7`) ; la brique
      // n'en ajoute que le reste — 80, 64 et 17 × 3,6 = 61,2 px. Avant : +25 px au bureau, −8 au téléphone.
      className={cn('flex flex-col items-center px-2 pt-20 pb-16 text-center md:px-6 md:pt-16 lg:pt-17', className)}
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
      <CarteDeRefus phrase={phrase} niveau={niveau} href={retour.href} libelle={`← ${retour.libelle}`} className="md:mt-6" />
    </section>
  );
}

/**
 * La carte du refus (`Reserve` de `f12-pieces`) : carte `muted/40` bordée, cadenas de 44 px sur `card`, phrase 15/600,
 * « Votre niveau : » + pastille, un lien `primary` (sans flèche : l'appelant écrit la sienne, s'il en veut une).
 */
function CarteDeRefus({
  phrase,
  niveau,
  href,
  libelle,
  className,
}: {
  readonly phrase: string;
  readonly niveau: PlatformLevel | null;
  readonly href: string;
  readonly libelle: string;
  readonly className?: string;
}) {
  const t = useTranslations('superAdmin.briques.reservee');
  return (
    <div className={cn('flex flex-col items-center rounded-xl border border-border bg-muted/40 px-6 py-14 text-center', className)}>
      <span aria-hidden="true" className="inline-flex size-11 items-center justify-center rounded-full bg-card text-muted-foreground">
        <Lock className="size-5" strokeWidth={1.75} />
      </span>
      <p className="mt-4 max-w-md text-corps leading-snug font-semibold text-foreground">{phrase}</p>
      <p className="mt-2 flex items-center gap-1.5 text-ui text-muted-foreground">
        {t('votreNiveau')} {niveau ? <PastilleDeNiveau niveau={niveau} /> : <span>{t('sansNiveau')}</span>}
      </p>
      <Link href={href} className="mt-5 text-ui font-medium text-primary hover:underline">
        {libelle}
      </Link>
    </div>
  );
}

/** Les familles dont la maquette dessine le refus en CARTE sous la tête de la page (une famille entière réservée). */
export type FamilleEnCarte = 'radar';

interface FamilleReserveeProps {
  readonly famille: FamilleEnCarte;
  /** Le nom de l'entrée (« Annonces »), déjà traduit : le titre de la tête. */
  readonly nomDeLaPage: string;
  /** Le nom de la famille (« Radar »), déjà traduit : la ligne sous le titre. */
  readonly nomDeLaFamille: string;
  readonly niveau: PlatformLevel | null;
}

/**
 * Lot fidélité 5 — **l'état « Réservé » d'une famille entière** : le Radar pour le niveau Lecture (maquette
 * `console-f12-annonces` a-8, `ReserveLecture`). La page garde sa tête (nom de l'entrée, « Radar » dessous ; au
 * téléphone, la barre la porte déjà) et le refus est la carte de `f12-pieces` : « Le Radar est réservé aux opérateurs
 * Support et Super‑admin. », « Votre niveau : », « Retour à l'accueil » en lien.
 */
export function FamilleReservee({ famille, nomDeLaPage, nomDeLaFamille, niveau }: FamilleReserveeProps) {
  const t = useTranslations('superAdmin.briques.reservee');
  return (
    <>
      {/* Lot fidélité 5 — la barre du téléphone porte le nom de la FAMILLE (« Radar »), comme la maquette. */}
      <DeclarerEnTete forme="racine" titre={nomDeLaFamille} />
      <section data-testid="page-reservee" data-forme="famille" aria-labelledby="page-reservee-titre" className="space-y-5 lg:space-y-6">
        <PageHeader title={<span id="page-reservee-titre">{nomDeLaPage}</span>} description={nomDeLaFamille} console={{ titreSousLaBarre: true }} />
        <CarteDeRefus phrase={t(`familles.${famille}`)} niveau={niveau} href="/super-admin" libelle={t('retourAccueil')} />
      </section>
    </>
  );
}
