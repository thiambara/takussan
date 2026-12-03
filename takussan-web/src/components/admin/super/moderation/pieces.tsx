'use client';

import { Hand, Star } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

import type { TonDeNature } from './libelles';

/** TCK-3052 — les petites pièces de la file de modération (maquette `console-moderation`, `f11-pieces`). */

const TONS: Record<TonDeNature, string> = {
  neutre: 'bg-foreground/[0.07] text-muted-foreground',
  primaire: 'bg-primary/12 text-primary-deep',
  alerte: 'bg-warning/12 text-warning',
  danger: 'bg-destructive/10 text-destructive',
};

export function Pastille({ ton = 'neutre', children, className }: { readonly ton?: TonDeNature; readonly children: ReactNode; readonly className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 flex-none items-center gap-1 whitespace-nowrap rounded-full px-2 text-[0.6875rem] font-semibold leading-none',
        TONS[ton],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** La note d'un avis : cinq étoiles, le nombre lu par les lecteurs d'écran. */
export function Etoiles({ note, taille = 'size-3.5' }: { readonly note: number | null; readonly taille?: string }) {
  const t = useTranslations('superAdmin.moderation.dossier.avis');
  const n = note ?? 0;
  return (
    <span className="inline-flex flex-none items-center gap-px" role="img" aria-label={t('note', { note: n })}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn(taille, i <= n ? 'fill-primary text-primary' : 'text-foreground/20')} strokeWidth={1.5} aria-hidden="true" />
      ))}
    </span>
  );
}

/** « Pris par Awa » : la prise en charge exclusive, visible dans la liste. */
export function PrisPar({ nom }: { readonly nom: string }) {
  const t = useTranslations('superAdmin.moderation.liste');
  return (
    <span className="inline-flex h-5 flex-none items-center gap-1 rounded-full bg-accent/15 px-1.5 text-[0.6875rem] font-medium text-accent">
      <Hand className="size-3" aria-hidden="true" />
      {t('prisPar', { name: nom.split(' ')[0] })}
    </span>
  );
}
