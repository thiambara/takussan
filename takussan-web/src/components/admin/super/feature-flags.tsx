'use client';

import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, ToggleRight, X } from 'lucide-react';
import { AgencyCombobox } from '@/components/admin/super/AgencyCombobox';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { PageDeConsole, RecapitulatifDuGeste, usePeutAgir } from '@/components/admin/super/briques';
import { StatusBadge } from '@/components/console/StatusBadge';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { EmptyState } from '@/components/feedback';
import { VersionChangeeAilleurs } from '@/components/forms/VersionChangeeAilleurs';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { fetchAdminFeatureFlags, overrideAdminFeatureFlag, patchAdminFeatureFlag } from '@/lib/queries/super-admin';
import type { AdminFeatureFlag, AdminFeatureFlagsResponse } from '@/types/super-admin';
import type { ApiError } from '@/lib/api';
import { memeValeurLue } from '@/lib/saisie-relue';
import { cn } from '@/lib/utils';

import { phraseDeLaPortee, porteeDeLaFonction, type AgenceCiblee, type MotsDeLaPortee, type Portee } from './portee-des-fonctions';

/**
 * TCK-3075 (audit 13 § 8, décision 10a) — **Paramètres › Fonctions activables** : une phrase par fonction (libellé
 * traduit par clé, la clé technique en petit), « Ouverte à » en clair — la SOMME des segments, lus en « ou » comme
 * `FeatureFlagEvaluator::evaluate()` (`portee-des-fonctions.ts`) —, « Pour vous » tiré de la bascule de session
 * (`override`), jamais de l'état évalué ; « Régler… » : interrupteur, rôles en cases, agences en jetons, part en
 * curseur, un résumé, puis `RecapitulatifDuGeste` et le second facteur. Au téléphone, la page se lit.
 */

const CLE_DE_LA_LISTE = ['super-admin', 'feature-flags'] as const;

/** Les mots de la phrase de portée, traduits. */
export function useMotsDeLaPortee(): MotsDeLaPortee {
  const t = useTranslations('superAdmin.featureFlags');
  const locale = useLocale();
  return {
    personne: t('portee.personne'),
    tous: t('portee.tous'),
    groupeDuRole: (role) => (t.has(`roles.${role}.groupe`) ? t(`roles.${role}.groupe`) : role),
    comptesDe: (agences) => t('portee.comptesDe', { agences }),
    agenceSansNom: (id) => t('portee.agenceSansNom', { id }),
    part: (part, seule) => (seule ? t('portee.part', { part }) : t('portee.partAutres', { part })),
    locale,
  };
}

function useLibelleDeFonction() {
  const t = useTranslations('superAdmin.featureFlags');
  return {
    libelle: (cle: string) => (t.has(`flags.${cle}.label`) ? t(`flags.${cle}.label`) : cle),
    phrase: (cle: string) => (t.has(`flags.${cle}.phrase`) ? t(`flags.${cle}.phrase`) : null),
  };
}

const porteeDe = (flag: AdminFeatureFlag): Portee =>
  porteeDeLaFonction({ enabled: flag.enabled, globalOnly: flag.global_only ?? false, segments: flag.segments });

/**
 * Le petit bouton d'une ligne de la table (« Régler… », « Essayer pour moi ») : 28 px, 12 px, `px-2.5` — la maquette
 * `console-f13-parametres` a-2 ; le `sm` de la console (32 px, 13 px) est celui des têtes et des barres.
 */
const BOUTON_DE_LIGNE = 'h-[1.75rem] gap-1.5 px-2.5 text-detail leading-normal';

/** Le point devant « Ouverte à » : gris (personne), vert (tout le monde), terre (une partie). */
function PointDePortee({ portee }: { readonly portee: Portee }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'mt-1.5 size-2 flex-none rounded-full',
        portee.genre === 'tous' ? 'bg-success' : portee.genre === 'segments' ? 'bg-primary' : 'bg-foreground/25',
      )}
    />
  );
}

