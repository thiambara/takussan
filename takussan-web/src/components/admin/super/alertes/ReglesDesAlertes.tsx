'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, CircleAlert, Mail, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Geste, PageDeConsole } from '@/components/admin/super/briques';
import { ConfirmActionDialog } from '@/components/admin/super/ConfirmActionDialog';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { clesDesAlertes, type FamilleDAlerte, type RegleDAlerte } from '@/lib/queries/alertes';
import { deleteAlertRule, patchAlertRule, testAlertRule } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';

import { canalDuWebhook, DialogueDeRegle } from './DialogueDeRegle';
import { OngletsDesAlertes, useReglesSiSuperAdmin } from './EnTeteDesAlertes';
import { useDepuis, useLibelleCanal, useLibelleEvenement, useLibelleFamille, useRaisonDEchec } from './libelles';

/** Toutes les routes `admin/alert-rules*` : aucune ne déclare de geste, `super_admin` seul. */
const GESTE_REGLES = 'super_admin' as const;

/** « ops@takussan.sn + 1 » : la première adresse, ou le NOM du canal d'un webhook — jamais son URL. */
function usePrevenusDeLaRegle() {
  const t = useTranslations('superAdmin.alerts');
  const canal = useLibelleCanal();
  return (regle: RegleDAlerte) => {
    const noms = [
      ...(regle.recipients.emails ?? []),
      ...(regle.recipients.webhooks ?? []).map((url) => canal(canalDuWebhook(url) ?? 'webhook')),
    ];
    if (noms.length === 0) return '—';
    return noms.length === 1 ? noms[0] : t('notifiedMore', { premier: noms[0], n: noms.length - 1 });
  };
}

function Interrupteur({ regle }: { readonly regle: RegleDAlerte }) {
  const t = useTranslations('superAdmin.alerts');
  const libelle = useLibelleEvenement();
  const client = useQueryClient();
  const messageErreur = useMessageErreurApi();
  const basculer = useMutation({
    mutationFn: (actif: boolean) => patchAlertRule(regle.id, { is_active: actif }),
    // La réponse ne porte ni la dernière fois ni le dernier échec : on relit la liste.
    onSuccess: () => client.invalidateQueries({ queryKey: clesDesAlertes.regles }),
  });
  return (
    <span className="inline-flex flex-col gap-1">
      <Switch
        checked={basculer.isPending ? basculer.variables : regle.is_active}
        disabled={basculer.isPending}
        onCheckedChange={(v) => basculer.mutate(v)}
        aria-label={t('rules.activeAria', { evenement: libelle(regle.event) })}
      />
      {basculer.isError ? (
        <span role="alert" className="text-xs text-destructive">
          {messageErreur(basculer.error)}
        </span>
      ) : null}
    </span>
  );
}

function BoutonTester({ regleId }: { readonly regleId: number }) {
  const t = useTranslations('superAdmin.alerts');
  const messageErreur = useMessageErreurApi();
  const tester = useMutation({ mutationFn: () => testAlertRule(regleId) });
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button type="button" variant="ghost" size="sm" onClick={() => tester.mutate()} disabled={tester.isPending}>
        <Send className="size-3.5" aria-hidden="true" />
        {tester.isSuccess ? t('testSent') : t('test')}
      </Button>
      {/* P228.04 (TCK-2216) — un test refusé se dit. */}
      {tester.isError ? (
        <span role="alert" className="text-xs text-destructive">
          {messageErreur(tester.error)}
        </span>
      ) : null}
    </span>
  );
}

function EchecsDEnvoi({ regle }: { readonly regle: RegleDAlerte }) {
  const t = useTranslations('superAdmin.alerts');
  const raison = useRaisonDEchec();
  const { jourMois } = useFormatteurs();
  if (!regle.failure_count) return <span className="text-muted-foreground tabular-nums">0</span>;
  const echec = regle.last_failure;
  const explication = echec
    ? t('rules.failureExplained', { count: regle.failure_count, date: jourMois(echec.at), raison: raison(echec.error_code, echec.channel) })
    : null;
  const valeur = (
    <>
      <CircleAlert className="size-3.5" aria-hidden="true" />
      {regle.failure_count}
    </>
  );
  if (!explication) return <span className="inline-flex items-center gap-1 font-semibold text-destructive tabular-nums">{valeur}</span>;
  return (
    <Tooltip>
      <TooltipTrigger
        render={<button type="button" />}
        className="inline-flex items-center gap-1 rounded-sm font-semibold text-destructive tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring"
        data-testid={`echecs-${regle.id}`}
      >
        {valeur}
        <span className="sr-only">{` — ${explication}`}</span>
      </TooltipTrigger>
      <TooltipContent>{explication}</TooltipContent>
    </Tooltip>
  );
}

