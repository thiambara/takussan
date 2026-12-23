'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { useAutorisation } from '@/components/admin/super/briques/Geste';
import { Skeleton } from '@/components/ui/skeleton';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { AccueilConsole, ChiffreDuMois } from '@/lib/queries/accueil-console-cles';
import { cn } from '@/lib/utils';

import { lienPermis, useLienPermis } from './liens';

type Mois = NonNullable<AccueilConsole['month']>;

/** La page où chaque chiffre se lit en détail ; sans son geste, Rapports (ADR-0142 § 6 : jamais un refus). */
const DESTINATIONS: Record<ChiffreDuMois['key'], string> = {
  collected: '/super-admin/payments',
  mrr: '/super-admin/plans',
  platform_fees: '/super-admin/payments',
  agencies: '/super-admin/agencies',
  properties_published: '/super-admin/properties',
  users: '/super-admin/users',
};

const RAPPORTS = '/super-admin/reports';

/**
 * Le nom de la page où mène un chiffre (`nav.superAdmin.items`), écrit à côté du chevron (maquette `console-accueil`
 * a-0, a-4, a-5). « Agences » et « Utilisateurs » mènent à leur propre page : le chiffre la nomme déjà.
 */
const NOM_DE_LA_DESTINATION: Readonly<Record<string, string>> = {
  '/super-admin/payments': 'payments',
  '/super-admin/plans': 'plans',
  '/super-admin/properties': 'properties',
  [RAPPORTS]: 'reports',
};

const MONTANTS: ReadonlySet<ChiffreDuMois['key']> = new Set(['collected', 'mrr', 'platform_fees']);

