import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { cn } from '@/lib/utils';

/** Une étape du fil d'Ariane. La dernière est la page courante : sans lien. */
interface EtapeDuFil {
  readonly label: ReactNode;
  readonly href?: string;
}

interface PageHeaderProps {
  /** Titre de page. Déjà traduit — cf. le docblock d'`EmptyState`. */
  readonly title: ReactNode;
  /** Ligne de contexte sous le titre. */
  readonly description?: ReactNode;
  /** Sur-titre en petites capitales espacées, au-dessus du titre. */
  readonly eyebrow?: ReactNode;
  /** Boutons ou liens alignés à droite du titre. */
  readonly actions?: ReactNode;
  /**
   * TCK-2687 — le fil d'Ariane, au-dessus du titre (page de détail). `label` nomme la zone pour les
   * lecteurs d'écran : déjà traduit (`console.pageHeader.breadcrumb`), ce composant ne traduit rien.
   */
  readonly fil?: { readonly label: string; readonly etapes: readonly EtapeDuFil[] };
  /** TCK-2687 — un bandeau pleine largeur AU-DESSUS du titre (KYC à finir, agence suspendue). */
  readonly bandeau?: ReactNode;
  /**
   * TCK-2687 — sous l'en-tête : onglets soulignés ou barre de filtres, à 20 px (`mt-5`). TCK-2804 — des
   * onglets de page marqués `ONGLETS_DE_PAGE` collent sous l'en-tête du téléphone ; une barre de filtres, non.
   */
  readonly dessous?: ReactNode;
  readonly className?: string;
  /**
   * ADR-0142 (amendement du 2026-12-03) — la forme de la console, posée par `PageDeConsole` seul :
   * `titreSousLaBarre` masque le titre sous `md` (il reste aux lecteurs d'écran) quand la barre du haut de la
   * coque le porte déjà ; `fil` prend le fil d'Ariane de sa maquette (lien `primary`, chevron). Absente, rien
   * ne change : `/app` garde son DOM au nœud près.
   */
  readonly console?: { readonly titreSousLaBarre: boolean };
}

/**
 * L'en-tête de page — **le seul du dépôt**, pour `/app` (administration d'agence comprise) et
 * `/super-admin`.
 *
 * Les 25 pages super-admin recopiaient le même bloc — mesuré le 2026-08-26 : 24 fois
 * `font-display text-2xl font-bold text-foreground` et 23 fois `mt-1 text-sm text-muted-foreground`,
 * avec une 25ᵉ page (`/super-admin/settings`) partie sur `text-foreground`, un jeton que le DS ne
 * publie plus. Recopié 24 fois, un bloc reste juste ; c'est la 25ᵉ copie qui décide, et personne
 * ne la voit passer. La console d'agence en recopiait 12 de plus.
 *
 * ## Pourquoi il n'y en a plus qu'un (TCK-373)
 *
 * Le dépôt en a porté DEUX pendant une vague : celui-ci et `layout/PageHeader`, qui rendait la
 * même chose sous d'autres noms de props (`subtitle` pour `description`) et un `eyebrow` en plus.
 * *Deux composants qui font une seule chose, c'est exactement le défaut que TCK-373 existe pour
 * éteindre* — les laisser coexister l'aurait reconduit un étage plus haut, là où il aurait été
 * plus cher à voir. `eyebrow` vient de l'autre implémentation ; `subtitle` a été porté sur
 * `description`, qui comptait 25 appelants contre 7.
 *
 * La mise en page est celle de la console — **empilée en dessous de `lg`**, côte à côte au-dessus.
 * Pas `md` : dans une coque à barre latérale, 768 px n'en laissent que 464 au contenu (TCK-505),
 * et le bloc d'actions y séparait un bouton de son menu « ⋯ » en passant à la ligne. Côte à côte,
 * les actions sont `shrink-0` : c'est le titre, `min-w-0`, qui cède et passe à la ligne.
 * L'autre était en `flex-wrap` sur une seule ligne : sur un écran étroit, un bouton d'action long
 * passait à la ligne mais gardait son alignement à droite, à mi-hauteur du titre.
 *
 * Purement présentationnel : ni `'use client'`, ni `useTranslations`. Les pages serveur peuvent
 * donc l'importer sans embarquer de frontière client.
 */
