'use client';

import type { ComponentProps } from 'react';
import { useTranslations } from 'next-intl';
import { LogOut } from 'lucide-react';

import { useSeDeconnecter } from '@/hooks/useSeDeconnecter';
import { cn } from '@/lib/utils';

/** Le point terracotta d'une rangée qui demande une action (maquette `Point`). */
export function PointARegler({ className }: { readonly className?: string }) {
  const t = useTranslations('profile.sommaire');
  return <span role="img" aria-label={t('point')} className={cn('size-2 flex-none rounded-full bg-primary', className)} />;
}

/**
 * « Déconnexion », au pied du sommaire — le geste commun des menus ({@link useSeDeconnecter}).
 */
export function BoutonDeDeconnexion({ className, ...props }: Omit<ComponentProps<'button'>, 'onClick' | 'type'>) {
  const t = useTranslations('profile.sommaire');
  const seDeconnecter = useSeDeconnecter();
  return (
    <button
      type="button"
      {...props}
      onClick={() => void seDeconnecter()}
      className={className}
    >
      <LogOut className="size-icone flex-none text-muted-foreground max-md:size-5" strokeWidth={1.5} aria-hidden="true" />
      {t('deconnexion')}
    </button>
  );
}
