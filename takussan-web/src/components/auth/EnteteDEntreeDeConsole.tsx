import Link from 'next/link';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { Logo } from '@/components/brand/Logo';

interface EnteteDEntreeDeConsoleProps {
  /** À droite de la marque, au bureau seulement (l'adresse de l'opérateur, sur l'activation). */
  readonly aDroite?: ReactNode;
}

/**
 * TCK-3040 (ADR-0142 ; maquette `console-entree`, approche a) — la chrome des écrans d'ENTRÉE de la console, servis
 * hors de sa coque : le liseré terracotta de 4 px que porte la coque (TCK-358), puis la marque et la pastille
 * « Console ». On sait où l'on entre avant d'y être.
 *
 * Sans `'use client'` : la preuve (cliente) et l'activation (cliente) la rendent toutes deux. Ses mots viennent de
 * `superAdmin.entree`, servi aux deux frontières (`(super-admin)/super-admin`, `onboarding/super-admin`).
 */
export function EnteteDEntreeDeConsole({ aDroite }: EnteteDEntreeDeConsoleProps) {
  const t = useTranslations('superAdmin.entree');
  const tCommun = useTranslations('common');

  return (
    <>
      <div aria-hidden="true" className="h-1 flex-none bg-primary" />
      <header className="flex h-14 flex-none items-center gap-2 px-4 lg:h-16 lg:px-10">
        <Link
          href="/"
          className="inline-flex rounded-md py-1 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <Logo nom={tCommun('appName')} />
        </Link>
        <span className="inline-flex h-[1.125rem] flex-none items-center rounded-[0.25rem] border border-primary/35 px-1.5 text-pastille font-semibold uppercase leading-none tracking-[0.12em] text-primary">
          {t('consoleBadge')}
        </span>
        {aDroite ? <span className="ml-auto hidden text-ui text-muted-foreground lg:inline">{aDroite}</span> : null}
      </header>
    </>
  );
}