export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  fil,
  bandeau,
  dessous,
  className,
  console: formeConsole,
}: PageHeaderProps) {
  const titreMasque = formeConsole?.titreSousLaBarre === true;
  // Sans rien d'autre à montrer sous `md`, l'en-tête entier passe hors du flux (`sr-only` : position absolue) —
  // sa marge ne repousse plus le contenu sous la barre.
  // Passe des briques (2026-12-04) — sous la console, au téléphone, la barre du haut porte le titre et les maquettes
  // n'écrivent pas le sous-titre de la page (`EcranConsole` : le contenu commence sous la barre) : il suit le titre
  // et reste aux lecteurs d'écran.
  const enTeteVide = titreMasque && !actions && !eyebrow;
  // Coque gelée (2026-12-04, ADR-0142) — sous la console, un en-tête dont le titre est porté par la barre du téléphone est
  // MARQUÉ : `globals.css` (bloc `portee-de-la-console`) le sort du flux sous `md` quand aucune de ses actions n'y est
  // visible (`max-md:hidden`, `hidden`), et retire alors la marge de l'emplacement `dessous` qui le suit. Ce qui est masqué
  // ne laisse plus ni sa hauteur ni la marge de la page (`space-y-4` : recherche du catalogue à y 92 contre 76).
  // Hors de la console (`formeConsole` absente), aucun attribut : `/app` garde son DOM au nœud près.
  const sousLaBarre = titreMasque && !eyebrow;
  const enTete = (
    <header
      data-tete-sous-la-barre={sousLaBarre ? '' : undefined}
      className={cn(
        'flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between',
        enTeteVide && 'max-md:sr-only',
        // Sans emplacement neuf, l'en-tête est la racine et prend la classe de l'appelant : le DOM
        // des 103 appelants d'avant TCK-2687 ne change pas d'un nœud.
        !(fil || bandeau || dessous) && className,
      )}
    >
      {/* Passe des briques (2026-12-04) — sous la console, le bloc du titre prend la largeur (`TeteConsole` :
          `min-w-0 flex-1`), le titre et le sous-titre s'étendent jusqu'aux actions comme dans sa maquette. */}
      {/* Au téléphone, sous un titre masqué, le bloc entier (titre et sous-titre) passe hors du flux : il ne laisse ni sa
          hauteur ni l'écart (`gap-3`) qui le sépare des actions. */}
      <div className={cn('min-w-0', formeConsole && 'lg:flex-1', titreMasque && !eyebrow && !enTeteVide && 'max-md:sr-only')}>
        {/* TCK-2617 — le titre de la page, déclaré à l'en-tête du téléphone de `/app` (son H1 sous `md`
            pour une racine, son nom court pour un détail). Hors de la coque (`/super-admin`), rien. */}
        {typeof title === 'string' ? <DeclarerEnTete priorite="en-tete-de-page" titre={title} /> : null}
        {eyebrow ? (
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
            {eyebrow}
          </p>
        ) : null}
        {/* TCK-2687 — sous la portée `/app` : 600 et −0,02 em (`tracking-titre`), 20 px / 28 au
            téléphone ; `text-2xl` (21,6 px rendu) au bureau. Ailleurs (`/super-admin`), l'en-tête
            d'avant, 700 et −0,025 em. */}
        <h1 className={cn('font-display text-2xl font-bold tracking-tight text-balance text-foreground portee-app:font-semibold portee-app:tracking-titre portee-app:max-md:text-xl', titreMasque && !enTeteVide && 'max-md:sr-only')}>{title}</h1>
        {description ? (
          // Passe des briques (2026-12-04) — sous un titre masqué au téléphone (console), la phrase suit le titre hors du
          // flux avec son bloc (29 des 33 maquettes de page du téléphone ne l'écrivent pas ; `f12-collecte` et
          // `f12-publication` si : écart accepté) ; sans actions, l'en-tête entier passe en `sr-only` (`enTeteVide`).
          <p className="mt-1 text-sm text-pretty text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2" data-actions-de-la-tete={formeConsole ? '' : undefined}>
          {actions}
        </div>
      ) : null}
    </header>
  );

  if (!(fil || bandeau || dessous)) return enTete;

  return (
    <div className={cn(dessous && ONGLETS_COLLES_AU_TELEPHONE, dessous && formeConsole && ONGLETS_COLLES_DE_LA_CONSOLE, className)}>
      {/* TCK-2850 — `empty:hidden` : un bandeau qui ne rend rien (étapes toutes faites) ne laisse pas sa marge. */}
      {bandeau ? <div className="mb-5 empty:hidden">{bandeau}</div> : null}
      {fil ? <FilDAriane {...fil} forme={formeConsole ? 'console' : undefined} /> : null}
      {enTete}
      {dessous ? (
        <div className={DESSOUS_DE_L_EN_TETE} data-dessous-de-la-tete={formeConsole ? '' : undefined}>
          {dessous}
        </div>
      ) : null}
    </div>
  );
}

/**
 * TCK-2804 — le marqueur d'une rangée d'ONGLETS DE PAGE (onglets soulignés qui changent la vue de la page),
 * à poser sur la rangée elle-même. Une barre de filtres ne le porte pas : elle ne colle pas.
 *
 * Sous `md`, il décide de trois choses, toutes en CSS (`:has()`) — ni contexte, ni effet, ni saut au rendu :
 * - l'enveloppe de la coque perd sa marge haute (`ENVELOPPE_DU_CONTENU`) : les onglets commencent juste sous
 *   l'en-tête du téléphone, comme la maquette (`EcranRapports` : `EnTeteRacine` puis `OngletsTel`, y = 56) ;
 * - `PageHeader` colle sous l'en-tête au défilement (ci-dessous) ;
 * - le `<main>` réserve leur hauteur au défilement vers une ancre ou un focus (`AppShell`, `scroll-pt-12`).
 *
 * La rangée porte son fond plein et son filet bas (maquette : « fond plein et filet, sans ombre »).
 */
