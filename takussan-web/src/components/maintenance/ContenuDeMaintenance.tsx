'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { MaintenanceWindow } from '@/types/super-admin';

export interface ContenuDeMaintenanceProps {
  /** `null` ou absente : la fenêtre n'a pas pu être lue. */
  readonly fenetre?: MaintenanceWindow | null;
  readonly idDuTitre?: string;
  readonly idDuMessage?: string;
}

/** Ce que dit un arrêt complet : le même texte sur `/maintenance` et sur l'avis qui recouvre une page ouverte. */
export function ContenuDeMaintenance({ fenetre, idDuTitre, idDuMessage }: ContenuDeMaintenanceProps) {
  const t = useTranslations('errors.maintenance');
  const locale = useLocale();
  // Le message de fenêtre vient du super-admin, qui le rédige lui-même par locale ; seul le
  // repli est à nous. Le type admet `en` et `wo` optionnels : on lit celui de la locale quand
  // il est rédigé, sinon `fr` (le seul que l'API garantit), sinon notre libellé traduit.
  const messages = fenetre?.messages;
  const message = messages?.[locale as keyof typeof messages] || messages?.fr || t('defaultMessage');

  return (
    <>
      <p className="text-sm font-semibold uppercase tracking-[0.12em] text-primary">{t('eyebrow')}</p>
      <h1 id={idDuTitre} className="mt-3 font-display text-3xl font-bold tracking-tight text-balance text-foreground">{t('title')}</h1>
      <div id={idDuMessage}>
        <p className="mt-4 text-pretty text-muted-foreground">{message}</p>
        {fenetre ? (
          <p className="mt-4 text-sm tabular-nums text-muted-foreground">
            {t('backAt', { date: new Date(fenetre.ends_at).toLocaleString(`${locale}-SN`) })}
          </p>
        ) : null}
      </div>
    </>
  );
}
