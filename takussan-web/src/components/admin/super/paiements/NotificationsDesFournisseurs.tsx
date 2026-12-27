'use client';

import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { BellOff } from 'lucide-react';

import { EtatDeLecture, Geste, SecondFacteur } from '@/components/admin/super/briques';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Pagination } from '@/components/console/Pagination';
import { EmptyState, ErrorState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PuceDeFiltre, RangeeDePuces } from '@/components/ui/puce-de-filtre';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { pageDeLUrl, useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { fetchWebhookLogs, replayWebhookLog } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';
import type { WebhookLog } from '@/types/super-admin';

/**
 * TCK-3042 (décision 1a) — l'onglet « Notifications des fournisseurs » : le journal des webhooks de PAIEMENT
 * (`filter[channel]=payment`), rétention et masquage dits, « Non appariées » / « Rejetées » / « Toutes ». « Rejouer »
 * passe par `<Geste>` (la route `webhook-logs/{id}/replay` est au `super_admin`), puis la phrase REJOUER, puis le
 * second facteur (`avecGardeDoubleFacteur`) — l'ordre de TCK-602, inchangé.
 *
 * Les accusés SMS et WhatsApp restent lisibles ici, repliés sous « Autres canaux » : Santé ne les lit pas encore
 * (exception de TCK-3042 — aucun accusé ne devient illisible dans la console).
 *
 * Monté au bureau seulement (`PaymentsConsole`) : au téléphone, aucun rejeu.
 */

const PAR_PAGE = 20;
/** La phrase à retaper pour un rejeu. Non traduite, comme celles de `failed-jobs`. */
const PHRASE = 'REJOUER';
const CANAUX = ['sms', 'whatsapp'] as const;
const VUES = ['non_appariees', 'rejetees'] as const;
type Vue = (typeof VUES)[number] | 'toutes';
const FOURNISSEURS = ['wave', 'orange_money', 'lemon_squeezy'] as const;

function Terme({ children, infobulle }: { readonly children: React.ReactNode; readonly infobulle: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<button type="button" />} className="cursor-help underline decoration-foreground/40 decoration-dotted underline-offset-[3px]">
        {children}
      </TooltipTrigger>
      <TooltipContent>{infobulle}</TooltipContent>
    </Tooltip>
  );
}

