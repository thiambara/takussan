'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useReopenCommission, type CommissionEntry } from '@/lib/queries/commissions';

import { DialogueDeGeste, erreursDeChamp } from './gestes';
import { useLectureDeCommission } from './pieces';

/**
 * TCK-3710 (P314.08) — « Remettre à payer » une commission payée ou annulée par erreur : la ligne redevient `due` et
 * se paie de nouveau. Un motif, que le bénéficiaire reçoit ; la même vérification 2FA que le paiement, résolue par
 * `useApiMutation`. Monté à l'ouverture seulement : le motif d'une ligne ne passe jamais à une autre.
 */
export function RemettreAPayer({ e, bureau, onFermer }: { readonly e: CommissionEntry; readonly bureau: boolean; readonly onFermer: () => void }) {
  const t = useTranslations('commissions');
  const l = useLectureDeCommission();
  const id = useId();
  const messageErreur = useMessageErreurApi();
  const remettre = useReopenCommission();
  const [motif, setMotif] = useState('');
  const nom = e.beneficiary?.name || t('admin.sansNom', { id: e.beneficiary_id });
  const montant = l.montant(e);
  const erreurDuMotif = erreursDeChamp(remettre.error).reason;
  const pret = motif.trim() !== '' && !remettre.isPending;
  const confirmer = () => {
    if (!pret) return;
    remettre.mutate({ id: e.id, reason: motif.trim() }, { onSuccess: onFermer });
  };

  const corps = (
    <>
      <p className="text-corps leading-relaxed text-encre-douce">{t(e.status === 'paid' ? 'remettre.consequencePayee' : 'remettre.consequenceAnnulee', { nom })}</p>
      <label htmlFor={`${id}-motif`} className="mt-5 mb-2 block text-sm font-medium">
        {t('remettre.motif')} <span className="font-normal text-muted-foreground">{t('remettre.motifAide')}</span>
      </label>
      <Textarea
        id={`${id}-motif`}
        profil="texte-long"
        value={motif}
        maxLength={500}
        rows={3}
        required
        placeholder={t('remettre.motifExemple')}
        aria-invalid={erreurDuMotif ? true : undefined}
        aria-describedby={erreurDuMotif ? `${id}-erreur` : undefined}
        onChange={(ev) => setMotif(ev.target.value)}
      />
      {remettre.error ? (
        <p id={`${id}-erreur`} role="alert" className="mt-1.5 text-ui text-destructive">
          {erreurDuMotif ?? messageErreur(remettre.error, t('actionFailed'))}
        </p>
      ) : null}
    </>
  );
  const bouton = (
    <Button type="button" size={bureau ? 'default' : 'xl'} className={bureau ? undefined : 'w-full'} disabled={!pret} onClick={confirmer}>
      {t('remettre.confirmer', { montant })}
    </Button>
  );

  if (bureau) {
    return (
      <DialogueDeGeste
        ouvert
        onFermer={onFermer}
        largeur="etroit"
        titre={t('remettre.titre')}
        sousTitre={t('remettre.sousTitre', { bien: l.bien(e), montant, nom })}
        pied={
          <>
            <Button type="button" variant="ghost" onClick={onFermer}>
              {t('remettre.fermer')}
            </Button>
            {bouton}
          </>
        }
      >
        <div className="px-6 py-5">{corps}</div>
      </DialogueDeGeste>
    );
  }
  return (
    <FeuilleDuBas open onOpenChange={(o) => (o ? undefined : onFermer())} titre={t('remettre.titre')} pied={bouton}>
      <p className="mb-4 text-corps font-semibold">{t('remettre.sousTitre', { bien: l.bien(e), montant, nom })}</p>
      {corps}
    </FeuilleDuBas>
  );
}
