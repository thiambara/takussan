'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, CircleAlert, Mail, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Geste, PageDeConsole } from '@/components/admin/super/briques';
import { ConfirmActionDialog } from '@/components/admin/super/ConfirmActionDialog';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useFocusFinal } from '@/hooks/useFocusFinal';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { cibleDeLigne, repliDeLaListe } from '@/lib/focus-de-ligne';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { clesDesAlertes, type FamilleDAlerte, type RegleDAlerte } from '@/lib/queries/alertes';
import { deleteAlertRule, patchAlertRule, testAlertRule } from '@/lib/queries/super-admin';
import { retirerDuCache } from '@/lib/retirer-du-cache';
import { cn } from '@/lib/utils';

import { canalDuWebhook, DialogueDeRegle } from './DialogueDeRegle';
import { OngletsDesAlertes, useReglesSiSuperAdmin } from './EnTeteDesAlertes';
import { useDepuis, useLibelleCanal, useLibelleEvenement, useLibelleFamille, useRaisonDEchec } from './libelles';

/** Toutes les routes `admin/alert-rules*` : aucune ne déclare de geste, `super_admin` seul. */
const GESTE_REGLES = 'super_admin' as const;

/** P306.02 — le nom de la liste, pour le focus après une suppression. */
const LISTE = 'regles-d-alerte';

