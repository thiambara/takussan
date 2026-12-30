'use client';

import { useState } from 'react';
import { useLocale } from 'next-intl';

import { RefusDansLaSurface } from '@/components/feedback/RefusDansLaSurface';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatCurrency } from '@/lib/format';
import type { Locale } from '@/i18n/config';
import type { CheckoutEnCours } from '@/components/payments/checkout-en-cours';

/**
 * TCK-593 (passe 2, M5) — un checkout en ligne vit sur l'échéance (l'API a rendu 409
 * `payment.checkout_in_progress`), et le gestionnaire a pourtant reçu le règlement au guichet.
 * Il peut passer outre, en le confirmant et en donnant un motif : le paiement en ligne en cours, s'il
 * aboutit quand même, sera signalé comme double encaissement.
 */
export interface TextesDuPassageOutre {
  readonly titre: string;
  readonly description: (montant: string) => string;
  readonly confirmer: string;
  readonly motif: string;
  readonly motifExemple: string;
  readonly enregistrer: string;
  readonly annuler: string;
}

export function PasserOutreDialog({
  textes,
  checkout,
  occupe,
  refus,
  onAnnuler,
  onConfirmer,
}: {
  /** Ce que l'écran encaisse : une pénalité, un paiement de réservation. */
  readonly textes: TextesDuPassageOutre;
  readonly checkout: CheckoutEnCours | null;
  readonly occupe: boolean;
  /** P287.03 — la raison du refus, dite au-dessus des boutons. */
  readonly refus: string | null;
  readonly onAnnuler: () => void;
  readonly onConfirmer: (motif: string) => void;
}) {
  const locale = useLocale() as Locale;
  const [confirme, setConfirme] = useState(false);
  const [motif, setMotif] = useState('');

  const fermer = () => {
    // Fermé pendant l'envoi, le dialogue emporterait le refus : « Annuler » y est déjà inerte.
    if (occupe) return;
    setConfirme(false);
    setMotif('');
    onAnnuler();
  };

  return (
    <Dialog
      open={checkout !== null}
      onOpenChange={(ouvert) => !ouvert && fermer()}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{textes.titre}</DialogTitle>
          {checkout && (
            <DialogDescription>
              {textes.description(formatCurrency(checkout.montant, locale, { currency: checkout.devise }))}
            </DialogDescription>
          )}
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <input
              id="passer-outre-confirme"
              type="checkbox"
              checked={confirme}
              onChange={(e) => setConfirme(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 cursor-pointer rounded border-input accent-primary"
            />
            <label
              htmlFor="passer-outre-confirme"
              className="cursor-pointer text-sm text-foreground"
            >
              {textes.confirmer}
            </label>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="passer-outre-motif">{textes.motif}</Label>
            <Textarea
              profil="texte-long"
              id="passer-outre-motif"
              value={motif}
              maxLength={500}
              placeholder={textes.motifExemple}
              onChange={(e) => setMotif(e.target.value)}
            />
          </div>
        </div>

        <RefusDansLaSurface raisons={refus === null ? [] : [refus]} />

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={fermer}
            disabled={occupe}
          >
            {textes.annuler}
          </Button>
          <Button
            type="button"
            onClick={() => onConfirmer(motif.trim())}
            disabled={occupe || !confirme || motif.trim() === ''}
          >
            {textes.enregistrer}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
