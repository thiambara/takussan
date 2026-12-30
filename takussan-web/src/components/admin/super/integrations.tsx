'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronRight, CreditCard, PlugZap, Replace } from 'lucide-react';

import { AgencyCombobox } from '@/components/admin/super/AgencyCombobox';
import { Geste, PageDeConsole, RecapitulatifDuGeste, SousNavigation, usePeutAgir } from '@/components/admin/super/briques';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { StatusBadge, type StatusTone } from '@/components/console';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PanneauDroit } from '@/components/ui/panneau-droit';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useVueDansLUrl } from '@/hooks/useVueDansLUrl';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { useFormatteurs, VALEUR_ABSENTE, type Formatteurs } from '@/lib/format/useFormatteurs';
import { gesteDeLaRoute, GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { fetchAdminIntegrations, fetchIntegrationWebhooks, patchAdminIntegration, testAdminIntegration } from '@/lib/queries/super-admin';
import { optionsDeLaSante } from '@/lib/queries/super-admin-sante';
import { lireTable } from '@/lib/table-de-statut';
import { cn } from '@/lib/utils';
import type { ApiError } from '@/lib/api';
import type {
  AdminIntegration,
  AdminIntegrationsResponse,
  HealthLevel,
  IntegrationWebhookLog,
  IntegrationWebhooksResponse,
  PlatformHealth,
} from '@/types/super-admin';

import { REQUETE_TELEPHONE } from './sante/EnTeteDeLaSante';

/**
 * TCK-3076 (audit 13 § 9, décision 8a) — **Paramètres › Intégrations** : les comptes de paiement des agences, en table
 * par agence (fournisseur, environnement, état, dernière utilisation, contrôle), en échec d'abord ; le filtre d'agence
 * vit dans l'adresse (`?agence=<id>`, pour que la fiche d'agence y mène) ; un panneau par compte : identifiants masqués
 * SOUS LES NOMS du formulaire de remplacement, « Tester la connexion », « Remplacer des identifiants… » par
 * `RecapitulatifDuGeste` (l'agence et l'environnement nommés avant tout `PATCH`), « Notifications reçues ».
 *
 * Aucune valeur d'identifiant n'atteint la console : l'API ne rend que `••••` (et quatre caractères au-delà de douze),
 * et la saisie d'un remplacement n'est jamais redite dans le récapitulatif. Au téléphone, la page se lit : ni test ni
 * remplacement.
 */

const CLE = ['super-admin', 'integrations'] as const;

/** Les catégories connues ; leur libellé vit dans `superAdmin.integrations.categories.*`. */
export const INTEGRATION_CATEGORIES = new Set(['payments', 'messaging', 'email', 'storage', 'other']);

type EtatAffiche = 'healthy' | 'failed' | 'disabled' | 'jamais' | 'provider_retired';

/** L'état lu : « Jamais testée » quand aucun contrôle n'a eu lieu (plus d'« État inconnu »). */
export function etatAffiche(integration: Pick<AdminIntegration, 'status' | 'last_health_check_at'>): EtatAffiche {
  if (integration.status === 'provider_retired') return 'provider_retired';
  if (integration.status === 'disabled') return 'disabled';
  if (!integration.last_health_check_at) return 'jamais';
  if (integration.status === 'failed' || integration.status === 'healthy') return integration.status;
  return 'jamais';
}

const TONS_D_ETAT: Record<EtatAffiche, StatusTone> = {
  healthy: 'success',
  failed: 'danger',
  disabled: 'neutral',
  jamais: 'neutral',
  provider_retired: 'neutral',
};

/** Les tons d'une notification reçue (`IntegrationWebhookLog.status`). */
const TONS_DE_NOTIFICATION: Record<'received' | 'processed' | 'rejected' | 'failed', StatusTone> = {
  received: 'neutral',
  processed: 'neutral',
  rejected: 'danger',
  failed: 'danger',
};

/** Les sondes de Santé que la ligne « Fournisseurs de la plateforme » lit, dans cet ordre. */
const SONDES = ['sms', 'whatsapp', 'mail', 'ai_providers', 'lemon_squeezy_webhook'] as const;
const SIGNES: Record<HealthLevel, string> = { ok: '✓', degraded: '⚠', failed: '✕' };
const ENCRES: Record<HealthLevel, string> = { ok: 'text-foreground', degraded: 'font-medium text-warning', failed: 'font-medium text-destructive' };
const EVENEMENTS = new Set(['paid', 'pending', 'failed', 'refunded', 'ignored']);
const MOTIFS_DE_TEST = new Set(['missing_required_credentials', 'integration_inactive']);
const TOUS = '__tous__';

/** L'heure seule aujourd'hui, le jour et l'heure avant. */
function quandCourt(iso: string | null, fmt: Formatteurs): string {
  if (!iso) return VALEUR_ABSENTE;
  return new Date(iso).toDateString() === new Date().toDateString() ? fmt.heure(iso) : `${fmt.jourMois(iso)} ${fmt.heure(iso)}`;
}

function useLibelles() {
  const t = useTranslations('superAdmin.integrations');
  return {
    // `agency_id` nul : la plateforme ; une agence absente de la réponse reste désignée par son numéro.
    agence: (i: AdminIntegration) => i.agency?.name ?? (i.agency_id === null ? t('plateforme') : t('agenceNumero', { id: i.agency_id })),
    environnement: (i: AdminIntegration) => t(`environnements.${i.environment ?? 'inconnu'}`),
    environnementPhrase: (i: AdminIntegration) => t(`environnementsPhrase.${i.environment ?? 'inconnu'}`),
    etat: (i: AdminIntegration) => t(`statuses.${etatAffiche(i)}`),
    categorie: (c: string) => (INTEGRATION_CATEGORIES.has(c) ? t(`categories.${c}`) : c),
  };
}

function Etat({ integration }: { readonly integration: AdminIntegration }) {
  const lib = useLibelles();
  return <StatusBadge tone={lireTable(TONS_D_ETAT, etatAffiche(integration)) ?? 'neutral'} label={lib.etat(integration)} className="shrink-0" />;
}

function Terme({ children, infobulle }: { readonly children: ReactNode; readonly infobulle: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<button type="button" />} className="cursor-help underline decoration-foreground/40 decoration-dotted underline-offset-[3px]">
        {children}
      </TooltipTrigger>
      <TooltipContent>{infobulle}</TooltipContent>
    </Tooltip>
  );
}

