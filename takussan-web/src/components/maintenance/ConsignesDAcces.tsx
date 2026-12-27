'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useUpdateMaintenanceRequest } from '@/lib/queries/maintenance';
import type { MaintenanceRequest } from '@/types/maintenance';

/** La borne d'`UpdateMaintenanceRequestRequest`. */
const LONGUEUR_MAX = 2000;

/**
 * TCK-4071 (P371.01) — les consignes d'accès (code, clés, gardien) que le prestataire lit dans son kit de
 * terrain. Le donneur d'ordre les écrit ici tant que la demande est ouverte (`can_assign`) ; l'API ne les
 * rend qu'à lui et, après acceptation, au prestataire.
 */
export function ConsignesDAcces({ request }: { readonly request: MaintenanceRequest }) {
  const t = useTranslations('maintenance.consignes');
  const messageErreur = useMessageErreurApi();
  const modifier = useUpdateMaintenanceRequest(request.id);
  const id = useId();
  const [saisie, setSaisie] = useState<string | null>(null);
  const consignes = request.access_instructions ?? '';

  if (request.abilities?.can_assign !== true) return null;

  const enregistrer = () => {
    const texte = (saisie ?? '').trim();
    modifier.mutate({ access_instructions: texte === '' ? null : texte }, { onSuccess: () => setSaisie(null) });
  };

  return (
    <section data-slot="consignes-d-acces" className="rounded-xl border border-border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold">{t('titre')}</h2>
        {saisie === null ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setSaisie(consignes)}>
            {consignes ? t('modifier') : t('ajouter')}
          </Button>
        ) : null}
      </div>
      {saisie === null ? (
        <p className={consignes ? 'mt-2 max-w-prose text-sm whitespace-pre-wrap' : 'mt-1 text-sm text-muted-foreground'}>
          {consignes || t('vide')}
        </p>
      ) : (
        <form
          className="mt-2 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            enregistrer();
          }}
        >
          <label htmlFor={id} className="block text-sm text-muted-foreground">
            {t('aide')}
          </label>
          <Textarea id={id} profil="texte-long" placeholder={t('exemple')} value={saisie} maxLength={LONGUEUR_MAX} onChange={(e) => setSaisie(e.target.value)} />
          {modifier.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {messageErreur(modifier.error)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={modifier.isPending}>
              {modifier.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              {t('enregistrer')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={modifier.isPending}
              onClick={() => {
                modifier.reset();
                setSaisie(null);
              }}
            >
              {t('annuler')}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