export function NotificationsDesFournisseurs({ nonAppariees }: { readonly nonAppariees: number | undefined }) {
  const t = useTranslations('superAdmin.paiements.notifications');
  const tFournisseur = useTranslations('superAdmin.paiements.fournisseur');
  const tJournal = useTranslations('superAdmin.payments.journal');
  const tCommon = useTranslations('common');
  const fmt = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const garde = useGardeDoubleFacteur();
  const queryClient = useQueryClient();
  const { params, remplacer } = useVueDansLUrl();

  // Bornés avant d'être envoyés ; le canal par défaut est le paiement (décision 1a).
  const canal = valeurBornee(params, 'canal', CANAUX) ?? 'payment';
  const vue: Vue = params.get('non_appariees') === '1' ? 'non_appariees' : (valeurBornee(params, 'vue', VUES) ?? 'toutes');
  const page = pageDeLUrl(params);
  const [enCours, setEnCours] = useState<WebhookLog | null>(null);
  const [issue, setIssue] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const filtres = {
    channel: canal,
    unmatched: vue === 'non_appariees',
    status: vue === 'rejetees' ? 'rejected' : undefined,
    page,
    perPage: PAR_PAGE,
  };
  const journal = useQuery({
    queryKey: ['super-admin', 'webhook-logs', filtres],
    queryFn: () => fetchWebhookLogs(filtres),
  });

  const rejeu = useMutation({
    mutationFn: (id: number) => avecGardeDoubleFacteur(() => replayWebhookLog(id), garde),
    onSuccess: (resultat) => {
      setEnCours(null);
      setErreur(null);
      setIssue(tJournal('replayOutcome', { status: tJournal(`statuses.${resultat.data.status}`) }));
      return queryClient.invalidateQueries({ queryKey: ['super-admin'] });
    },
    onError: (err) => {
      setEnCours(null);
      setIssue(null);
      setErreur(messageErreur(err, tJournal('replayError')));
    },
  });

  const fournisseur = (p: string) => ((FOURNISSEURS as readonly string[]).includes(p) ? tFournisseur(p) : p);
  const nonApparie = (log: WebhookLog) => log.status === 'processed' && log.matched_count === 0;
  const etat = (log: WebhookLog): { libelle: string; ton: 'alerte' | 'danger' | 'neutre' } => {
    if (nonApparie(log)) return { libelle: t('etats.non_appariee'), ton: 'alerte' };
    if (log.status === 'rejected') return { libelle: t('etats.rejected'), ton: 'danger' };
    if (log.status === 'failed') return { libelle: t('etats.failed'), ton: 'danger' };
    if (log.status === 'processed') return { libelle: t('etats.processed'), ton: 'neutre' };
    return { libelle: t('etats.received'), ton: 'neutre' };
  };
  const detail = (log: WebhookLog) => {
    const texte = nonApparie(log)
      ? t('detail.nonApparie')
      : log.status === 'processed'
        ? t('detail.rattachee', { count: log.matched_count ?? 0 })
        : log.status === 'rejected'
          ? t('detail.rejetee')
          : log.status === 'failed'
            ? // TCK-3320 — refusée par un arrêt complet : rien n'a échoué, rien n'a été traité.
              t(log.error_code === 'maintenance.in_progress' ? 'detail.maintenance' : 'detail.echec')
            : t('detail.recue');
    const code = [log.http_status ? `HTTP ${log.http_status}` : null, log.error_code].filter(Boolean).join(' · ');
    return code && log.status !== 'processed' ? <Terme infobulle={t('detail.code', { code })}>{texte}</Terme> : texte;
  };
  const recue = (log: WebhookLog) => {
    if (!log.created_at) return VALEUR_ABSENTE;
    const jour = new Date(log.created_at).toDateString() === new Date().toDateString();
    return jour ? fmt.heure(log.created_at) : `${fmt.jourMois(log.created_at)} ${fmt.heure(log.created_at)}`;
  };

  const colonnes: DataTableColumn<WebhookLog>[] = [
    { id: 'recue', header: t('colonnes.recue'), className: 'w-[6.5rem] truncate tabular-nums text-muted-foreground', cell: recue },
    {
      id: 'fournisseur',
      header: t('colonnes.fournisseur'),
      className: 'w-[7.5rem] truncate',
      cell: (log) => (canal === 'payment' ? fournisseur(log.provider) : `${t(`canaux.${log.channel}`)} · ${log.provider}`),
    },
    {
      id: 'etat',
      header: t('colonnes.etat'),
      className: 'w-[7.75rem]',
      cell: (log) => {
        const e = etat(log);
        return (
          <span
            className={cn(
              'inline-flex h-[1.375rem] items-center gap-1 rounded-full px-2 text-detail font-medium whitespace-nowrap',
              e.ton === 'alerte' && 'bg-warning/12 text-warning',
              e.ton === 'danger' && 'bg-destructive/10 text-destructive',
              e.ton === 'neutre' && 'bg-foreground/[0.07] text-encre-douce',
            )}
          >
            {e.ton !== 'neutre' ? <span className={cn('size-1.5 rounded-full', e.ton === 'alerte' ? 'bg-warning' : 'bg-destructive')} aria-hidden="true" /> : null}
            {e.libelle}
          </span>
        );
      },
    },
    { id: 'detail', header: t('colonnes.detail'), className: 'truncate', cell: detail },
    {
      id: 'identifiant',
      header: t('colonnes.identifiant'),
      className: 'w-[12.5rem] truncate font-mono text-detail text-muted-foreground',
      cell: (log) => log.external_id ?? VALEUR_ABSENTE,
    },
    {
      id: 'action',
      header: t('colonnes.action'),
      headerSrOnly: true,
      align: 'end',
      className: 'w-[6.5rem]',
      cell: (log) =>
        log.replayable ? (
          // TCK-3037 — le geste de la route de rejeu (`super_admin`) : sans lui, le bouton n'est pas rendu.
          <Geste geste={GESTE_SUPER_ADMIN}>
            <Button type="button" variant="outline" size="sm" onClick={() => setEnCours(log)}>
              {t('rejouer')}
            </Button>
          </Geste>
        ) : null,
    },
  ];

  const vues: { id: Vue; compte?: number }[] = [
    { id: 'non_appariees', compte: nonAppariees },
    { id: 'rejetees' },
    { id: 'toutes', compte: vue === 'toutes' ? journal.data?.meta.total : undefined },
  ];
  const changerVue = (v: Vue) => remplacer({ vue: v === 'rejetees' ? 'rejetees' : null, non_appariees: v === 'non_appariees' ? '1' : null, page: null });
  const canaux = [
    { value: 'payment', label: t('canaux.payment') },
    ...CANAUX.map((c) => ({ value: c, label: t(`canaux.${c}`) })),
  ];

  return (
    <div className="space-y-4" data-testid="paiements-notifications">
      <div className="flex flex-wrap items-center gap-2">
        <RangeeDePuces aria-label={t('vuesAria')} className="items-center">
          {vues.map((v) => (
            <PuceDeFiltre key={v.id} taille="sm" active={vue === v.id} compte={v.compte} onClick={() => changerVue(v.id)} data-vue={v.id}>
              {t(`vues.${v.id}`)}
            </PuceDeFiltre>
          ))}
        </RangeeDePuces>
        <span className="ml-auto text-detail text-muted-foreground">
          {t.rich('conservation', {
            terme: (morceau) => <Terme infobulle={t('webhook')}>{morceau}</Terme>,
          })}
        </span>
        {/* Exception de TCK-3042 : les autres canaux, repliés, tant que Santé ne lit pas leurs accusés. */}
        <Select value={canal} onValueChange={(v) => remplacer({ canal: v === 'payment' || !v ? null : String(v), page: null })} items={canaux}>
          <SelectTrigger aria-label={t('autresCanaux')} className="max-md:data-[size=default]:h-8" data-testid="paiements-canal">
            <span className="text-muted-foreground">{t('autresCanaux')} :</span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {canaux.map((c) => (
              <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {issue ? (
        <p role="status" className="text-sm text-foreground" data-testid="webhook-replay-outcome">
          {issue}
        </p>
      ) : null}
      {erreur ? (
        <ErrorState data-testid="webhook-replay-error" message={erreur} onRetry={() => setErreur(null)} retryLabel={tCommon('actions.close')} />
      ) : null}

      <EtatDeLecture
        chargement={journal.isPending}
        erreur={journal.error}
        donnee={journal.data}
        onRetry={() => void journal.refetch()}
        quoi="liste"
        lignesDeSquelette={5}
        classeDeLigne="h-10"
        vide={journal.data !== undefined && journal.data.data.length === 0}
        etatVide={
          <div className="rounded-xl bg-card ring-1 ring-border">
            <EmptyState variant="nue" icon={<BellOff className="size-6" aria-hidden="true" />} title={t(`vide.${vue}`)} />
          </div>
        }
      >
        {journal.data ? (
          <div className="space-y-3">
            <DataTable
              caption={t('caption')}
              columns={colonnes}
              rows={journal.data.data}
              rowKey={(log) => log.id}
              rowProps={(log) => ({
                'data-testid': `webhook-log-${log.id}`,
                className: cn('h-[2.5rem] [&>td]:align-middle [&>td]:whitespace-nowrap', nonApparie(log) && 'bg-warning/[0.05]'),
              })}
              density="compact"
              colonneLibre={11}
              className="[&_table]:table-fixed [&_thead_tr]:h-[2.25rem] [&_thead]:bg-transparent [&_th]:text-[0.6875rem] [&_th]:font-semibold [&_th]:tracking-[0.05em] [&_th]:uppercase [&_th]:leading-normal [&_tbody_td]:text-ui [&_td]:leading-normal [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:last-child]:pr-4"
            />
            <Pagination page={journal.data.meta.current_page} lastPage={journal.data.meta.last_page} onChange={(next) => remplacer({ page: next })} />
          </div>
        ) : null}
      </EtatDeLecture>

      {enCours ? (
        <DialogueDeRejeu
          log={enCours}
          fournisseur={fournisseur(enCours.provider)}
          source={`${fournisseur(enCours.provider)} · ${recue(enCours)}${enCours.external_id ? ` · ${enCours.external_id}` : ''}`}
          enCours={rejeu.isPending}
          onAnnuler={() => setEnCours(null)}
          onConfirmer={() => rejeu.mutate(enCours.id)}
        />
      ) : null}
    </div>
  );
}

/** Ce qu'un fournisseur a annoncé, lu dans la vue expurgée : montant et référence marchande, quand ils y sont. */
interface Annonce {
  readonly montant: number | null;
  readonly reussi: boolean;
  readonly reference: string | null;
}

const lire = (vue: Record<string, unknown> | undefined, chemin: string): unknown =>
  chemin.split('.').reduce<unknown>((v, cle) => (v !== null && typeof v === 'object' ? (v as Record<string, unknown>)[cle] : undefined), vue);
/** Un montant en francs entiers. La passe finale du masquage rend « ••••1234 » pour 9 chiffres ou plus : non fini, tu. */
const entier = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+(\.\d+)?$/u.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const texte = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : typeof v === 'number' ? String(v) : null);

/**
 * TCK-3042 (fidélité a-4) — « Ce que Wave a annoncé ». Seuls Wave et Orange Money, dont les montants sont des francs CFA
 * entiers (`WaveDriver`, `OrangeMoneyDriver` : `amountCents / 100`) ; Lemon Squeezy (autre devise, autre unité) n'en dit
 * rien. Un corps tronqué, un autre canal, une vue sans montant ni référence : aucun bloc.
 */
function annonceDuFournisseur(log: WebhookLog): Annonce | null {
  if (log.channel !== 'payment' || !log.payload || log.payload.body_truncated) return null;
  const vue = log.payload;
  let annonce: Annonce;
  if (log.provider === 'wave') {
    const devise = texte(lire(vue, 'data.currency'));
    annonce = {
      montant: devise === null || devise === 'XOF' ? entier(lire(vue, 'data.amount')) : null,
      reussi: lire(vue, 'data.payment_status') === 'succeeded',
      reference: texte(lire(vue, 'data.client_reference')),
    };
  } else if (log.provider === 'orange_money') {
    const devise = texte(lire(vue, 'currency'));
    annonce = {
      montant: devise === null || devise === 'XOF' ? entier(lire(vue, 'amount')) : null,
      reussi: String(lire(vue, 'status') ?? '').toUpperCase() === 'SUCCESS',
      reference: texte(lire(vue, 'txnid')),
    };
  } else {
    return null;
  }
  return annonce.montant === null && annonce.reference === null ? null : annonce;
}

/** Le dialogue de la maquette : la conséquence, ce que le fournisseur a annoncé, la phrase REJOUER, le second facteur. */
function DialogueDeRejeu({
  log,
  fournisseur,
  source,
  enCours,
  onAnnuler,
  onConfirmer,
}: {
  readonly log: WebhookLog;
  readonly fournisseur: string;
  readonly source: string;
  readonly enCours: boolean;
  readonly onAnnuler: () => void;
  readonly onConfirmer: () => void;
}) {
  const t = useTranslations('superAdmin.paiements.notifications.dialogue');
  const fmt = useFormatteurs();
  const [saisie, setSaisie] = useState('');
  const annonce = annonceDuFournisseur(log);
  const phrases = annonce
    ? [
        annonce.montant !== null ? t(annonce.reussi ? 'annonce.recu' : 'annonce.montant', { montant: fmt.montant(annonce.montant) }) : null,
        annonce.reference !== null ? t('annonce.reference', { reference: annonce.reference }) : null,
        log.status === 'processed' && log.matched_count === 0 ? t('annonce.sansCorrespondance') : null,
      ].filter((p): p is string => p !== null)
    : [];
  const champ = useId();
  return (
    <Dialog open onOpenChange={(ouvert) => !ouvert && onAnnuler()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('titre')}</DialogTitle>
          <DialogDescription className="tabular-nums">{source}</DialogDescription>
        </DialogHeader>
        <p className="text-sm">{t('consequence')}</p>
        {annonce ? (
          <div className="rounded-lg bg-muted/60 px-4 py-3 text-ui" data-testid="annonce-du-fournisseur">
            <p className="font-medium">{t('annonce.titre', { fournisseur })}</p>
            <p className="mt-0.5 text-muted-foreground tabular-nums">{phrases.join(' · ')}</p>
          </div>
        ) : null}
        <div className="space-y-1.5">
          <label htmlFor={champ} className="block text-[0.8125rem] font-medium">
            {t('phrase', { phrase: PHRASE })}
          </label>
          <Input profil="confirmation" id={champ} placeholder={PHRASE} value={saisie} onChange={(e) => setSaisie(e.target.value)} data-testid="confirm-action-input" />
        </div>
        <SecondFacteur />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onAnnuler} disabled={enCours}>
            {t('annuler')}
          </Button>
          <Button type="button" disabled={saisie.trim() !== PHRASE || enCours} onClick={onConfirmer} data-testid="confirm-action-submit">
            {enCours ? t('enCours') : t('confirmer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
