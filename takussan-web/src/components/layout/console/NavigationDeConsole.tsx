'use client';

import type { MouseEvent } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { SymboleTakussan } from '@/components/brand/Logo';
import type { FamilleDeConsole, IdDeFamille } from '@/lib/navigation/inventaire-console';
import { cn } from '@/lib/utils';
import type { User } from '@/types/user';
import { FOCUS_RING, FOCUS_RING_RENTRANT } from '../styles-de-la-barre';
import { MenuDuCompteDeConsole } from './CompteDeConsole';
import { useAnnoncesEnDiffusion, useReponsesALireDuRadar, type EtatDeSante } from './donnees-de-la-coque'; // TCK-3061 — point des réponses à lire ; TCK-3055 — point des annonces en diffusion

/**
 * TCK-3036 (ADR-0142 § 1, maquette `console-coque` a=c) — la navigation de bureau de la console, en Lin et à DEUX
 * niveaux : le RAIL des familles (56 px, `muted`) et la COLONNE de la famille vue (224 px, `card`) — tête « TAKUSSAN »
 * + « Console », « Aller à… ⌘ K », titre de la famille, ses pages, pied du compte et du niveau.
 *
 * Plus de surface sombre (`dark`) : la distinction console / `/app` tient au liseré, à la pastille « Console » et à
 * la structure (décision 1a).
 *
 * Les cotes de la maquette en px FIXES (`w-[56px]`, `text-[13px]`, `h-[32px]`) sont écrites en `rem` calculés hors de
 * l'échelle ×0,9 (ADR-0106 § 3) : `3.5rem`, `text-ui`, `2rem` rendent la même taille à 1440. Ses classes de jetons
 * (`gap-2.5`, `px-2`) restent des jetons, que la densité réduit des deux côtés.
 *
 * Les entrées à onglets ne montrent que l'entrée : l'onglet se choisit dans la page (`SousNavigation`, TCK-3037), et
 * reste atteignable par « Aller à ». La colonne tient donc sous le pli à 900 px pour toute famille (AC1).
 */

/** Les entrées dont la pastille n'est montrée qu'au téléphone. */
// TCK-3065 — vide : « Annonces » porte désormais dans la colonne son propre compte, « À relire » (`stages.extracted`).
const COMPTE_AU_TELEPHONE_SEULEMENT: ReadonlySet<string> = new Set<string>([]);

/** Le compte d'une pastille : `99+` au-delà. */
export function compteAffiche(n: number): string {
  return n > 99 ? '99+' : String(n);
}

interface RailProps {
  readonly familles: readonly FamilleDeConsole[];
  /** La famille de la page courante : celle qui est « active ». */
  readonly familleActive: IdDeFamille | null;
  /** La famille montrée par la colonne (ou le panneau) : celle qu'on vient de choisir. */
  readonly familleVue: IdDeFamille | null;
  readonly comptes: ReadonlyMap<string, number>;
  readonly sante: EtatDeSante | null;
  readonly onChoisir: (famille: IdDeFamille) => void;
}

