'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Controller, useFormContext } from 'react-hook-form';
import { ChevronRight, ShieldCheck } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { confirmPayoutThresholdAction } from '@/app/actions/admin-agency';
import { useAuth } from '@/context/AuthContext';
import { useCan } from '@/hooks/useCan';
import { useEcriture } from '@/hooks/useEcriture';
import { espaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import type { ValeursDeLaFiche } from '@/lib/agence/fiche';
import { avecGardeDoubleFacteurAction } from '@/lib/double-facteur';
import { formatMontant, type CurrencyCode } from '@/lib/format/currency';
import { DOUBLE_FACTEUR_DE_L_EQUIPE_KEY, fetchDoubleFacteurDeLEquipe } from '@/lib/queries/admin-users';
import { propertyModerationCountQueryOptions } from '@/lib/queries/agency-queues';

import { ChampDeLaFiche } from './champs';
import { useFiche } from './contexte';
import { GroupeDeChamps, InterrupteurAAide, TitreDeSection } from './pieces';

/**
 * TCK-2670 — « Règles de l'agence » : modération obligatoire (et la file qui attend), pénalités
 * encaissées en ligne, seuil d'approbation des reversements (et le relèvement en attente d'un second
 * approbateur), double authentification obligatoire (et les membres qui ne l'ont pas). Une agence
 * individuelle n'a que les pénalités : ni file de modération (TCK-686), ni équipe (TCK-2487).
 *
 * TCK-2869 (ADR-0112) — « Les bailleurs confirment les visites de leurs biens », groupe « Visites » :
 * agence `standard` seulement (l'hôte d'une individuelle confirme déjà les siennes).
 */
export function SectionRegles() {
  const tFiche = useTranslations('admin.agencyConfig.fiche.regles');
  const { individuelle } = useFiche();
  // TCK-594 — le serveur décide (`AgencyPolicy::updatePayoutThreshold`) ; ceci évite seulement de
  // proposer un champ qui rendrait 403.
  const { can: peutRegler } = useCan('payouts.approve');

  const publication = (
    <GroupeDeChamps titre={tFiche('groupePublication')}>
      {individuelle ? null : <Moderation />}
      <Penalites />
    </GroupeDeChamps>
  );
  const visites = individuelle ? null : (
    <GroupeDeChamps titre={tFiche('groupeVisites')}>
      <ConfirmationParLesBailleurs />
    </GroupeDeChamps>
  );
  // TCK-2979 — l'assistant de la messagerie (ADR-0131), pour toute agence.
  const assistant = (
    <GroupeDeChamps titre={tFiche('groupeAssistant')}>
      <InterrupteurDuReglage name="copilot_enabled" cle="copilote" />
      <InterrupteurDuReglage name="voice_transcription_enabled" cle="transcription" />
    </GroupeDeChamps>
  );
  // TCK-2915 — le jour de versement s'écrit par `PATCH /api/agencies/{id}` (`settings.payout_day`), comme
  // les autres réglages : il ne dépend pas du droit d'approuver, contrairement au seuil.
  const reversements = (
    <GroupeDeChamps titre={tFiche('groupeReversements')}>
      <JourDeVersement />
      {peutRegler ? <Seuil /> : null}
    </GroupeDeChamps>
  );
  const securite = individuelle ? null : (
    <GroupeDeChamps titre={tFiche('groupeSecurite')}>
      <DoubleAuthentification />
    </GroupeDeChamps>
  );

  return (
    <section aria-labelledby="titre-section-regles" data-section="regles">
      <TitreDeSection id="titre-section-regles" titre={tFiche('titre')} texte={tFiche('texte')} />
      <div className="flex flex-col gap-5 md:grid md:grid-cols-2 md:items-start">
        <div className="space-y-5">
          {publication}
          {visites}
          {assistant}
        </div>
        {reversements || securite ? (
          <div className="space-y-5">
            {reversements}
            {securite}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function LienDePied({ compte, lien, href }: { readonly compte: React.ReactNode; readonly lien: string; readonly href: string }) {
  return (
    <>
      <span className="min-w-0 flex-1 text-encre-douce">{compte}</span>
      <Link href={href} className="inline-flex min-h-11 flex-none items-center gap-0.5 font-medium text-primary hover:underline">
        {lien}
        <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
    </>
  );
}

function Moderation() {
  const t = useTranslations('admin.agencyConfig.moderation');
  const tFiche = useTranslations('admin.agencyConfig.fiche.regles');
  const { control } = useFormContext<ValeursDeLaFiche>();
  const { token } = useAuth();
  const options = propertyModerationCountQueryOptions(token ?? null, true);
  const { data: enAttente } = useQuery(options);
  return (
    <Controller
      control={control}
      name="moderation_required"
      render={({ field }) => (
        <InterrupteurAAide
          id="moderation_required"
          libelle={t('label')}
          aide={t('hint')}
          actif={field.value}
          onChange={field.onChange}
          pied={
            enAttente && enAttente > 0 ? (
              <LienDePied
                compte={tFiche('biensEnAttente', { n: enAttente })}
                lien={tFiche('ouvrirLaFile')}
                href="/app/agency/moderation/properties"
              />
            ) : undefined
          }
        />
      )}
    />
  );
}

function Penalites() {
  const t = useTranslations('admin.agencyConfig.lateFeeOnline');
  const { control } = useFormContext<ValeursDeLaFiche>();
  return (
    <Controller
      control={control}
      name="late_fee_online_collection"
      render={({ field }) => (
        <InterrupteurAAide id="late_fee_online_collection" libelle={t('label')} aide={t('hint')} actif={field.value} onChange={field.onChange} />
      )}
    />
  );
}

/** TCK-2869 — l'interrupteur de `settings.owners_confirm_visits`, la forme de « Pénalités ». */
function ConfirmationParLesBailleurs() {
  const t = useTranslations('admin.agencyConfig.ownersConfirmVisits');
  const { control } = useFormContext<ValeursDeLaFiche>();
  return (
    <Controller
      control={control}
      name="owners_confirm_visits"
      render={({ field }) => (
        <InterrupteurAAide id="owners_confirm_visits" libelle={t('label')} aide={t('hint')} actif={field.value} onChange={field.onChange} />
      )}
    />
  );
}

/** TCK-2979 — un interrupteur de l'assistant de la messagerie, la forme de « Pénalités ». */
function InterrupteurDuReglage({
  name,
  cle,
}: {
  readonly name: 'copilot_enabled' | 'voice_transcription_enabled';
  readonly cle: 'copilote' | 'transcription';
}) {
  const t = useTranslations('admin.agencyConfig.assistant');
  const { control } = useFormContext<ValeursDeLaFiche>();
  const { agence } = useFiche();
  // L'agence ne rallume jamais ce que la plateforme coupe : grisé, avec sa raison. Sans `ai_platform`, rien n'est grisé.
  const plateforme = agence.ai_platform;
  const raison = !plateforme
    ? null
    : cle === 'copilote'
      ? (plateforme.copilot ? null : 'plateforme')
      : !plateforme.transcription
        ? 'plateforme'
        : plateforme.transcription_configured
          ? null
          : 'nonConfiguree';
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <InterrupteurAAide
          id={name}
          libelle={t(`${cle}.label`)}
          aide={t(`${cle}.hint`)}
          actif={field.value}
          onChange={field.onChange}
          desactive={raison !== null}
          pied={raison ? <span className="text-muted-foreground" data-raison={raison}>{t(`raison.${raison}`)}</span> : undefined}
        />
      )}
    />
  );
}

/** TCK-2915 — `settings.payout_day` : le jour de versement par défaut des bailleurs de l'agence. */
function JourDeVersement() {
  const tMoney = useTranslations('admin.agencyConfig.moneyOut');
  const tExemple = useTranslations('admin.agencyConfig.exemples');
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <ChampDeLaFiche name="payout_day" libelle={tMoney('payoutDay')} profil="entier" placeholder={tExemple('jourDeVersement')} aide={tMoney('payoutDayHint')} />
    </div>
  );
}

function Seuil() {
  const tMoney = useTranslations('admin.agencyConfig.moneyOut');
  const tExemple = useTranslations('admin.agencyConfig.exemples');
  const tFiche = useTranslations('admin.agencyConfig.fiche.regles');
  const format = useFormatter();
  const ecrire = useEcriture('agence');
  const garde = useGardeDoubleFacteur();
  const { user } = useAuth();
  // P273.02 (TCK-3343) — confirme qui peut vraiment approuver : l'API refuse un membre sans `payouts.create`.
  const { can: peutReverser } = useCan('payouts.create');
  const { agence, annoncer } = useFiche();
  const enAttente = agence.pending_payout_threshold_change ?? null;
  const devise = (agence.currency ?? 'XOF').toUpperCase() as CurrencyCode;
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function confirmer() {
    setErreur(null);
    demarrer(async () => {
      // VERIF-594 passe 2, N-5 — on confirme la valeur AFFICHÉE ; remplacée entre-temps, le serveur rend 409.
      const resultat = await ecrire(
        () => avecGardeDoubleFacteurAction(() => confirmPayoutThresholdAction(agence.id, enAttente?.threshold ?? null, espaceDeLOnglet()), garde),
        { ids: [agence.id] },
      );
      if (!resultat.ok) {
        setErreur(resultat.message);
        return;
      }
      annoncer(tMoney('thresholdConfirmed'));
    });
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <ChampDeLaFiche name="payout_approval_threshold" libelle={tMoney('threshold')} profil="montant" placeholder={tExemple('seuil')} aide={tMoney('thresholdHint')} lisible={(seuil) => (seuil === '' ? '' : formatMontant(Number(seuil), devise))} />
      {/* TCK-3451 (P293.02) — le seuil n'a plus deux personnes pour le tenir : l'écran le dit et cite la sortie. */}
      {agence.payout_approver_missing ? (
        <p className="mt-3 rounded-xl border border-border bg-muted/40 p-3 text-pretty text-sm">{tMoney('thresholdApproverMissing')}</p>
      ) : null}
      {enAttente ? (
        <div className="mt-3 rounded-xl border border-border bg-muted/40 p-3" role="status">
          <p className="text-pretty text-sm">
            {enAttente.threshold == null
              ? tMoney('thresholdPendingOff')
              : tMoney('thresholdPendingRaise', { threshold: formatMontant(enAttente.threshold, devise) })}
          </p>
          <div className="mt-2.5 flex items-center gap-3">
            {user != null && enAttente.requested_by_id === user.id ? (
              <p className="min-w-0 flex-1 text-pretty text-xs text-muted-foreground">{tMoney('thresholdPendingSelf')}</p>
            ) : (
              <>
                <p className="min-w-0 flex-1 text-xs leading-snug text-muted-foreground">
                  {enAttente.requested_at
                    ? tFiche('demandeeLe', { date: format.dateTime(new Date(enAttente.requested_at), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })
                    : null}
                </p>
                {peutReverser ? (
                  <Button type="button" className="h-11 flex-none px-5" disabled={enCours} onClick={confirmer}>
                    {enCours ? tMoney('thresholdConfirming') : tMoney('thresholdConfirm')}
                  </Button>
                ) : null}
              </>
            )}
          </div>
          {erreur ? <p className="mt-2 text-sm text-destructive">{erreur}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function DoubleAuthentification() {
  const t = useTranslations('admin.agencyConfig.security');
  const tFiche = useTranslations('admin.agencyConfig.fiche.regles');
  const { control } = useFormContext<ValeursDeLaFiche>();
  const { data: equipe } = useQuery({
    queryKey: DOUBLE_FACTEUR_DE_L_EQUIPE_KEY,
    queryFn: fetchDoubleFacteurDeLEquipe,
    staleTime: 60_000,
  });
  return (
    <Controller
      control={control}
      name="require_team_two_factor"
      render={({ field }) => (
        <InterrupteurAAide
          id="require_team_two_factor"
          libelle={t('teamTwoFactorLabel')}
          aide={t('teamTwoFactorHint')}
          actif={field.value}
          onChange={field.onChange}
          pied={
            equipe && equipe.sans > 0 ? (
              <LienDePied
                compte={
                  <>
                    <ShieldCheck className="mr-1.5 inline size-4 text-warning" strokeWidth={1.75} aria-hidden="true" />
                    {equipe.lus < equipe.total
                      ? tFiche('membresSansDoubleFacteurAuMoins', { n: equipe.sans, total: equipe.total })
                      : tFiche('membresSansDoubleFacteur', { n: equipe.sans, total: equipe.total })}
                  </>
                }
                lien={tFiche('voirLEquipe')}
                href="/app/agency/team"
              />
            ) : undefined
          }
        />
      )}
    />
  );
}
