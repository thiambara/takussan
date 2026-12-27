'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Check, ChevronDown, ChevronRight, CircleCheck, TriangleAlert } from 'lucide-react';

import { Geste, usePeutAgir } from '@/components/admin/super/briques/Geste';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN, gesteDeLaRoute } from '@/lib/navigation/inventaire-console';
import { optionsDeLaSante } from '@/lib/queries/super-admin-sante';
import { cn } from '@/lib/utils';
import type {
  FailedJobGroup,
  HealthcheckStatus,
  HealthDomain,
  HealthLevel,
  PlatformHealth,
  ScheduledTask,
} from '@/types/super-admin';

// TCK-3073 — par son fichier : l'état de lecture de la console (« Réservé », ou gris avec « Réessayer »).
import { EtatDeLecture } from './briques/PageDeConsole';
import { ActionsDeLaSante, REQUETE_TELEPHONE } from './sante/EnTeteDeLaSante';
import { useLibellesDeSante } from './sante/libelles';
import { Pastille, PointEtat, TeteSection, type TonDeSante } from './sante/pieces';

/**
 * TCK-364 — la donnée porte la CLÉ, le rendu la résout (`superAdmin.systemHealth.checks.*`).
 *
 * TCK-2129 — une entrée par sonde de `HealthcheckService::probe()`, dans son ordre : l'état général est le pire de
 * TOUTES, et une sonde absente de l'écran faisait dire « En panne » à la page sans qu'aucune ligne ne le montre.
 * `HealthcheckTuilesConcordanceTest` (API) et `system-health.concordance.test.ts` lisent cette liste.
 *
 * TCK-3072 — le domaine de repli quand l'API n'en émet pas (`HealthcheckService::DOMAINS`).
 */
type CheckKey =
  | 'db'
  | 'cache'
  | 'storage'
  | 'media_storage'
  | 'mail'
  | 'sms'
  | 'whatsapp'
  | 'search'
  | 'queue'
  | 'workers'
  | 'scheduler'
  | 'proxies'
  | 'lemon_squeezy_webhook'
  | 'radar_phone_key'
  | 'ai_providers';

const CHECKS: Array<{ key: CheckKey; domain: HealthDomain }> = [
  { key: 'db', domain: 'data' },
  { key: 'cache', domain: 'data' },
  { key: 'storage', domain: 'data' },
  { key: 'media_storage', domain: 'data' },
  { key: 'mail', domain: 'delivery' },
  { key: 'sms', domain: 'delivery' },
  { key: 'whatsapp', domain: 'delivery' },
  { key: 'search', domain: 'data' },
  { key: 'queue', domain: 'processing' },
  { key: 'workers', domain: 'processing' },
  { key: 'scheduler', domain: 'processing' },
  { key: 'proxies', domain: 'configuration' },
  { key: 'lemon_squeezy_webhook', domain: 'configuration' },
  { key: 'radar_phone_key', domain: 'configuration' },
  { key: 'ai_providers', domain: 'configuration' },
];

const DOMAINES: readonly HealthDomain[] = ['data', 'delivery', 'processing', 'configuration'];

const PAGE_DES_ECHECS = '/super-admin/system/jobs';
const PAGE_DU_PLANIFICATEUR = '/super-admin/system/scheduler';

/**
 * TCK-3072 — où mène un service en faute. `mail`/`sms`/`whatsapp` : nulle part (**Tranché à la rédaction** : aucune
 * page de la console ne liste les envois). Chaque lien passe par `<Geste>` avec le geste de SA page, lu dans
 * l'inventaire : un service sans destination ouverte au niveau n'a pas de lien.
 */
const DESTINATIONS: Partial<Record<CheckKey, string>> = {
  scheduler: PAGE_DU_PLANIFICATEUR,
  queue: PAGE_DES_ECHECS,
  workers: PAGE_DES_ECHECS,
  ai_providers: '/super-admin/ai',
};

