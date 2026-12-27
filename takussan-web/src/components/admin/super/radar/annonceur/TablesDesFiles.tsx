'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Quote } from 'lucide-react';

import { Geste, useAutorisation } from '@/components/admin/super/briques/Geste';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { IconeWhatsApp } from '@/components/crm/IconeWhatsApp';
import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import { buttonVariants } from '@/components/ui/button';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { formaterTelephone } from '@/lib/phone';
import { cn } from '@/lib/utils';
import type { RadarAdvertiserQueue, RadarAdvertiserRow, RadarVerdictClassification } from '@/types/radar';

import { hrefDeLaFiche as hrefSansVue, vueDesFiles } from './files';
import { PhraseDesRelances, RelanceReclamation } from './RelanceReclamation'; // TCK-3063

/**
 * TCK-3062 — le lien d'une ligne vers la fiche porte la vue de la liste (`q`, `page`) en plus de la file : la fiche y
 * revient par « ← <file> » et y cherche sa place pour « Annonceur n sur N › ».
 */
function useHrefDeLaFiche() {
  const vue = vueDesFiles(useSearchParams());
  return (id: number, file: RadarAdvertiserQueue) => hrefSansVue(id, file, vue);
}

/**
 * TCK-3061 (audit 12, décisions 1a, 3a ; maquette `console-f12-annonceurs` a) — UNE TABLE PAR FILE, chacune avec ses
 * colonnes (« Verdict de l'IA » n'existe que dans « Réponses à lire »), et au téléphone une carte par annonceur.
 *
 * Les gestes de ligne passent par {@link ActionsDeLaLigne} : « Relancer la réclamation » y est posé (TCK-3063).
 */

const T = 'superAdmin.pages.radar.advertisers';

const TON_DU_VERDICT: Record<RadarVerdictClassification, StatusTone> = {
  consent: 'success',
  refusal: 'danger',
  stop: 'danger',
  question: 'info',
  ambiguous: 'attention',
};

/** L'âge d'un instant, à la minute : « il y a 2 h », « hier », « il y a 4 j ». */
function useAge() {
  const t = useTranslations(`${T}.age`);
  return (iso: string | null | undefined, maintenant = Date.now()): string => {
    if (!iso) return VALEUR_ABSENTE;
    const minutes = Math.max(0, Math.floor((maintenant - new Date(iso).getTime()) / 60_000));
    if (minutes < 60) return t('min', { n: Math.max(1, minutes) });
    const heures = Math.floor(minutes / 60);
    if (heures < 24) return t('h', { n: heures });
    const jours = Math.floor(heures / 24);
    return jours === 1 ? t('hier') : t('j', { n: jours });
  };
}

/** Le jour d'un instant par rapport à aujourd'hui (fuseau de la machine) : 0, 1 (hier), ou plus. */
function joursEcoules(iso: string, maintenant = new Date()): number {
  const d = new Date(iso);
  const minuit = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  return Math.round((minuit(maintenant) - minuit(d)) / 86_400_000);
}

/** Le nom (en lien vers la fiche), la nature et le numéro formaté ; « Ne pas contacter » en rouge. */
function Qui({ ligne, file }: { readonly ligne: RadarAdvertiserRow; readonly file: RadarAdvertiserQueue }) {
  const t = useTranslations(T);
  const tFiche = useTranslations('superAdmin.pages.radar.listing');
  const hrefDeLaFiche = useHrefDeLaFiche();
  return (
    <span className="block min-w-0 leading-tight">
      <span className="flex min-w-0 items-center gap-2">
        <Link
          href={hrefDeLaFiche(ligne.id, file)}
          className="truncate rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
        >
          {ligne.display_name || t('unnamed')}
        </Link>
        {ligne.do_not_contact_at !== null ? <StatusBadge tone="danger" label={t('doNotContact')} className="flex-none" /> : null}
      </span>
      <span className="mt-0.5 block truncate text-legende text-muted-foreground">
        {tFiche(`options.natures.${ligne.nature}`)} · <span className="tabular-nums">{ligne.phone ? formaterTelephone(ligne.phone) : t('noPhone')}</span>
      </span>
    </span>
  );
}

