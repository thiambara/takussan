'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Info } from 'lucide-react';

import { useAutorisation, usePeutAgir } from '@/components/admin/super/briques';
import { lienOuvert } from '@/components/admin/super/agences/fiche/OngletsDeLaFiche';
import { Button } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { ApiError } from '@/lib/api';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { CLE_ACCUEIL_CONSOLE } from '@/lib/queries/accueil-console-cles';
import {
  clesDesConversationsSignalees,
  decisionComplete,
  ISSUES_DU_FIL,
  marquerLeFilTraite,
  precisionRequise,
  type FilSignale,
  type IssueDuFil,
} from '@/lib/queries/conversation-reports';
import { cn } from '@/lib/utils';

import { libelleDuType, personneVisee, sujetDuFil } from './libelles';

/** Le refus d'une décision déjà prise : dit par le front, jamais la prose de l'API. */
export const CODE_DEJA_TRAITE = 'conversation_report.already_handled';

interface MarquerTraiteProps {
  readonly fil: FilSignale;
  readonly onFermer: () => void;
  /** La décision est enregistrée : le fil rendu par l'API. */
  readonly onTraite: (fil: FilSignale) => void;
  /** 409 : un autre opérateur a traité ce fil (la liste est relue). */
  readonly onDejaTraite: () => void;
}

/**
 * TCK-3059 (décision 2 ajustée, ADR-0142 § 5) — **« Marquer le signalement traité »** : l'issue déclarée en quatre
 * choix (sans suite, compte bloqué, bien retiré, agence prévenue), la précision gardée avec le signalement — requise hors
 * « Sans suite » —, et les rappels « aucune mesure sur le fil ». Dialogue au bureau, feuille du bas au téléphone.
 *
 * La décision n'exécute rien : bloquer un compte, retirer un bien ou prévenir l'agence passe par leur page (liens
 * rendus seulement si la page est ouverte au niveau). Au `super_admin` seul (la route ne déclare aucun geste).
 */
