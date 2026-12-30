'use client';

import { useId, useState, type ComponentProps } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';

import { usePeutAgir } from '@/components/admin/super/briques';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { ApiError } from '@/lib/api';
import { MODERATION_REASON_CODES, reasonTextRequired, type ModerationReasonCode } from '@/lib/moderation-reasons';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { CLE_ACCUEIL_CONSOLE } from '@/lib/queries/accueil-console-cles';
import { CLE_DU_CATALOGUE, LISTES_DU_CATALOGUE, retirerDuSite, type BienDuCatalogue, type RetraitDuSite } from '@/lib/queries/catalogue-des-biens';
import { retirerDuCache } from '@/lib/retirer-du-cache';
import { cn } from '@/lib/utils';

interface RetraitDuSiteDialogProps {
  readonly ouvert: boolean;
  readonly surChangementOuvert: (ouvert: boolean) => void;
  readonly bien: { readonly id: number; readonly title: string; readonly agence: string | null };
  readonly finalFocus?: ComponentProps<typeof DialogContent>['finalFocus'];
  /** Après le retrait : la décision prise (`remove` ferme la fiche, le bien n'existe plus). */
  readonly surRetire: (decision: RetraitDuSite['decision']) => void;
}

/**
 * TCK-3053 (décision 3a) — **« Retirer du site… »**, l'unique geste de retrait de la console, le même que la
 * modération : une issue (Masquer l'annonce — le défaut — ou Supprimer l'annonce), un motif CODÉ (`lib/moderation-reasons`),
 * une précision facultative (exigée pour « Autre motif »), le rappel du verrou et de l'agence prévenue. L'API pose le
 * verrou plateforme, ferme les signalements et soupçons ouverts et prévient l'agence ; un bien déjà verrouillé rend
 * 409, dit ici.
 */
export function RetraitDuSiteDialog({ ouvert, surChangementOuvert, bien, finalFocus, surRetire }: RetraitDuSiteDialogProps) {
  const t = useTranslations('superAdmin.biens.retrait');
  const tMotifs = useTranslations('common.moderationReasons');
  const messageErreur = useMessageErreurApi();
  const queryClient = useQueryClient();
  const peut = usePeutAgir(GESTE_SUPER_ADMIN);
  const id = useId();
  const [decision, setDecision] = useState<RetraitDuSite['decision']>('hide');
  const [code, setCode] = useState<ModerationReasonCode | ''>('');
  const [precision, setPrecision] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  const precisionExigee = reasonTextRequired(code);
  const pret = peut && code !== '' && (!precisionExigee || precision.trim() !== '');

  const retrait = useMutation({
    mutationFn: () =>
      retirerDuSite(bien.id, {
        decision,
        reason_code: code as ModerationReasonCode,
        ...(precision.trim() !== '' ? { reason: precision.trim() } : {}),
      }),
    onSuccess: () => {
      retirerDuCache(queryClient, { cle: LISTES_DU_CATALOGUE, estElle: (b: BienDuCatalogue) => b.id === bien.id });
      void queryClient.invalidateQueries({ queryKey: CLE_DU_CATALOGUE });
      void queryClient.invalidateQueries({ queryKey: CLE_ACCUEIL_CONSOLE });
      surChangementOuvert(false);
      surRetire(decision);
    },
    onError: (e: ApiError) => setErreur(messageErreur(e)),
  });

  return (
    <Dialog open={ouvert} onOpenChange={(o) => !retrait.isPending && surChangementOuvert(o)}>
      <DialogContent finalFocus={finalFocus} className="gap-0 p-0 sm:max-w-[32.5rem]" data-testid="retrait-du-site">
        <DialogHeader className="border-b border-border px-5 py-3.5 pr-12">
          <DialogTitle className="truncate text-base">{t('titre', { titre: bien.title })}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 px-5 py-4">
          <fieldset>
            <legend className="mb-1.5 text-[0.8125rem] font-medium">{t('issue')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {(['hide', 'remove'] as const).map((d) => (
                <label
                  key={d}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[0.8125rem] md:min-h-9',
                    decision === d ? 'border-primary bg-primary/[0.06] font-medium' : 'border-border',
                  )}
                >
                  <input type="radio" name={`${id}-issue`} value={d} checked={decision === d} onChange={() => setDecision(d)} className="accent-primary" />
                  {t(`issues.${d}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-1.5 text-[0.8125rem] font-medium">{t('motif')}</legend>
            <div className="max-h-64 overflow-y-auto rounded-lg border border-border">
              {MODERATION_REASON_CODES.map((m) => (
                <label
                  key={m}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-2.5 border-b border-border px-3 text-[0.8125rem] last:border-b-0 md:min-h-[2.125rem]',
                    code === m && 'bg-primary/[0.06] font-medium',
                  )}
                >
                  <input type="radio" name={`${id}-motif`} value={m} checked={code === m} onChange={() => setCode(m)} className="accent-primary" />
                  {tMotifs(m)}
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
              maxLength={1000}
              rows={2}
              placeholder={t('precisionAide')}
            />
            <p className="mt-1 text-detail text-muted-foreground">{t('precisionJournal')}</p>
          </div>
          <p className="flex gap-2.5 rounded-lg bg-muted/60 p-3 text-[0.8125rem] leading-snug">
            <Lock className="mt-0.5 size-4 flex-none text-encre-douce" strokeWidth={1.75} aria-hidden="true" />
            <span>
              {t.rich('verrou', { strong: (c) => <strong className="font-semibold">{c}</strong> })}{' '}
              {bien.agence ? t('agencePrevenue', { agence: bien.agence }) : t('agencePrevenueSansNom')}{' '}
              {t('file')}
            </span>
          </p>
          {erreur ? (
            <p role="alert" className="text-[0.8125rem] text-foreground" data-testid="retrait-erreur">
              {erreur}
            </p>
          ) : null}
        </div>
        <DialogFooter className="mx-0 mb-0 flex-row justify-end gap-2 rounded-b-xl border-t border-border px-5 py-3">
          <Button variant="ghost" onClick={() => surChangementOuvert(false)} disabled={retrait.isPending}>
            {t('annuler')}
          </Button>
          <Button
            variant="destructive"
            disabled={!pret || retrait.isPending}
            onClick={() => {
              setErreur(null);
              retrait.mutate();
            }}
          >
            {decision === 'hide' ? t('confirmerMasquer') : t('confirmerSupprimer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
