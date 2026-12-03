import { useTranslations } from 'next-intl';

import type { PlatformLevel } from '@/lib/platform-abilities';
import { cn } from '@/lib/utils';

/** Les teintes de la maquette (`chrome-console.tsx`, `PastilleNiveau`), sur la charte Lin. */
const TEINTES: Record<PlatformLevel, string> = {
  super_admin: 'bg-primary/12 text-primary-deep',
  support: 'bg-accent/15 text-accent',
  viewer: 'bg-foreground/[0.07] text-muted-foreground',
};

interface PastilleDeNiveauProps {
  readonly niveau: PlatformLevel;
  readonly className?: string;
}

/**
 * TCK-3037 — le niveau d'un opérateur en pastille ronde (« Super-admin », « Support », « Lecture »), libellé de
 * `superAdmin.operatorLevels`. Sans `'use client'` : une page serveur et la coque cliente la rendent toutes deux.
 */
export function PastilleDeNiveau({ niveau, className }: PastilleDeNiveauProps) {
  const t = useTranslations('superAdmin.operatorLevels');
  return (
    <span
      data-niveau={niveau}
      className={cn(
        'inline-flex h-[1.25rem] flex-none items-center rounded-full px-2 text-legende font-semibold leading-none whitespace-nowrap',
        TEINTES[niveau],
        className,
      )}
    >
      {t(`${niveau}.label`)}
    </span>
  );
}
