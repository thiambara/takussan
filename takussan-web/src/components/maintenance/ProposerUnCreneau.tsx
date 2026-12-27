'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { ApiError } from '@/lib/api';
import type { useAcceptMaintenance } from '@/lib/queries/maintenance';
import { heureMuraleADakar, instantDeLaSaisie } from '@/lib/visites/heure-de-dakar';

/** Le refus d'un créneau (422) s'écrit sous le champ ; toute autre erreur reste à l'appelant. */
export const refusDuCreneau = (erreur: unknown): boolean => erreur instanceof ApiError && erreur.status === 422;

interface ProposerUnCreneauProps {
  /** L'acceptation de l'appelant : le créneau part avec elle, d'un seul geste (TCK-2680). */
  readonly acceptation: ReturnType<typeof useAcceptMaintenance>;
  /** Le passage que l'écran montre : l'API refuse l'accord s'il a changé entre-temps. */
  readonly passageLu: string | null;
  readonly onRetour: () => void;
}

/**
 * TCK-4052 (P354.06, ADR-0118) — « Proposer un créneau » : le prestataire accepte en donnant sa date, sur la carte
 * « À accepter » comme sur la fiche, avec le champ et les mots de l'assistant d'entrée (`InterventionDuPrestataire`).
 */
export function ProposerUnCreneau({ acceptation, passageLu, onRetour }: ProposerUnCreneauProps) {
  const t = useTranslations('maintenance.intervention.response');
  const messageErreur = useMessageErreurApi({ validation: true });
  const id = useId();
  const [creneau, setCreneau] = useState('');
  const [requis, setRequis] = useState(false);
  const erreur = requis ? t('slot.required') : refusDuCreneau(acceptation.error) ? messageErreur(acceptation.error, t('failed')) : null;

  return (
    <form
      noValidate
      data-slot="proposer-un-creneau"
      className="mt-3 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const instant = instantDeLaSaisie(creneau);
        setRequis(instant === null);
        if (instant !== null) acceptation.mutate({ scheduled_at: instant, expected_scheduled_at: passageLu });
      }}
    >
      <div>
        <Label htmlFor={`${id}-creneau`} className="mb-1.5">
          {t('slot.label')}
        </Label>
        <Input
          id={`${id}-creneau`}
          type="datetime-local"
          min={heureMuraleADakar()}
          value={creneau}
          onChange={(e) => {
            setRequis(false);
            if (acceptation.error) acceptation.reset();
            setCreneau(e.target.value);
          }}
          aria-describedby={`${id}-${erreur ? 'erreur' : 'aide'}`}
          aria-invalid={erreur ? true : undefined}
        />
        {erreur ? (
          <p id={`${id}-erreur`} role="alert" className="mt-1.5 text-xs text-destructive">
            {erreur}
          </p>
        ) : (
          <p id={`${id}-aide`} className="mt-1.5 text-xs text-muted-foreground">
            {t('slot.hint')}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-11 sm:h-9" disabled={acceptation.isPending}>
          {t('slot.send')}
        </Button>
        <Button type="button" variant="outline" className="h-11 sm:h-9" disabled={acceptation.isPending} onClick={onRetour}>
          {t('back')}
        </Button>
      </div>
    </form>
  );
}
