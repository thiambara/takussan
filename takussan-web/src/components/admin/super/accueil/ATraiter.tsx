'use client';

import {
  BriefcaseBusiness,
  ChevronRight,
  CircleCheckBig,
  CreditCard,
  IdCard,
  Landmark,
  ListTree,
  ListX,
  MessageSquareWarning,
  Radar,
  RotateCw,
  Scale,
  ShieldAlert,
  Undo2,
  Webhook,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { useAutorisation } from '@/components/admin/super/briques/Geste';
import { avecLesAutresDevises } from '@/components/reporting/autres-devises';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useFormatteurs, type Formatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import type { CleDeFile, FileDeLAccueil } from '@/lib/queries/accueil-console-cles';
import { cn } from '@/lib/utils';

import { lienPermis } from './liens';

/**
 * TCK-3038 — chaque file : son icône et sa LISTE FILTRÉE (la page où son compte se retrouve). Une file sans page dans
 * la console est rendue sans lien (TCK-3059 : `conversation_reports` a désormais la sienne).
 */
const FILES: Record<CleDeFile, { readonly icone: LucideIcon; readonly href: string | null }> = {
  // TCK-3089 — la file compte les échéances sous 7 jours (ou dépassées) : le lien mène à exactement celles-là.
  privacy_requests: { icone: Scale, href: '/super-admin/privacy-requests?echeance=7' },
  kyc: { icone: IdCard, href: '/super-admin/kyc' },
  payments_failed: { icone: CreditCard, href: '/super-admin/payments' },
  duplicate_refunds: { icone: Undo2, href: '/super-admin/payments?motif=duplicate_refund' },
  webhooks_unmatched: { icone: Webhook, href: '/super-admin/payments' },
  payouts_to_approve: { icone: Landmark, href: '/super-admin/payouts' },
  upgrade_requests: { icone: BriefcaseBusiness, href: '/super-admin/agency-upgrade-requests?status=pending' },
  moderation: { icone: ShieldAlert, href: '/super-admin/moderation' },
  conversation_reports: { icone: MessageSquareWarning, href: '/super-admin/moderation/conversations' }, // TCK-3059
  proposals: { icone: ListTree, href: '/super-admin/tags/proposals' },
  failed_jobs: { icone: ListX, href: '/super-admin/system/jobs' },
  radar_follow_ups: { icone: Radar, href: '/super-admin/radar/advertisers' },
  // TCK-3060 — les files du Radar de l'accueil (les onglets `replied` / `consented` arrivent avec TCK-3061).
  radar_replies: { icone: Radar, href: '/super-admin/radar/advertisers' },
  radar_to_review: { icone: Radar, href: '/super-admin/radar' },
  radar_claims_expiring: { icone: Radar, href: '/super-admin/radar/advertisers' },
};

/** Au téléphone, les quatre premières files ; « + N autres » ouvre le reste. */
const VISIBLES_AU_TELEPHONE = 4;

const JOUR_MS = 86_400_000;

type T = ReturnType<typeof useTranslations<'superAdmin.accueil.aTraiter'>>;

function duree(depuis: string, t: T, maintenant: number): string {
  const minutes = Math.max(0, Math.round((maintenant - new Date(depuis).getTime()) / 60_000));
  if (minutes < 60) return t('minutes', { n: minutes });
  if (minutes < 48 * 60) return t('heures', { n: Math.round(minutes / 60) });
  return t('jours', { n: Math.floor(minutes / 1440) });
}

function age(file: FileDeLAccueil, t: T, maintenant: number): string | null {
  if (file.urgency === 'deadline' && file.due_at) {
    const jours = Math.ceil((new Date(file.due_at).getTime() - maintenant) / JOUR_MS);
    if (jours < 0) return t('echeanceDepassee');
    if (jours === 0) return t('echeanceAujourdhui');
    return t('echeanceDans', { jours });
  }
  // Maquette a-0 : un reversement attend une décision, pas un délai — « À approuver », sans âge.
  if (file.key === 'payouts_to_approve') return t('aApprouver');
  return file.oldest_at ? t('plusAncien', { duree: duree(file.oldest_at, t, maintenant) }) : null;
}

function contenu(file: FileDeLAccueil, t: T, f: Formatteurs, lecture: boolean): string {
  const count = file.count ?? 0;
  const d = file.detail ?? {};
  const nombre = (cle: string) => Number(d[cle] ?? 0);
  const montant = file.amount !== null ? avecLesAutresDevises(file.amount, file.other_currencies, 'amount', f.montantCourt) : '';
  switch (file.key) {
    case 'payments_failed':
      return t('files.payments_failed.contenu', { count, montant });
    case 'duplicate_refunds':
      return t('files.duplicate_refunds.contenu', { count, montant });
    case 'payouts_to_approve': {
      const periode = typeof d.period === 'string' ? f.date(`${d.period}-01T12:00:00Z`, { dateStyle: undefined, month: 'long', year: 'numeric' }) : '';
      return t('files.payouts_to_approve.contenu', { periode, agences: nombre('agencies'), montant });
    }
    case 'moderation':
      return lecture
        ? t('files.moderation.contenuLecture', { count })
        : t('files.moderation.contenu', { biens: nombre('properties'), avis: f.nombre(nombre('reviews')) });
    case 'proposals':
      return t('files.proposals.contenu', { quartiers: nombre('neighborhoods'), equipements: nombre('amenities') });
    default:
      return t(`files.${file.key}.contenu`, { count });
  }
}

function Icone({ file }: { readonly file: FileDeLAccueil }) {
  const I = FILES[file.key]?.icone ?? ListTree;
  return (
    <span
      className={cn(
        'inline-flex size-[1.875rem] flex-none items-center justify-center rounded-md',
        file.unavailable
          ? 'bg-muted text-muted-foreground'
          : file.urgency === 'deadline'
            ? 'bg-destructive/10 text-destructive'
            : file.urgency === 'high'
              ? 'bg-warning/15 text-warning'
              : 'bg-muted text-muted-foreground',
      )}
    >
      <I className="size-[1rem]" strokeWidth={1.75} aria-hidden="true" />
    </span>
  );
}

interface LigneProps {
  readonly file: FileDeLAccueil;
  readonly href: string | null;
  readonly lecture: boolean;
  /** L'instant de la mesure (`generated_at`) : les âges se comptent depuis lui, pas depuis l'horloge du rendu. */
  readonly maintenant: number;
  readonly onRetry: () => void;
  readonly className?: string;
}

function Ligne({ file, href, lecture, maintenant, onRetry, className }: LigneProps) {
  const t = useTranslations('superAdmin.accueil.aTraiter');
  const f = useFormatteurs();
  const nom = t(`files.${file.key}.nom`);

  if (file.unavailable) {
    return (
      <li className={cn('flex min-h-[56px] items-center gap-3 px-4 text-muted-foreground md:min-h-[48px]', className)} data-file={file.key} data-etat="indisponible">
        <Icone file={file} />
        <span className="min-w-0 flex-1">
          <span className="block text-onglet font-medium text-encre-douce">{nom}</span>
          <span className="block text-detail">{t('indisponible')}</span>
        </span>
        <button type="button" onClick={onRetry} className="inline-flex flex-none items-center gap-1.5 text-ui font-medium text-encre-douce hover:text-foreground">
          <RotateCw className="size-3.5 stroke-2" aria-hidden="true" />
          {t('reessayer')}
        </button>
      </li>
    );
  }

  const quand = age(file, t, maintenant);
  const verbe = file.key === 'moderation' && lecture ? t('files.moderation.verbeLecture') : t(`files.${file.key}.verbe`);
  // Le plein pour une échéance ou un versement à approuver, le contour sinon — hors du `className` : la garde des
  // classes émises lit ses chaînes comme des classes.
  const varianteDuBouton = file.urgency === 'deadline' || file.key === 'payouts_to_approve' ? 'default' : 'outline';
  return (
    <li className={cn('relative flex min-h-[56px] items-center gap-3 px-4 md:min-h-[48px]', className)} data-file={file.key} data-urgence={file.urgency}>
      <Icone file={file} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-corps md:text-onglet">
          <strong className="font-semibold">{nom}</strong>
          <span className="ml-1.5 tabular-nums text-muted-foreground" data-testid={`compte-${file.key}`}>
            {f.nombre(file.count)}
          </span>
        </span>
        <span className="block truncate text-detail text-muted-foreground max-md:hidden">{contenu(file, t, f, lecture)}</span>
        {quand ? (
          <span className={cn('block truncate text-ui md:hidden', file.urgency === 'deadline' ? 'text-destructive' : 'text-muted-foreground')}>{quand}</span>
        ) : null}
      </span>
      <span
        className={cn(
          'w-[10.25rem] flex-none text-right text-detail tabular-nums max-md:hidden',
          file.urgency === 'deadline' ? 'font-medium text-destructive' : 'text-muted-foreground',
        )}
      >
        {quand ?? '—'}
      </span>
      {href ? (
        <>
          <Link
            href={href}
            className={cn(
              buttonVariants({ variant: varianteDuBouton, size: 'sm' }),
              'w-[6.5rem] flex-none max-md:hidden',
            )}
          >
            {verbe}
          </Link>
          <Link href={href} className="absolute inset-0 md:hidden" aria-label={`${nom} — ${verbe}`} />
          <ChevronRight className="size-4 flex-none text-muted-foreground md:hidden stroke-2" aria-hidden="true" />
        </>
      ) : (
        <span className="w-[6.5rem] flex-none max-md:hidden" aria-hidden="true" />
      )}
    </li>
  );
}

interface ATraiterProps {
  readonly files: readonly FileDeLAccueil[] | undefined;
  readonly chargement: boolean;
  readonly generatedAt?: string;
  readonly onRetry: () => void;
}

/**
 * TCK-3038 — « À traiter » : les files que le niveau peut suivre, dans l'ORDRE DE L'API (urgence, puis la plus
 * ancienne : le tri ne se refait pas ici). Les files vides se replient en une ligne ; une file indisponible reste à
 * sa place, en gris, avec « Réessayer ». Le `support` lit la modération (« à lire », verbe « Lire ») : décider reste
 * au `super_admin`.
 */
export function ATraiter({ files, chargement, generatedAt, onRetry }: ATraiterProps) {
  const t = useTranslations('superAdmin.accueil.aTraiter');
  const peut = useAutorisation();
  const lecture = !peut(GESTE_SUPER_ADMIN);
  const f = useFormatteurs();
  const [toutes, setToutes] = useState(false);
  const maintenant = generatedAt ? new Date(generatedAt).getTime() : 0;

  const actives = (files ?? []).filter((file) => file.unavailable || (file.count ?? 0) > 0);
  const vides = (files ?? []).filter((file) => !file.unavailable && file.count === 0);
  const cachees = Math.max(0, actives.length - VISIBLES_AU_TELEPHONE);

  return (
    <section
      // Au téléphone (maquette a-0) : le titre est posé sur le fond de la page, les lignes seules sur la carte.
      className="rounded-xl border border-border bg-card max-md:-mx-4 max-md:rounded-none max-md:border-x-0 max-md:border-t-0 max-md:bg-transparent"
      aria-labelledby="accueil-a-traiter"
      data-testid="a-traiter"
    >
      <div className="flex h-[48px] items-center gap-2 border-b border-border px-4 max-md:h-[2.125rem]">
        <h2 id="accueil-a-traiter" className="min-w-0 flex-1 truncate text-corps font-semibold max-md:font-display max-md:text-titre-court">
          {t('titre')}
          {!chargement && actives.length > 0 ? (
            <span className="ml-2 font-normal text-muted-foreground max-md:hidden">{t('sousTitre', { count: actives.length })}</span>
          ) : null}
        </h2>
      </div>
      {chargement ? (
        <div aria-hidden="true" className="divide-y divide-border">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex h-[48px] items-center gap-3 px-4">
              <Skeleton className="size-[1.875rem] flex-none rounded-md" />
              <span className="flex-1 space-y-1.5">
                <Skeleton className="h-2.5" style={{ width: `${46 - i * 4}%` }} />
                <Skeleton className="h-2.5 w-1/4" />
              </span>
              <Skeleton className="h-[32px] w-[6.5rem] flex-none rounded-md max-md:hidden" />
            </div>
          ))}
        </div>
      ) : actives.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-14 text-center" data-testid="a-traiter-vide">
          <span className="inline-flex size-12 items-center justify-center rounded-full bg-success/12 text-success">
            <CircleCheckBig className="size-6" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <p className="mt-4 text-action font-semibold">{t('videTitre')}</p>
          <p className="mt-1 text-ui text-muted-foreground">
            {generatedAt ? t('videDetailVerifie', { heure: f.heure(generatedAt) }) : t('videDetail')}
          </p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border max-md:bg-card">
            {actives.map((file, i) => (
              <Ligne
                key={file.key}
                file={file}
                href={FILES[file.key]?.href ? lienPermis(FILES[file.key].href as string, peut) : null}
                lecture={lecture}
                maintenant={maintenant}
                onRetry={onRetry}
                className={!toutes && i >= VISIBLES_AU_TELEPHONE ? 'max-md:hidden' : undefined}
              />
            ))}
          </ul>
          {cachees > 0 && !toutes ? (
            <button
              type="button"
              onClick={() => setToutes(true)}
              className="flex min-h-[48px] w-full items-center border-t border-border bg-card px-4 text-onglet font-medium text-primary md:hidden"
            >
              {t('autres', { count: cachees })}
              <ChevronRight className="ml-0.5 size-4 stroke-2" aria-hidden="true" />
            </button>
          ) : null}
          {vides.length > 0 ? (
            // Au téléphone, les files vides ne se nomment pas (maquette a-0, a-5) : seules les files qui attendent comptent.
            <p className="flex min-h-[40px] items-center gap-2 border-t border-border px-4 text-detail text-muted-foreground max-md:hidden" data-testid="files-vides">
              <CircleCheckBig className="size-3.5 flex-none stroke-2 text-success" aria-hidden="true" />
              {t('rienEnAttente', { files: vides.map((file) => t(`files.${file.key}.nom`)).join(' · ') })}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
