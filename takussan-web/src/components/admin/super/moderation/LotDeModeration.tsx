'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleCheckBig, TriangleAlert } from 'lucide-react';

import { Geste } from '@/components/admin/super/briques/Geste';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { MODERATION_REASON_CODES, type ModerationReasonCode } from '@/lib/moderation-reasons';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { CLE_ACCUEIL_CONSOLE } from '@/lib/queries/accueil-console-cles';
import {
  charge,
  deciderEnLot,
  decisionsDuDossier,
  idsADecider,
  motifComplet,
  signalementsFermes,
  soupconsFermes,
  sourcePrincipale,
  type DossierDeModeration,
  type ResultatDeLot,
} from '@/lib/queries/moderation-dossiers';
import type { ModerationDecision, ModerationSourceType } from '@/types/super-admin';

import { libelleDeDecision } from './libelles';
import { sujetDuDossier } from './ListeDeModeration';

/** Au plus 50 éléments par lot (`DecideBatchModerationQueueRequest`). */
export const LOT_MAXIMUM = 50;

const ORDRE: readonly ModerationDecision[] = ['approve', 'hide', 'reject', 'remove'];

/** Un dossier du lot et son issue. */
export interface IssueDuLot {
  readonly cle: string;
  readonly titre: string;
  readonly ok: boolean;
  readonly decision: ModerationDecision;
  readonly fermes: readonly string[];
  readonly code?: string;
}

export interface BilanDuLot {
  readonly decision: ModerationDecision;
  readonly libelle: string;
  readonly code: ModerationReasonCode | '';
  readonly a: string;
  readonly issues: readonly IssueDuLot[];
}

interface BarreDuLotProps {
  readonly dossiers: readonly DossierDeModeration[];
  readonly code: ModerationReasonCode | '';
  readonly onCode: (code: ModerationReasonCode | '') => void;
  readonly onToutDeselectionner: () => void;
  readonly onBilan: (bilan: BilanDuLot) => void;
}

/**
 * TCK-3052 (TCK-597) — **la barre sombre du lot** (44 px) : « 3 éléments sélectionnés · Tout désélectionner », le
 * motif commun, les seules décisions communes à TOUS les cochés. Un résultat par élément suit, dans le panneau.
 * `moderation/decide-batch` ne déclare aucun geste : la barre n'existe que pour le `super_admin`.
 */
export function BarreDuLot(props: BarreDuLotProps) {
  return (
    <Geste geste={GESTE_SUPER_ADMIN}>
      <BarreDuLotDuSuperAdmin {...props} />
    </Geste>
  );
}