/** L'écran de la page (`/super-admin/feature-flags`), monté par la page serveur après `garderPageDeConsole`. */
export function PageDesFonctionsActivables() {
  const t = useTranslations('superAdmin.pages.featureFlags');
  const query = useQuery<AdminFeatureFlagsResponse, ApiError>({
    queryKey: CLE_DE_LA_LISTE,
    queryFn: fetchAdminFeatureFlags,
    staleTime: 30_000,
  });
  const fonctions = query.data?.data ?? [];

  return (
    <PageDeConsole
      title={t('title')}
      description={t('subtitle')}
      sousNavigation
      lecture={{
        chargement: query.isPending,
        erreur: query.error,
        donnee: query.data,
        onRetry: () => void query.refetch(),
        vide: fonctions.length === 0,
        // TCK-600 — le catalogue est vide tant qu'aucun code ne lit de fonction : l'écran le dit.
        etatVide: (
          <EmptyState
            icon={<ToggleRight className="size-6" strokeWidth={1.6} aria-hidden="true" />}
            title={t('emptyTitle')}
            description={t('emptyDescription')}
          />
        ),
      }}
    >
      <FeatureFlagTable flags={fonctions} profileTypes={query.data?.meta?.profile_types ?? []} />
    </PageDeConsole>
  );
}

export function FeatureFlagTable({
  flags,
  profileTypes = [],
}: {
  readonly flags: AdminFeatureFlag[];
  readonly profileTypes?: readonly string[];
}) {
  const t = useTranslations('superAdmin.featureFlags');
  const telephone = useMatchesMedia('(width < 48rem)');
  const peutRegler = usePeutAgir(GESTE_SUPER_ADMIN);
  const mots = useMotsDeLaPortee();
  const { libelle, phrase } = useLibelleDeFonction();
  const queryClient = useQueryClient();
  const [reglee, setReglee] = useState<AdminFeatureFlag | null>(null);
  const regler = (flag: AdminFeatureFlag) => {
    setReglee(flag);
    // TCK-3635 (P303.10) — la liste a pu vieillir : le dialogue part d'elle, et dit ce que la relecture y change.
    void queryClient.invalidateQueries({ queryKey: CLE_DE_LA_LISTE });
  };

  if (telephone || !peutRegler) {
    // Au téléphone, la page se lit : ni « Régler… » ni « Essayer pour moi », la clé n'est plus un lien.
    return (
      <div className="space-y-3" data-testid="fonctions-lecture">
        <div className="divide-y divide-border rounded-xl bg-card ring-1 ring-border">
          {flags.map((flag) => (
            <div key={flag.key} className="min-h-16 px-4 py-2.5" data-testid={`fonction-${flag.key}`}>
              <p className="text-corps font-semibold">{libelle(flag.key)}</p>
              {phrase(flag.key) ? <p className="text-ui text-muted-foreground">{phrase(flag.key)}</p> : null}
              <p className="mt-1 text-ui">
                <span className="text-muted-foreground">{t('ouverteA')} </span>
                {phraseDeLaPortee(porteeDe(flag), mots)}
              </p>
            </div>
          ))}
        </div>
        <p className="text-ui text-muted-foreground">{t('telephone')}</p>
      </div>
    );
  }

  const columns: DataTableColumn<AdminFeatureFlag>[] = [
    {
      id: 'fonction',
      header: t('colFonction'),
      cell: (flag) => (
        <div className="min-w-0">
          <span className="block font-medium">{libelle(flag.key)}</span>
          {phrase(flag.key) ? <span className="block text-detail leading-normal text-muted-foreground">{phrase(flag.key)}</span> : null}
          <code className="mt-0.5 block font-mono text-[0.6875rem] text-muted-foreground">{flag.key}</code>
        </div>
      ),
    },
    {
      id: 'ouverte',
      header: t('colOuverteA'),
      className: 'w-[18.75rem]',
      cell: (flag) => {
        const portee = porteeDe(flag);
        return (
          <span className="flex items-start gap-2" data-testid={`portee-${flag.key}`}>
            <PointDePortee portee={portee} />
            <span className="leading-snug whitespace-normal">{phraseDeLaPortee(portee, mots)}</span>
          </span>
        );
      },
    },
    {
      id: 'pour-vous',
      header: t('colPourVous'),
      className: 'w-[10rem]',
      cell: (flag) => <SessionOverrideToggle flag={flag} />,
    },
    {
      id: 'actions',
      header: t('colActions'),
      headerSrOnly: true,
      align: 'end',
      className: 'w-[7rem]',
      cell: (flag) => (
        <Button type="button" variant="outline" size="sm" className={BOUTON_DE_LIGNE} onClick={() => regler(flag)}>
          {t('regler')}
        </Button>
      ),
    },
  ];

  return (
    <section className="space-y-4">
      <p className="text-ui text-muted-foreground">{t('intro')}</p>
      <DataTable caption={t('tableCaption')} columns={columns} rows={flags} rowKey={(flag) => flag.key} />
      {reglee ? (
        <ReglerLaFonction
          key={reglee.key}
          flag={flags.find((f) => f.key === reglee.key) ?? reglee}
          profileTypes={profileTypes}
          surFin={() => setReglee(null)}
        />
      ) : null}
    </section>
  );
}

