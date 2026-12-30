'use client';

import { useRouter } from 'next/navigation';
import { LogOut, ShieldCheck, UserCircle, UserRound } from 'lucide-react';
import type { User } from '@/types/user';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useSeDeconnecter } from '@/hooks/useSeDeconnecter';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { initialesDe, libelleDe, prenomDe } from '@/lib/identite';
import { entreeAdmin } from '@/lib/access/pages-admin';
import { useAccesAdminOuRepli } from '@/lib/access/acces-admin-contexte';

export interface UserMenuProps {
  readonly user: User;
  readonly className?: string;
  /**
   * Visual variant — `dark` inverts foreground colours for placement on a
   * dark topbar (used by the authenticated dashboard). `light` is the
   * default and pairs with a light surface.
   */
  readonly variant?: 'dark' | 'light';
}

/**
 * Reusable user menu dropdown rendered in the dashboard topbar and the
 * public header when the visitor is authenticated. Exposes profile +
 * admin shortcut + logout action.
 */
export function UserMenu({ user, className, variant = 'dark' }: UserMenuProps) {
  const router = useRouter();
  const seDeconnecter = useSeDeconnecter();
  const t = useTranslations('nav');
  const tAdmin = useTranslations('nav.admin');
  // TCK-633 (lot B) — l'entrée mène à la première page d'administration que le profil peut ouvrir
  // (`/app/agency/*` depuis TCK-649). Sans fournisseur (barre publique), le repli ne connaît pas le
  // `kind` : il ne propose que les pages qu'aucune agence ne refuse (fail-closed).
  const entree = entreeAdmin(useAccesAdminOuRepli({ roles: user.roles, agencyId: user.agency_id }));
  // TCK-623 — `initialesDe` garde le `Array.from` (un emoji en tête reste entier) et rend `null`
  // pour un compte sans nom ni e-mail : une silhouette, plutôt qu'une pastille vide.
  const initials = initialesDe(user);
  const libelle = libelleDe(user) ?? t('accountFallback');
  const isDark = variant === 'dark';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('userMenuFor', { name: libelle })}
        className={cn(
          'relative inline-flex items-center gap-2 rounded-md px-2 py-1 text-sm outline-none transition-colors after:absolute after:inset-x-0 after:-inset-y-0.5 focus-visible:ring-2 focus-visible:ring-ring',
          isDark ? 'text-white hover:bg-white/10' : 'text-foreground hover:bg-muted',
          className,
        )}
      >
        <Avatar className="size-8">
          {user.avatar_url ? <AvatarImage src={user.avatar_url} alt={libelle} /> : null}
          <AvatarFallback
            className={cn(
              'text-xs',
              isDark ? 'bg-white/20 text-white' : 'bg-primary/10 text-primary',
            )}
          >
            {initials ?? <UserRound className="size-4" aria-hidden="true" />}
          </AvatarFallback>
        </Avatar>
        {/* TCK-505 (#1) — sous `lg`, l'avatar seul : à 768 la barre haute n'a pas la place du prénom. */}
        <span className="hidden lg:inline">{prenomDe(user) ?? t('accountFallback')}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{libelle}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push('/app/profile')}>
          <UserCircle className="size-4" aria-hidden="true" />
          <span>{t('myProfile')}</span>
        </DropdownMenuItem>
        {entree && (
          <DropdownMenuItem onClick={() => router.push(entree.href)}>
            <ShieldCheck className="size-4" aria-hidden="true" />
            <span>{tAdmin(entree.cle)}</span>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => void seDeconnecter()}
        >
          <LogOut className="size-4" aria-hidden="true" />
          <span>{t('logout')}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
