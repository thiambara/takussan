'use client';

import { useId, useState, type ComponentProps } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { usePeutAgir } from '@/components/admin/super/briques';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { ApiError } from '@/lib/api';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { CLE_DU_CATALOGUE, LISTES_DU_CATALOGUE, archiverDesBiens, type BienDuCatalogue, type ResultatDArchivage } from '@/lib/queries/catalogue-des-biens';
import { retirerDuCache } from '@/lib/retirer-du-cache';
import { cn } from '@/lib/utils';

/** Les motifs proposés ; l'API garde un texte libre (≤ 500), composé du motif et de la précision. */
export const MOTIFS_D_ARCHIVAGE = ['sold_elsewhere', 'agency_request', 'abandoned', 'other'] as const;
type MotifDArchivage = (typeof MOTIFS_D_ARCHIVAGE)[number];

export interface BienAArchiver {
  readonly id: number;
  readonly title: string;
  readonly agence: string | null;
}

interface ArchivageDialogProps {
  readonly ouvert: boolean;
  readonly surChangementOuvert: (ouvert: boolean) => void;
  readonly biens: readonly BienAArchiver[];
  readonly finalFocus?: ComponentProps<typeof DialogContent>['finalFocus'];
  /** Le résultat par bien, à dire sous la table : un refus n'annule pas les autres. */
  readonly surTermine: (resultats: readonly ResultatDArchivage[]) => void;
}

/**
 * TCK-3053 (AC7) — « Archiver N biens ? » : un motif exigé, gardé au journal de chaque bien, et le rappel
 * qu'archiver n'est pas retirer (sans verrou, l'agence peut rouvrir). Un appel pour le lot, un résultat par bien.
 */
export function ArchivageDialog({ ouvert, surChangementOuvert, biens, finalFocus, surTermine }: ArchivageDialogProps) {
  const t = useTranslations('superAdmin.biens.archivage');
  const messageErreur = useMessageErreurApi();
  const queryClient = useQueryClient();
  const peut = usePeutAgir(GESTE_SUPER_ADMIN);
  const id = useId();
  const [motif, setMotif] = useState<MotifDArchivage | ''>('');
  const [precision, setPrecision] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  const precisionExigee = motif === 'other';
  const pret = peut && biens.length > 0 && motif !== '' && (!precisionExigee || precision.trim() !== '');
  const raison = motif === '' ? '' : [t(`motifs.${motif}`), precision.trim()].filter(Boolean).join(' — ').slice(0, 500);

  const archivage = useMutation({
    mutationFn: () => archiverDesBiens(biens.map((b) => b.id), raison),
    onSuccess: ({ data }) => {
      const archives = new Set(data.filter((r) => r.ok).map((r) => r.id));
      retirerDuCache(queryClient, { cle: LISTES_DU_CATALOGUE, estElle: (b: BienDuCatalogue) => archives.has(b.id) });
      void queryClient.invalidateQueries({ queryKey: CLE_DU_CATALOGUE });
      surChangementOuvert(false);
      surTermine(data);
    },
    onError: (e: ApiError) => setErreur(messageErreur(e)),
  });

  return (
    <Dialog open={ouvert} onOpenChange={(o) => !archivage.isPending && surChangementOuvert(o)}>
      <DialogContent finalFocus={finalFocus} className="gap-0 p-0 sm:max-w-[32.5rem]" data-testid="archivage">
        <DialogHeader className="border-b border-border px-5 py-3.5 pr-12">
          <DialogTitle className="text-base">{t('titre', { count: biens.length })}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 px-5 py-4">
          <ul className="max-h-32 space-y-1 overflow-y-auto text-[0.8125rem]">
            {biens.map((b) => (
              <li key={b.id} className="truncate">
                {b.title}
                {b.agence ? <span className="text-muted-foreground"> · {b.agence}</span> : null}
              </li>
            ))}
          </ul>
          <fieldset>
            <legend className="mb-1.5 text-[0.8125rem] font-medium">{t('motif')}</legend>
            <div className="overflow-hidden rounded-lg border border-border">
              {MOTIFS_D_ARCHIVAGE.map((m) => (
                <label
                  key={m}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-2.5 border-b border-border px-3 text-[0.8125rem] last:border-b-0 md:min-h-[2.125rem]',
                    motif === m && 'bg-primary/[0.06] font-medium',
                  )}
                >
                  <input type="radio" name={`${id}-motif`} value={m} checked={motif === m} onChange={() => setMotif(m)} className="accent-primary" />
                  {t(`motifs.${m}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor={`${id}-precision`} className="mb-1.5 block text-[0.8125rem] font-medium">
              {precisionExigee ? t('precisionExigee') : t('precision')}
            </label>
            <Textarea
              profil="texte-long"
              id={`${id}-precision`}
              value={precision}
              onChange={(e) => setPrecision(e.target.value)}
              placeholder={t('precisionAide')}
              maxLength={400}
              rows={2}
            />
          </div>
          <p className="text-detail leading-snug text-muted-foreground">{t('sansVerrou')}</p>
          {erreur ? (
            <p role="alert" className="text-[0.8125rem] text-foreground">
              {erreur}
            </p>
          ) : null}
        </div>
        <DialogFooter className="mx-0 mb-0 flex-row justify-end gap-2 rounded-b-xl border-t border-border px-5 py-3">
          <Button variant="ghost" onClick={() => surChangementOuvert(false)} disabled={archivage.isPending}>
            {t('annuler')}
          </Button>
          <Button
            disabled={!pret || archivage.isPending}
            onClick={() => {
              setErreur(null);
              archivage.mutate();
            }}
          >
            {t('confirmer', { count: biens.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