export const ONGLETS_DE_PAGE = { 'data-onglets-de-page': '' } as const;

/**
 * TCK-2804 — sous `md`, un `PageHeader` dont l'emplacement `dessous` porte des onglets de page colle sous
 * l'en-tête du téléphone. C'est la RACINE qui colle, pas l'emplacement : un élément collant ne colle que
 * dans son bloc conteneur, et celui de l'emplacement est cette racine, haute des seuls onglets. La racine,
 * elle, est posée dans le conteneur de la page, qui défile. Ce qui reste de l'en-tête au téléphone colle
 * avec les onglets : le titre d'une page à onglets est dans l'en-tête de la coque (TCK-2617), et Rapports
 * masque le reste. Le fond plein couvre la boîte de la racine. Dès `md`, rien.
 */
const ONGLETS_COLLES_AU_TELEPHONE =
  'max-md:has-[[data-onglets-de-page]]:sticky max-md:has-[[data-onglets-de-page]]:top-(--haut-colle) max-md:has-[[data-onglets-de-page]]:z-20 max-md:has-[[data-onglets-de-page]]:bg-background';

/**
 * Clôture du 2026-12-04 (ADR-0142, amendement) — dans la console, ce qui colle porte 8 px de fond au-dessus des
 * onglets (maquettes `EcranConsole` : `sticky top-0 bg-background px-4 pt-2`) ; la coque, elle, retire sa marge haute.
 */
// Passe des briques (2026-12-04) — et ce fond est pleine largeur (`-mx-4 px-4`, le `sticky … px-4` des maquettes) :
// la rangée d'onglets, elle, reste dans la marge de la page (`SousNavigation`).
const ONGLETS_COLLES_DE_LA_CONSOLE =
  'max-md:has-[[data-onglets-de-page]]:pt-2 max-md:has-[[data-onglets-de-page]]:-mx-4 max-md:has-[[data-onglets-de-page]]:px-4';

/**
 * TCK-2687 — l'emplacement `dessous`, à 20 px de l'en-tête. TCK-2804 — à 0 sous `md` quand il porte des
 * onglets de page : l'en-tête n'y a pas de hauteur, et les 20 px descendaient les onglets sous la maquette.
 */
const DESSOUS_DE_L_EN_TETE = 'mt-5 max-md:has-[[data-onglets-de-page]]:mt-0';

/**
 * TCK-2687 — le fil d'Ariane de la maquette (`TeteDePage`, `chrome-app.tsx:300`) : 13 px
 * (`text-ui`), encre discrète, séparateur « › » (décoratif, tu aux lecteurs d'écran : la liste dit
 * déjà l'ordre), `mb-2` ; la page courante en encre douce, marquée `aria-current`.
 *
 * TCK-2617 — **dès `md` seulement** : il remplace le lien « ← Retour » des pages de détail au bureau
 * (et dans le rail, de 768 à 1023, sans quoi cette plage n'aurait ni flèche ni fil) ; au téléphone,
 * c'est la flèche de l'en-tête de la coque (la maquette « Page de détail » n'y a pas de fil). Exporté :
 * une page de détail sans `PageHeader` (`LeaseDetail`) le pose elle-même.
 */
export function FilDAriane({
  label,
  etapes,
  className,
  forme,
}: {
  readonly label: string;
  readonly etapes: readonly EtapeDuFil[];
  readonly className?: string;
  /** ADR-0142 (amendement du 2026-12-03) — `console` : lien `primary` en 500, chevron au lieu de « › ». */
  readonly forme?: 'console';
}) {
  const console_ = forme === 'console';
  return (
    // `data-fil-de-console` : la coque de la console lit sa présence pour remonter le haut du contenu (fil à 21,6 px).
    <nav aria-label={label} className={cn('mb-2 max-md:hidden', className)} data-fil-de-console={console_ ? '' : undefined}>
      <ol className="flex flex-wrap items-center gap-1.5 text-ui text-muted-foreground">
        {etapes.map((etape, i) => {
          const derniere = i === etapes.length - 1;
          return (
            <li key={i} className="flex items-center gap-1.5">
              {i > 0 ? (
                console_ ? <ChevronRight className="size-3.5 stroke-2" aria-hidden="true" /> : <span aria-hidden="true">›</span>
              ) : null}
              {derniere || !etape.href ? (
                // Passe des briques (2026-12-04) — sous la forme `console`, la page courante reste à l'encre discrète du
                // fil (`f10-credits`, `TetePortefeuille` : « Crédits › Dakar Immo », seul fil à chevron des maquettes).
                <span className={derniere ? (console_ ? undefined : 'text-encre-douce') : undefined} aria-current={derniere ? 'page' : undefined}>
                  {etape.label}
                </span>
              ) : (
                <Link href={etape.href} className={console_ ? 'font-medium text-primary hover:underline' : 'hover:text-foreground hover:underline'}>
                  {etape.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export type { EtapeDuFil, PageHeaderProps };
