'use client';

import { useId } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, ChevronsUpDown, ExternalLink, KeyRound, LogOut, UserRound } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { PastilleDeNiveau } from '@/components/admin/super/briques/PastilleDeNiveau';
import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/context/AuthContext';
import { useChangementDeLangue } from '@/hooks/useChangementDeLangue';
import { useQuery } from '@tanstack/react-query';
import { LOCALES, LOCALE_LABELS, LOCALE_SHORT, type Locale } from '@/i18n/config';
import { hrefLocalise } from '@/i18n/navigation';
import { espacesAProposer } from '@/lib/espaces';
import { initialesDe, libelleDe } from '@/lib/identite';
import { CLE_ESPACES_DU_COMPTE, fetchEspacesDuCompte } from '@/lib/queries/super-admin-coque';
import { cn } from '@/lib/utils';
import { PROFILE_TYPES } from '@/types/profile';
import type { User } from '@/types/user';
import { FOCUS_RING, FOCUS_RING_RENTRANT } from '../styles-de-la-barre';

/**
 * TCK-3036 (ADR-0142 § 8, décision 11 de l'audit 08) — le compte de l'opérateur dans la console : nom, e-mail, NIVEAU
 * (pastille et phrase d'aide de `superAdmin.operatorLevels`), langue, « Ma double authentification », « Ouvrir mon
 * espace Takussan · <espace> » seulement pour un compte qui a un espace, « Déconnexion ». Plus d'« Administration »,
 * de « Retour à l'espace perso » ni de « Mon profil » : la console ne renvoie pas vers `/app` par son menu, sauf
 * vers l'espace de l'opérateur, nommé.
 *
 * Deux formes, un contenu : le menu du pied de la colonne (bureau, `MenuDuCompteDeConsole`) et le pied de la feuille
 * « Menu » du téléphone (`LignesDuCompte taille="pouce"`).
 */

/** La page de la double authentification de l'opérateur : celle de son compte (`/app/profile/security`). */
export const HREF_DOUBLE_AUTHENTIFICATION = '/app/profile/security';

/**
 * L'espace Takussan de l'opérateur, s'il en a un : son espace actif s'il est hors plateforme, sinon le premier.
 * Source : celle de la barre de `/app` (`useMenuDeLEspace` → `useMyProfiles`, `GET /api/me/profiles`, même clé, lue par `fetchEspacesDuCompte`). Aucun profil
 * d'espace : `null`, et l'entrée n'est pas rendue.
 */
export function useEspaceTakussan(): { readonly nom: string } | null {
  const t = useTranslations('nav.superAdmin.coque.compte.typesDEspace');
  const { user } = useAuth();
  const { data } = useQuery({ queryKey: CLE_ESPACES_DU_COMPTE, queryFn: fetchEspacesDuCompte, enabled: !!user, staleTime: 30_000 });
  const types: readonly string[] = PROFILE_TYPES;
  const profils = (data?.data ?? []).filter((p) => types.includes(p.type));
  if (profils.length === 0) return null;
  const actif = data?.meta.active_profile_id ?? null;
  const proposes = espacesAProposer(profils, actif);
  const retenu = proposes.find((p) => p.id === actif) ?? proposes[0]!;
  return { nom: retenu.agency?.name ?? t(retenu.type) };
}

export function AvatarDeLOperateur({ user, className }: { readonly user: User; readonly className?: string }) {
  const initiales = initialesDe(user);
  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-accent/15 font-semibold text-accent', className)}
    >
      {initiales ?? <UserRound className="size-1/2" aria-hidden="true" />}
    </span>
  );
}

interface LignesDuCompteProps {
  readonly taille: 'bureau' | 'pouce';
  /** Appelé avant une navigation ou un changement de langue : le menu ou la feuille se referme. */
  readonly fermer: () => void;
}