/** La prise en charge : « Pris en charge par Fatou Sow » ; `court` : « par Fatou Sow » (colonne « Reçue »). */
function PriseEnCharge({ ligne, vide, court }: { readonly ligne: RadarAdvertiserRow; readonly vide?: string; readonly court?: boolean }) {
  const t = useTranslations(T);
  if (!ligne.claim) return <>{vide ?? VALEUR_ABSENTE}</>;
  if (court) return <>{ligne.claim.mine ? t('claimedByMeShort') : t('claimedByShort', { name: ligne.claim.by.name })}</>;
  return <>{ligne.claim.mine ? t('claimedByMe') : t('claimedBy', { name: ligne.claim.by.name })}</>;
}

/** « Annonces : À contacter 2 · Contactées 1 · Accord 0 » (inventaire « à garder » de l'audit 12, § 3). */
function ComptesDesAnnonces({ ligne }: { readonly ligne: RadarAdvertiserRow }) {
  const t = useTranslations(T);
  return (
    <ul className="space-y-0.5 text-legende">
      {(['reviewed', 'contacted', 'consented'] as const).map((etape) => (
        <li key={etape} className="text-muted-foreground">
          {t.rich('countLine', {
            label: t(`counts.${etape}`),
            count: ligne.counts?.[etape] ?? 0,
            n: (chunks) => <span className="font-medium text-foreground">{chunks}</span>,
          })}
        </li>
      ))}
    </ul>
  );
}

