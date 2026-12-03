'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/brand/Logo';
import {
  queueCountQueryOptions,
  type SuperAdminQueueKey,
} from '@/lib/queries/super-admin-queues';
import {
  autorisationDepuis,
  consolePour,
  routeDeConsole,
  type EntreeDeConsole,
} from '@/lib/navigation/inventaire-console';
import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';

/**
 * TCK-3035 (ADR-0142) — la colonne n'a plus de liste à elle : elle rend l'inventaire de la console
 * (`@/lib/navigation/inventaire-console`), filtré par les gestes de l'opérateur. Ses titres de groupe sont les six
 * familles ; les onglets d'une entrée (Rapports, Mise en avant, Référentiels, Collecte, Santé, Paramètres) sont
 * rendus en enfants indentés tant que la coque de TCK-3036 n'est pas là.
 *
 * L'entrée ALLUMÉE est celle qui sert la route courante, résolue par motif dans l'inventaire (`routeDeConsole`) —
 * plus par préfixe d'`href` (TCK-377) : « Annonces » du Radar (`/super-admin/radar`) s'allumerait sinon sur toutes
 * les pages du Radar, et « Référentiels » resterait éteinte sur `/geo` et `/enums`. Le parent reste allumé sous son
 * onglet actif : le fil visuel voulu par TCK-377.
 */

interface SuperAdminSidebarProps {
  className?: string;
  onNavigate?: () => void;
}

/**
 * Distinct sidebar for the super-admin area (TCK-145) : surface sombre + accent ocre, pour que
 * le contexte cross-tenant ne se confonde jamais avec le `(dashboard)` agence.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────
 * TCK-358 — la surface reste sombre, la palette Tailwind brute disparaît
 * ────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Cette barre portait 16 utilitaires `stone-*` / `amber-*` en dur. Les remplacer par des jetons
 * clairs aurait éteint la distinction ; en inventer un jeu parallèle (`--console-sidebar-*`)
 * aurait rouvert exactement le doublon de vocabulaire que `scripts/check-app-tokens.mjs` a
 * fermé sur `--app-*`.
 *
 * La barre porte donc la classe `dark` : `globals.css` y redéfinit déjà `--sidebar`,
 * `--sidebar-foreground`, `--sidebar-primary` et leurs voisins sur la rampe sombre. Un seul
 * vocabulaire, une seule source de valeurs, et un effet de bord qui était un défaut avant :
 * toute primitive shadcn montée ici hérite maintenant du thème sombre au lieu de rendre en
 * clair sur fond sombre. `SuperAdminTopbar` et le `SheetContent` mobile de `SuperAdminShell`
 * suivent le même mécanisme.
 *
 * ⚠ La classe `dark` n'est PAS le mode sombre de l'utilisateur : c'est une surface
 * délibérément sombre en permanence. Basculer le thème global ne la change pas — c'est voulu.
 *
 * ⚠ L'entrée ACTIVE est une pastille pleine (`bg-sidebar-primary`), pas un fond teinté. La
 * traduction littérale de l'ancien fond ambre 500 à 15 % + encre ambre 200 aurait donné du
 * terracotta sur
 * du terracotta à 20 % : **3,59:1**, sous le plancher AA de 4,5:1 pour du texte normal. Le plein
 * mesure 5,31:1 (encre `--sidebar-primary-foreground` sur `--sidebar-primary`).
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────
 * TCK-359 — LES MESURES DE CETTE BARRE VIVENT ICI, ET NULLE PART AILLEURS
 * ────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Ce fichier a porté DEUX nombres contradictoires pour la MÊME paire — 8,08:1 dans ce docblock,
 * 7,91:1 dans le commentaire du libellé de groupe, tous deux écrits le même jour. Le second était
 * faux, et il n'était pas décoratif : il ancrait une consigne opérationnelle (« ne pas redescendre
 * sous 70 % »), donc il faisait croire à 0,17 de marge en moins qu'il n'y en a. *Deux endroits qui
 * portent le même chiffre finissent par en porter deux différents* — le chiffre est donc écrit une
 * seule fois, ici, et les commentaires de rendu renvoient à ce bloc sans le recopier.
 *
 * Recalculé le 2026-08-27 (WCAG 2.x, composition alpha en sRGB avant le calcul), contexte `dark` :
 *
 *   libellé de groupe   `--sidebar-foreground` @70 % / `--sidebar`  ....  8,0781:1
 *   item inactif        `--sidebar-foreground` @85 % / `--sidebar`  ....  11,27:1
 *   sous-item & retour  `--sidebar-foreground` @80 % / `--sidebar`  ....  10,13:1
 *   survol              `--sidebar-accent-foreground` / `--sidebar-accent`   12,53:1
 *   item actif & badge  `--sidebar-primary-foreground` / `--sidebar-primary`  5,31:1
 *   sous-item actif     idem sur `--sidebar-primary`@90 % aplati sur `--sidebar`  4,60:1
 *   eyebrow             `--sidebar-primary` / `--sidebar`  ...............  4,83:1
 *   titre               `--sidebar-foreground` / `--sidebar`  ............  15,16:1
 *
 * Le relevé complet du shell (topbar, onglets, tables, anneaux) est dans les notes
 * d'implémentation de TCK-359.
 */