const TON: Record<HealthLevel, TonDeSante> = { ok: 'succes', degraded: 'alerte', failed: 'danger' };

interface Sonde {
  readonly key: CheckKey;
  readonly domain: HealthDomain;
  readonly statut: HealthcheckStatus;
}

/** Les sondes rendues par l'API (une sonde sans statut n'est pas une sonde : `queue` porte aussi ses comptes). */
function sondesDe(sante: PlatformHealth): Sonde[] {
  return CHECKS.flatMap(({ key, domain }) => {
    const brut = sante[key] as Partial<HealthcheckStatus> | undefined;
    if (!brut || typeof brut.status !== 'string') return [];
    return [{ key, domain: brut.domain ?? domain, statut: brut as HealthcheckStatus }];
  });
}

/** En faute : tout statut autre que `ok` (un statut inconnu compte, et s'affiche brut). Le plus grave d'abord. */
function enFaute(sondes: readonly Sonde[]): Sonde[] {
  const rang = (s: Sonde) => (s.statut.status === 'failed' ? 0 : s.statut.status === 'degraded' ? 1 : 2);
  return sondes.filter((s) => s.statut.status !== 'ok').sort((a, b) => rang(a) - rang(b));
}

/** Le plus ancien `since` connu parmi les sondes en faute ; `null` si aucune n'est datée. */
function plusAncienDepuis(fautes: readonly Sonde[]): string | null {
  const dates = fautes.map((s) => s.statut.since).filter((d): d is string => typeof d === 'string');
  return dates.length ? dates.reduce((a, b) => (Date.parse(a) <= Date.parse(b) ? a : b)) : null;
}

/**
 * TCK-3072 (décision 2a de l'audit 13) — l'onglet **État** de Santé : « ce qui ne va pas d'abord ».
 *
 *  · un **verdict en phrase** en tête (« 1 service dégradé : SMS — <motif>, depuis 13:50 (12 min) ») ;
 *  · **À regarder** : une ligne par service en faute (point, nom, statut, motif traduit, depuis, lien), puis le
 *    planificateur et les tâches en échec s'ils ont quelque chose à dire ;
 *  · **Files de tâches** par file (en attente, plus ancienne en durée lisible) et « Tâches en échec sur 24 h » ;
 *  · **Tout le reste fonctionne**, replié par domaine.
 *
 * Une lecture en échec n'est jamais « Tout fonctionne » (`EtatDeLecture`) ; une erreur APRÈS une première lecture
 * garde l'affichage précédent. Relecture à 30 s.
 */
export function HealthDashboard() {
  const sante = useQuery(optionsDeLaSante.etat());
  const superAdmin = usePeutAgir(GESTE_SUPER_ADMIN);
  // Lus sous les clés des onglets (compteur, point) : aucune requête de plus quand la page est montée.
  const planificateur = useQuery(optionsDeLaSante.planificateur());
  const groupes = useQuery(optionsDeLaSante.groupes(null, superAdmin));
  const telephone = useMatchesMedia(REQUETE_TELEPHONE);

  return (
    <EtatDeLecture
      chargement={sante.isPending}
      erreur={sante.data ? null : sante.error}
      donnee={sante.data}
      onRetry={() => void sante.refetch()}
      lignesDeSquelette={3}
      classeDeLigne="h-32 rounded-xl"
      panne="sante"
    >
      {sante.data ? (
        <ContenuDeLEtat
          sante={sante.data.data}
          superAdmin={superAdmin}
          telephone={telephone}
          planificateur={planificateur.data?.meta ?? null}
          tachesPlanifiees={planificateur.data?.data ?? []}
          groupes={superAdmin ? (groupes.data?.data ?? []) : []}
          compteDesGroupes={superAdmin ? (groupes.data?.meta ?? null) : null}
        />
      ) : null}
    </EtatDeLecture>
  );
}

