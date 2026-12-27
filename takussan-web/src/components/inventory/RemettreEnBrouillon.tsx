'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useReturnInventoryToDraft } from '@/lib/queries/inventory';
import type { Inventory } from '@/types/inventory';

/**
 * TCK-3553 (P289.02, ADR-0098) — remettre en brouillon un état des lieux que les deux parties n'ont pas signé : la
 * seule issue quand une photo est perdue. Offert par `abilities.return_to_draft` (le personnel de l'agence). Le geste
 * efface une signature : il se confirme, et la confirmation dit ce qu'elle emporte. Un refus se dit dans le dialogue.
 */
export function RemettreEnBrouillon({ inventory }: { readonly inventory: Pick<Inventory, 'id' | 'tenant_signed' | 'owner_signed'> }) {
  const t = useTranslations('inventory.detail');
  const messageErreur = useMessageErreurApi();
  const remettre = useReturnInventoryToDraft(inventory.id);
  const [ouvert, setOuvert] = useState(false);
  const signe = inventory.tenant_signed || inventory.owner_signed;

  const basculer = (ouvrir: boolean) => {
    if (remettre.isPending) return;
    remettre.reset();
    setOuvert(ouvrir);
  };

  return (
    <>
      <Button type="button" variant="outline" onClick={() => basculer(true)}>
        {t('remettreEnBrouillon')}
      </Button>
      <Dialog open={ouvert} onOpenChange={basculer}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('remettreTitre')}</DialogTitle>
            <DialogDescription>{t(signe ? 'remettreAvecSignature' : 'remettreSansSignature')}</DialogDescription>
          </DialogHeader>
          {remettre.isError ? (
            <p role="alert" className="text-xs text-destructive">
              {messageErreur(remettre.error)}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={remettre.isPending} onClick={() => basculer(false)}>
              {t('remettreAnnuler')}
            </Button>
            <Button
              type="button"
              variant={signe ? 'destructive' : 'default'}
              disabled={remettre.isPending}
              onClick={() => remettre.mutate(undefined, { onSuccess: () => setOuvert(false) })}
            >
              {remettre.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              {t('remettreEnBrouillon')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