/** K2 — le rail : une case par famille du niveau, la famille vue en `card` cernée, et le point de travail. */
export function RailDeConsole({ familles, familleActive, familleVue, comptes, sante, onChoisir }: RailProps) {
  const t = useTranslations('nav.superAdmin');
  const tCoque = useTranslations('nav.superAdmin.coque');
  return (
    <nav
      aria-label={tCoque('familles')}
      data-slot="rail-de-la-console"
      className="flex w-[3.5rem] shrink-0 flex-col items-center border-r border-border bg-muted"
    >
      <span className="flex h-[3.25rem] shrink-0 items-center justify-center" aria-hidden="true">
        <SymboleTakussan ton="encre" className="h-[1.25rem] w-[1.75rem]" />
      </span>
      <ul className="flex flex-col items-center gap-1 pt-1">
        {familles.map((famille) => {
          const vue = famille.id === familleVue;
          const Icone = famille.icone;
          const degradee = famille.id === 'plateforme' && sante === 'degradee';
          const travail = famille.entrees.some((e) => (comptes.get(e.id) ?? 0) > 0);
          return (
            <li key={famille.id}>
              <button
                type="button"
                onClick={() => onChoisir(famille.id)}
                aria-pressed={vue}
                aria-current={famille.id === familleActive ? 'location' : undefined}
                data-famille={famille.id}
                className={cn(
                  'relative flex size-[3.125rem] flex-col items-center justify-center gap-[0.1875rem] rounded-lg',
                  vue ? 'bg-card text-foreground shadow-[0_0_0_1px_var(--border)]' : 'text-muted-foreground hover:bg-card/60 hover:text-foreground',
                  FOCUS_RING,
                )}
              >
                <Icone className={cn('size-[1.1875rem]', vue && 'text-primary')} strokeWidth={1.6} aria-hidden="true" />
                <span className={cn('text-[0.625rem] leading-none', vue && 'font-semibold')}>{t(`familles.${famille.cleLibelle}`)}</span>
                {degradee ? (
                  <span
                    data-slot="point-de-sante"
                    data-etat="degradee"
                    className="absolute top-[0.4375rem] right-[0.5625rem] size-[0.4375rem] rounded-full bg-destructive text-background ring-2 ring-muted"
                  >
                    <span className="sr-only">{tCoque('santeDegradee')}</span>
                  </span>
                ) : travail ? (
                  <span
                    aria-hidden="true"
                    data-slot="point-de-travail"
                    className="absolute top-[0.4375rem] right-[0.5625rem] size-[0.4375rem] rounded-full bg-primary ring-2 ring-muted"
                  />
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

interface ColonneProps {
  readonly user: User;
  readonly famille: FamilleDeConsole | null;
  /** L'`id` de l'entrée de la page courante. */
  readonly entreeActive: string | null;
  readonly comptes: ReadonlyMap<string, number>;
  readonly sante: EtatDeSante | null;
  readonly raccourci: string;
  readonly onAllerA: () => void;
  /** Reçoit le clic du lien. */
  readonly onNavigate?: (evenement: MouseEvent<HTMLElement>) => void;
  readonly menuDuCompteOuvert: boolean;
  readonly onMenuDuCompte: (ouvert: boolean) => void;
  /** Le panneau superposé de la tablette n'a ni tête ni pied : le rail est à côté, le compte dans la colonne du bureau. */
  readonly forme?: 'colonne' | 'panneau';
  readonly className?: string;
}

/** K3 à K7 — la colonne de la famille vue. */
export function ColonneDeConsole({
  user,
  famille,
  entreeActive,
  comptes,
  sante,
  raccourci,
  onAllerA,
  onNavigate,
  menuDuCompteOuvert,
  onMenuDuCompte,
  forme = 'colonne',
  className,
}: ColonneProps) {
  const t = useTranslations('nav.superAdmin');
  const tCoque = useTranslations('nav.superAdmin.coque');
  const tCommun = useTranslations('common');
  const colonne = forme === 'colonne';
  const nomDeLaFamille = famille ? t(`familles.${famille.cleLibelle}`) : '';
  return (
    <aside
      data-slot={colonne ? 'colonne-de-la-console' : 'panneau-de-la-famille'}
      className={cn('flex w-[14rem] shrink-0 flex-col border-r border-border bg-card', className)}
    >
      {colonne ? (
        <div className="shrink-0 px-3 pb-2">
          {/* La marque garde son nom accessible d'origine (TCK-621) : « Takussan · Console ». */}
          <Link
            href="/super-admin"
            aria-label={t('topbarBrand')}
            onClick={onNavigate}
            className={cn('flex h-[3.25rem] items-center gap-2 rounded-md', FOCUS_RING)}
          >
            <span className="font-display text-ui leading-none font-semibold tracking-[0.14em] text-foreground uppercase">{tCommun('appName')}</span>
            <PastilleConsole />
          </Link>
          <button
            type="button"
            onClick={onAllerA}
            aria-label={tCoque('allerANom')}
            aria-keyshortcuts="Meta+K Control+K"
            data-slot="aller-a"
            className={cn(
              'flex h-[2rem] w-full items-center gap-2 rounded-md border border-border bg-background px-2.5 text-ui text-muted-foreground hover:text-foreground',
              FOCUS_RING,
            )}
          >
            <Search className="size-[0.9375rem] shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-left">{tCoque('allerA')}</span>
            <kbd className="rounded bg-muted px-1 font-sans text-legende text-muted-foreground">{raccourci}</kbd>
          </button>
        </div>
      ) : null}
      <div className={cn('min-h-0 flex-1 overflow-y-auto px-2', colonne ? 'pt-3' : 'pt-4')}>
        {famille ? (
          <nav aria-label={tCoque('pagesDeLaFamille', { famille: nomDeLaFamille })}>
            <h2 className="px-2 pb-2 font-display text-[0.9375rem] font-semibold tracking-[-0.01em] text-foreground">{nomDeLaFamille}</h2>
            <ul className="flex flex-col gap-px">
              {famille.entrees.map((entree) => {
                const active = entree.id === entreeActive;
                const Icone = entree.icone;
                const compte = COMPTE_AU_TELEPHONE_SEULEMENT.has(entree.id) ? 0 : (comptes.get(entree.id) ?? 0);
                const libelle = t(`items.${entree.cleLibelle}`);
                return (
                  <li key={entree.id}>
                    <Link
                      href={entree.href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      data-entree={entree.id}
                      className={cn(
                        'flex h-[2rem] items-center gap-2.5 rounded-md px-2 text-ui',
                        active ? 'bg-primary/10 font-medium text-foreground' : 'text-encre-douce hover:bg-foreground/5 hover:text-foreground',
                        FOCUS_RING_RENTRANT,
                      )}
                    >
                      <Icone
                        className={cn('size-[1rem] shrink-0', active ? 'text-primary' : 'text-muted-foreground')}
                        strokeWidth={1.6}
                        aria-hidden="true"
                      />
                      {/* Le libellé à sa largeur, la pastille ou le point repoussés à droite (`ml-auto`), comme la maquette. */}
                      <span className="min-w-0 truncate">{libelle}</span>
                      {/* TCK-3061 — « Annonceurs » : un point ambre tant qu'une réponse attend d'être lue. */}
                      {entree.id === 'annonceurs' ? <PointDesReponses /> : null}
                      {/* TCK-3055 — « Annonces » : un point tant qu'une annonce est en diffusion. */}
                      {entree.id === 'annonces' ? <PointDesAnnoncesEnDiffusion /> : null}
                      {/* TCK-3072 (AC2) — tout `ok` : le point est éteint ; il ne s'allume qu'en santé dégradée. */}
                      {entree.id === 'sante' && sante === 'degradee' ? (
                        <PointDeSante sante={sante} />
                      ) : compte > 0 ? (
                        // La pastille porte son chiffre elle-même, comme la maquette ; le nom lu (« 2023 en attente »)
                        // est son voisin `sr-only` (hors du flux) : un texte imbriqué dans la pastille faisait relever le
                        // chiffre, pas la pastille, et décalait l'appariement de la colonne (clôture de la fidélité).
                        <>
                          <span
                            aria-hidden="true"
                            data-slot="compte-de-la-ligne"
                            className={cn(
                              'ml-auto inline-flex h-[1.125rem] min-w-[1.125rem] shrink-0 items-center justify-center rounded-full px-1.5 text-legende leading-none font-semibold tabular-nums',
                              active ? 'bg-primary text-primary-foreground' : 'bg-primary/12 text-primary-deep',
                            )}
                          >
                            {compteAffiche(compte)}
                          </span>
                          <span className="sr-only">{t('pendingBadge', { count: compte })}</span>
                        </>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : null}
      </div>
      {colonne ? <MenuDuCompteDeConsole user={user} ouvert={menuDuCompteOuvert} onOuvertChange={onMenuDuCompte} /> : null}
    </aside>
  );
}

// TCK-3061 — le point ambre d'« Annonceurs » (`replies_to_read > 0`), nommé pour le lecteur d'écran.
function PointDesReponses() {
  const t = useTranslations('nav.superAdmin.coque');
  const n = useReponsesALireDuRadar();
  if (n <= 0) return null;
  return (
    <span data-slot="point-des-reponses" className="ml-auto inline-block size-2 shrink-0 rounded-full bg-warning">
      <span className="sr-only">{t('reponsesALire', { count: n })}</span>
    </span>
  );
}

// TCK-3055 — le point vert d'« Annonces » (au moins une annonce `live`), nommé pour le lecteur d'écran.
function PointDesAnnoncesEnDiffusion() {
  const t = useTranslations('nav.superAdmin.coque');
  const n = useAnnoncesEnDiffusion();
  if (n <= 0) return null;
  return (
    <span data-slot="point-des-annonces" className="ml-auto inline-block size-2 shrink-0 rounded-full bg-success">
      <span className="sr-only">{t('annoncesEnDiffusion', { count: n })}</span>
    </span>
  );
}

/** La pastille « Console » (K3, T1) : filet `primary/35`, encre `primary`, capitales. */
export function PastilleConsole({ className }: { readonly className?: string }) {
  const t = useTranslations('nav.superAdmin');
  return (
    <span
      aria-hidden="true"
      data-slot="pastille-console"
      className={cn(
        'inline-flex h-[1.125rem] shrink-0 items-center rounded-[0.25rem] border border-primary/35 px-1.5 text-[0.625rem] leading-none font-semibold tracking-[0.12em] text-primary uppercase',
        className,
      )}
    >
      {t('consoleBadge')}
    </span>
  );
}

/** Le point de santé (K6) : `success` ou `destructive`, nommé pour le lecteur d'écran. */
export function PointDeSante({ sante, className }: { readonly sante: EtatDeSante; readonly className?: string }) {
  const t = useTranslations('nav.superAdmin.coque');
  return (
    <span
      data-slot="point-de-sante"
      data-etat={sante}
      className={cn('ml-auto inline-block size-2 shrink-0 rounded-full', sante === 'ok' ? 'bg-success' : 'bg-destructive', className)}
    >
      <span className="sr-only">{sante === 'ok' ? t('santeOk') : t('santeDegradee')}</span>
    </span>
  );
}