interface ContenuProps {
  readonly sante: PlatformHealth;
  readonly superAdmin: boolean;
  readonly telephone: boolean;
  readonly planificateur: { late: number; failed: number } | null;
  readonly tachesPlanifiees: readonly ScheduledTask[];
  readonly groupes: readonly FailedJobGroup[];
  readonly compteDesGroupes: { types: number; oldest_failed_at: string | null } | null;
}

function ContenuDeLEtat({ sante, superAdmin, telephone, planificateur, tachesPlanifiees, groupes, compteDesGroupes }: ContenuProps) {
  const sondes = sondesDe(sante);
  const fautes = enFaute(sondes);
  const saines = sondes.filter((s) => s.statut.status === 'ok');

  return (
    <div className="space-y-5" data-testid="sante-etat">
      <Verdict sante={sante} sondes={sondes} fautes={fautes} telephone={telephone} />
      <div className={cn('grid grid-cols-1 gap-5', !telephone && 'lg:grid-cols-[1.35fr_1fr]')}>
        <ARegarder
          fautes={fautes}
          superAdmin={superAdmin}
          telephone={telephone}
          planificateur={planificateur}
          tachesPlanifiees={tachesPlanifiees}
          echecs24h={sante.queue?.failed_24h ?? 0}
          groupes={groupes}
          compteDesGroupes={compteDesGroupes}
          generee={sante.generated_at}
        />
        <FilesDeTaches sante={sante} superAdmin={superAdmin} telephone={telephone} />
      </div>
      <ToutLeReste saines={saines} incident={fautes.length > 0} telephone={telephone} />
      <ActionsDeLaSante place="pied" />
    </div>
  );
}

/* ─────────────────────────────── Verdict ─────────────────────────────── */

function Verdict({
  sante,
  sondes,
  fautes,
  telephone,
}: {
  readonly sante: PlatformHealth;
  readonly sondes: readonly Sonde[];
  readonly fautes: readonly Sonde[];
  readonly telephone: boolean;
}) {
  const t = useTranslations('superAdmin.sante.etat.verdict');
  const tSondes = useTranslations('superAdmin.systemHealth.checks');
  const tMotifs = useTranslations('superAdmin.systemHealth.hint.reason');
  const fmt = useFormatteurs();
  const lib = useLibellesDeSante();
  const echecs = sante.queue?.failed_24h ?? 0;

  if (fautes.length === 0) {
    return (
      <section
        data-testid="verdict"
        data-ton="succes"
        className={cn('flex items-start gap-3 rounded-xl border border-success/30 bg-success/[0.07]', telephone ? 'p-4' : 'px-5 py-4')}
      >
        <CircleCheck className="mt-0.5 size-5 flex-none text-success" strokeWidth={1.75} aria-hidden="true" />
        <div className="min-w-0">
          <p className={cn('font-semibold text-foreground', telephone ? 'text-[1.0625rem]' : 'text-base')}>
            {t('toutFonctionne', { count: sondes.length })}
          </p>
          <p className="mt-0.5 text-[0.8125rem] text-encre-douce">
            {echecs > 0 ? t('tachesEnEchec', { count: echecs }) : t('aucuneTache')}
          </p>
        </div>
      </section>
    );
  }

  const panne = fautes.some((s) => s.statut.status === 'failed');
  const degradees = fautes.every((s) => s.statut.status === 'degraded');
  const cleTitre = degradees ? 'degrades' : panne && fautes.every((s) => s.statut.status === 'failed') ? 'enPanne' : 'enFaute';
  const noms = fautes.map((s) => tSondes(s.key)).join(', ');
  const seule = fautes.length === 1 ? fautes[0] : null;
  const motif = seule?.statut.reason ? (tMotifs.has(seule.statut.reason) ? tMotifs(seule.statut.reason) : seule.statut.reason) : null;
  const depuis = seule ? (seule.statut.since ?? null) : plusAncienDepuis(fautes);
  const duree = lib.ecart(depuis, sante.generated_at);

  return (
    <section
      data-testid="verdict"
      data-ton={panne ? 'danger' : 'alerte'}
      className={cn(
        'flex items-start gap-3 rounded-xl border',
        panne ? 'border-destructive/30 bg-destructive/[0.06]' : 'border-warning/35 bg-warning/[0.09]',
        telephone ? 'p-4' : 'px-5 py-4',
      )}
    >
      <TriangleAlert className={cn('mt-0.5 size-5 flex-none', panne ? 'text-destructive' : 'text-warning')} strokeWidth={1.75} aria-hidden="true" />
      <div className="min-w-0">
        <p className={cn('leading-snug font-semibold text-foreground', telephone ? 'text-[1.0625rem]' : 'text-base')}>
          {t(cleTitre, { count: fautes.length })} : {noms}
          {motif ? <> — {motif}</> : null}
          {depuis ? (
            <>
              , {t('depuis', { heure: fmt.heure(depuis) })}
              {duree ? <span className="font-normal text-encre-douce"> ({duree})</span> : null}
            </>
          ) : null}
        </p>
        <p className="mt-0.5 text-[0.8125rem] text-encre-douce">
          {t('fonctionnent', { ok: sondes.length - fautes.length, total: sondes.length })}
        </p>
      </div>
    </section>
  );
}

