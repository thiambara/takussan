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
    <nav
      aria-label={aria ?? tBriques('aria', { entree: courante ? t(courante.entree.cleLibelle) : '' })}
      data-testid="sous-navigation"
      {...ONGLETS_DE_PAGE}
      className={cn(
        // Passe des briques (2026-12-04) — la rangée des maquettes des familles 9 à 12 et des alertes (72 rangées au
        // téléphone, 173 au bureau) : dans la marge de la page (x 16, 358 px au téléphone), filet compris, `gap-6`
        // (24 px ; 21,6 au bureau). La famille 13 (34 rangées : pleine largeur, `px-4`, `gap-5`) est l'écart accepté
        // (ADR-0142). Le fond plein qui colle au téléphone est celui de la racine de `PageHeader`, pleine largeur.
        'flex gap-6 overflow-x-auto border-b border-border [scrollbar-width:none] max-md:bg-background',
        className,
      )}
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
              // Passe des briques (2026-12-04, ADR-0142 amendement « les onglets de page : une seule forme ») — la forme
              // des maquettes à toute largeur : 14 px, `pb-3` (33 px au téléphone, 72 des 106 rangées relevées ; 31,8
              // au bureau, 173 rangées). La cible est la rangée dessinée, 33 px au téléphone (au-dessus des 24 px de
              // WCAG 2.5.8, sous les 44 d'avant) : un pseudo-élément de 44 px serait coupé par le défilement
              // horizontal de la rangée (`overflow-x-auto` rogne aussi la verticale) et la ferait défiler en hauteur
              // — mesuré. Écart accepté, ADR-0142 (passe des briques).
              'relative inline-flex flex-none items-center gap-1.5 rounded-sm pb-3 text-onglet font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring',
              estActif
                ? 'text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-primary'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t(cleLibelle)}
            {pastilles?.[href] ?? null}
          </Link>
        );
      })}
    </nav>
  );
}
