'use client';

import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import type { VisiteAVenir } from '@/types/demande-ouverte';

import { ListeDesDemandes, useDemandesOuvertes } from './DemandesOuvertes';

/**
 * TCK-3540 (P300.07) — avant l'envoi en signature ou la signature sur papier : les visites encore prévues sur le bien, et
 * le geste qui annule celles que l'agent coche. Le bail se signe sans y toucher ; rien n'est annulé sans ce geste.
 */
export function VisitesAvantSignature({ visites }: { readonly visites: readonly VisiteAVenir[] }) {
  const t = useTranslations('demandesOuvertes');
  const toast = useToast();
  const etat = useDemandesOuvertes(visites.map((v) => ({ ...v, type: 'visite' as const })), 'property_allocated');
  if (etat.visibles.length === 0) return null;
  const nombre = etat.choisies.length;
  const annuler = async () => {
    if (await etat.cloreLesCochees()) toast.add({ title: t('visites.fait', { count: nombre }), type: 'success' });
  };
  return (
    <section aria-label={t('visites.titre', { count: etat.visibles.length })} className="space-y-3" data-testid="visites-avant-signature">
      <div>
        <p className="text-sm font-semibold text-foreground">{t('visites.titre', { count: etat.visibles.length })}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{t('visites.aide')}</p>
      </div>
      <ListeDesDemandes etat={etat} />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={nombre === 0 || etat.enCours}
        onClick={() => void annuler()}
      >
        {etat.enCours ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
        {nombre === 0 ? t('visites.annuler') : t('visites.annulerN', { count: nombre })}
      </Button>
    </section>
  );
}
