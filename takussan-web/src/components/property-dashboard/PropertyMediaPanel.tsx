'use client';

import { useCallback, useEffect, useState } from 'react';

import { MediaManager, type MediaItem } from '@/components/media';
import { Skeleton } from '@/components/ui/skeleton';
import { useTranslations } from 'next-intl';
import {
  deletePropertyMediaAction,
  fetchPropertyMediaAction,
  reorderPropertyMediaAction,
  uploadPropertyPhotosAction,
} from '@/app/actions/dashboard-properties';
import { useEcriture } from '@/hooks/useEcriture';
import { espaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import type { DeplacementDePhoto } from '@/lib/queries/properties-server';

/**
 * TCK-071 — media panel plugged on the property detail / edit page.
 *
 * The panel self-hydrates (fetches the media list once on mount) so it
 * can be dropped into any page that has a property id, without the host
 * page having to care about the dashboard media endpoints.
 *
 * TCK-2370 (P237.03) — une photo envoyée est rendue depuis la réponse de l'envoi, qui porte les
 * médias créés. Elle était cherchée par une relecture de la liste, dont l'échec rendait `[]` : la
 * ligne passait à « envoyée » sans photo dans la grille.
 */

interface PropertyMediaPanelProps {
  readonly propertyId: number;
}

export function PropertyMediaPanel({ propertyId }: PropertyMediaPanelProps) {
  const t = useTranslations('propertyDashboard.media');
  const [items, setItems] = useState<MediaItem[]>([]);
  // Le gestionnaire relit la liste lui-même, et l'action la page (`revalidatePath`).
  const ecrire = useEcriture('bien');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const res = await fetchPropertyMediaAction(propertyId);
      if (cancelled) return;
      if (!res.ok) {
        setError(res.message);
      } else {
        const data = res.data ?? [];
        setItems(
          data.map((m) => ({
            id: m.id,
            thumbnail: m.thumbnail,
            preview: m.preview,
            original: m.original,
            order: m.order,
          })),
        );
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [propertyId]);

  const handleUpload = useCallback(
    async (files: File[]): Promise<MediaItem[]> => {
      const formData = new FormData();
      for (const f of files) formData.append('photos', f);
      const res = await ecrire(() => uploadPropertyPhotosAction(propertyId, formData, espaceDeLOnglet()), { ids: [propertyId], relirePage: false });
      if (!res.ok) throw new Error(res.message);
      return (res.data ?? []).map((m) => ({
        id: m.id,
        thumbnail: m.thumbnail,
        preview: m.preview,
        original: m.original,
      }));
    },
    [ecrire, propertyId],
  );

  const handleReorder = useCallback(
    async (deplacement: DeplacementDePhoto) => {
      const res = await ecrire(() => reorderPropertyMediaAction(propertyId, deplacement, espaceDeLOnglet()), { ids: [propertyId], relirePage: false });
      if (!res.ok) throw new Error(res.message);
    },
    [ecrire, propertyId],
  );

  // P243.02 (TCK-2371) — la liste relue après un geste refusé, et après un déplacement réussi (TCK-3822).
  const handleRelire = useCallback(async (): Promise<MediaItem[]> => {
    const res = await fetchPropertyMediaAction(propertyId);
    if (!res.ok) throw new Error(res.message);
    const data = res.data ?? [];
    return data.map((m) => ({
      id: m.id,
      thumbnail: m.thumbnail,
      preview: m.preview,
      original: m.original,
      order: m.order,
    }));
  }, [propertyId]);

  const handleDelete = useCallback(
    async (mediaId: number) => {
      const res = await ecrire(() => deletePropertyMediaAction(propertyId, mediaId, espaceDeLOnglet()), { ids: [propertyId], relirePage: false });
      if (!res.ok) throw new Error(res.message);
    },
    [ecrire, propertyId],
  );

  if (loading) {
    return (
      // Un squelette à la forme du gestionnaire (titre, consigne, zone de dépôt), plus une
      // ligne « Chargement… » : l'onglet ne saute plus de 60 px quand la liste arrive.
      <section className="rounded-xl bg-card p-6" aria-busy="true">
        <h2 className="text-base font-semibold text-foreground">{t('photos')}</h2>
        <span className="sr-only">{t('loading')}</span>
        <Skeleton className="mt-2 h-3 w-2/3 max-w-sm" />
        <Skeleton className="mt-4 h-40 w-full rounded-xl" />
      </section>
    );
  }

  return (
    <section className="rounded-xl bg-card p-6">
      {error ? (
        <p className="mb-3 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <MediaManager
        items={items}
        onUpload={handleUpload}
        onReorder={handleReorder}
        onDelete={handleDelete}
        onRelire={handleRelire}
        maxSize={10 * 1024 * 1024}
        title={t('title')}
        hint={t('hint')}
      />
    </section>
  );
}