function nombre(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function useChiffres() {
  const t = useTranslations('superAdmin.accueil.ceMois');
  const f = useFormatteurs();
  const peut = useAutorisation();

  const moisDe = (periode: string) => f.date(`${periode}-15T12:00:00Z`, { dateStyle: undefined, month: 'long' });
  const moisPrecedent = (periode: string) => {
    const [a, m] = periode.split('-').map(Number);
    const d = new Date(Date.UTC(a, m - 2, 15, 12));
    return f.date(d, { dateStyle: undefined, month: 'long' });
  };

  const valeur = (c: ChiffreDuMois) => (MONTANTS.has(c.key) ? f.montant(nombre(c.value)) : f.nombre(nombre(c.value)));

  /** Le contexte d'un chiffre, et s'il monte (`success`). */
  const contexte = (c: ChiffreDuMois, periode: string): { readonly texte: string | null; readonly hausse: boolean } => {
    if (c.key === 'mrr') return { texte: t('abonnements', { count: c.active_subscriptions ?? 0 }), hausse: false };
    if (c.key === 'platform_fees') {
      return { texte: c.take_rate === null || c.take_rate === undefined ? null : t('taux', { taux: f.pourcentage(c.take_rate, { maximumFractionDigits: 2 }) }), hausse: false };
    }
    if (c.key === 'agencies') {
      return { texte: t('agences', { verifiees: c.verified ?? 0, suspendues: c.suspended ?? 0, essai: c.trialing ?? 0 }), hausse: false };
    }
    const v = nombre(c.value);
    const p = nombre(c.previous);
    if (v === null || p === null) return { texte: null, hausse: false };
    if (c.key === 'collected') {
      if (p === 0) return { texte: null, hausse: false };
      const ecart = (v - p) / p;
      const variation = `${ecart > 0 ? '+' : ''}${f.pourcentage(ecart)}`;
      return { texte: t('variation', { variation, mois: moisPrecedent(periode) }), hausse: ecart > 0 };
    }
    const delta = v - p;
    return { texte: t('depuisUnMois', { variation: `${delta > 0 ? '+' : ''}${f.nombre(delta)}` }), hausse: delta > 0 };
  };

  const destination = (c: ChiffreDuMois) => lienPermis(DESTINATIONS[c.key], peut) ?? lienPermis(RAPPORTS, peut);

  return { t, f, moisDe, valeur, contexte, destination };
}

interface CeMoisProps {
  readonly mois: Mois | undefined;
  readonly chargement?: boolean;
  /** Le `viewer`, sur deux tiers de largeur : les chiffres en deux colonnes. */
  readonly deuxColonnes?: boolean;
  readonly className?: string;
}

/**
 * TCK-3038 — « Ce mois · <mois> » : six chiffres du mois civil (heure de Dakar), la variation en `success` quand elle
 * monte, chacun cliquable vers une page ouverte au niveau (sinon vers Rapports).
 */
export function CeMois({ mois, chargement, deuxColonnes, className }: CeMoisProps) {
  const { t, moisDe, valeur, contexte, destination } = useChiffres();
  const tPages = useTranslations('nav.superAdmin.items');
  const tChiffres = useTranslations('superAdmin.accueil.ceMois.chiffres');
  const rapports = useLienPermis(RAPPORTS);

  return (
    <section className={cn('rounded-xl border border-border bg-card', className)} aria-labelledby="accueil-ce-mois" data-testid="ce-mois">
      <div className="flex h-[48px] items-center gap-2 border-b border-border px-4">
        <h2 id="accueil-ce-mois" className="min-w-0 flex-1 truncate text-[15px] font-semibold first-letter:uppercase">
          {mois ? t('titre', { mois: moisDe(mois.period) }) : t('titreCourt')}
        </h2>
        {rapports ? (
          <Link href={rapports} className="inline-flex flex-none items-center gap-0.5 text-[13px] font-medium text-primary hover:underline">
            {t('rapports')}
            <ChevronRight className="size-3.5 stroke-2" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
      {chargement || !mois ? (
        <div aria-hidden="true" className="divide-y divide-border">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="space-y-2 px-4 py-3">
              <Skeleton className="h-2.5 w-2/5" />
              <Skeleton className="h-4 w-3/5" />
            </div>
          ))}
        </div>
      ) : (
        <ul className={cn(deuxColonnes ? 'grid grid-cols-2 [&>*:nth-child(odd)]:border-r [&>*]:border-b [&>*]:border-border' : 'divide-y divide-border')}>
          {mois.figures.map((c) => {
            const { texte, hausse } = contexte(c, mois.period);
            const href = destination(c);
            const corps = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-detail text-muted-foreground" title={c.key === 'mrr' ? t('mrrInfobulle') : undefined}>
                    {tChiffres(c.key)}
                  </span>
                  <span
                    className={cn('block font-semibold tabular-nums tracking-[-0.01em]', deuxColonnes ? 'font-display text-[22px]' : 'text-[16px]')}
                    data-testid={`chiffre-${c.key}`}
                  >
                    {valeur(c)}
                  </span>
                  {texte ? <span className={cn('block truncate text-detail', hausse ? 'text-success' : 'text-muted-foreground')}>{texte}</span> : null}
                </span>
                {href ? (
                  <span className="inline-flex flex-none items-center gap-0.5 text-[11px] text-muted-foreground">
                    {NOM_DE_LA_DESTINATION[href] ? <span data-slot="destination">{tPages(NOM_DE_LA_DESTINATION[href])}</span> : null}
                    <ChevronRight className="size-3.5 flex-none stroke-2" aria-hidden="true" />
                  </span>
                ) : null}
              </>
            );
            return (
              <li key={c.key}>
                {href ? (
                  <Link href={href} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40" data-chiffre={c.key}>
                    {corps}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3" data-chiffre={c.key}>
                    {corps}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Au téléphone : « Ce mois » en une ligne vers Rapports — l'encaissé et les agences. */
export function CeMoisTelephone({ mois, className }: { readonly mois: Mois; readonly className?: string }) {
  const { t, f } = useChiffres();
  const rapports = useLienPermis(RAPPORTS);
  const chiffre = (cle: ChiffreDuMois['key']) => nombre(mois.figures.find((c) => c.key === cle)?.value);
  const ligne = (
    <span className="min-w-0 flex-1 truncate text-[15px] tabular-nums">
      {t('telephone', { encaisse: f.montantAbrege(chiffre('collected')), agences: chiffre('agencies') ?? 0 })}
    </span>
  );
  return (
    <div className={className}>
      <p className="pb-1 pt-1 font-display text-[17px] font-semibold">{t('titreCourt')}</p>
      {rapports ? (
        <Link href={rapports} className="flex min-h-[52px] items-center gap-2 rounded-xl border border-border bg-card px-4">
          {ligne}
          <ChevronRight className="size-4 flex-none text-muted-foreground stroke-2" aria-hidden="true" />
        </Link>
      ) : (
        <div className="flex min-h-[52px] items-center gap-2 rounded-xl border border-border bg-card px-4">{ligne}</div>
      )}
    </div>
  );
}

/** Le `viewer` n'a pas « À traiter » : à sa place, les rapports qu'il vient lire. */
export function CarteRapports({ href, className }: { readonly href: string; readonly className?: string }) {
  const t = useTranslations('superAdmin.accueil.rapports');
  return (
    <section className={cn('rounded-xl border border-border bg-card', className)} aria-labelledby="accueil-rapports" data-testid="carte-rapports">
      <div className="flex h-[48px] items-center gap-2 border-b border-border px-4">
        <h2 id="accueil-rapports" className="min-w-0 flex-1 truncate text-[15px] font-semibold">
          {t('titre')}
        </h2>
        <Link href={href} className="inline-flex flex-none items-center gap-0.5 text-[13px] font-medium text-primary hover:underline">
          {t('tous')}
          <ChevronRight className="size-3.5 stroke-2" aria-hidden="true" />
        </Link>
      </div>
      <ul className="divide-y divide-border">
        {(['croissance', 'revenu', 'cohortes', 'volume'] as const).map((cle) => (
          // La hauteur sur la ligne, filet compris (maquette : 52 px de pas) : sur le lien, le filet s'y ajoutait.
          <li key={cle} className="flex min-h-[52px]">
            <Link href={href} className="flex min-w-0 flex-1 items-center gap-3 px-4 hover:bg-muted/40">
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium">{t(`${cle}.titre`)}</span>
                <span className="block truncate text-detail text-muted-foreground">{t(`${cle}.detail`)}</span>
              </span>
              <ChevronRight className="size-4 flex-none text-muted-foreground stroke-2" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Le `viewer` au téléphone (maquette a-4) : « Rapports » en une ligne, sous « Ce mois ». */
export function LigneRapportsTelephone({ href, className }: { readonly href: string; readonly className?: string }) {
  const t = useTranslations('superAdmin.accueil.rapports');
  return (
    <Link href={href} className={cn('flex min-h-[52px] items-center gap-2 rounded-xl border border-border bg-card px-4', className)} data-testid="ligne-rapports">
      <span className="flex-1 text-[15px] font-medium">{t('titre')}</span>
      <ChevronRight className="size-4 flex-none text-muted-foreground stroke-2" aria-hidden="true" />
    </Link>
  );
}