/** « ops@takussan.sn + 1 » : la première adresse, ou le NOM du canal d'un webhook — jamais son URL. */
function usePrevenusDeLaRegle() {
  const t = useTranslations('superAdmin.alerts');
  const canal = useLibelleCanal();
  return (regle: RegleDAlerte) => {
    const noms = [
      ...(regle.recipients.emails ?? []).filter((e) => !regle.departed_emails?.includes(e)),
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
      {/* Maquette a-2 : un geste de ligne, plus petit que le `Button` `sm` de la console (32 px / 13) — 28 px, 12 px. */}
      <button
        type="button"
        onClick={() => tester.mutate()}
        disabled={tester.isPending}
        className="inline-flex h-[1.75rem] items-center gap-1 rounded-md px-2 text-detail font-medium text-encre-douce outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
      >
        <Send className="size-3.5 stroke-2" aria-hidden="true" />
        {tester.isSuccess ? t('testSent') : t('test')}
      </button>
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
      <CircleAlert className="size-3.5 stroke-2" aria-hidden="true" />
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
  return <span className="flex-none rounded-full bg-foreground/10 px-2 py-0.5 text-[0.6875rem] font-medium text-encre-douce">{t('rules.inactive')}</span>;
}

/** P387.02 — tous les destinataires sont partis, ou il n'y en a jamais eu : la règle ne prévient personne. */
function PersonneNEstPrevenu() {
  const t = useTranslations('superAdmin.alerts');
  return <span className="block text-legende font-medium whitespace-normal text-warning">{t('rules.nobody')}</span>;
}

function Canaux({ regle }: { readonly regle: RegleDAlerte }) {
  const canal = useLibelleCanal();
  return (
    <span className="flex flex-wrap gap-1">
      {regle.channels.map((c) => (
        <span key={c} className="inline-flex h-[1.375rem] items-center gap-1 rounded-md bg-muted px-1.5 text-detail text-encre-douce">
          {c === 'email' ? <Mail className="size-3 stroke-2" aria-hidden="true" /> : <span className="text-[0.6875rem] font-bold" aria-hidden="true">#</span>}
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
        <span className={cn('block', !r.is_active && 'text-muted-foreground')}>
          <span className="flex items-center gap-2">
            <span className="truncate font-semibold">{libelle(r.event)}</span>
            {r.is_active ? null : <PastilleDesactivee />}
          </span>
          {r.event_known ? (
            <span className="block text-legende text-muted-foreground">{famille(familles?.[r.event] ?? 'securite')}</span>
          ) : (
            <span className="block text-legende font-medium text-warning">{t('rules.eventRemoved')}</span>
          )}
        </span>
      ),
    },
    // Largeurs de la maquette a-2 (`colgroup` 150 · 170 · 72 · 120 · 110 · 168), en rem : hors de l'échelle de densité.
    { id: 'canaux', header: t('cols.channels'), className: 'w-[9.375rem]', cell: (r) => <span className={cn(!r.is_active && 'opacity-60')}><Canaux regle={r} /></span> },
    { id: 'prevenus', header: t('cols.notified'), className: 'w-[10.625rem] max-w-[10.625rem] truncate text-muted-foreground', cell: (r) => (r.reaches_someone === false ? <PersonneNEstPrevenu /> : prevenus(r)) },
    { id: 'active', header: t('cols.active'), className: 'w-[4.5rem]', cell: (r) => <Interrupteur regle={r} /> },
    {
      id: 'derniere',
      header: t('cols.lastTime'),
      className: 'w-[7.5rem] whitespace-nowrap tabular-nums',
      cell: (r) => <span className={cn(!r.last_fired_at && 'text-muted-foreground')}>{depuis(r.last_fired_at ?? r.last_triggered_at)}</span>,
    },
    { id: 'echecs', header: t('cols.failures'), className: 'w-[6.875rem]', cell: (r) => <EchecsDEnvoi regle={r} /> },
    {
      id: 'actions',
      header: t('cols.actions'),
      headerSrOnly: true,
      align: 'end',
      className: 'w-[10.5rem]',
      cell: (r) => (
        <span className="flex items-center justify-end gap-1">
          {r.event_known ? <BoutonTester regleId={r.id} /> : null}
          <Button {...cibleDeLigne(LISTE, r.id)} type="button" variant="ghost" size="icon-sm" aria-label={t('rules.editAria', { evenement: libelle(r.event) })} onClick={() => onModifier(r)}>
            <Pencil className="size-3.5 stroke-2" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`${tCommon('actions.delete')} — ${libelle(r.event)}`} onClick={() => onSupprimer(r)}>
            <Trash2 className="size-3.5 stroke-2" aria-hidden="true" />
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
      // `table-fixed`, comme la maquette : les largeurs des colonnes font foi, l'événement prend le reste.
      colonneLibre={9}
      className="[&_table]:table-fixed"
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
          <li key={r.id} className={cn('flex min-h-16 items-center gap-3 px-4', (!r.event_known || r.reaches_someone === false) && 'py-2', !r.is_active && 'opacity-60')}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-semibold">{libelle(r.event)}</span>
              <span className="block truncate text-sm text-muted-foreground">
                {r.channels.map(canal).join(' · ')} ·{' '}
                {r.last_fired_at ? t('phone.lastTime', { quand: depuis(r.last_fired_at) }) : t('phone.neverFired')}
              </span>
              {r.event_known ? null : <span className="block text-sm font-medium text-warning">{t('rules.eventRemoved')}</span>}
              {r.reaches_someone === false ? <PersonneNEstPrevenu /> : null}
            </span>
            <span className={cn('flex-none rounded-full px-2 py-0.5 text-xs font-medium', r.is_active ? 'bg-success/12 text-success' : 'bg-foreground/10 text-encre-douce')}>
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
  const focus = useFocusFinal(LISTE, 'declencheur');
  const supprimer = useMutation({
    mutationFn: deleteAlertRule,
    onSuccess: (_reponse, id) => {
      retirerDuCache(client, { cle: clesDesAlertes.regles, estElle: (r: RegleDAlerte) => r.id === id });
      focus.marquerPartie();
      setASupprimer(null);
      void client.invalidateQueries({ queryKey: clesDesAlertes.regles });
    },
  });

  const regles = lecture.data?.data ?? [];
  const catalogue = lecture.data?.catalogue ?? [];
  const familles = lecture.data?.catalogue_families;
  const nouvelle = telephone ? null : (
    <Geste geste={GESTE_REGLES}>
      <Button {...repliDeLaListe(LISTE)} type="button" onClick={() => setDialogue({ regle: null })}>
        <Plus className="size-4 stroke-2" aria-hidden="true" />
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
        donnee: lecture.data,
        onRetry: () => void lecture.refetch(),
        vide: regles.length === 0,
        classeDeLigne: 'h-13',
        etatVide: (
          // Maquette a-7 : au bureau, une carte (pastille 48, titre 16 px, « Nouvelle règle ») ; au téléphone, sans carte.
          // L'état vide passe par la brique `EmptyState` (garde check-feedback-states) : au téléphone, l'icône garde sa
          // pastille de 48 (la maquette la dessine nue, 32 au trait 1,5 — écart accepté, brique partagée).
          <EmptyState
            variant="nue"
            data-testid="aucune-regle"
            className={telephone ? '-mx-4 py-16' : 'rounded-xl border border-border bg-card py-16'}
            icon={<Bell className="size-6" strokeWidth={1.75} aria-hidden="true" />}
            title={t('rules.emptyTitle')}
            description={telephone ? t('phone.createOnComputer') : t('rules.emptyDescription')}
            action={!telephone && nouvelle ? nouvelle : undefined}
          />
        ),
      }}
    >
      {telephone ? (
        <ListeDesReglesTelephone regles={regles} />
      ) : (
        <TableDesRegles
          regles={regles}
          familles={familles}
          onModifier={(r) => {
            setDialogue({ regle: r });
            // P330.04 — la liste a pu changer depuis sa lecture : le dialogue s'ouvre et la relit.
            void client.invalidateQueries({ queryKey: clesDesAlertes.regles });
          }}
          onSupprimer={(r) => {
            focus.retenir(r.id);
            setASupprimer(r);
          }}
        />
      )}
      {dialogue ? (
        <DialogueDeRegle
          key={dialogue.regle?.id ?? 'nouvelle'}
          regle={regles.find((r) => r.id === dialogue.regle?.id) ?? dialogue.regle}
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
        finalFocus={focus.finalFocus}
        onConfirm={() => aSupprimer && supprimer.mutate(aSupprimer.id)}
      />
    </PageDeConsole>
  );
}