export function MarquerTraite({ fil, onFermer, onTraite, onDejaTraite }: MarquerTraiteProps) {
  const t = useTranslations('superAdmin.moderation.conversations');
  // CONF-3 (a-11) : au téléphone, la feuille du bas s'appelle comme son geste, « Marquer traité » (maquette `FeuilleTraite`).
  const telephone = useMatchesMedia('(width < 48rem)');
  const peutDecider = usePeutAgir(GESTE_SUPER_ADMIN);
  const peut = useAutorisation();
  const queryClient = useQueryClient();
  const idPrecision = useId();
  const idAide = useId();
  const messageErreur = useMessageErreurApi({ validation: true });

  const [issue, setIssue] = useState<IssueDuFil | null>(null);
  const [precision, setPrecision] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  const marquer = useMutation({
    mutationFn: () => marquerLeFilTraite(fil.conversation.id, { outcome: issue as IssueDuFil, note: precision.trim() === '' ? null : precision.trim() }),
    onSuccess: ({ data }) => {
      // Le compte de l'onglet, la liste et la file `conversation_reports` de l'accueil suivent la décision.
      void queryClient.invalidateQueries({ queryKey: clesDesConversationsSignalees.tout });
      void queryClient.invalidateQueries({ queryKey: CLE_ACCUEIL_CONSOLE });
      onTraite(data);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) {
        void queryClient.invalidateQueries({ queryKey: clesDesConversationsSignalees.tout });
        void queryClient.invalidateQueries({ queryKey: CLE_ACCUEIL_CONSOLE });
        onDejaTraite();
        return;
      }
      setErreur(messageErreur(e, t('traiter.echec')));
    },
  });

  if (!peutDecider) return null;

  const visee = personneVisee(fil);
  const agence = fil.conversation.agency;
  const lienDuCompte = visee ? `/super-admin/users/${visee.id}` : null;
  const lienDuCatalogue = fil.conversation.property?.reference
    ? `/super-admin/properties?filter[search]=${encodeURIComponent(fil.conversation.property.reference)}`
    : '/super-admin/properties';
  const lienDeLAgence = agence ? `/super-admin/agencies/${agence.id}` : null;

  const detail = (choix: IssueDuFil) => {
    const lien = (href: string | null, texte: string) =>
      href && lienOuvert(peut, href) ? (
        <Link href={href} className="font-medium text-primary hover:underline" onClick={onFermer}>
          {texte}
        </Link>
      ) : null;
    if (choix === 'dismissed') return t('issues.dismissed.detail');
    if (choix === 'account_blocked') return visee ? lien(lienDuCompte, t('issues.account_blocked.detail', { name: visee.name })) : null;
    if (choix === 'property_withdrawn') return lien(lienDuCatalogue, t('issues.property_withdrawn.detail'));
    return lien(lienDeLAgence, t('issues.agency_notified.detail'));
  };

  const requise = precisionRequise(issue);
  const complete = decisionComplete(issue, precision);
  const n = fil.reports.filter((r) => r.handled_at === null).length || fil.reports_count;

  return (
    <FeuilleDuBas
      open
      bureau="dialogue"
      onOpenChange={(ouverte) => (ouverte ? undefined : onFermer())}
      titre={telephone ? t('traiter.confirmer') : t('traiter.titre')}
      pied={
        <div className="flex w-full gap-2 md:justify-end">
          <Button type="button" variant="ghost" className="max-md:hidden" onClick={onFermer}>
            {t('traiter.annuler')}
          </Button>
          <Button
            type="button"
            className="max-md:h-12 max-md:w-full"
            disabled={!complete || marquer.isPending}
            aria-describedby={requise && !complete ? idAide : undefined}
            onClick={() => {
              setErreur(null);
              marquer.mutate();
            }}
            data-testid="conversations-confirmer"
          >
            {t('traiter.confirmer')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4" data-testid="conversations-traiter">
        <p className="text-[0.8125rem] text-muted-foreground max-md:hidden">
          {t('traiter.resume', {
            sujet: sujetDuFil(t, fil),
            n: fil.reports_count,
            type: libelleDuType(t, fil).toLowerCase(),
            agence: agence?.name ?? t('sansAgence'),
          })}
        </p>
        <p className="text-[0.8125rem] text-muted-foreground md:hidden">{t('traiter.passent', { n })}</p>
        <div>
          <p className="mb-1.5 text-[0.8125rem] font-medium max-md:sr-only" id={`${idPrecision}-issues`}>
            {t('traiter.ceQuiAEteFait')}
          </p>
          <RadioGroup
            value={issue ?? ''}
            onValueChange={(v) => setIssue(v as IssueDuFil)}
            aria-labelledby={`${idPrecision}-issues`}
            className="gap-0 overflow-hidden rounded-lg border border-border max-md:rounded-xl"
          >
            {ISSUES_DU_FIL.map((choix) => {
              const coche = issue === choix;
              const sousTexte = detail(choix);
              return (
                <div
                  key={choix}
                  className={cn('border-b border-border px-3 py-2 last:border-b-0 max-md:flex max-md:min-h-[3.25rem] max-md:flex-col max-md:justify-center', coche && 'bg-primary/[0.06]')}
                >
                  <label className="flex cursor-pointer items-start gap-2.5 text-[0.8125rem] max-md:items-center max-md:text-[0.9375rem]">
                    <Radio value={choix} className="mt-0.5 max-md:mt-0" />
                    <span className={cn(coche && 'font-medium')}>{t(`issues.${choix}.libelle`)}</span>
                  </label>
                  {sousTexte ? <p className="pl-[1.875rem] text-detail text-muted-foreground">{sousTexte}</p> : null}
                </div>
              );
            })}
          </RadioGroup>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={idPrecision} className="text-[0.8125rem] font-medium">
            <span className="max-md:hidden">{t('traiter.precision')}</span>
            <span className="md:hidden">{t('traiter.precisionCourte')}</span>
          </label>
          <Textarea
            id={idPrecision}
            profil="texte-long"
            placeholder={t('traiter.precisionPlaceholder')}
            value={precision}
            maxLength={1000}
            rows={3}
            onChange={(e) => setPrecision(e.target.value)}
            aria-invalid={requise && precision.trim() === '' ? true : undefined}
            aria-describedby={requise && precision.trim() === '' ? idAide : undefined}
          />
          {requise && precision.trim() === '' ? (
            <p id={idAide} className="text-detail text-muted-foreground" data-testid="conversations-precision-requise">
              {t('traiter.precisionRequise')}
            </p>
          ) : null}
        </div>
        <p className="flex items-start gap-1.5 text-detail leading-snug text-muted-foreground max-md:hidden">
          <Info className="mt-px size-3.5 flex-none stroke-2" aria-hidden="true" />
          {t('traiter.passentEnsemble', { n })}
        </p>
        {erreur ? (
          <p role="alert" className="text-sm text-muted-foreground" data-testid="conversations-erreur">
            {erreur}
          </p>
        ) : null}
      </div>
    </FeuilleDuBas>
  );
}
