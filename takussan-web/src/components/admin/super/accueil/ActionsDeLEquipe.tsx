'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { ActionDeLEquipe } from '@/lib/queries/accueil-console-cles';

import { PhraseDAction } from '../PhraseDAction';

import { useLienPermis } from './liens';

function initiales(nom: string | null): string {
  if (!nom) return '';
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((mot) => mot[0]?.toUpperCase() ?? '')
    .join('');
}

/**
 * TCK-3038 — « Dernières actions de l'équipe » (`super_admin` seul : l'API ne rend pas `team_actions` au-dessous).
 * Une ligne : la phrase de l'action (`PhraseDAction`, TCK-3077 — la même qu'au journal d'audit : l'auteur et l'objet
 * NOMMÉS par l'API, jamais « User # »), l'heure.
 */
export function ActionsDeLEquipe({ actions }: { readonly actions: readonly ActionDeLEquipe[] }) {
  const t = useTranslations('superAdmin.accueil.equipe');
  const f = useFormatteurs();
  const journal = useLienPermis('/super-admin/audit');

  const quand = (instant: string | null) => {
    if (!instant) return '';
    const jour = f.date(instant);
    return jour === f.date(new Date()) ? f.heure(instant) : `${f.jourMois(instant)} ${f.heure(instant)}`;
  };

  return (
    <section className="rounded-xl border border-border bg-card max-md:hidden" aria-labelledby="accueil-equipe" data-testid="actions-equipe">
      <div className="flex h-[48px] items-center gap-2 border-b border-border px-4">
        <h2 id="accueil-equipe" className="min-w-0 flex-1 truncate text-[15px] font-semibold">
          {t('titre')}
        </h2>
        {journal ? (
          <Link href={journal} className="inline-flex flex-none items-center gap-0.5 text-[13px] font-medium text-primary hover:underline">
            {t('journal')}
            <ChevronRight className="size-3.5 stroke-2" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
      {actions.length === 0 ? (
        <p className="px-4 py-6 text-[13px] text-muted-foreground">{t('vide')}</p>
      ) : (
        <ul className="divide-y divide-border">
          {actions.map((a) => {
            return (
              <li key={a.id} className="flex min-h-[42px] items-center gap-3 px-4 text-[13px]" data-testid="action-equipe">
                <span
                  aria-hidden="true"
                  className="inline-flex size-6 flex-none items-center justify-center rounded-full bg-accent/15 text-[10px] font-semibold text-accent"
                >
                  {initiales(a.causer?.name ?? null) || '⚙'}
                </span>
                {/* TCK-3077 — la phrase du journal d'audit, mot pour mot : `PhraseDAction`, écrit une fois. */}
                <PhraseDAction activite={a} className="min-w-0 flex-1 truncate" />
                <span className="flex-none tabular-nums text-muted-foreground">{quand(a.at)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