/* ─────────────────────────────── À regarder ─────────────────────────────── */

function LienVoir({ href, libelle, telephone = false }: { readonly href: string; readonly libelle: string; readonly telephone?: boolean }) {
  const t = useTranslations('superAdmin.sante.etat.aRegarder');
  const geste = gesteDeLaRoute(href) ?? GESTE_SUPER_ADMIN;
  // Au téléphone, la maquette ne garde que le chevron (16 px, encre atténuée) : la ligne entière dit où il mène.
  if (telephone) {
    return (
      <Geste geste={geste}>
        <Link
          href={href}
          aria-label={libelle}
          className="flex size-11 flex-none items-center justify-end rounded-sm text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </Geste>
    );
  }
  return (
    <Geste geste={geste}>
      <Link
        href={href}
        aria-label={libelle}
        className="flex flex-none items-center gap-0.5 rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
      >
        {t('voir')}
        <ChevronRight className="size-3.5" aria-hidden="true" />
      </Link>
    </Geste>
  );
}

function LigneARegarder({
  ton,
  nom,
  etat,
  motif,
  depuis,
  sondeA,
  lien,
  sous,
  telephone,
  testId,
  titreTelephone,
  sousTelephone,
}: {
  readonly ton: TonDeSante;
  readonly nom: string;
  readonly etat: string;
  readonly motif?: ReactNode;
  readonly depuis?: string | null;
  readonly sondeA?: string | null;
  readonly lien?: ReactNode;
  readonly sous?: ReactNode;
  readonly telephone: boolean;
  readonly testId: string;
  /** Au téléphone, le titre seul quand l'état se dit en dessous (« Tâches planifiées », puis « 1 en retard · … »). */
  readonly titreTelephone?: string;
  readonly sousTelephone?: ReactNode;
}) {
  if (telephone) {
    const dessous =
      sousTelephone ??
      (motif || depuis
        ? [motif, depuis].filter(Boolean).map((p, i) => (
            <span key={i}>
              {i > 0 ? ' · ' : null}
              {p}
            </span>
          ))
        : null);
    return (
      <div data-testid={testId} className="flex min-h-14 items-center gap-3 px-4 py-2">
        <PointEtat ton={ton} className="size-2.5" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.9375rem] font-semibold text-foreground">
            {titreTelephone ?? `${nom} · ${etat}`}
          </span>
          {dessous ? <span className="block truncate text-[0.8125rem] text-muted-foreground">{dessous}</span> : null}
        </span>
        {lien}
      </div>
    );
  }
  return (
    <div data-testid={testId} className="border-b border-border px-4 py-2.5 last:border-b-0">
      <div className="flex min-h-7 items-center gap-3 text-[0.8125rem]">
        <PointEtat ton={ton} />
        <span className="flex-none font-semibold text-foreground">{nom}</span>
        <Pastille ton={ton}>{etat}</Pastille>
        <span className="min-w-0 flex-1" />
        {depuis ? (
          <span className="flex-none text-muted-foreground tabular-nums" title={sondeA ?? undefined}>
            {depuis}
          </span>
        ) : null}
        {lien}
      </div>
      {motif ? <p className="ml-5 text-[0.8125rem] leading-snug text-encre-douce">{motif}</p> : null}
      {sous}
    </div>
  );
}