function PastilleDesactivee() {
  const t = useTranslations('superAdmin.alerts');
  return <span className="flex-none rounded-full bg-foreground/10 px-2 py-0.5 text-[0.6875rem] font-medium text-foreground/70">{t('rules.inactive')}</span>;
}

function Canaux({ regle }: { readonly regle: RegleDAlerte }) {
  const canal = useLibelleCanal();
  return (
    <span className="flex flex-wrap gap-1">
      {regle.channels.map((c) => (
        <span key={c} className="inline-flex h-5.5 items-center gap-1 rounded-md bg-muted px-1.5 text-xs text-foreground/80">
          {c === 'email' ? <Mail className="size-3" aria-hidden="true" /> : <span className="text-[0.6875rem] font-bold" aria-hidden="true">#</span>}
          {canal(c)}
        </span>
      ))}
    </span>
  );
}

function TableDesRegles({ regles, familles, onModifier, onSupprimer }: {
  readonly regles: readonly RegleDAlerte[];
  readonly familles: Readonly<Record<string, FamilleDAlerte>> | undefined;
  readonly onModifier: (r: RegleDAlerte) => void;
  readonly onSupprimer: (r: RegleDAlerte) => void;
}) {
  const t = useTranslations('superAdmin.alerts');
  const tCommon = useTranslations('common');
  const libelle = useLibelleEvenement();
  const famille = useLibelleFamille();
  const depuis = useDepuis();
  const prevenus = usePrevenusDeLaRegle();

  const colonnes: DataTableColumn<RegleDAlerte>[] = [
    {
      id: 'evenement',
      header: t('cols.event'),
      cell: (r) => (
        <span className={cn('block', !r.is_active && 'text-foreground/55')}>
          <span className="flex items-center gap-2">
            <span className="truncate font-semibold">{libelle(r.event)}</span>
            {r.is_active ? null : <PastilleDesactivee />}
          </span>
          <span className="block text-xs text-muted-foreground">{famille(familles?.[r.event] ?? 'securite')}</span>
        </span>
      ),
    },
    { id: 'canaux', header: t('cols.channels'), className: 'w-36', cell: (r) => <span className={cn(!r.is_active && 'opacity-60')}><Canaux regle={r} /></span> },
    { id: 'prevenus', header: t('cols.notified'), className: 'w-44 max-w-44 truncate text-muted-foreground', cell: (r) => prevenus(r) },
    { id: 'active', header: t('cols.active'), className: 'w-18', cell: (r) => <Interrupteur regle={r} /> },
    {
      id: 'derniere',
      header: t('cols.lastTime'),
      className: 'w-28 whitespace-nowrap tabular-nums',
      cell: (r) => <span className={cn(!r.last_fired_at && 'text-muted-foreground')}>{depuis(r.last_fired_at ?? r.last_triggered_at)}</span>,
    },
    { id: 'echecs', header: t('cols.failures'), className: 'w-28', cell: (r) => <EchecsDEnvoi regle={r} /> },
    {
      id: 'actions',
      header: t('cols.actions'),
      headerSrOnly: true,
      align: 'end',
      className: 'w-44',
      cell: (r) => (
        <span className="flex items-center justify-end gap-1">
          <BoutonTester regleId={r.id} />
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t('rules.editAria', { evenement: libelle(r.event) })} onClick={() => onModifier(r)}>
            <Pencil className="size-3.5" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`${tCommon('actions.delete')} — ${libelle(r.event)}`} onClick={() => onSupprimer(r)}>
            <Trash2 className="size-3.5" aria-hidden="true" />
          </Button>
        </span>
      ),
    },
  ];

  return (
    <DataTable
      caption={t('rulesCaption')}
      columns={colonnes}
      rows={regles}
      rowKey={(r) => r.id}
      rowProps={(r) => ({ 'data-testid': `regle-${r.id}`, className: cn(!r.is_active && 'bg-muted/40') })}
      data-testid="table-des-regles"
    />
  );
}