/* ─────────────────────────────────────────── La page ─────────────────────────────────────────── */

/** L'écran de `/super-admin/integrations`, monté par la page serveur après `garderPageDeConsole`. */
export function PageDesIntegrations() {
  const tPage = useTranslations('superAdmin.pages.integrations');
  const t = useTranslations('superAdmin.integrations');
  const telephone = useMatchesMedia(REQUETE_TELEPHONE);
  const { params, remplacer } = useVueDansLUrl();
  const agenceBrute = params.get('agence');
  const agenceId = agenceBrute && /^[1-9]\d*$/.test(agenceBrute) ? Number(agenceBrute) : null;
  const fournisseur = params.get('fournisseur') || null;
  const [choisieId, setChoisieId] = useState<number | null>(null);

  const query = useQuery<AdminIntegrationsResponse, ApiError>({
    queryKey: [...CLE, agenceId ?? 'toutes', fournisseur ?? 'tous'],
    queryFn: () => fetchAdminIntegrations({ agencyId: agenceId, provider: fournisseur }),
    staleTime: 30_000,
  });
  // Les fournisseurs du filtre : ceux de toute la plateforme (la même clé que la page sans filtre).
  const tous = useQuery<AdminIntegrationsResponse, ApiError>({
    queryKey: [...CLE, 'toutes', 'tous'],
    queryFn: () => fetchAdminIntegrations(),
    staleTime: 30_000,
    enabled: !telephone,
  });

  const lignes = query.data?.data ?? [];
  const failing = query.data?.meta.failing ?? 0;
  const enEchec = lignes.filter((i) => etatAffiche(i) === 'failed').length;
  const choisie = lignes.find((i) => i.id === choisieId) ?? null;
  const filtre = agenceId !== null || fournisseur !== null;
  const vide = query.data !== undefined && lignes.length === 0 && !filtre;
  const fournisseurs = [...new Map((tous.data?.data ?? lignes).map((i) => [i.provider, i.label])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const panneauOuvert = !telephone && choisie !== null;

  const sousNavigation = (
    <SousNavigation
      pastilles={
        failing > 0
          ? {
              '/super-admin/integrations': (
                <span data-testid="signe-des-integrations" className="text-destructive" aria-label={t('enTete.enEchec', { count: failing })}>
                  ⚠
                </span>
              ),
            }
          : undefined
      }
    />
  );

  return (
    <PageDeConsole
      title={tPage('title')}
      description={tPage('subtitle')}
      sousNavigation={sousNavigation}
      lecture={{ chargement: query.isPending, erreur: query.data ? null : query.error, donnee: query.data, onRetry: () => void query.refetch(), quoi: 'liste', classeDeLigne: 'h-10' }}
    >
      <div className={cn('space-y-4', telephone && '-mx-4 space-y-0', panneauOuvert && 'xl:mr-[30rem]')}>
        {!telephone ? <FournisseursDeLaPlateforme /> : null}
        {vide ? (
          <EmptyState icon={<CreditCard className="size-8" aria-hidden="true" />} title={t('vide.titre')} description={t('vide.detail')} />
        ) : telephone ? (
          <ListeDuTelephone lignes={lignes} enEchec={enEchec} surChoisir={setChoisieId} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-[16rem] flex-1 text-[0.9375rem]" data-testid="en-tete-des-integrations">
                <strong className="font-semibold">{t('enTete.titre')}</strong>
                <span className="text-muted-foreground"> · {query.data?.meta.total ?? 0}</span>
                {enEchec > 0 ? (
                  <>
                    <span className="text-muted-foreground"> · </span>
                    <span className="font-semibold text-destructive">{t('enTete.enEchec', { count: enEchec })}</span>
                  </>
                ) : null}
              </p>
              <AgencyCombobox
                compacte
                label={t('filtres.agence')}
                placeholder={t('filtres.toutes')}
                value={agenceId !== null ? String(agenceId) : ''}
                onChange={(suivante) => {
                  setChoisieId(null);
                  remplacer({ agence: suivante || null });
                }}
              />
              <Select
                value={fournisseur ?? TOUS}
                onValueChange={(v) => {
                  if (v === null) return;
                  setChoisieId(null);
                  remplacer({ fournisseur: v === TOUS ? null : v });
                }}
                items={[{ value: TOUS, label: t('filtres.tous') }, ...fournisseurs.map(([value, label]) => ({ value, label }))]}
              >
                <SelectTrigger size="sm" aria-label={t('filtres.fournisseur')} className="bg-card">
                  <span className="text-muted-foreground">{t('filtres.fournisseur')} :</span>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={TOUS}>{t('filtres.tous')}</SelectItem>
                  {fournisseurs.map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {lignes.length === 0 ? (
              <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">{t('vide.filtre')}</p>
            ) : (
              <TableDesIntegrations lignes={lignes} choisieId={choisieId} etroite={panneauOuvert} surChoisir={setChoisieId} />
            )}
          </>
        )}
      </div>
      <PanneauDIntegration integration={choisie} telephone={telephone} surFermer={() => setChoisieId(null)} />
    </PageDeConsole>
  );
}

/* ─────────────────────────────────────────── La ligne de Santé ─────────────────────────────────────────── */

/** « Fournisseurs de la plateforme : SMS ✓ · WhatsApp ✓ · E-mail ⚠ · IA ✓ — Voir Santé › » (lecture, `platform.health.view`). */
function FournisseursDeLaPlateforme() {
  const peut = usePeutAgir('platform.health.view');
  const sante = useQuery({ ...optionsDeLaSante.etat(peut) });
  const t = useTranslations('superAdmin.integrations.fournisseursPlateforme');
  const donnees: PlatformHealth | undefined = sante.data?.data;
  if (!peut || !donnees) return null;
  const sondes = SONDES.flatMap((cle) => {
    const sonde = donnees[cle];
    return sonde?.status ? [{ cle, niveau: sonde.status }] : [];
  });
  return (
    <div data-testid="fournisseurs-de-la-plateforme" className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-muted/40 px-4 py-2 text-[0.8125rem]">
      <span className="text-muted-foreground">{t('libelle')}</span>
      {sondes.map(({ cle, niveau }, i) => (
        <span key={cle} className="flex items-center gap-3 whitespace-nowrap">
          {i > 0 ? <span className="text-muted-foreground" aria-hidden="true">·</span> : null}
          <span className={lireTable(ENCRES, niveau)} aria-label={`${t(cle)} : ${t(`etats.${niveau}`)}`}>
            {t(cle)} {lireTable(SIGNES, niveau)}
          </span>
        </span>
      ))}
      <Geste geste="platform.health.view">
        <Link href="/super-admin/system/health" className="ml-auto flex items-center gap-0.5 rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring">
          {t('voirSante')}
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Link>
      </Geste>
    </div>
  );
}

/* ─────────────────────────────────────────── La table ─────────────────────────────────────────── */

function TableDesIntegrations({
  lignes,
  choisieId,
  etroite,
  surChoisir,
}: {
  readonly lignes: readonly AdminIntegration[];
  readonly choisieId: number | null;
  readonly etroite: boolean;
  readonly surChoisir: (id: number) => void;
}) {
  const t = useTranslations('superAdmin.integrations');
  const lib = useLibelles();
  const fmt = useFormatteurs();
  // Une seule catégorie existe aujourd'hui (Paiements) : la colonne n'apparaît que si une autre se présente.
  const categories = lignes.some((i) => i.category !== 'payments');
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className={cn('w-full table-fixed text-[0.8125rem]', etroite ? 'min-w-[27.5rem]' : 'min-w-[56rem]')} data-testid="table-des-integrations">
        <caption className="sr-only">{t('tableCaption')}</caption>
        <thead>
          <tr className="h-10 text-left text-[0.6875rem] tracking-[0.05em] text-muted-foreground uppercase [&>th]:border-b [&>th]:border-border [&>th]:font-semibold">
            <th scope="col" className="px-3 pl-4">{t('colonnes.agence')}</th>
            <th scope="col" className={cn('px-3', etroite ? 'w-[8.125rem]' : 'w-[8.75rem]')}>{t('colonnes.fournisseur')}</th>
            {categories && !etroite ? <th scope="col" className="w-[7.5rem] px-3">{t('colonnes.categorie')}</th> : null}
            {etroite ? null : <th scope="col" className="w-[8.75rem] px-3">{t('colonnes.environnement')}</th>}
            <th scope="col" className={cn('px-3', etroite ? 'w-[8.125rem] pr-4' : 'w-[8.75rem]')}>{t('colonnes.etat')}</th>
            {etroite ? null : (
              <>
                <th scope="col" className="w-[9.375rem] px-3 whitespace-nowrap">
                  <span title={t('colonnes.derniereUtilisationAide')}>{t('colonnes.derniereUtilisation')}</span>
                </th>
                <th scope="col" className="w-[8.75rem] px-3 pr-4">{t('colonnes.controle')}</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {lignes.map((i) => {
            const active = i.id === choisieId;
            const echec = etatAffiche(i) === 'failed';
            return (
              <tr
                key={i.id}
                data-testid={`integration-${i.id}`}
                onClick={() => surChoisir(i.id)}
                className={cn('h-11 cursor-pointer hover:bg-muted/40 [&>td]:border-b [&>td]:border-border', active && 'bg-primary/[0.06]')}
              >
                <td className="pr-3 pl-4">
                  <button
                    type="button"
                    aria-label={t('ouvrir', { fournisseur: i.label, agence: lib.agence(i) })}
                    onClick={(e) => {
                      e.stopPropagation();
                      surChoisir(i.id);
                    }}
                    className="block w-full min-w-0 rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
                  >
                    <span className={cn('block truncate leading-tight text-foreground', echec && 'font-semibold')}>{lib.agence(i)}</span>
                    {i.agency?.city && !etroite ? <span className="block truncate text-xs leading-tight text-muted-foreground">{i.agency.city}</span> : null}
                  </button>
                </td>
                <td className="truncate px-3 text-foreground">{i.label}</td>
                {categories && !etroite ? <td className="truncate px-3 text-foreground">{lib.categorie(i.category)}</td> : null}
                {etroite ? null : (
                  <td className={cn('truncate px-3', i.environment === 'production' ? 'text-foreground' : 'text-muted-foreground')}>{lib.environnement(i)}</td>
                )}
                <td className={cn('px-3', etroite && 'pr-4')}>
                  <Etat integration={i} />
                </td>
                {etroite ? null : (
                  <>
                    <td className={cn('truncate px-3 tabular-nums', i.last_used_at ? 'text-foreground' : 'text-muted-foreground')}>{quandCourt(i.last_used_at, fmt)}</td>
                    <td className="truncate px-3 pr-4 text-muted-foreground tabular-nums">{quandCourt(i.last_health_check_at, fmt)}</td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ListeDuTelephone({
  lignes,
  enEchec,
  surChoisir,
}: {
  readonly lignes: readonly AdminIntegration[];
  readonly enEchec: number;
  readonly surChoisir: (id: number) => void;
}) {
  const t = useTranslations('superAdmin.integrations');
  const lib = useLibelles();
  return (
    <div data-testid="integrations-telephone">
      <p className="px-4 pt-4 pb-2 text-sm">
        <strong className="font-semibold">{t('telephone.compte', { count: lignes.length })}</strong>
        {enEchec > 0 ? (
          <>
            <span className="text-muted-foreground"> · </span>
            <span className="font-semibold text-destructive">{t('enTete.enEchec', { count: enEchec })}</span>
          </>
        ) : null}
      </p>
      <ul className="divide-y divide-border border-y border-border bg-card">
        {lignes.map((i) => (
          <li key={i.id}>
            <button
              type="button"
              onClick={() => surChoisir(i.id)}
              className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left outline-none focus-visible:bg-muted/50"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.9375rem] font-semibold text-foreground">{lib.agence(i)}</span>
                <span className="block truncate text-[0.8125rem] text-muted-foreground">
                  {i.label} · {lib.environnement(i)}
                </span>
              </span>
              <Etat integration={i} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ─────────────────────────────────────────── Le panneau ─────────────────────────────────────────── */

function PanneauDIntegration({
  integration,
  telephone,
  surFermer,
}: {
  readonly integration: AdminIntegration | null;
  readonly telephone: boolean;
  readonly surFermer: () => void;
}) {
  const t = useTranslations('superAdmin.integrations');
  const lib = useLibelles();
  const fmt = useFormatteurs();
  // TCK-3450 — un fournisseur retiré ne se teste plus et ne reçoit plus d'identifiants : l'API refuse les deux.
  const peutAgir = usePeutAgir(GESTE_SUPER_ADMIN) && integration?.status !== 'provider_retired';
  const gesteDeLAgence = gesteDeLaRoute('/super-admin/agencies/1');
  const [remplacer, setRemplacer] = useState(false);

  const titre = integration ? t('panneau.titre', { fournisseur: integration.label, agence: lib.agence(integration) }) : '';
  const corps = integration ? (
    <div className="space-y-5 text-sm" data-testid="panneau-d-integration">
      <p className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">
        <span className="text-foreground">{lib.environnement(integration)}</span>
        <Etat integration={integration} />
        <span>
          {integration.last_health_check_at
            ? t('panneau.controle', { quand: quandCourt(integration.last_health_check_at, fmt) })
            : t('panneau.jamaisControle')}
        </span>
      </p>
      <div>
        <p className="mb-1.5 text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">{t('panneau.identifiants')}</p>
        <dl className="divide-y divide-border rounded-lg border border-border" data-testid="identifiants-masques">
          {integration.masked_credentials.map((c) => (
            <div key={c.field} className="flex min-h-9 items-center justify-between gap-3 px-3 text-[0.8125rem]">
              <dt className="text-muted-foreground">{c.label}</dt>
              <dd className={cn('font-mono text-xs tabular-nums', c.masked ? 'text-foreground' : 'text-muted-foreground')}>
                {c.masked ?? t('panneau.nonRenseigne')}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-1 text-xs text-muted-foreground">{t('panneau.identifiantsAide')}</p>
      </div>
      <NotificationsRecues integrationId={integration.id} />
      {integration.agency && gesteDeLAgence ? (
        <Geste geste={gesteDeLAgence}>
          <Link
            href={`/super-admin/agencies/${integration.agency.id}`}
            className="flex w-fit items-center gap-0.5 rounded-sm text-[0.8125rem] font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
          >
            {t('panneau.voirAgence', { agence: integration.agency.name })}
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </Link>
        </Geste>
      ) : null}
      {telephone && integration.status !== 'provider_retired' ? <p className="text-[0.8125rem] text-muted-foreground">{t('telephone.auBureau')}</p> : null}
    </div>
  ) : null;

  if (telephone) {
    return (
      <FeuilleDuBas open={integration !== null} onOpenChange={(o) => !o && surFermer()} titre={titre}>
        {corps ?? <span />}
      </FeuilleDuBas>
    );
  }

  return (
    <>
      <PanneauDroit
        // La maquette `console-f13-parametres` a-6 dessine le panneau à 440 px (le jeton `w-panneau` en vaut 480).
        className="xl:w-[27.5rem]!"
        open={integration !== null}
        onOpenChange={(o) => !o && surFermer()}
        titre={titre}
        pied={
          integration && peutAgir ? (
            // Passe de fidélité (TCK-3076) : les deux gestes au pied du panneau, comme la maquette.
            <>
              <IntegrationTestButton key={integration.id} integrationId={integration.id} className="flex-1" />
              <Button type="button" variant="outline" className="flex-1" onClick={() => setRemplacer(true)}>
                <Replace className="size-3.5" aria-hidden="true" />
                {t('panneau.remplacer')}
              </Button>
            </>
          ) : undefined
        }
      >
        {corps ?? <span />}
      </PanneauDroit>
      {integration && peutAgir ? (
        <RemplacerDesIdentifiants integration={integration} ouvert={remplacer} surChangementOuvert={setRemplacer} />
      ) : null}
    </>
  );
}

/** « Tester la connexion » : un appel sous step-up, sans récapitulatif (il n'écrit rien chez l'agence). */
export function IntegrationTestButton({ integrationId, className }: { readonly integrationId: number; readonly className?: string }) {
  const t = useTranslations('superAdmin.integrations');
  const messageErreur = useMessageErreurApi();
  const garde = useGardeDoubleFacteur();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<{ readonly texte: string; readonly echec: boolean } | null>(null);
  const mutation = useMutation({
    // TCK-1203 — tester une intégration exige un step-up : la garde, puis le rejeu.
    mutationFn: () => avecGardeDoubleFacteur(() => testAdminIntegration(integrationId), garde),
    onSuccess: (response) => {
      const { success, latency_ms: ms, error } = response.data;
      // TCK-3076 — le motif est TRADUIT : un code connu, sinon l'échec générique ; jamais la chaîne du fournisseur.
      setMessage(
        success
          ? { texte: t('test.latence', { ms }), echec: false }
          : { texte: t(`test.motifs.${error && MOTIFS_DE_TEST.has(error) ? error : 'autre'}`), echec: true },
      );
      void queryClient.invalidateQueries({ queryKey: CLE });
    },
  });

  return (
    <div className={cn('space-y-1.5', className)}>
      <Button type="button" variant="outline" className="w-full" onClick={() => mutation.mutate()} disabled={mutation.isPending}>
        <PlugZap className="size-3.5" aria-hidden="true" />
        {t('panneau.tester')}
      </Button>
      {message ? (
        <p aria-live="polite" data-testid="resultat-du-test" className={cn('text-[0.8125rem] tabular-nums', message.echec ? 'text-destructive' : 'text-muted-foreground')}>
          {message.texte}
        </p>
      ) : null}
      {/* P228.04 (TCK-2216) — un test refusé (step-up fermé compris) ne disait rien. */}
      {mutation.isError ? (
        <p role="alert" className="text-[0.8125rem] text-destructive">
          {messageErreur(mutation.error)}
        </p>
      ) : null}
    </div>
  );
}

/**
 * « Remplacer des identifiants… » : les champs du schéma, vides (« Actuel : •••• » en aide), et le récapitulatif qui
 * nomme le champ, le fournisseur, l'agence et l'environnement AVANT le `PATCH`. Seuls les champs remplis partent ; la
 * saisie n'est jamais redite (ni `changements`, ni l'effet).
 */
function RemplacerDesIdentifiants({
  integration,
  ouvert,
  surChangementOuvert,
}: {
  readonly integration: AdminIntegration;
  readonly ouvert: boolean;
  readonly surChangementOuvert: (ouvert: boolean) => void;
}) {
  const t = useTranslations('superAdmin.integrations');
  const lib = useLibelles();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [saisie, setSaisie] = useState<Record<string, string>>({});
  const remplis = integration.masked_credentials.filter((c) => (saisie[c.field] ?? '').trim() !== '');
  const champs = new Intl.ListFormat(locale, { type: 'conjunction' }).format(remplis.map((c) => `« ${c.label} »`));
  const proprietaire = integration.agency_id === null ? t('remplacer.deLaPlateforme') : t('remplacer.deLAgence', { agence: lib.agence(integration) });

  const changer = (o: boolean) => {
    if (!o) setSaisie({});
    surChangementOuvert(o);
  };

  return (
    <RecapitulatifDuGeste
      ouvert={ouvert}
      surChangementOuvert={changer}
      titre={t('remplacer.titre', { fournisseur: integration.label, agence: lib.agence(integration) })}
      choix={
        <div className="space-y-3" data-testid="champs-de-remplacement">
          {integration.masked_credentials.map((c) => (
            <div key={c.field} className="space-y-1.5">
              <Label htmlFor={`identifiant-${c.field}`}>{c.label}</Label>
              <Input
                id={`identifiant-${c.field}`}
                profil={c.secret ? 'mot-de-passe' : 'identifiant'}
                value={saisie[c.field] ?? ''}
                placeholder={c.masked ? t('remplacer.actuel', { valeur: c.masked }) : t('panneau.nonRenseigne')}
                onChange={(e) => setSaisie((s) => ({ ...s, [c.field]: e.target.value }))}
              />
            </div>
          ))}
          <p className="text-xs text-muted-foreground">{t('remplacer.maskedHint')}</p>
        </div>
      }
      effet={
        <p data-testid="effet-du-remplacement">
          {remplis.length === 0
            ? t('remplacer.effetVide')
            : t('remplacer.effet', {
                count: remplis.length,
                champs,
                fournisseur: integration.label,
                proprietaire,
                environnement: lib.environnementPhrase(integration),
              })}
        </p>
      }
      confirmerInactif={remplis.length === 0}
      libelleConfirmer={t('remplacer.verbe')}
      ton="primary"
      repliDErreur={t('remplacer.repli')}
      surConfirmer={() =>
        patchAdminIntegration(integration.id, {
          credentials: Object.fromEntries(remplis.map((c) => [c.field, saisie[c.field].trim()])),
        })
      }
      surSucces={() => {
        setSaisie({});
        return queryClient.invalidateQueries({ queryKey: CLE });
      }}
    />
  );
}

/** Les 10 dernières notifications reçues du fournisseur pour ce compte : événement, statut traduit, reçue ; contenu expurgé replié. */
function NotificationsRecues({ integrationId }: { readonly integrationId: number }) {
  const t = useTranslations('superAdmin.integrations');
  const tEtat = useTranslations('superAdmin.paiements.notifications.etats');
  const fmt = useFormatteurs();
  const query = useQuery<IntegrationWebhooksResponse, ApiError>({
    queryKey: [...CLE, integrationId, 'webhooks'],
    queryFn: () => fetchIntegrationWebhooks(integrationId),
  });
  const logs = (query.data?.data ?? []).slice(0, 10);
  const evenement = (log: IntegrationWebhookLog) =>
    t(`notifications.evenements.${log.event_type && EVENEMENTS.has(log.event_type) ? log.event_type : 'autre'}`);
  const statut = (log: IntegrationWebhookLog) => (tEtat.has(log.status) ? tEtat(log.status) : log.status);
  const derniere = logs[0];

  return (
    <section data-testid="notifications-recues">
      <p className="mb-1.5 text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
        <Terme infobulle={t('notifications.terme')}>{t('notifications.titre')}</Terme>
        <span className="font-normal tracking-normal normal-case">{t('notifications.dernieres')}</span>
      </p>
      {query.isPending ? (
        <p className="text-[0.8125rem] text-muted-foreground">{VALEUR_ABSENTE}</p>
      ) : query.isError ? (
        <p className="text-[0.8125rem] text-muted-foreground">{t('notifications.erreur')}</p>
      ) : logs.length === 0 ? (
        <p className="rounded-lg border border-border px-3 py-2 text-[0.8125rem] text-muted-foreground">{t('notifications.vide')}</p>
      ) : (
        <>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {logs.map((log) => (
              <li key={log.id} className="flex h-9 items-center gap-2 px-3 text-[0.8125rem]">
                <span className="min-w-0 flex-1 truncate text-foreground">{evenement(log)}</span>
                <StatusBadge tone={lireTable(TONS_DE_NOTIFICATION, log.status) ?? 'neutral'} label={statut(log)} />
                <span className="w-[5.75rem] flex-none text-right text-muted-foreground tabular-nums">{quandCourt(log.created_at, fmt)}</span>
              </li>
            ))}
          </ul>
          {derniere ? (
            <details className="group mt-1.5 text-[0.8125rem]">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-foreground [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-3.5 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true" />
                {t('notifications.contenu')}
              </summary>
              {/* TCK-602 (ADR-0051 § 4) — la vue EXPURGÉE, jamais le corps ni les en-têtes. */}
              <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs break-all whitespace-pre-wrap text-foreground">
                {JSON.stringify(derniere.payload ?? {}, null, 2)}
              </pre>
            </details>
          ) : null}
        </>
      )}
      <p className="mt-1.5 text-xs text-muted-foreground">{t('webhooks.retention')}</p>
    </section>
  );
}
