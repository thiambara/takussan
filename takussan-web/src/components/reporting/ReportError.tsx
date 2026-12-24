'use client';

import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { EtatDeLecture } from '@/components/admin/super/briques/PageDeConsole';
import { Button } from '@/components/ui/button';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { ApiError } from '@/lib/api';

/**
 * Le refus du serveur, RENDU — et c'est la moitié front de TCK-389.
 *
 * Le plafond de 60 buckets tronquait une plage trop large sans le dire ; il rend désormais 422. Mais
 * un 422 laissé à `query.error` se serait affiché comme `rows = []`, c'est-à-dire « Aucune donnée
 * sur cette période » : la troncature silencieuse aurait simplement changé de forme, en devenant un
 * état vide qui accuse les données au lieu de la demande.
 *
 * Le texte affiché est la prose DÉJÀ LOCALISÉE de Laravel quand il y en a une (`messageErreurApi`
 * la préfère au repli) : c'est elle qui nomme la contrainte — « dépasse le plafond de 60
 * intervalles » —, et l'appelant saurait sinon seulement que « ça n'a pas marché ».
 *
 * TCK-3047 — seul le 422 est un « calcul refusé » (gris, maquette `console-f10-rapports`, écran « Calcul refusé ») ;
 * avec `onReset`, « Revenir aux 12 derniers mois ». Toute autre erreur suit la console (`EtatDeLecture`) : un refus de
 * niveau rend « Réservé », une panne « momentanément indisponible » et « Réessayer ».
 */
export function ReportError({ erreur, onReset, onRetry }: { erreur: unknown; onReset?: () => void; onRetry?: () => void }) {
  const t = useTranslations('reporting');
  const messageErreur = useMessageErreurApi();

  if (!(erreur instanceof ApiError && erreur.status === 422)) {
    return (
      <EtatDeLecture chargement={false} erreur={erreur} donnee={null} onRetry={onRetry}>
        {null}
      </EtatDeLecture>
    );
  }

  return (
    <div
      role="alert"
      data-testid="report-error"
      className="flex flex-col items-center rounded-xl border border-border bg-muted/40 px-6 py-14 text-center"
    >
      <CircleAlert className="size-7 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
      <p className="mt-3 text-base font-semibold text-foreground">{t('error.title')}</p>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{messageErreur(erreur, t('error.fallback'))}</p>
      {onReset ? (
        <Button type="button" variant="outline" size="sm" className="mt-5" onClick={onReset}>
          {t('error.reset')}
        </Button>
      ) : null}
    </div>
  );
}
