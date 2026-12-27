'use client';

import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { usePerimer } from '@/hooks/useEcriture';
import { ApiError, messageErreurApi } from '@/lib/api';
import {
  PROPERTY_COLLABORATORS_QUERY_KEY,
  collaboratorName,
  updateCollaboratorShare,
  type PropertyCollaboratorRow,
} from '@/lib/queries/property-collaborators';

/** « 12,5 » ou « 12.5 » → 12.5 ; vide → `null` (aucune part) ; hors de 0 à 100 → `undefined`. */
function lirePart(saisie: string): number | null | undefined {
  const texte = saisie.trim().replace(',', '.');
  if (texte === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(texte)) return undefined;
  const part = Number(texte);
  return part <= 100 ? part : undefined;
}

/**
 * TCK-4071 (P371.02) — la part de commission d'un agent du bien : le grand livre la lit, rien ne l'écrivait.
 * Montée seulement quand l'API sert la clé `commission_share`, donc à qui a le droit de la fixer.
 */
export function PartDeCommission({ propertyId, row }: { readonly propertyId: number; readonly row: PropertyCollaboratorRow }) {
  const t = useTranslations('propertyDashboard.collaborators.part');
  const tRacine = useTranslations();
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const perimer = usePerimer();
  const id = useId();
  const actuelle = row.commission_share ? Number(row.commission_share) : null;
  const [saisie, setSaisie] = useState(actuelle === null ? '' : String(actuelle));
  const part = lirePart(saisie);

  const ecriture = useMutation<unknown, unknown, number | null>({
    mutationFn: (valeur) => updateCollaboratorShare(token ?? '', propertyId, row.id, valeur),
    onSuccess: () => {
      void perimer('bien', [propertyId]);
      return queryClient.invalidateQueries({ queryKey: PROPERTY_COLLABORATORS_QUERY_KEY.list(propertyId) });
    },
  });
  const refus = ecriture.error instanceof ApiError ? ecriture.error.validationErrors?.commission_share?.[0] : undefined;
  const erreur = part === undefined ? t('invalide') : ecriture.isError ? (refus ?? messageErreurApi(ecriture.error, tRacine, t('erreur'))) : null;

  return (
    <form
      className="basis-full"
      onSubmit={(e) => {
        e.preventDefault();
        if (part !== undefined) ecriture.mutate(part);
      }}
    >
      <label htmlFor={id} className="block text-xs text-muted-foreground">
        {t('libelle')}
      </label>
      <div className="mt-1 flex items-center gap-2">
        <Input
          id={id}
          profil="decimal"
          placeholder={t('exemple')}
          className="w-24"
          value={saisie}
          aria-label={t('libellePour', { name: collaboratorName(row) })}
          aria-invalid={erreur !== null}
          aria-describedby={erreur ? `${id}-erreur` : undefined}
          onChange={(e) => {
            setSaisie(e.target.value);
            ecriture.reset();
          }}
        />
        {part !== actuelle ? (
          <Button type="submit" variant="outline" size="sm" disabled={part === undefined || ecriture.isPending}>
            {ecriture.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {t('enregistrer')}
          </Button>
        ) : null}
      </div>
      {erreur ? (
        <p id={`${id}-erreur`} role="alert" className="mt-1 text-sm text-destructive">
          {erreur}
        </p>
      ) : null}
    </form>
  );
}