export function SuperAdminSidebar({ className, onNavigate }: SuperAdminSidebarProps) {
  const pathname = usePathname();
  const t = useTranslations('nav.superAdmin');
  const tCommon = useTranslations('common');
  const tFamilles = useTranslations('nav.superAdmin.familles');
  const { can } = usePlatformAbilities();
  // Les seules entrées du niveau : une entrée filtrée n'est pas montée, donc sa pastille ne lance aucune requête.
  const familles = consolePour(autorisationDepuis(can));
  const route = routeDeConsole(pathname);

  return (
    <aside
      className={cn(
        'dark flex h-full w-64 shrink-0 flex-col overflow-hidden bg-sidebar text-sm text-sidebar-foreground',
        className,
      )}
    >
      <div className="shrink-0 px-5 pb-4 pt-6">
        {/* TCK-621 — dans le tiroir, la barre haute (et sa marque) est recouverte : le logo y revient.
            À partir de `md`, la barre est visible au-dessus, et il ferait doublon. */}
        <Link
          href="/super-admin"
          onClick={onNavigate}
          className="-mx-1 mb-4 inline-flex rounded-md px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
        >
          <Logo nom={tCommon('appName')} />
        </Link>
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-sidebar-primary">{t('eyebrow')}</p>
        <p className="mt-1 text-base font-semibold text-sidebar-foreground">{t('title')}</p>
      </div>
      <nav
        aria-label={t('ariaNav')}
        className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 pb-5 pt-1 [scrollbar-gutter:stable] [scrollbar-width:thin]"
      >
        {familles.map((famille) => (
          <div key={famille.id} className="space-y-1">
            {/*
              TCK-359 — le libellé de groupe doit tenir 4,5:1 sur le fond de la barre ; `stone-500`
              (3,65:1) échouait. L'opacité de 70 % n'est pas un réglage d'œil : elle est mesurée,
              et le chiffre est dans le docblock du composant — un seul endroit, délibérément.
              Ne pas la redescendre sans y refaire la mesure.
            */}
            <p className="px-3 pb-1 text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-sidebar-foreground/70">
              {tFamilles(famille.cleLibelle)}
            </p>
            {famille.entrees.map((entree) => (
              <SuperAdminNavItem
                key={entree.id}
                entree={entree}
                pathname={pathname}
                active={route?.entree.id === entree.id}
                ongletActif={route?.entree.id === entree.id ? (route.onglet?.href ?? null) : null}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        ))}
      </nav>
      <div className="shrink-0 border-t border-sidebar-border px-3 py-3">
        <Link
          href="/app"
          onClick={onNavigate}
          className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{t('backToPersonal')}</span>
        </Link>
      </div>
    </aside>
  );
}

function SuperAdminNavItem({
  entree,
  pathname,
  active,
  ongletActif,
  onNavigate,
}: {
  entree: EntreeDeConsole;
  pathname: string | null;
  active: boolean;
  ongletActif: string | null;
  onNavigate?: () => void;
}) {
  // Une entrée à onglets porte la page courante sur l'onglet, pas sur elle (deux liens vers le même `href`).
  const current = !entree.onglets?.length && pathname === entree.href;
  const Icon = entree.icone;
  const badge = useNavBadge(entree.compteur);
  const t = useTranslations('nav.superAdmin');
  const tItems = useTranslations('nav.superAdmin.items');

  return (
    <div className="space-y-1">
      <Link
        href={entree.href}
        onClick={onNavigate}
        aria-current={current ? 'page' : undefined}
        className={cn(
          'flex items-center gap-3 rounded-md px-3 py-2 transition-colors',
          // TCK-359 — anneau de focus explicite : sur une surface sombre le contour par défaut
          // du navigateur est quasi invisible. `ring-ring` = jeton `--ring`, jamais un hex.
          //
          // ⚠ `ring-offset-2 ring-offset-sidebar` n'est PAS cosmétique. En contexte `dark`,
          // `--ring` et `--sidebar-primary` sont le même octet (#c87a52) : sans liseré, focaliser
          // l'entrée ACTIVE — celle que l'utilisateur clavier atteint en premier, `aria-current` —
          // peint un anneau de la couleur EXACTE de la pastille, soit 1,00:1. Le liseré de 2 px en
          // `--sidebar` rétablit 4,83:1 des deux côtés (liseré/pastille et anneau/liseré). Sur les
          // entrées non actives il est invisible par construction : sa couleur est celle du fond.
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          'focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar',
          active
            ? 'bg-sidebar-primary font-semibold text-sidebar-primary-foreground'
            : 'text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
        )}
      >
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate">{tItems(entree.cleLibelle)}</span>
        {badge && badge > 0 ? (
          <span
            aria-label={t('pendingBadge', { count: badge })}
            className="inline-flex min-w-5 items-center justify-center rounded-full bg-sidebar-primary px-1.5 text-[0.6875rem] font-semibold text-sidebar-primary-foreground"
          >
            {badge > 99 ? '99+' : badge}
          </span>
        ) : null}
      </Link>
      {entree.onglets?.length ? (
        <div className="ml-5 space-y-1 border-l border-sidebar-border pl-2">
          {entree.onglets.map((child) => {
            const childActive = ongletActif === child.href;
            const ChildIcon = child.icone;

            return (
              <Link
                key={child.href}
                href={child.href}
                onClick={onNavigate}
                aria-current={childActive ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors',
                  // Même raison que l'entrée parente : la pastille active porte `--sidebar-primary`,
                  // qui EST `--ring` en contexte `dark`. Cf. le commentaire ci-dessus.
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  'focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar',
                  childActive
                    ? 'bg-sidebar-primary/90 font-semibold text-sidebar-primary-foreground'
                    : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                )}
              >
                <ChildIcon className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{tItems(child.cleLibelle)}</span>
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}


/**
 * TCK-268 / TCK-360 — Live badge counts for sidebar entries that surface a backlog.
 *
 * La cadence reste généreuse (60 s) pour que la barre latérale ne devienne pas un cron serré ;
 * les écrans de décision invalident la même clé de cache et rafraîchissent donc le badge
 * immédiatement, sans attendre le prochain tour.
 *
 * ⚠ Un seul `useQuery` ici, pas un par file : ce hook est appelé pour CHAQUE entrée de menu, et
 * les règles des hooks interdisent d'en appeler un nombre variable. C'est `enabled` qui décide.
 */
function useNavBadge(badgeKey?: SuperAdminQueueKey): number | null {
  const fallback: SuperAdminQueueKey = 'upgrade-requests-pending';
  const options = queueCountQueryOptions(badgeKey ?? fallback);

  const { data } = useQuery({
    ...options,
    queryKey: badgeKey ? options.queryKey : ['super-admin', 'nav-badge', 'disabled'],
    enabled: Boolean(badgeKey),
  });

  return badgeKey ? (data ?? null) : null;
}