/** Le verdict de l'IA d'une réponse : la classification et la confiance ; « en cours » tant qu'il n'y en a pas. */
function Verdict({ ligne, enLigne }: { readonly ligne: RadarAdvertiserRow; readonly enLigne?: boolean }) {
  const t = useTranslations(T);
  const tVerdict = useTranslations('superAdmin.pages.radar.advertiser.reply.verdict');
  const verdict = ligne.reply?.ai_verdict;
  if (!verdict?.decision) {
    return <span className="text-legende text-muted-foreground">{t(ligne.reply?.verification_status === 'failed' ? 'reply.verdictFailed' : 'reply.verdictPending')}</span>;
  }
  // Au téléphone : la pastille, puis « verdict de l'IA · confiance élevée » sur la même ligne.
  if (enLigne) {
    return (
      <span className="flex items-center gap-2">
        <StatusBadge tone={TON_DU_VERDICT[verdict.decision]} label={tVerdict(`classifications.${verdict.decision}`)} />
        <span className="flex-1 text-detail text-muted-foreground">
          {t('reply.verdictOfAi')}
          {verdict.confidence ? ` · ${t('reply.confidence', { level: tVerdict(`levels.${verdict.confidence}`) })}` : null}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <StatusBadge tone={TON_DU_VERDICT[verdict.decision]} label={tVerdict(`classifications.${verdict.decision}`)} />
      {verdict.confidence ? (
        <span className="text-legende text-muted-foreground">{t('reply.confidence', { level: tVerdict(`levels.${verdict.confidence}`) })}</span>
      ) : null}
    </span>
  );
}

/** Le canal et l'heure d'une réponse : « Reçue par WhatsApp à 11:42 », « Captures déposées hier à 17:10 ». */
function useCanal() {
  const t = useTranslations(`${T}.reply`);
  const fmt = useFormatteurs();
  return (ligne: RadarAdvertiserRow): string => {
    const reponse = ligne.reply;
    if (!reponse) return '';
    const jours = joursEcoules(reponse.received_at);
    const quand =
      jours <= 0
        ? t('quand.aujourdhui', { heure: fmt.heure(reponse.received_at) })
        : jours === 1
          ? t('quand.hier', { heure: fmt.heure(reponse.received_at) })
          : t('quand.le', { date: fmt.jourMois(reponse.received_at), heure: fmt.heure(reponse.received_at) });
    // TCK-3061 (clôture) — « Captures déposées par Pape Ndiaye hier à 17:10 · Duplex 4 chambres · Ouakam », comme la maquette.
    const canal = reponse.proof === 'screenshot' && reponse.deposited_by
      ? t('canalPar.screenshot', { quand, nom: reponse.deposited_by.name })
      : t(`canal.${reponse.proof}`, { quand });
    const annonce = annonceDeLaReponse(reponse.listing ?? null, t('annonceNumero', { id: reponse.listing?.id ?? 0 }));
    return annonce ? `${canal} · ${annonce}` : canal;
  };
}

/**
 * TCK-3061 (clôture) — « Duplex 4 chambres · Ouakam » : le titre lu, puis le quartier lu s'il n'y est pas déjà ; sans
 * titre, « n° 1036 » (le repli) ; sans annonce, rien.
 */
export function annonceDeLaReponse(
  annonce: { readonly id: number; readonly title: string | null; readonly neighborhood: string | null } | null,
  repli: string,
): string | null {
  if (!annonce) return null;
  const titre = annonce.title ?? repli;
  const quartier = annonce.neighborhood;
  return quartier && !titre.toLocaleLowerCase('fr').includes(quartier.toLocaleLowerCase('fr')) ? `${titre} · ${quartier}` : titre;
}

function Extrait({ ligne }: { readonly ligne: RadarAdvertiserRow }) {
  const t = useTranslations(T);
  const extrait = ligne.reply?.excerpt;
  return extrait ? <>{t('reply.excerpt', { texte: extrait })}</> : <span className="text-muted-foreground">{t('reply.noExcerpt')}</span>;
}

/**
 * Les gestes d'une ligne, par file. « Publier pour lui › » d'« Accord reçu » au seul `super_admin` (`<Geste>` : absent,
 * ni grisé, au `support`). TCK-3063 — « Relancer la réclamation » aux deux niveaux (`platform.radar.operate`).
 */
export function ActionsDeLaLigne({ ligne, file, plein }: { readonly ligne: RadarAdvertiserRow; readonly file: RadarAdvertiserQueue; readonly plein?: boolean }) {
  const t = useTranslations(T);
  const hrefDeLaFiche = useHrefDeLaFiche();
  // Au bureau, le petit bouton de la maquette (28 px, 13 px) ; au téléphone, 44 px pleine largeur.
  const taille = plein ? 'h-11 w-full text-[0.9375rem]' : 'h-[1.75rem] px-[0.625rem] text-detail';
  if (file === 'replied') {
    return (
      <Link href={hrefDeLaFiche(ligne.id, file)} className={cn(buttonVariants({ size: 'sm' }), taille, 'whitespace-nowrap')}>
        {t('actions.readAndDecide')}
        <span className="sr-only">{` — ${ligne.display_name || t('unnamed')}`}</span>
      </Link>
    );
  }
  if (file === 'consented') {
    return (
      <span className={cn('flex gap-2', plein ? 'flex-col' : 'items-center justify-end')}>
        {/* TCK-3063 (ADR-0143) — « Relancer la réclamation » : le geste prend l'annonceur en charge avant d'ouvrir. */}
        <RelanceReclamation
          advertiserId={ligne.id}
          nom={ligne.display_name || t('unnamed')}
          depuis="ligne"
          variant="outline"
          size="sm"
          className={cn(taille, 'whitespace-nowrap')}
          desactive={(ligne.claim_reminders?.sent ?? 0) >= (ligne.claim_reminders?.max ?? Infinity)}
        />
        <Geste geste="platform.radar.publish">
          <Link href={`/super-admin/radar/advertisers/${ligne.id}/publish`} className={cn(buttonVariants({ size: 'sm' }), taille, 'whitespace-nowrap')}>
            {t('actions.publishForThem')}
            <span className="sr-only">{` — ${ligne.display_name || t('unnamed')}`}</span>
          </Link>
        </Geste>
      </span>
    );
  }
  return null;
}

function useColonnes(file: RadarAdvertiserQueue): DataTableColumn<RadarAdvertiserRow>[] {
  const t = useTranslations(T);
  const fmt = useFormatteurs();
  const age = useAge();
  const canal = useCanal();
  const publie = useAutorisation()('platform.radar.publish'); // TCK-3063

  const qui: DataTableColumn<RadarAdvertiserRow> = { id: 'name', header: t('columns.name'), className: 'truncate', cell: (r) => <Qui ligne={r} file={file} /> };
  const prise: DataTableColumn<RadarAdvertiserRow> = {
    id: 'claim',
    header: t('columns.claim'),
    className: 'w-[9rem] truncate text-muted-foreground',
    cell: (r) => <PriseEnCharge ligne={r} />,
  };
  const echeance = (classeEchue: string): DataTableColumn<RadarAdvertiserRow> => ({
    id: 'due',
    header: t(file === 'follow_up' ? 'columns.dueSince' : 'columns.due'),
    className: 'w-[10rem] tabular-nums',
    cell: (r) => {
      const suivi = r.follow_up;
      if (!suivi?.due_at) return VALEUR_ABSENTE;
      const aujourdhui = joursEcoules(suivi.due_at) === 0;
      return (
        <span className="block leading-tight">
          <span className={cn('block', !aujourdhui && classeEchue)}>{aujourdhui ? t('today') : fmt.jourMois(suivi.due_at)}</span>
          {suivi.propose_no_answer ? <span className="block text-legende text-muted-foreground">{t('proposeNoAnswer')}</span> : null}
        </span>
      );
    },
  });
  const messageDu: DataTableColumn<RadarAdvertiserRow> = {
    id: 'sent',
    header: t('columns.sent'),
    className: 'w-[7.5rem] tabular-nums text-encre-douce',
    cell: (r) => (r.follow_up?.sent_at ? fmt.jourMois(r.follow_up.sent_at) : VALEUR_ABSENTE),
  };
  const annonces: DataTableColumn<RadarAdvertiserRow> = { id: 'counts', header: t('columns.counts'), className: 'w-[10rem]', cell: (r) => <ComptesDesAnnonces ligne={r} /> };

  switch (file) {
    case 'replied':
      return [
        { ...qui, className: 'w-[14.375rem] truncate' },
        {
          id: 'reply',
          header: t('columns.reply'),
          className: 'truncate',
          cell: (r) => (
            <span className="block min-w-0 leading-tight">
              <span className="block truncate font-medium">
                <Extrait ligne={r} />
              </span>
              {/* TCK-3061 (clôture) — l'icône WhatsApp devant une réponse reçue par l'API, comme la maquette. */}
              <span className="mt-0.5 flex min-w-0 items-center gap-1 text-legende text-muted-foreground">
                {r.reply?.proof === 'provider_message' ? <IconeWhatsApp className="size-3 flex-none text-success lg:size-3" /> : null}
                <span className="truncate">{canal(r)}</span>
              </span>
            </span>
          ),
        },
        { id: 'verdict', header: t('columns.verdict'), className: 'w-[7.5rem]', cell: (r) => <Verdict ligne={r} /> },
        {
          id: 'received',
          header: t('columns.received'),
          className: 'w-[7.5rem] truncate',
          cell: (r) => (
            <span className="block leading-tight">
              <span className="block">{age(r.reply?.received_at)}</span>
              <span className="block truncate text-legende text-muted-foreground">
                <PriseEnCharge ligne={r} vide={t('claimedByNobody')} court />
              </span>
            </span>
          ),
        },
        { id: 'actions', header: t('columns.actions'), headerSrOnly: true, align: 'end', className: 'w-[8.5rem]', cell: (r) => <ActionsDeLaLigne ligne={r} file={file} /> },
      ];
    case 'follow_up':
      return [
        qui,
        messageDu,
        echeance('font-medium text-warning'),
        {
          id: 'rank',
          header: t('columns.rank'),
          className: 'w-[6rem] text-encre-douce',
          cell: (r) => (r.follow_up ? t('rank', { n: r.follow_up.rank + 1 }) : VALEUR_ABSENTE),
        },
        prise,
      ];
    case 'to_contact':
      return [
        qui,
        {
          id: 'reviewed',
          header: t('columns.reviewed'),
          className: 'w-[16.25rem]',
          cell: (r) => (
            <span className="block leading-tight">
              <span className="block">{t('reviewedCount', { count: r.counts?.reviewed ?? 0 })}</span>
              {(r.counts?.contacted ?? 0) > 0 ? (
                <span className="block text-legende text-muted-foreground">{t('contactedCount', { count: r.counts?.contacted ?? 0 })}</span>
              ) : null}
            </span>
          ),
        },
        {
          id: 'oldest',
          header: t('columns.oldest'),
          className: 'w-[12.5rem] text-encre-douce',
          cell: (r) => age(r.oldest_reviewed_at),
        },
        prise,
      ];
    case 'consented':
      return [
        qui,
        {
          id: 'confirmed',
          header: t('columns.confirmed'),
          className: 'w-[10.625rem] tabular-nums',
          cell: (r) => (r.consent?.confirmed_at ? t('confirmedOn', { date: fmt.jourMois(r.consent.confirmed_at) }) : VALEUR_ABSENTE),
        },
        {
          id: 'link',
          header: t('columns.link'),
          className: 'w-[10rem]',
          cell: (r) => {
            const fin = r.consent?.claim_expires_at;
            const expire = fin ? new Date(fin).getTime() <= Date.now() : false;
            return (
              <span className="block leading-tight">
                <span className={cn('block tabular-nums', expire && 'font-medium text-warning')}>{fin ? fmt.jourMois(fin) : VALEUR_ABSENTE}</span>
                <span className="block text-legende text-muted-foreground">{t(!fin ? 'linkNone' : expire ? 'linkExpired' : 'claimAwaited')}</span>
                {/* TCK-3063 — « relancée le … · prochaine possible le … », ou « épuisées » : lu à l'API. */}
                <PhraseDesRelances resume={r.claim_reminders} className="text-legende" />
              </span>
            );
          },
        },
        {
          id: 'listings',
          header: t('columns.listings'),
          className: 'w-[6.875rem] text-encre-douce',
          cell: (r) => t('listingsCount', { count: r.consent?.consented_count ?? 0 }),
        },
        // TCK-3063 — deux gestes au `super_admin` (relancer, publier) : la colonne de la maquette, 290 au lieu de 170.
        { id: 'actions', header: t('columns.actions'), headerSrOnly: true, align: 'end', className: publie ? 'w-[18.125rem]' : 'w-[10.625rem]', cell: (r) => <ActionsDeLaLigne ligne={r} file={file} /> },
      ];
    case 'left_to_operator':
      return [
        qui,
        annonces,
        {
          id: 'purge',
          header: t('columns.purge'),
          className: 'w-[12rem] tabular-nums',
          cell: (r) =>
            r.left_purge_at ? (
              <span className="block leading-tight">
                <span className="block">{fmt.date(r.left_purge_at)}</span>
                <span className="block text-legende text-muted-foreground">{t('purgeHint')}</span>
              </span>
            ) : (
              VALEUR_ABSENTE
            ),
        },
        prise,
      ];
    case 'awaiting':
      return [qui, messageDu, echeance(''), annonces, prise];
  }
}

/** La table d'une file, au bureau (dès `md`). */
export function TableDeLaFile({ file, lignes }: { readonly file: RadarAdvertiserQueue; readonly lignes: readonly RadarAdvertiserRow[] }) {
  const t = useTranslations(T);
  const colonnes = useColonnes(file);
  return (
    <DataTable
      caption={t(`captions.${file}`)}
      columns={colonnes}
      rows={lignes}
      rowKey={(r) => r.id}
      rowProps={(r) => ({
        'data-testid': `radar-annonceur-${r.id}`,
        className: cn(
          '[&>td]:align-middle [&>td]:whitespace-nowrap',
          file === 'replied' ? 'h-[3.75rem] bg-warning/[0.04]' : file === 'consented' ? 'h-[3.25rem]' : 'h-[3rem]',
        ),
      })}
      density="compact"
      colonneLibre={11}
      className="hidden md:block [&_table]:table-fixed [&_thead_tr]:h-[2.5rem] [&_thead_th]:text-detail"
      data-testid={`table-${file}`}
    />
  );
}

/** Au téléphone (5a) : une carte par annonceur ; « Réponses à lire » montre l'extrait, le verdict et « Lire et trancher ». */
export function CartesDeLaFile({ file, lignes }: { readonly file: RadarAdvertiserQueue; readonly lignes: readonly RadarAdvertiserRow[] }) {
  const t = useTranslations(T);
  const tFiche = useTranslations('superAdmin.pages.radar.listing');
  const fmt = useFormatteurs();
  const age = useAge();
  const canal = useCanal();
  const hrefDeLaFiche = useHrefDeLaFiche();
  return (
    <ul aria-label={t(`captions.${file}`)} className="space-y-3 md:hidden" data-testid={`cartes-${file}`}>
      {lignes.map((r) => (
        <li
          key={r.id}
          data-testid={`radar-carte-${r.id}`}
          className={cn('rounded-xl border bg-card p-4', file === 'replied' ? 'border-warning/30' : 'border-border')}
        >
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <Link href={hrefDeLaFiche(r.id, file)} className="block truncate rounded-sm text-base leading-tight font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring">
                {r.display_name || t('unnamed')}
              </Link>
              <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">
                {tFiche(`options.natures.${r.nature}`)}
                {file === 'replied' ? null : <span className="tabular-nums"> · {r.phone ? formaterTelephone(r.phone) : t('noPhone')}</span>}
              </p>
            </div>
            {file === 'replied' ? <span className="text-detail text-muted-foreground">{age(r.reply?.received_at)}</span> : null}
          </div>
          {r.do_not_contact_at !== null ? <StatusBadge tone="danger" label={t('doNotContact')} className="mt-2" /> : null}
          {file === 'replied' ? (
            <>
              <div className="mt-3 flex gap-2 rounded-lg bg-muted/60 p-3">
                <Quote className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
                <p className="text-[0.9375rem] leading-snug">{r.reply?.excerpt ?? t('reply.noExcerpt')}</p>
              </div>
              <p className="mt-2 text-detail text-muted-foreground">{canal(r)}</p>
              <div className="mt-3">
                <Verdict ligne={r} enLigne />
              </div>
            </>
          ) : (
            <p className="mt-2 text-sm text-encre-douce" data-testid={`radar-carte-detail-${r.id}`}>
              {file === 'follow_up' || file === 'awaiting'
                ? r.follow_up?.due_at
                  ? t('cardDue', { date: fmt.jourMois(r.follow_up.due_at) })
                  : VALEUR_ABSENTE
                : file === 'to_contact'
                  ? t('reviewedCount', { count: r.counts?.reviewed ?? 0 })
                  : file === 'consented'
                    ? r.consent?.claim_expires_at
                      ? t('cardLink', { date: fmt.jourMois(r.consent.claim_expires_at) })
                      : t('linkNone')
                    : r.left_purge_at
                      ? t('cardPurge', { date: fmt.date(r.left_purge_at) })
                      : VALEUR_ABSENTE}
            </p>
          )}
          {r.claim ? (
            <p className="mt-1 text-detail text-muted-foreground">
              <PriseEnCharge ligne={r} />
            </p>
          ) : null}
          <div className="mt-3 empty:hidden">
            <ActionsDeLaLigne ligne={r} file={file} plein />
          </div>
        </li>
      ))}
    </ul>
  );
}
