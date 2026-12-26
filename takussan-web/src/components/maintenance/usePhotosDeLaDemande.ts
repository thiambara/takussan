'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { useToast } from '@/components/ui/toast';
import { useUploadMaintenancePhotos } from '@/lib/queries/maintenance';
import { reduirePhotos } from '@/lib/reduire-photo';

/**
 * L'envoi des photos d'une demande d'intervention qui vient d'être créée, commun au formulaire du locataire et à celui
 * de l'agence. Une photo par appel : tout le lot dépasserait la borne du proxy dès 19 photos (P236.02).
 *
 * P350.06 (TCK-4034) — un échec n'arrête pas les suivantes (même règle que l'assistant d'annonce, TCK-673), et
 * l'avertissement compte celles qui manquent. Il ne lève jamais : la demande existe, et un second envoi du formulaire la
 * doublerait. `timeout: 0` : le `Toaster` du layout survit à la navigation, il se lit sur la page d'arrivée (TCK-2146).
 *
 * P350.05 (TCK-4036) — `libelle` dit, pendant l'envoi, que la demande est déjà partie ; `null` hors envoi.
 */
export function usePhotosDeLaDemande() {
  const t = useTranslations('maintenance.form');
  const toast = useToast();
  const envoi = useUploadMaintenancePhotos();

  const [enCours, setEnCours] = useState<{ readonly rang: number; readonly total: number } | null>(null);

  const envoyer = async (demande: number, photos: readonly File[]): Promise<void> => {
    if (photos.length === 0) return;
    const total = photos.length;
    let manquantes = 0;
    let rang = 1;
    // Avant la réduction, qui prend du temps : la demande est déjà créée.
    setEnCours({ rang, total });
    // Réduites dans le navigateur avant l'envoi (TCK-542).
    for (const photo of await reduirePhotos(photos)) {
      setEnCours({ rang, total });
      rang += 1;
      await envoi.mutateAsync({ id: demande, files: [photo], collection: 'photos' }).catch(() => {
        manquantes += 1;
      });
    }
    setEnCours(null);
    void envoi.relire();
    if (manquantes === 0) return;
    const aucune = manquantes === total;
    toast.add({
      title: aucune ? t('photos_failed_title') : t('photos_partial_title', { count: manquantes, total }),
      description: aucune ? t('photos_failed_body') : t('photos_partial_body'),
      type: 'warning',
      timeout: 0,
    });
  };

  return { envoyer, libelle: enCours === null ? null : t('photos_envoi', enCours) };
}