function BarreDuLotDuSuperAdmin({ dossiers, code, onCode, onToutDeselectionner, onBilan }: BarreDuLotProps) {
  const t = useTranslations('superAdmin.moderation');
  const tMotifs = useTranslations('common.moderationReasons');
  const f = useFormatteurs();
  const queryClient = useQueryClient();
  const messageErreur = useMessageErreurApi();
  const [erreur, setErreur] = useState<string | null>(null);

  const communes = ORDRE.filter((d) => dossiers.every((dossier) => decisionsDuDossier(dossier).includes(d)));
  const sources = new Set(dossiers.map((d) => sourcePrincipale(d)?.source_type).filter(Boolean));
  const sourceCommune = sources.size === 1 ? ([...sources][0] as ModerationSourceType) : null;
  const libelle = (d: ModerationDecision) => (sourceCommune ? libelleDeDecision(t, sourceCommune, d) : t(`decisions.${d}`));
  const parDossier = (decision: ModerationDecision) => dossiers.map((d) => ({ dossier: d, ids: idsADecider(d, decision) }));
  const tropGrand = (decision: ModerationDecision) => parDossier(decision).reduce((n, p) => n + p.ids.length, 0) > LOT_MAXIMUM;

  const appliquer = useMutation({
    mutationFn: async (decision: ModerationDecision) => {
      const plan = parDossier(decision);
      const { data } = await deciderEnLot(plan.flatMap((p) => p.ids), charge(decision, code, ''));
      const parId = new Map<string, ResultatDeLot>(data.map((r) => [r.id, r]));
      const issues: IssueDuLot[] = plan.map(({ dossier, ids }) => {
        const resultats = ids.map((id) => parId.get(id)).filter((r): r is ResultatDeLot => r !== undefined);
        const reussis = resultats.filter((r) => r.ok);
        return {
          cle: dossier.key,
          titre: sujetDuDossier(dossier) ?? t('liste.sansTitre'),
          ok: reussis.length > 0,
          decision,
          fermes: reussis.flatMap((r) => r.closed ?? [r.id]),
          code: resultats.find((r) => !r.ok)?.code,
        };
      });
      return { decision, issues };
    },
    onSuccess: ({ decision, issues }) => {
      setErreur(null);
      void queryClient.invalidateQueries({ queryKey: ['super-admin', 'moderation'] });
      void queryClient.invalidateQueries({ queryKey: CLE_ACCUEIL_CONSOLE });
      onBilan({ decision, libelle: libelle(decision), code, a: f.heure(new Date()), issues });
    },
    onError: (e) => setErreur(messageErreur(e)),
  });

  const options = MODERATION_REASON_CODES.map((value) => ({ value, label: tMotifs(value) }));
  const besoinDUnMotif = communes.some((d) => d !== 'approve');

  return (
    <section
      aria-label={t('lot.titre')}
      data-testid="moderation-lot"
      className="flex min-h-11 flex-wrap items-center gap-3 rounded-lg bg-foreground px-4 py-1.5 text-[0.8125rem] text-background"
    >
      <span className="font-semibold">{t('batchSelected', { count: dossiers.length })}</span>
      <button type="button" className="text-background underline underline-offset-2" onClick={onToutDeselectionner}>
        {t('batchClear')}
      </button>
      {communes.length === 0 ? (
        <span className="ml-auto">{t('batchNoCommonDecision')}</span>
      ) : (
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {besoinDUnMotif ? (
            <Select value={code} onValueChange={(v) => onCode((v as ModerationReasonCode | null) ?? '')} items={options}>
              <SelectTrigger size="sm" className="min-w-40 border-background/25 bg-transparent text-background" aria-label={t('dossier.motif.libelle')}>
                <span className="mr-1">{t('dossier.motif.libelle')} :</span>
                <SelectValue placeholder={t('dossier.motif.placeholder')} />
              </SelectTrigger>
              <SelectContent>
                {options.filter((o) => o.value !== 'other').map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          {communes.map((decision, i) => (
            <Button
              key={decision}
              type="button"
              size="sm"
              variant={i === 0 ? 'secondary' : 'outline'}
              className="h-8"
              disabled={appliquer.isPending || tropGrand(decision) || !motifComplet(decision, code === 'other' ? '' : code, '')}
              onClick={() => appliquer.mutate(decision)}
            >
              {libelle(decision)}
            </Button>
          ))}
        </span>
      )}
      {communes.some(tropGrand) ? <span className="w-full text-[0.75rem]">{t('lot.trop', { max: LOT_MAXIMUM })}</span> : null}
      {erreur ? (
        <span role="alert" className="w-full text-[0.75rem]">
          {erreur}
        </span>
      ) : null}
    </section>
  );
}

/** Le résultat d'un lot, élément par élément : rien n'est appliqué en silence. */
export function BilanDuLotPanneau({ bilan, onRevenir }: { readonly bilan: BilanDuLot; readonly onRevenir: () => void }) {
  const t = useTranslations('superAdmin.moderation');
  const tMotifs = useTranslations('common.moderationReasons');
  const echecs = bilan.issues.filter((i) => !i.ok).length;
  const ok = bilan.issues.length - echecs;
  return (
    <div className="flex h-full flex-col bg-card" data-testid="moderation-bilan">
      <div className="flex-none border-b border-border px-5 pb-3 pt-3.5">
        <p className="text-[0.75rem] text-muted-foreground">{t('lot.sousTitre', { max: LOT_MAXIMUM })}</p>
        <h2 className="mt-1 font-display text-lg font-semibold">{t('lot.resultatTitre', { decision: bilan.libelle, count: bilan.issues.length })}</h2>
        <p className="mt-1 text-[0.75rem] text-muted-foreground">
          {bilan.code ? t('lot.motifCommun', { motif: tMotifs(bilan.code), heure: bilan.a }) : t('lot.applique', { heure: bilan.a })}
        </p>
      </div>
      <div className="space-y-3 px-5 py-4">
        <div role="status" className="flex items-center gap-2 rounded-lg bg-warning/[0.08] px-3 py-2.5 text-[0.8125rem]">
          {echecs > 0 ? <TriangleAlert className="size-4 flex-none text-warning stroke-2" aria-hidden="true" /> : <CircleCheckBig className="size-4 flex-none text-success stroke-2" aria-hidden="true" />}
          <span>
            <strong className="font-semibold">{t('batchResult', { ok, failed: echecs })}</strong> {t('lot.silence')}
          </span>
        </div>
        <ul className="divide-y divide-border rounded-lg border border-border">
          {bilan.issues.map((issue) => (
            <li key={issue.cle} className="flex items-start gap-2.5 px-3 py-2.5 text-[0.8125rem]" data-testid={`issue-${issue.cle}`}>
              {issue.ok ? (
                <CircleCheckBig className="mt-0.5 size-4 flex-none text-success" aria-hidden="true" />
              ) : (
                <TriangleAlert className="mt-0.5 size-4 flex-none text-warning" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{issue.titre}</span>
                <span className={issue.ok ? 'block text-[0.75rem] text-muted-foreground' : 'block text-[0.75rem] text-warning'}>
                  {issue.ok ? <IssueReussie decision={issue.decision} fermes={issue.fermes} /> : t(`batchErrors.${cleDEchec(issue.code)}`)}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <Button type="button" variant="outline" className="w-full" onClick={onRevenir}>
          {t('lot.revenir')}
        </Button>
      </div>
    </div>
  );
}

/** « Masquée · 4 soupçons fermés ». */
export function IssueReussie({ decision, fermes }: { readonly decision: ModerationDecision; readonly fermes: readonly string[] }) {
  const t = useTranslations('superAdmin.moderation.resultat');
  const soupcons = soupconsFermes(fermes);
  const signalements = signalementsFermes(fermes);
  return (
    <>
      {[
        t(`decision.${decision}`),
        soupcons > 0 ? t('soupcons', { count: soupcons }) : null,
        signalements > 0 ? t('signalements', { count: signalements }) : null,
      ]
        .filter(Boolean)
        .join(' · ')}
    </>
  );
}

function cleDEchec(code: string | undefined): 'already_decided' | 'claimed_by_other' | 'concurrent_decision' | 'other' {
  if (code === 'moderation.already_decided') return 'already_decided';
  if (code === 'moderation.claimed_by_other') return 'claimed_by_other';
  if (code === 'moderation.concurrent_decision') return 'concurrent_decision';
  return 'other';
}
