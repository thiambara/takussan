'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Geste } from '@/components/admin/super/briques';
import { Button } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { attendreLaRelecture } from '@/lib/attendre-la-relecture';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { postReouvertureKyc, type DossierKyc } from '@/lib/queries/file-kyc';

/** Le plancher de `ReopenKycDossierRequest` (`min:5`, celui du rejet). */
const MOTIF_MIN = 5;

/**
 * TCK-3714 (P314.04) — « Rouvrir le dossier » : une vérification donnée à tort se retire, avec un motif que
 * l'agence lit. La feuille dit la conséquence avant d'agir ; le motif part avec la fermeture.
 */
export function RouvrirLeDossier({ dossier, nom, onRouvert }: { readonly dossier: DossierKyc; readonly nom: string; readonly onRouvert: () => void }) {
  const t = useTranslations('superAdmin.pages.kyc.rouvrir');
  const messageErreur = useMessageErreurApi();
  const queryClient = useQueryClient();
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState('');
  const pret = motif.trim().length >= MOTIF_MIN;
  const agenceId = dossier.subject?.id ?? null;

  const envoi = useMutation({
    mutationFn: () => postReouvertureKyc(dossier.id, motif.trim()),
    onSuccess: async () => {
      changer(false);
      // La page choisit le dossier suivant dans la file relue : l'ancienne lui rendrait celui-ci.
      await attendreLaRelecture(queryClient, ['super-admin', 'kyc'], ['super-admin', 'system-metrics'], ...(agenceId !== null ? [['super-admin', 'agency', agenceId]] : []));
      onRouvert();
    },
  });

  const changer = (o: boolean) => {
    if (!o) {
      setMotif('');
      envoi.reset();
    }
    setOuvert(o);
  };

  return (
    <Geste geste={GESTE_SUPER_ADMIN}>
      <Button type="button" variant="outline" className="max-md:h-11" onClick={() => setOuvert(true)}>
        {t('ouvrir')}
      </Button>
      <FeuilleDuBas
        open={ouvert}
        onOpenChange={changer}
        titre={t('titre')}
        pied={
          <Button type="button" variant="destructive" size="lg" className="w-full" disabled={!pret || envoi.isPending} onClick={() => envoi.mutate()}>
            {t('envoyer')}
          </Button>
        }
      >
        <div className="space-y-4">
          <p className="text-sm">{t('consequence', { nom })}</p>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>{t('motif', { min: String(MOTIF_MIN) })}</span>
            <Textarea profil="texte-long" value={motif} onChange={(e) => setMotif(e.target.value)} placeholder={t('motifPlaceholder')} maxLength={2000} rows={3} />
          </label>
          <p className="text-xs text-muted-foreground">{t('aide')}</p>
          {envoi.error ? (
            <p role="alert" className="text-sm text-destructive">
              {messageErreur(envoi.error, t('echec'))}
            </p>
          ) : null}
        </div>
      </FeuilleDuBas>
    </Geste>
  );
}
