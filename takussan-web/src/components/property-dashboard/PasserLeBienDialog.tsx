'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { updatePropertyStatusAction } from '@/app/actions/dashboard-properties';
import { ListeDesDemandes, seClot, useDemandesOuvertes } from '@/components/demandes/DemandesOuvertes';
import { EchecDeLecture } from '@/components/feedback/EchecDeLecture';
import { RefusDansLaSurface } from '@/components/feedback/RefusDansLaSurface';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { useEcriture } from '@/hooks/useEcriture';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { espaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { pendantLeGeste, useGesteEnVol } from '@/lib/biens/gestes-en-vol';
import { type MotifDeCloture, useDemandesOuvertesDuBien } from '@/lib/queries/demandes-ouvertes';

/** Les deux statuts qui retirent le bien parce qu'il a trouvé preneur. */
export type StatutPris = 'rented' | 'sold';

/** Les statuts qui retirent le bien, et que ce dialogue confirme. */
export type StatutQuiRetire = StatutPris | 'archived' | 'unavailable' | 'under_maintenance';

/** TCK-4091 (P391.04) — le motif transmis à chaque demande close : ce que le statut choisi dit déjà. */
const MOTIF_DU_STATUT = {
  rented: 'property_allocated',
  sold: 'property_sold',
  archived: 'property_unavailable',
  unavailable: 'property_unavailable',
  under_maintenance: 'property_unavailable',
} as const satisfies Record<StatutQuiRetire, MotifDeCloture['code']>;

interface PasserLeBienDialogProps {
  readonly propertyId: number;
  readonly title: string;
  /** « Loué » par défaut. */
  readonly statut?: StatutQuiRetire;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Après le changement : la fiche du bail relit ses gestes, que `router.refresh()` ne relit pas. */
  readonly onFait?: () => void;
}

/**
 * TCK-3536 (P300.01) — « Passer le bien en « Loué » » se confirme : le texte dit ce qu'il entraîne. Rien ne change
 * sans ce geste. L'échec se dit dans le dialogue, qui ne se ferme qu'au succès (ADR-0133 § 14).
 *
 * TCK-3542 (P300.08, validé sur délégation) — pareil pour « Vendu » ; et le dialogue montre les candidatures, les offres et
 * les visites encore ouvertes, aucune cochée d'avance. Les cochées se closent AVANT le statut : si l'une est refusée, le
 * bien ne bouge pas et la raison se lit sous sa ligne (le statut changé, la page se rafraîchit et emporterait l'échec).
 *
 * TCK-3775 (P327.04) — pareil pour « Archivé », et pour « Indisponible » et « En maintenance » quand il y a quelque chose à
 * montrer ({@link SondeDesDemandes}). Un séjour confirmé s'y lit, avec le lien de sa fiche, et ne s'annule pas ici.
 */
export function PasserLeBienDialog({ open, onOpenChange, ...contenu }: PasserLeBienDialogProps) {
  const enVol = useGesteEnVol(contenu.propertyId);
  return (
    // Fermé pendant l'envoi, le dialogue emporterait l'échec.
    <Dialog open={open} onOpenChange={(ouvert) => (enVol ? undefined : onOpenChange(ouvert))}>
      <DialogContent>
        <Contenu {...contenu} fermer={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

type ContenuProps = Omit<PasserLeBienDialogProps, 'open' | 'onOpenChange'> & { readonly fermer: () => void };

/** Monté dialogue ouvert seulement : les demandes se lisent à l'ouverture, et la saisie repart vide à chaque fois. */
function Contenu({ propertyId, title, statut = 'rented', fermer, onFait }: ContenuProps) {
  const t = useTranslations('bienLoue');
  const toast = useToast();
  const messageErreur = useMessageErreurApi();
  const ecrire = useEcriture('bien');
  const [pending, startTransition] = useTransition();
  const [raisons, setRaisons] = useState<readonly string[]>([]);
  const enVol = useGesteEnVol(propertyId) || pending;
  const lecture = useDemandesOuvertesDuBien(propertyId);
  const demandes = useDemandesOuvertes([
    ...(lecture.data?.data.bookings ?? []).map((d) => ({ ...d, type: 'reservation' as const })),
    ...(lecture.data?.data.visits ?? []).map((d) => ({ ...d, type: 'visite' as const })),
  ], MOTIF_DU_STATUT[statut]);

  const passer = async () => {
    if (!(await demandes.cloreLesCochees())) {
      setRaisons([t('demandes.echec')]);
      return;
    }
    const resultat = await ecrire(() => updatePropertyStatusAction(propertyId, statut, espaceDeLOnglet()), { ids: [propertyId] });
    if (!resultat.ok) {
      // P350.08 (TCK-4042) — les cochées, closes juste avant ou à un essai précédent, le restent.
      const closes = demandes.choisies.length > 0 || demandes.dejaCloses;
      setRaisons([resultat.message ?? t('echec'), ...(closes ? [t('demandes.closesSansLeStatut')] : [])]);
      return;
    }
    toast.add({ title: t(`${statut}.fait`), type: 'success' });
    fermer();
    onFait?.();
  };

  const confirmer = () => {
    setRaisons([]);
    startTransition(async () => {
      try {
        await pendantLeGeste(propertyId, passer);
      } catch (e) {
        setRaisons([messageErreur(e, t('echec'))]);
      }
    });
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t(`${statut}.titre`)}</DialogTitle>
        <DialogDescription>{t.rich(`${statut}.corps`, { title, b: (morceaux) => <strong>{morceaux}</strong> })}</DialogDescription>
      </DialogHeader>
      <EchecDeLecture lectures={[lecture]} />
      {demandes.visibles.length > 0 ? (
        <section aria-label={t('demandes.titre')} className="space-y-2">
          <p className="text-sm font-semibold text-foreground">{t('demandes.titre')}</p>
          {demandes.visibles.some(seClot) ? <p className="text-sm text-muted-foreground">{t('demandes.aide')}</p> : null}
          {demandes.visibles.every(seClot) ? null : <p className="text-sm text-muted-foreground">{t('demandes.aideSejours')}</p>}
          <div className="max-h-60 overflow-y-auto">
            <ListeDesDemandes etat={demandes} desactive={enVol} />
          </div>
        </section>
      ) : null}
      <RefusDansLaSurface raisons={raisons} />
      <DialogFooter>
        <Button variant="ghost" onClick={fermer} disabled={enVol}>
          {statut === 'rented' || statut === 'sold' ? t('plusTard') : t('annuler')}
        </Button>
        <Button onClick={confirmer} enAttente={enVol || lecture.isLoading}>
          {enVol || lecture.isLoading ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {t(`${statut}.passer`)}
        </Button>
      </DialogFooter>
    </>
  );
}