interface Brouillon {
  readonly enabled: boolean;
  readonly roles: readonly string[];
  readonly agences: readonly AgenceCiblee[];
  readonly part: number;
}

function brouillonDe(flag: AdminFeatureFlag): Brouillon {
  const portee = porteeDeLaFonction({ enabled: true, segments: flag.segments });
  return portee.genre === 'segments'
    ? { enabled: flag.enabled, roles: portee.roles, agences: portee.agences, part: portee.part }
    : { enabled: flag.enabled, roles: [], agences: [], part: 0 };
}

/** Ce que « Régler… » écrit, et rien d'autre : une bascule de session ou une agence renommée n'est pas une autre version. */
const versionDe = ({ enabled, segments }: AdminFeatureFlag) => ({
  enabled,
  roles: segments?.roles ?? [],
  agences: segments?.agency_ids ?? [],
  part: segments?.rollout_percentage ?? 0,
});

/** « Régler… » puis le récapitulatif : deux étapes d'un même brouillon, le récapitulatif « Retour » y ramène. */
export function ReglerLaFonction({
  flag,
  profileTypes,
  surFin,
}: {
  /** La ligne VIVANTE : relue pendant que le dialogue est ouvert, il le dit (TCK-3635). */
  readonly flag: AdminFeatureFlag;
  readonly profileTypes: readonly string[];
  readonly surFin: () => void;
}) {
  const t = useTranslations('superAdmin.featureFlags');
  const tRelecture = useTranslations('common.relecture');
  const mots = useMotsDeLaPortee();
  const { libelle, phrase } = useLibelleDeFonction();
  const queryClient = useQueryClient();
  const [brouillon, setBrouillon] = useState<Brouillon>(() => brouillonDe(flag));
  const [etape, setEtape] = useState<'regler' | 'recap'>('regler');
  const termine = useRef(false);
  // TCK-3635 (P303.10) — la version d'où part ce réglage, qui s'envoie entier ; `null` : il est enregistré.
  const [depart, setDepart] = useState<ReturnType<typeof versionDe> | null>(() => versionDe(flag));
  const globale = flag.global_only ?? false;
  const nom = libelle(flag.key);

  const avant = porteeDe(flag);
  const apres = porteeDeLaFonction({
    enabled: brouillon.enabled,
    globalOnly: globale,
    segments: {
      roles: brouillon.roles,
      agency_ids: brouillon.agences.map((a) => a.id),
      rollout_percentage: brouillon.part,
      agencies: brouillon.agences.flatMap((a) => (a.nom === null ? [] : [{ id: a.id, name: a.nom }])),
    },
  });
  const phraseApres = phraseDeLaPortee(apres, mots);
  const changeeAilleurs = depart !== null && !memeValeurLue(depart, versionDe(flag));
  const roles = [...new Set([...profileTypes, ...brouillon.roles])];

  const changer = (patch: Partial<Brouillon>) => setBrouillon((b) => ({ ...b, ...patch }));
  const basculerRole = (role: string) =>
    changer({ roles: brouillon.roles.includes(role) ? brouillon.roles.filter((r) => r !== role) : [...brouillon.roles, role] });

  // Le récapitulatif suit la portée qui RÉSULTE du réglage, pas l'interrupteur : retirer la dernière case ouvre à tous.
  const recap =
    apres.genre === 'tous'
      ? { titre: t('recap.titreTous', { label: nom }), effet: t('recap.effetTous'), verbe: t('recap.verbeTous') }
      : apres.genre === 'personne'
        ? { titre: t('recap.titrePersonne', { label: nom }), effet: t('recap.effetPersonne'), verbe: t('recap.verbePersonne') }
        : { titre: t('recap.titre', { label: nom }), effet: t('recap.effet', { portee: phraseApres }), verbe: t('recap.verbe') };

  return (
    <>
      <Dialog open={etape === 'regler'} onOpenChange={(o) => (o ? null : surFin())}>
        <DialogContent className="sm:max-w-[37.5rem]" data-testid="regler-la-fonction">
          <DialogHeader>
            <DialogTitle>{t('dialogue.titre', { label: nom })}</DialogTitle>
            {phrase(flag.key) ? <DialogDescription>{phrase(flag.key)}</DialogDescription> : null}
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-lg border border-border px-4 py-3">
              {/* L'interrupteur de la maquette, avant son libellé (était une case à cocher). */}
              <Switch
                id={`ouverte-${flag.key}`}
                aria-describedby={`ouverte-${flag.key}-aide`}
                checked={brouillon.enabled}
                onCheckedChange={(coche) => changer({ enabled: coche })}
              />
              <span className="flex-1">
                <label htmlFor={`ouverte-${flag.key}`} className="block cursor-pointer text-onglet font-medium">{t('dialogue.ouverte')}</label>
                <span id={`ouverte-${flag.key}-aide`} className="block text-legende text-muted-foreground">{t('dialogue.ouverteAide')}</span>
              </span>
            </div>

            {globale ? (
              <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-ui text-muted-foreground">{t('dialogue.globaleAide')}</p>
            ) : (
              <>
                <fieldset>
                  <legend className="mb-2 text-legende font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                    {t('dialogue.roles')}
                  </legend>
                  <div className="grid grid-cols-1 gap-2 text-ui sm:grid-cols-2">
                    {roles.map((role) => (
                      <label key={role} className="flex h-controle cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3">
                        <input
                          type="checkbox"
                          checked={brouillon.roles.includes(role)}
                          onChange={() => basculerRole(role)}
                          className="size-4 shrink-0 cursor-pointer accent-primary"
                        />
                        {t.has(`roles.${role}.case`) ? t(`roles.${role}.case`) : role}
                      </label>
                    ))}
                  </div>
                </fieldset>

                <fieldset>
                  <legend className="mb-2 text-legende font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                    {t('dialogue.agences')}
                  </legend>
                  <div className="space-y-2 rounded-lg border border-border p-2">
                    {brouillon.agences.length > 0 ? (
                      <ul className="flex flex-wrap gap-2" aria-label={t('dialogue.agences')}>
                        {brouillon.agences.map((a) => {
                          const nomAgence = a.nom ?? mots.agenceSansNom(a.id);
                          return (
                            <li key={a.id} data-testid={`jeton-agence-${a.id}`} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-primary/10 pl-3 pr-1 text-ui font-medium text-primary-deep">
                              {nomAgence}
                              <button
                                type="button"
                                aria-label={t('dialogue.retirerAgence', { nom: nomAgence })}
                                onClick={() => changer({ agences: brouillon.agences.filter((x) => x.id !== a.id) })}
                                className="inline-flex size-5 items-center justify-center rounded-full outline-none hover:bg-primary/15 focus-visible:ring-3 focus-visible:ring-ring"
                              >
                                <X className="size-3.5" aria-hidden="true" />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                    <AgencyCombobox
                      value=""
                      onChange={() => {}}
                      surChoix={(agence) => {
                        if (!brouillon.agences.some((a) => a.id === agence.id)) {
                          changer({ agences: [...brouillon.agences, { id: agence.id, nom: agence.name }] });
                        }
                      }}
                      label={t('dialogue.ajouterAgence')}
                      placeholder={t('dialogue.ajouterAgence')}
                    />
                  </div>
                  <p className="mt-1 text-legende text-muted-foreground">{t('dialogue.agencesAide')}</p>
                </fieldset>

                <div>
                  <label htmlFor={`part-${flag.key}`} className="mb-2 block text-legende font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                    {t('dialogue.part')}
                  </label>
                  <div className="flex items-center gap-4">
                    <input
                      id={`part-${flag.key}`}
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={brouillon.part}
                      onChange={(e) => changer({ part: Number(e.target.value) })}
                      className="h-1.5 flex-1 cursor-pointer accent-primary"
                    />
                    <span className="w-13 text-right text-corps font-semibold tabular-nums">{brouillon.part} %</span>
                  </div>
                  <p className="mt-1 text-legende text-muted-foreground">{t('dialogue.partAide')}</p>
                </div>
              </>
            )}

            <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-ui" data-testid="resume-de-la-portee" aria-live="polite">
              <span className="text-muted-foreground">{t('dialogue.resume')} </span>
              <strong className="font-semibold">{phraseApres}</strong>
            </p>
            {changeeAilleurs ? (
              <VersionChangeeAilleurs
                version={phraseDeLaPortee(avant, mots)}
                champId={`ouverte-${flag.key}`}
                onRepartir={() => {
                  setBrouillon(brouillonDe(flag));
                  setDepart(versionDe(flag));
                }}
              />
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" className="sm:mr-auto" onClick={surFin}>
              {t('dialogue.annuler')}
            </Button>
            <Button type="button" onClick={() => setEtape('recap')}>
              {t('dialogue.verifier')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RecapitulatifDuGeste
        ouvert={etape === 'recap'}
        surChangementOuvert={(o) => {
          if (o) return;
          if (termine.current) surFin();
          else setEtape('regler');
        }}
        titre={recap.titre}
        effet={<p>{recap.effet}</p>}
        changements={[{ cle: flag.key, libelle: t('recap.ligne'), avant: phraseDeLaPortee(avant, mots), apres: phraseApres }]}
        libelleConfirmer={recap.verbe}
        libelleRenoncer={t('recap.renoncer')}
        avertissement={changeeAilleurs ? tRelecture('versionChangee', { version: phraseDeLaPortee(avant, mots) }) : undefined}
        ton="primary"
        largeur={540}
        // TCK-1203 — régler une fonction exige un step-up : la brique ouvre la garde, puis rejoue.
        surConfirmer={() =>
          patchAdminFeatureFlag(flag.key, {
            enabled: brouillon.enabled,
            segments: globale
              ? { roles: [], agency_ids: [], rollout_percentage: 0 }
              : {
                  roles: [...brouillon.roles],
                  // TCK-1125 — les agences déjà ciblées sont dans les jetons : elles repartent telles quelles.
                  agency_ids: brouillon.agences.map((a) => a.id),
                  rollout_percentage: brouillon.part,
                },
          })
        }
        surSucces={async () => {
          termine.current = true;
          setDepart(null);
          await queryClient.invalidateQueries({ queryKey: CLE_DE_LA_LISTE });
        }}
      />
    </>
  );
}

/** Les minutes qui restent avant l'échéance d'une bascule (au moins 1), `null` sans échéance lisible. */
function minutesRestantes(echeance: string | null | undefined, maintenant: number): number | null {
  if (!echeance) return null;
  const fin = Date.parse(echeance);
  return Number.isNaN(fin) ? null : Math.max(1, Math.ceil((fin - maintenant) / 60_000));
}

/**
 * « Pour vous » — la bascule de SESSION de l'opérateur, une heure (`POST …/override`). Elle part d'`override`, jamais
 * d'`enabled_for_me` : une fonction ouverte à tous rend `enabled_for_me` vrai sans que l'opérateur l'essaie.
 */
export function SessionOverrideToggle({ flag }: { readonly flag: AdminFeatureFlag }) {
  const t = useTranslations('superAdmin.featureFlags');
  const messageErreur = useMessageErreurApi();
  const garde = useGardeDoubleFacteur();
  const queryClient = useQueryClient();
  const [maintenant] = useState(() => Date.now());
  const mutation = useMutation({
    mutationFn: (enabled: boolean) => avecGardeDoubleFacteur(() => overrideAdminFeatureFlag(flag.key, enabled), garde),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CLE_DE_LA_LISTE }),
  });

  if (flag.global_only) return <span className="text-legende text-muted-foreground">{t('globale')}</span>;

  const essaie = flag.override === true;
  const minutes = minutesRestantes(flag.override_expires_at, maintenant);

  return (
    <span className="inline-flex flex-col items-start gap-1">
      {essaie ? (
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge
            tone="success"
            label={minutes === null ? t('vousEssayezSansDuree') : t('vousEssayez', { minutes })}
            data-testid={`vous-essayez-${flag.key}`}
          />
          <Button type="button" variant="ghost" size="sm" onClick={() => mutation.mutate(false)} disabled={mutation.isPending}>
            {t('arreter')}
          </Button>
        </span>
      ) : (
        <>
          {flag.override === false ? <span className="text-legende text-muted-foreground">{t('coupeePourVous')}</span> : null}
          <Button type="button" variant="outline" size="sm" className={BOUTON_DE_LIGNE} onClick={() => mutation.mutate(true)} disabled={mutation.isPending}>
            <FlaskConical className="size-3" aria-hidden="true" />
            {t('essayer')}
          </Button>
        </>
      )}
      {/* P228.04 (TCK-2216) — une bascule refusée (step-up fermé compris) se dit. */}
      {mutation.isError ? (
        <span role="alert" className="text-xs text-destructive">{messageErreur(mutation.error)}</span>
      ) : null}
    </span>
  );
}