/** Au téléphone : les règles se LISENT, sans édition (ni « Nouvelle règle », ni crayon, ni corbeille). */
function ListeDesReglesTelephone({ regles }: { readonly regles: readonly RegleDAlerte[] }) {
  const t = useTranslations('superAdmin.alerts');
  const libelle = useLibelleEvenement();
  const canal = useLibelleCanal();
  const depuis = useDepuis();
  return (
    <div data-testid="regles-telephone">
      <ul className="-mx-4 divide-y divide-border border-y border-border bg-card">
        {regles.map((r) => (
          <li key={r.id} className={cn('flex min-h-16 items-center gap-3 px-4', !r.is_active && 'opacity-60')}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-semibold">{libelle(r.event)}</span>
              <span className="block truncate text-sm text-muted-foreground">
                {r.channels.map(canal).join(' · ')} ·{' '}
                {r.last_fired_at ? t('phone.lastTime', { quand: depuis(r.last_fired_at) }) : t('phone.neverFired')}
              </span>
            </span>
            <span className={cn('flex-none rounded-full px-2 py-0.5 text-xs font-medium', r.is_active ? 'bg-success/12 text-success' : 'bg-foreground/10 text-foreground/70')}>
              {r.is_active ? t('rules.active') : t('rules.inactive')}
            </span>
          </li>
        ))}
      </ul>
      <p className="py-4 text-sm text-muted-foreground">{t('phone.editOnComputer')}</p>
    </div>
  );
}

/**
 * TCK-3039 (ADR-0142 § 7) — l'onglet « Règles » de « Alertes » : qui est prévenu de quoi, par quel canal, si la
 * règle sert (« Dernière fois ») et si ses envois partent (« Échecs d'envoi »). `super_admin` seul (la garde de
 * page ferme la route au-dessous) ; au téléphone, en lecture.
 */
export function ReglesDesAlertes() {
  const t = useTranslations('superAdmin.alerts');
  const tPage = useTranslations('superAdmin.pages.alerts');
  const tCommon = useTranslations('common');
  const telephone = useMatchesMedia('(width < 48rem)');
  const lecture = useReglesSiSuperAdmin();
  const client = useQueryClient();
  const [dialogue, setDialogue] = useState<{ regle: RegleDAlerte | null } | null>(null);
  const [aSupprimer, setASupprimer] = useState<RegleDAlerte | null>(null);
  const libelle = useLibelleEvenement();
  const supprimer = useMutation({
    mutationFn: deleteAlertRule,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: clesDesAlertes.regles });
      setASupprimer(null);
    },
  });

  const regles = lecture.data?.data ?? [];
  const catalogue = lecture.data?.catalogue ?? [];
  const familles = lecture.data?.catalogue_families;
  const nouvelle = telephone ? null : (
    <Geste geste={GESTE_REGLES}>
      <Button type="button" onClick={() => setDialogue({ regle: null })}>
        <Plus className="size-4" aria-hidden="true" />
        {t('newRule')}
      </Button>
    </Geste>
  );

  return (
    <PageDeConsole
      title={tPage('title')}
      description={tPage('subtitle')}
      actions={nouvelle}
      sousNavigation={<OngletsDesAlertes />}
      lecture={{
        chargement: lecture.isPending,
        erreur: lecture.error,
        onRetry: () => void lecture.refetch(),
        vide: regles.length === 0,
        classeDeLigne: 'h-13',
        etatVide: (
          <div className="flex flex-col items-center rounded-xl border border-border bg-card px-6 py-16 text-center" data-testid="aucune-regle">
            <span className="inline-flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Bell className="size-6" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <p className="mt-4 text-base font-semibold">{t('rules.emptyTitle')}</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">{telephone ? t('phone.createOnComputer') : t('rules.emptyDescription')}</p>
            {nouvelle ? <div className="mt-5">{nouvelle}</div> : null}
          </div>
        ),
      }}
    >
      {telephone ? (
        <ListeDesReglesTelephone regles={regles} />
      ) : (
        <TableDesRegles regles={regles} familles={familles} onModifier={(r) => setDialogue({ regle: r })} onSupprimer={setASupprimer} />
      )}
      {dialogue ? (
        <DialogueDeRegle
          key={dialogue.regle?.id ?? 'nouvelle'}
          regle={dialogue.regle}
          catalogue={catalogue}
          familles={familles}
          open
          onOpenChange={(o) => {
            if (!o) setDialogue(null);
          }}
        />
      ) : null}
      <ConfirmActionDialog
        open={aSupprimer !== null}
        onOpenChange={(o) => {
          if (o) return;
          setASupprimer(null);
          supprimer.reset();
        }}
        title={t('deleteTitle')}
        description={aSupprimer ? `${libelle(aSupprimer.event)} — ${t('deleteDescription')}` : t('deleteDescription')}
        confirmPhrase="SUPPRIMER"
        confirmLabel={tCommon('actions.delete')}
        destructive
        pending={supprimer.isPending}
        // P228.04 (TCK-2216) — le refus de la suppression se dit dans la modale.
        error={supprimer.error}
        onConfirm={() => aSupprimer && supprimer.mutate(aSupprimer.id)}
      />
    </PageDeConsole>
  );
}
