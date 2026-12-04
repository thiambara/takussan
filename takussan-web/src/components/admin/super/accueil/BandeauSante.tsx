'use client';

import { ChevronRight, Info, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { Skeleton } from '@/components/ui/skeleton';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { AccueilConsole } from '@/lib/queries/accueil-console-cles';
import { cn } from '@/lib/utils';

import { useLienPermis } from './liens';

/**
 * Au bureau, « Santé › » écrit ; au téléphone (maquette a-0, a-6), la LIGNE est le lien : le libellé passe au lecteur
 * d'écran, un chevron 16 px `muted` reste, et la cible couvre la ligne (`after:inset-0`, la ligne est `relative`).
 */
function Lien({ href, children }: { readonly href: string | null; readonly children: string }) {
  if (!href) return null;
  return (
    <Link
      href={href}
      className="inline-flex flex-none items-center gap-0.5 text-[13px] font-medium text-primary hover:underline max-md:text-muted-foreground max-md:after:absolute max-md:after:inset-0"
    >
      <span className="max-md:sr-only">{children}</span>
      <ChevronRight className="size-3.5 stroke-2 max-md:size-4" aria-hidden="true" />
    </Link>
  );
}

function Point({ ok }: { readonly ok: boolean }) {
  return <span aria-hidden="true" className={cn('inline-block size-2 flex-none rounded-full', ok ? 'bg-success' : 'bg-destructive')} />;
}

interface BandeauSanteProps {
  readonly accueil: AccueilConsole | undefined;
  readonly chargement: boolean;
}

/**
 * TCK-3038 — le bandeau pleine largeur de l'accueil : comment va la plateforme, ce qui a sonné, ce qui est
 * programmé. En incident, « SMS dégradé depuis 13:50 » en `destructive/7` ; l'heure n'est écrite que si l'API la
 * connaît ET qu'une seule sonde est en cause (l'instant date l'état d'ensemble, pas une sonde).
 */
export function BandeauSante({ accueil, chargement }: BandeauSanteProps) {
  const t = useTranslations('superAdmin.accueil');
  const tSondes = useTranslations('superAdmin.systemHealth.checks');
  const tEvenements = useTranslations('superAdmin.alerts.events');
  const f = useFormatteurs();
  const lienSante = useLienPermis('/super-admin/system/health');
  const lienAlertes = useLienPermis('/super-admin/alerts');

  if (chargement || !accueil) {
    return (
      <section className="flex min-h-[44px] items-center gap-3 rounded-xl border border-border bg-card px-4" data-testid="bandeau-sante">
        <Skeleton className="size-2 flex-none rounded-full" aria-hidden="true" />
        <span className="flex-1 text-[14px] text-muted-foreground">{t('sante.verification')}</span>
      </section>
    );
  }

  const sante = accueil.health;
  const alertes = accueil.alerts;
  const aVoir = alertes?.to_see ?? 0;
  // Maquette a-2 (« Tout est vide ») : rien à voir ni à traiter — la ligne dit quand la santé a été vérifiée.
  const rienEnCours = aVoir === 0 && (accueil.queues ?? []).every((file) => !file.unavailable && file.count === 0);
  const sonde = (cle: string) => (tSondes.has(cle) ? tSondes(cle) : cle);
  const evenement = (cle: string) => (tEvenements.has(cle) ? tEvenements(cle) : cle);
  const maintenance = accueil.maintenance ?? null;

  const ligneMaintenance = maintenance?.starts_at && maintenance.ends_at ? (
    // Au téléphone, le bandeau tient la santé et les alertes seules (maquettes a-0 à a-6) : la maintenance s'y annonce par
    // le bandeau de la coque, dans sa fenêtre d'annonce.
    <div className="flex min-h-[38px] items-center gap-3 px-4 text-[13px] text-muted-foreground max-md:hidden" data-testid="bandeau-maintenance">
      <Info className="size-4 flex-none" strokeWidth={1.75} aria-hidden="true" />
      <span className="flex-1">
        {new Date(maintenance.starts_at).getTime() <= new Date(accueil.generated_at).getTime()
          ? t('maintenance.enCours', { fin: f.heure(maintenance.ends_at) })
          : t('maintenance.programmee', { jour: f.date(maintenance.starts_at, { dateStyle: undefined, weekday: 'long', day: 'numeric', month: 'short' }), debut: f.heure(maintenance.starts_at), fin: f.heure(maintenance.ends_at) })}
      </span>
    </div>
  ) : null;

  const ligneAlertes = (
    <div className="relative flex min-h-[44px] items-center gap-3 px-4 max-md:min-h-[52px]" data-testid="bandeau-alertes">
      <TriangleAlert className="size-4 flex-none text-warning" strokeWidth={1.75} aria-hidden="true" />
      <span className="min-w-0 flex-1 text-[14px] max-md:leading-tight md:truncate">
        <strong className="font-semibold max-md:block">{t('alertes.aVoir', { count: aVoir })}</strong>
        {alertes?.latest ? (
          <span className="text-muted-foreground max-md:block max-md:truncate max-md:text-[13px]">
            <span className="max-md:hidden"> · </span>
            {evenement(alertes.latest.event)}
            {alertes.latest.triggered_at ? ` (${f.heure(alertes.latest.triggered_at)})` : null}
          </span>
        ) : null}
      </span>
      <Lien href={lienAlertes}>{t('alertes.lien')}</Lien>
    </div>
  );

  if (sante && sante.status !== 'ok') {
    const enCause = sante.failing;
    const unSeul = enCause.length === 1 ? enCause[0] : null;
    const etat = unSeul
      ? t(unSeul.status === 'failed' ? 'sante.enPanne' : 'sante.degrade', { service: sonde(unSeul.probe) })
      : t('sante.plusieurs', { count: enCause.length });
    const titre = unSeul && sante.since ? t('sante.depuis', { etat, heure: f.heure(sante.since) }) : etat;
    return (
      <section
        // Au téléphone (maquette a-6), la carte reste neutre : seule la ligne de l'incident porte la teinte.
        className="divide-y divide-destructive/20 overflow-hidden rounded-xl border border-destructive/35 bg-destructive/[0.07] max-md:divide-border max-md:border-border max-md:bg-card"
        data-testid="bandeau-sante"
        data-etat="incident"
      >
        <div className="relative flex min-h-[52px] max-md:bg-destructive/[0.07] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
          <TriangleAlert className="size-[18px] flex-none text-destructive" strokeWidth={1.75} aria-hidden="true" />
          <p className="min-w-0 flex-1 text-[14px]">
            <strong className="font-semibold text-destructive">{titre}</strong>
            {aVoir > 0 ? <span className="text-encre-douce max-md:hidden"> · {t('alertes.aVoir', { count: aVoir })}</span> : null}
          </p>
          <span className="flex flex-none items-center gap-3">
            <Lien href={lienSante}>{t('sante.lien')}</Lien>
            {aVoir > 0 ? (
              <span className="max-md:hidden">
                <Lien href={lienAlertes}>{t('alertes.lien')}</Lien>
              </span>
            ) : null}
          </span>
        </div>
        {/* Au téléphone, l'incident tient en une ligne et les alertes gardent la leur, sur la carte (maquette a-6). */}
        {aVoir > 0 ? <div className="bg-card md:hidden">{ligneAlertes}</div> : null}
        <div className="flex min-h-[44px] items-center gap-3 px-4 text-[13px] text-encre-douce max-md:hidden">
          <span className="w-[18px] flex-none max-md:hidden" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('sante.detail', { ok: sante.services_total - enCause.length, total: sante.services_total })}</span>
        </div>
        {ligneMaintenance}
      </section>
    );
  }

  return (
    <section className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="bandeau-sante" data-etat="ok">
      {sante ? (
        <div className="relative flex min-h-[44px] items-center gap-3 px-4 max-md:min-h-[48px]">
          <Point ok />
          <span className="min-w-0 flex-1 truncate text-[14px]">
            <strong className="font-semibold">{t('sante.ok')}</strong>
            <span className="text-muted-foreground">
              {' · '}
              {t('sante.services', { count: sante.services_total })}
              {rienEnCours && sante.checked_at ? ` · ${t('sante.derniereVerification', { heure: f.heure(sante.checked_at) })}` : null}
            </span>
          </span>
          <Lien href={lienSante}>{t('sante.lien')}</Lien>
        </div>
      ) : null}
      {aVoir > 0 ? ligneAlertes : null}
      {ligneMaintenance}
    </section>
  );
}
