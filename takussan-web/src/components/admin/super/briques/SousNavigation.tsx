'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { ONGLETS_DE_PAGE } from '@/components/console/PageHeader';
import {
  ongletsDe,
  routeDeConsole,
  type GesteDeConsole,
  type PageInventoriee,
} from '@/lib/navigation/inventaire-console';
import { cn } from '@/lib/utils';

import { useAutorisation } from './Geste';

interface SousNavigationProps {
  /**
   * Les onglets, par leur `href` dans l'inventaire, dans l'ordre voulu. Absent : les onglets de l'entrée de la page
   * courante (Santé, Paramètres, Référentiels, Rapports, Mise en avant…) — le cas ordinaire.
   *
   * Donné, chaque `href` est celui d'une ENTRÉE (onglet = l'entrée entière, ses onglets et ses fiches compris :
   * « Collecte » reste courante sur `/radar/targets/revisions`) ou celui d'un ONGLET qui n'est pas le premier de son
   * entrée (onglet = ses seules pages : « Cibles »). Le libellé et le geste se lisent dans l'inventaire : la liste ne
   * porte que des adresses, jamais un geste.
   */
  readonly onglets?: readonly string[];
  /** Un compteur ou un point par onglet, rendu DANS son lien après le libellé (`href` → nœud). Facultatif. */
  readonly pastilles?: Readonly<Partial<Record<string, ReactNode>>>;
  /** Le nom de la rangée pour les lecteurs d'écran, déjà traduit. Défaut : « Pages : <entrée> ». */
  readonly aria?: string;
  readonly className?: string;
}

interface Onglet {
  readonly href: string;
  readonly cleLibelle: string;
  readonly geste: GesteDeConsole;
  /** Plus petit = plus précis : un onglet l'emporte sur l'entrée qui le contient. */
  readonly precision: 0 | 1;
  readonly contient: (page: PageInventoriee) => boolean;
}

function ongletParHref(href: string): Onglet {
  const page = routeDeConsole(href);
  if (page === null || page.motif !== href) {
    throw new Error(`SousNavigation : « ${href} » n'est pas une page de l'inventaire de la console.`);
  }
  const { entree, onglet } = page;
  if (href === entree.href) {
    return { href, cleLibelle: entree.cleLibelle, geste: entree.geste, precision: 1, contient: (p) => p.entree.id === entree.id };
  }
  if (onglet === null) {
    throw new Error(`SousNavigation : « ${href} » n'est ni une entrée ni un onglet de l'inventaire.`);
  }
  return { href, cleLibelle: onglet.cleLibelle, geste: onglet.geste, precision: 0, contient: (p) => p.onglet?.href === href };
}

/**
 * TCK-3037 (ADR-0142 § 2, § 4) — **les onglets de page de la console** : un onglet = une route (partageable,
 * l'historique les suit), filtrés par geste — un onglet que le niveau n'ouvre pas n'est pas rendu.
 *
 * La primitive est celle des onglets soulignés de `/app` (`OngletsDesRapports`) : marquée `ONGLETS_DE_PAGE`, posée
 * dans l'emplacement `dessous` de `PageHeader` (ou par `PageDeConsole`, prop `sousNavigation`), elle colle sous
 * l'en-tête au téléphone et y défile horizontalement, 33 px d'appui par onglet (la rangée des maquettes).
 *
 * Elle LIT l'inventaire (`@/lib/navigation/inventaire-console`) : aucune liste de liens ni de gestes ici. Moins de
 * deux onglets ouverts : rien — une rangée d'un seul onglet ne mène nulle part.
 *
 * ```tsx
 * <PageHeader title={t('title')} dessous={<SousNavigation />} />          // les onglets de l'entrée courante
 * <SousNavigation onglets={[…]} pastilles={{ '/super-admin/radar/advertisers': <Pastille n={3} /> }} />
 * ```
 */
