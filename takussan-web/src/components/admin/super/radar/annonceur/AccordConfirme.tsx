'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link2, Quote } from 'lucide-react';

import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { RadarAdvertiserDetail, RadarConsent } from '@/types/radar';

const T = 'superAdmin.pages.radar.advertiser.fiche.accord';
const JOUR_MS = 86_400_000;

/** L'accord confirmé le plus récent, non révoqué, de tous les messages de l'annonceur. */
function accordConfirme(annonceur: RadarAdvertiserDetail): RadarConsent | null {
  const accords = annonceur.outreaches.flatMap((m) => m.consents).filter((c) => c.confirmed_at !== null && c.revoked_at === null);
  return accords.reduce<RadarConsent | null>((dernier, c) => (dernier === null || c.confirmed_at! > dernier.confirmed_at! ? c : dernier), null);
}

/**
 * TCK-3062 (décision 3a) — « À faire » d'un accord reçu : l'accord tel qu'il a été confirmé, l'échéance du lien de
 * réclamation (`state.claim_expires_at`, calculée par l'API — `ClaimLinks::expiresAt()` —, jamais un délai écrit ici)
 * et la préparation résumée de la publication (`publication_readiness`, aux deux niveaux, sans rien du compte à créer).
 *
 * « Relancer la réclamation » (TCK-3063, ADR-0143) viendra ici, sous la phrase du `support` : la place est gardée, le
 * geste n'existe pas encore dans l'API.
 */
export function AccordConfirme({ annonceur }: { readonly annonceur: RadarAdvertiserDetail }) {
  const t = useTranslations(T);
  const fmt = useFormatteurs();
  // Lu une fois à l'affichage : « N jours » ne dépend pas de la seconde.
  const [maintenant] = useState(() => Date.now());
  const accord = accordConfirme(annonceur);
  const echeance = annonceur.state.claim_expires_at ?? null;
  const jours = echeance === null ? null : Math.ceil((new Date(echeance).getTime() - maintenant) / JOUR_MS);
  const preparation = annonceur.publication_readiness;
  const enAttente = preparation.listings.filter((a) => !a.ready && a.missing.length > 0);
  const texte = accord?.verdict?.reply_text ?? null;

  return (
    <div className="space-y-3" data-testid="radar-annonceur-accord">
      {accord ? (
        <div className="rounded-lg border border-success/25 bg-success/[0.06] p-3 text-sm">
          {texte ? (
            <p className="flex gap-2">
              <Quote className="mt-0.5 size-4 flex-none text-muted-foreground" aria-hidden="true" />
              <span>« {texte} »</span>
            </p>
          ) : null}
          <p className="mt-1 text-xs text-muted-foreground sm:pl-6">
            {accord.confirmed_by
              ? t('confirmedBy', { date: fmt.date(accord.confirmed_at), name: accord.confirmed_by.name })
              : t('confirmed', { date: fmt.date(accord.confirmed_at) })}
          </p>
        </div>
      ) : null}
      <div className="flex items-start gap-3 rounded-lg bg-muted/50 p-3 text-sm">
        <Link2 className="mt-0.5 size-4 flex-none text-muted-foreground" aria-hidden="true" />
        <p className="font-medium" data-testid="radar-annonceur-lien-reclamation">
          {echeance === null
            ? t('noLink')
            : jours !== null && jours < 0
              ? t('linkExpired', { date: fmt.date(echeance) })
              : t('link', { date: fmt.date(echeance), days: jours ?? 0 })}
        </p>
      </div>
      <p className="text-sm text-foreground/80" data-testid="radar-annonceur-accord-support">{t('support')}</p>
      {/* TCK-3063 — « Relancer la réclamation » se posera ici. */}
      {preparation.total > 0 ? (
        <p className="border-t pt-3 text-xs text-muted-foreground" data-testid="radar-annonceur-preparation">
          {[
            t('ready', { ready: preparation.ready, total: preparation.total }),
            ...enAttente.map((a) => t('waiting', { id: a.id, missing: a.missing.map((m) => t(`missing.${m}`)).join(', ') })),
          ].join(' · ')}
        </p>
      ) : null}
    </div>
  );
}