function ARegarder({
  fautes,
  superAdmin,
  telephone,
  planificateur,
  tachesPlanifiees,
  echecs24h,
  groupes,
  compteDesGroupes,
  generee,
}: {
  readonly fautes: readonly Sonde[];
  readonly superAdmin: boolean;
  readonly telephone: boolean;
  readonly planificateur: { late: number; failed: number } | null;
  readonly tachesPlanifiees: ContenuProps['tachesPlanifiees'];
  readonly echecs24h: number;
  readonly groupes: ContenuProps['groupes'];
  readonly compteDesGroupes: ContenuProps['compteDesGroupes'];
  readonly generee: string;
}) {
  const t = useTranslations('superAdmin.sante.etat.aRegarder');
  const tCompte = useTranslations('superAdmin.sante.taches.compte');
  const tSondes = useTranslations('superAdmin.systemHealth.checks');
  const tStatut = useTranslations('superAdmin.systemHealth.status');
  const tMotifs = useTranslations('superAdmin.systemHealth.hint.reason');
  const fmt = useFormatteurs();
  const lib = useLibellesDeSante();

  const lignes: ReactNode[] = fautes.map((s) => {
    const statut = s.statut.status;
    const libelleStatut = tStatut.has(statut) ? tStatut(statut) : statut;
    const motif = s.statut.reason ? (tMotifs.has(s.statut.reason) ? tMotifs(s.statut.reason) : s.statut.reason) : null;
    const destination = DESTINATIONS[s.key];
    // Le message brut d'une sonde : rendu seulement s'il est là (l'API le retire hors `super_admin`) ET au
    // `super_admin` — l'écran d'un `viewer` n'en dépend jamais.
    const brut = superAdmin && !telephone && s.statut.error ? s.statut.error : null;
    return (
      <LigneARegarder
        key={s.key}
        testId={`a-regarder-${s.key}`}
        telephone={telephone}
        ton={TON[statut as HealthLevel] ?? 'neutre'}
        nom={tSondes(s.key)}
        etat={libelleStatut}
        motif={motif}
        depuis={s.statut.since ? t('depuis', { heure: fmt.heure(s.statut.since) }) : null}
        sondeA={s.statut.checked_at ? t('sondeA', { heure: fmt.dateTime(s.statut.checked_at, { timeStyle: 'medium' }) }) : null}
        lien={destination ? <LienVoir href={destination} libelle={t('voirLe', { nom: tSondes(s.key) })} telephone={telephone} /> : null}
        sous={
          brut ? (
            <details className="group ml-5 mt-1 text-xs text-muted-foreground">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden="true" />
                {t('detailTechnique')}
              </summary>
              <pre data-testid="detail-technique" className="mt-1 overflow-x-auto rounded-md bg-muted p-2 font-mono whitespace-pre-wrap break-all text-foreground">
                {brut}
              </pre>
            </details>
          ) : null
        }
      />
    );
  });

  // Le planificateur : une tâche en retard ou en échec se dit ici, même quand sa sonde est verte.
  const enRetard = tachesPlanifiees.filter((x) => x.state === 'late');
  const echouees = tachesPlanifiees.filter((x) => x.state === 'failed');
  if (planificateur && planificateur.late + planificateur.failed > 0) {
    const etat = [
      planificateur.late > 0 ? t('planifiees.enRetard', { count: planificateur.late }) : null,
      planificateur.failed > 0 ? t('planifiees.enEchec', { count: planificateur.failed }) : null,
    ]
      .filter(Boolean)
      .join(' · ');
    const motif = [
      ...enRetard.map((x) => t('planifiees.retardDe', { nom: lib.tache(x.key, x.task), duree: lib.ecart(x.late_since, generee) ?? '—' })),
      ...echouees.map((x) => t('planifiees.echoueeA', { nom: lib.tache(x.key, x.task), heure: fmt.heure(x.last_run_at) })),
    ]
      .slice(0, 3)
      .join(' · ');
    lignes.push(
      <LigneARegarder
        key="planificateur"
        testId="a-regarder-planificateur"
        telephone={telephone}
        ton={planificateur.failed > 0 ? 'danger' : 'alerte'}
        nom={t('planifiees.nom')}
        etat={etat}
        motif={telephone ? null : motif || null}
        titreTelephone={t('planifiees.nom')}
        sousTelephone={etat}
        lien={<LienVoir href={PAGE_DU_PLANIFICATEUR} libelle={t('planifiees.voir')} telephone={telephone} />}
      />,
    );
  }

  // Les tâches en échec : au `super_admin` seul (le geste avant le lien, et la lecture des groupes avec lui).
  if (superAdmin && echecs24h > 0) {
    const motif = groupes
      .slice(0, 2)
      .map((g) => t('echecs.type', { nom: lib.tache(g.key, g.type), count: g.count }))
      .join(' · ');
    lignes.push(
      <LigneARegarder
        key="echecs"
        testId="a-regarder-echecs"
        telephone={telephone}
        ton="danger"
        nom={t('echecs.nom')}
        etat={t('echecs.etat', { count: echecs24h })}
        motif={telephone ? null : motif || null}
        titreTelephone={t('echecs.nomCompte', { count: echecs24h })}
        sousTelephone={
          compteDesGroupes
            ? [
                tCompte('types', { count: compteDesGroupes.types }),
                compteDesGroupes.oldest_failed_at
                  ? tCompte('plusAncienne', { duree: lib.ecart(compteDesGroupes.oldest_failed_at, generee) ?? '—' })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')
            : t('echecs.etat', { count: echecs24h })
        }
        lien={<LienVoir href={PAGE_DES_ECHECS} libelle={t('echecs.voir')} telephone={telephone} />}
      />,
    );
  }

  if (telephone) {
    if (lignes.length === 0) return null;
    return (
      <section>
        <p className="mb-1.5 text-detail leading-normal font-semibold tracking-[0.06em] text-muted-foreground uppercase">{t('titre')}</p>
        <div data-testid="a-regarder" className="divide-y divide-border rounded-xl border border-border bg-card">
          {lignes}
        </div>
      </section>
    );
  }

  return (
    <section>
      <TeteSection titre={t('titre')} aide={lignes.length ? t('aide') : undefined} />
      {lignes.length ? (
        <div data-testid="a-regarder" className="rounded-xl border border-border bg-card">
          {lignes}
        </div>
      ) : (
        <div className="flex min-h-[3.25rem] items-center gap-2 rounded-xl border border-border bg-card px-4 text-[0.8125rem] text-muted-foreground">
          <Check className="size-4 text-success" aria-hidden="true" />
          {t('rien')}
        </div>
      )}
    </section>
  );
}

/* ─────────────────────────────── Files de tâches ─────────────────────────────── */

function FilesDeTaches({ sante, superAdmin, telephone }: { readonly sante: PlatformHealth; readonly superAdmin: boolean; readonly telephone: boolean }) {
  const t = useTranslations('superAdmin.sante.etat.files');
  const fmt = useFormatteurs();
  const lib = useLibellesDeSante();
  const queue = sante.queue;
  const files = queue?.queues ?? [];
  const echecs = queue?.failed_24h ?? 0;
  const ancienne = (pending: number, secondes: number) => (pending > 0 ? lib.duree(secondes) : '—');

  if (telephone) {
    return (
      <section>
        <p className="mb-1.5 text-detail leading-normal font-semibold tracking-[0.06em] text-muted-foreground uppercase">{t('titre')}</p>
        <div className="grid grid-cols-2 gap-2">
          {files.map((f) => (
            <div key={f.name} data-testid={`file-${f.name}`} className="rounded-xl border border-border bg-card px-3 py-2.5">
              <p className="truncate text-[0.8125rem] text-muted-foreground">{lib.file(f.name)}</p>
              <p className="mt-0.5 font-display text-xl font-semibold text-foreground tabular-nums">{fmt.nombre(f.pending)}</p>
              <p className="truncate text-xs text-muted-foreground tabular-nums">
                {f.pending > 0 ? t('plusAncienne', { duree: lib.duree(f.oldest_pending_seconds) }) : t('rienEnAttente')}
              </p>
            </div>
          ))}
        </div>
        {/* Au téléphone, le compte des échecs se lit ici hors `super_admin` (sa ligne « À regarder » lui est réservée). */}
        {!superAdmin && echecs > 0 ? (
          <p className="mt-2 text-[0.8125rem] text-muted-foreground">
            {t('echecs24h')} : <strong className="font-semibold text-foreground">{fmt.nombre(echecs)}</strong>
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section>
      <TeteSection titre={t('titre')} aide={t('enCours', { count: queue?.processing ?? 0 })} />
      <div className="rounded-xl border border-border bg-card">
        <div className="grid h-8 grid-cols-[1fr_6.25rem_6.875rem] items-center border-b border-border px-4 text-[0.6875rem] font-semibold tracking-[0.05em] text-muted-foreground uppercase">
          <span>{t('colFile')}</span>
          <span className="text-right">{t('colAttente')}</span>
          <span className="text-right">{t('colAncienne')}</span>
        </div>
        {files.map((f) => (
          <div key={f.name} data-testid={`file-${f.name}`} className="grid h-10 grid-cols-[1fr_6.25rem_6.875rem] items-center border-b border-border px-4 text-[0.8125rem]">
            <span className="truncate font-medium text-foreground">{lib.file(f.name)}</span>
            <span className={cn('text-right tabular-nums', f.pending === 0 ? 'text-muted-foreground' : 'text-foreground')}>{fmt.nombre(f.pending)}</span>
            <span className="text-right text-muted-foreground tabular-nums">{ancienne(f.pending, f.oldest_pending_seconds)}</span>
          </div>
        ))}
        <div className="flex h-10 items-center gap-2 px-4 text-[0.8125rem]">
          <span className="flex-1 text-muted-foreground">{t('echecs24h')}</span>
          <span data-testid="echecs-24h" className={cn('font-semibold tabular-nums', echecs > 0 ? 'text-destructive' : 'text-foreground')}>
            {fmt.nombre(echecs)}
          </span>
          {/* TCK-3073 — le geste avant le lien : le nombre à tous les niveaux, le lien au `super_admin` seul. */}
          {echecs > 0 ? <LienVoir href={PAGE_DES_ECHECS} libelle={t('voirLesEchecs')} /> : null}
        </div>
      </div>
    </section>
  );
}

/* ─────────────────────────────── Tout le reste ─────────────────────────────── */

function ToutLeReste({ saines, incident, telephone }: { readonly saines: readonly Sonde[]; readonly incident: boolean; readonly telephone: boolean }) {
  const t = useTranslations('superAdmin.sante.etat.reste');
  const tSondes = useTranslations('superAdmin.systemHealth.checks');
  const fmt = useFormatteurs();
  const [ouverts, setOuverts] = useState<ReadonlySet<HealthDomain>>(new Set());
  const [telephoneOuvert, setTelephoneOuvert] = useState(false);
  if (saines.length === 0) return null;

  const domaines = DOMAINES.filter((d) => saines.some((s) => s.domain === d));
  const tous = domaines.every((d) => ouverts.has(d));
  const basculer = (d: HealthDomain) =>
    setOuverts((o) => {
      const n = new Set(o);
      if (n.has(d)) n.delete(d);
      else n.add(d);
      return n;
    });

  const sondeA = (s: Sonde) =>
    s.statut.checked_at ? t('sondeA', { heure: fmt.dateTime(s.statut.checked_at, { timeStyle: 'medium' }) }) : undefined;

  const rangees = (
    <div className="divide-y divide-border">
      {domaines.map((d) => {
        const ouvert = ouverts.has(d);
        const ici = saines.filter((s) => s.domain === d);
        return (
          <div key={d} data-testid={`domaine-${d}`}>
            <button
              type="button"
              aria-expanded={ouvert}
              onClick={() => basculer(d)}
              className="flex min-h-10 w-full items-center gap-4 px-4 py-2 text-left text-[0.8125rem] outline-none focus-visible:ring-3 focus-visible:ring-ring"
            >
              <span className="w-[6.875rem] flex-none font-semibold text-foreground">{t(`domaines.${d}`)}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
                {ici.map((s) => (
                  <span key={s.key} className="flex items-center gap-1.5 whitespace-nowrap text-foreground" title={sondeA(s)}>
                    <Check className="size-3.5 text-success" strokeWidth={2.5} aria-hidden="true" />
                    {tSondes(s.key)}
                  </span>
                ))}
              </span>
              <ChevronDown className={cn('size-4 flex-none text-muted-foreground transition-transform', !ouvert && '-rotate-90')} aria-hidden="true" />
            </button>
            {ouvert ? (
              <ul className="space-y-1 px-4 pb-3 pl-[8.875rem] text-[0.8125rem] max-md:pl-4">
                {ici.map((s) => (
                  <li key={s.key} data-testid={`sonde-${s.key}`} className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
                    <span className="font-medium text-foreground">{tSondes(s.key)}</span>
                    {typeof s.statut.latency_ms === 'number' ? <span className="tabular-nums">{t('latence', { ms: fmt.nombre(s.statut.latency_ms) })}</span> : null}
                    {s.statut.driver ? <span>{t('pilote', { pilote: s.statut.driver })}</span> : null}
                    {s.statut.checked_at ? <span className="tabular-nums">{sondeA(s)}</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
    </div>
  );

  if (telephone) {
    return (
      <section className="rounded-xl border border-border bg-card">
        <button
          type="button"
          aria-expanded={telephoneOuvert}
          onClick={() => {
            setTelephoneOuvert((o) => !o);
            setOuverts(new Set(domaines));
          }}
          className="flex min-h-12 w-full items-center gap-2 px-4 text-left text-[0.9375rem] text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <Check className="size-4 text-success" strokeWidth={2.5} aria-hidden="true" />
          <span className="flex-1">{incident ? t('telephone', { count: saines.length }) : t('telephoneOk', { count: saines.length })}</span>
          <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', telephoneOuvert && 'rotate-180')} aria-hidden="true" />
        </button>
        {telephoneOuvert ? <div className="border-t border-border">{rangees}</div> : null}
      </section>
    );
  }

  return (
    <section>
      <TeteSection
        titre={incident ? t('titreIncident', { count: saines.length }) : t('titre', { count: saines.length })}
        action={
          <button
            type="button"
            onClick={() => setOuverts(tous ? new Set() : new Set(domaines))}
            className="rounded-sm text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
          >
            {tous ? t('toutReplier') : t('toutDeplier')}
          </button>
        }
      />
      <div data-testid="tout-le-reste" className="rounded-xl border border-border bg-card">
        {rangees}
      </div>
    </section>
  );
}