/** Langue, double authentification, espace, déconnexion — les lignes communes du menu et de la feuille. */
export function LignesDuCompte({ taille, fermer }: LignesDuCompteProps) {
  const t = useTranslations('nav.superAdmin.coque.compte');
  const tNav = useTranslations('nav');
  const router = useRouter();
  const { logout } = useAuth();
  const locale = useLocale() as Locale;
  const langue = useChangementDeLangue();
  const espace = useEspaceTakussan();
  const idLangue = useId();
  const pouce = taille === 'pouce';
  const ligne = cn(
    'flex w-full items-center gap-3 text-left',
    pouce ? 'h-11 text-corps' : 'h-[2.5rem] rounded-md px-4 text-[0.875rem] hover:bg-muted/60',
    FOCUS_RING_RENTRANT,
  );
  const icone = pouce ? 'size-[1.125rem] shrink-0 text-muted-foreground' : 'size-[1rem] shrink-0 text-muted-foreground';

  return (
    <>
      <div className={cn('flex items-center gap-3', pouce ? 'h-11 text-corps' : 'h-[2.5rem] px-4 text-[0.875rem]')}>
        <span id={idLangue} className="min-w-0 flex-1">
          {t('langue')}
        </span>
        <div role="group" aria-labelledby={idLangue} className={cn('inline-flex shrink-0 rounded-md bg-muted p-0.5 font-medium', pouce ? 'text-ui' : 'text-[0.75rem]')}>
          {LOCALES.map((code) => (
            <button
              key={code}
              type="button"
              lang={code}
              aria-pressed={code === locale}
              aria-label={LOCALE_LABELS[code]}
              disabled={langue.enCours}
              onClick={() => {
                if (code === locale) return;
                fermer();
                langue.choisir(code);
              }}
              className={cn(
                'rounded-[0.3125rem] text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm disabled:opacity-50',
                pouce ? 'px-2.5 py-1 leading-normal' : 'px-2 py-0.5',
                FOCUS_RING,
              )}
            >
              {LOCALE_SHORT[code]}
            </button>
          ))}
        </div>
      </div>
      <Link href={HREF_DOUBLE_AUTHENTIFICATION} onClick={fermer} className={ligne} data-slot="double-authentification">
        <KeyRound className={icone} strokeWidth={1.6} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{t('doubleAuthentification')}</span>
        {pouce ? <ChevronRight className="size-4 shrink-0 stroke-2 text-muted-foreground" aria-hidden="true" /> : null}
      </Link>
      {espace ? (
        <Link href="/app" onClick={fermer} className={ligne} data-slot="ouvrir-mon-espace">
          <ExternalLink className={icone} strokeWidth={1.6} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{t('ouvrirEspaceNomme', { espace: espace.nom })}</span>
        </Link>
      ) : null}
      <div className={cn(!pouce && 'mt-1.5 border-t border-border pt-1.5')}>
      <button
        type="button"
        className={cn(ligne, pouce && 'text-destructive')}
        onClick={() => {
          fermer();
          // TCK-509 / TCK-633 (AC3) — comme `UserMenu` : cookie ET jeton tombent ensemble, puis l'accueil public.
          void logout().then(() => router.replace(hrefLocalise('/', locale)));
        }}
      >
        <LogOut className={cn(icone, pouce && 'text-destructive')} strokeWidth={1.6} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{tNav('logout')}</span>
      </button>
      </div>
    </>
  );
}

/** Le niveau dit en clair : la pastille, puis la phrase d'aide déjà écrite. */
export function NiveauDeLOperateur({ className }: { readonly className?: string }) {
  const { level } = usePlatformAbilities();
  const t = useTranslations('superAdmin.operatorLevels');
  if (!level) return null;
  return (
    <div className={cn('rounded-lg bg-muted/60 p-3', className)} data-slot="niveau-de-l-operateur">
      <PastilleDeNiveau niveau={level} />
      <p className="mt-1.5 text-[0.75rem] leading-[1.45] text-encre-douce">{t(`${level}.hint`)}</p>
    </div>
  );
}

interface MenuDuCompteDeConsoleProps {
  readonly user: User;
  readonly ouvert: boolean;
  readonly onOuvertChange: (ouvert: boolean) => void;
}

/**
 * Le pied de la colonne (K7) et son menu (K8) : avatar, nom, pastille du niveau, chevrons ; le menu de 330 px s'ouvre
 * au-dessus du pied, décalé de 8 px.
 */
export function MenuDuCompteDeConsole({ user, ouvert, onOuvertChange }: MenuDuCompteDeConsoleProps) {
  const t = useTranslations('nav.superAdmin.coque.compte');
  const tNav = useTranslations('nav');
  const { level } = usePlatformAbilities();
  const libelle = libelleDe(user) ?? tNav('accountFallback');
  return (
    <Popover open={ouvert} onOpenChange={(o) => onOuvertChange(o)}>
      <PopoverTrigger
        aria-label={t('menuDe', { nom: libelle })}
        className={cn('flex h-[3.75rem] w-full shrink-0 items-center gap-2.5 border-t border-border px-3 text-left hover:bg-muted/40', FOCUS_RING_RENTRANT)}
        data-slot="pied-de-la-colonne"
      >
        <AvatarDeLOperateur user={user} className="size-[2rem] text-[0.75rem]" />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-ui font-semibold text-foreground">{libelle}</span>
          {level ? <PastilleDeNiveau niveau={level} className="mt-1" /> : null}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 stroke-2 text-muted-foreground" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        alignOffset={8}
        data-slot="menu-du-compte"
        className="w-[20.625rem] overflow-hidden rounded-xl border border-border bg-card p-0 text-foreground shadow-[0_16px_40px_-16px_color-mix(in_oklab,var(--shadow-color)_45%,transparent)] ring-0"
      >
        <div className="flex items-start gap-3 px-4 pt-4 pb-3">
          <AvatarDeLOperateur user={user} className="size-[2.5rem] text-[0.875rem]" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-corps font-semibold">{libelle}</p>
            {user.email ? <p className="truncate text-ui text-muted-foreground">{user.email}</p> : null}
          </div>
        </div>
        <NiveauDeLOperateur className="mx-4 mb-3" />
        <div className="border-t border-border py-1.5">
          <LignesDuCompte taille="bureau" fermer={() => onOuvertChange(false)} />
        </div>
      </PopoverContent>
    </Popover>
  );
}