export function SousNavigation({ onglets, pastilles, aria, className }: SousNavigationProps) {
  const t = useTranslations('nav.superAdmin.items');
  const tBriques = useTranslations('superAdmin.briques.sousNavigation');
  const peut = useAutorisation();
  const courante = routeDeConsole(usePathname());

  const tous: readonly Onglet[] = onglets
    ? onglets.map(ongletParHref)
    : courante
      ? ongletsDe(courante.entree, () => true).map((o) => ({
          href: o.href,
          cleLibelle: o.cleLibelle,
          geste: o.geste,
          precision: 0 as const,
          contient: (p: PageInventoriee) => p.onglet?.href === o.href,
        }))
      : [];
  const ouverts = tous.filter((o) => peut(o.geste));
  if (ouverts.length < 2) return null;

  // L'onglet courant : le plus précis qui contient la page affichée.
  const actif = courante
    ? [...ouverts].filter((o) => o.contient(courante)).sort((a, b) => a.precision - b.precision)[0]?.href
    : undefined;

  return (
    // Coque gelée (2026-12-04, ADR-0142) — le FILET et le fond passent sur une enveloppe, hors du conteneur de
    // défilement : la rangée peut alors porter, au téléphone, un remplissage vertical compensé par une marge négative
    // (8 px au-dessus, dans le `pt-2` de la racine collante de `PageHeader` ; 3 px au-dessous, à cheval sur le filet).
    // La cible de chaque onglet y monte à 44 px (son `::before`, dans le remplissage : ni rogné, ni débordant), la
    // hauteur visible reste celle de la maquette (33 + 1 de filet), et rien ne déborde verticalement.
    <div
      data-testid="sous-navigation"
      {...ONGLETS_DE_PAGE}
      className={cn(
        // Passe des briques (2026-12-04) — la rangée des maquettes des familles 9 à 12 et des alertes (72 rangées au
        // téléphone, 173 au bureau) : dans la marge de la page (x 16, 358 px au téléphone), filet compris, `gap-6`
        // (24 px ; 21,6 au bureau). La famille 13 (34 rangées : pleine largeur, `px-4`, `gap-5`) est l'écart accepté
        // (ADR-0142). Le fond plein qui colle au téléphone est celui de la racine de `PageHeader`, pleine largeur.
        'border-b border-border max-md:bg-background',
        className,
      )}
    >
      <nav
        aria-label={aria ?? tBriques('aria', { entree: courante ? t(courante.entree.cleLibelle) : '' })}
        className="flex gap-6 overflow-x-auto [scrollbar-width:none] max-md:-mt-2 max-md:-mb-0.75 max-md:pt-2 max-md:pb-0.75"
      >
        {ouverts.map(({ href, cleLibelle }) => {
          const estActif = href === actif;
          return (
            <Link
              key={href}
              href={href}
              data-onglet={href}
              aria-current={estActif ? 'page' : undefined}
              className={cn(
                // Passe des briques (2026-12-04, ADR-0142 amendement « les onglets de page : une seule forme ») — la
                // forme des maquettes à toute largeur : 14 px, `pb-3` (33 px au téléphone, 72 des 106 rangées relevées ;
                // 31,8 au bureau, 173 rangées).
                'relative inline-flex flex-none items-center gap-1.5 rounded-sm pb-3 text-onglet font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring',
                // Coque gelée — au téléphone, la cible est de 44 px : 8 au-dessus + 33 dessinés + 3 au-dessous.
                'max-md:before:absolute max-md:before:inset-x-0 max-md:before:-top-2 max-md:before:-bottom-0.75',
                // Le trait de l'onglet courant : 1 px au-dessus du filet. C'est ce que rendait `after:-bottom-px after:h-0.5`
                // (comme la maquette) : sa moitié basse tombait dans le filet, hors de la boîte de remplissage, rognée
                // — et c'est elle qui faisait défiler la rangée d'1 px en hauteur (34 contre 33).
                estActif
                  ? 'text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-primary'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t(cleLibelle)}
              {pastilles?.[href] ?? null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
