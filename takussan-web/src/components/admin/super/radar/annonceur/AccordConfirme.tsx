'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Link2, Quote } from 'lucide-react';

import { Geste, useAutorisation } from '@/components/admin/super/briques/Geste';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { fetchRadarClaimReminder, radarKeys } from '@/lib/queries/radar';
import type { RadarAdvertiserDetail, RadarConsent } from '@/types/radar';
import { PhraseDesRelances, RelanceReclamation } from './RelanceReclamation';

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
 * TCK-3063 (ADR-0143) — « Relancer la réclamation » : au `super_admin`, le bouton est ici (son prochain geste est
 * « Publier pour lui ») ; au `support`, il est le prochain geste de la tête, et ce bloc dit ce qu'il fait. Sous la
 * phrase, où en sont les relances de l'accord (lues à l'API, jamais recomptées ici).
 */
export function AccordConfirme({ annonceur, mienne = false, desactive = false }: { readonly annonceur: RadarAdvertiserDetail; readonly mienne?: boolean; readonly desactive?: boolean }) {
  const t = useTranslations(T);
  const tRelance = useTranslations('superAdmin.pages.radar.advertiser.claimReminder');
  const peut = useAutorisation();
  const publie = peut('platform.radar.publish');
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
          <p className="mt-1 text-[0.75rem] text-muted-foreground sm:pl-6">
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
      <p className="text-sm text-encre-douce" data-testid="radar-annonceur-accord-support">{t('support')}</p>
      {/* TCK-3063 — les relances de l'accord : la phrase, lue à l'API (`platform.radar.operate`). */}
      <Geste geste="platform.radar.operate">
        <SuiviDesRelances advertiserId={annonceur.id} />
      </Geste>
      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        {publie ? (
          <RelanceReclamation advertiserId={annonceur.id} nom={annonceur.display_name} depuis="fiche" mienne={mienne} desactive={desactive} variant="outline" />
        ) : (
          <Geste geste="platform.radar.operate">
            <p className="text-[0.75rem] text-muted-foreground" data-testid="radar-annonceur-relance-explication">{tRelance('hint')}</p>
          </Geste>
        )}
        {preparation.total > 0 ? (
          <p className="text-[0.75rem] text-muted-foreground sm:ml-auto" data-testid="radar-annonceur-preparation">
            {[
              t('ready', { ready: preparation.ready, total: preparation.total }),
              ...enAttente.map((a) => t('waiting', { id: a.id, missing: a.missing.map((m) => t(`missing.${m}`)).join(', ') })),
            ].join(' · ')}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** TCK-3063 — « Réclamation relancée le … · prochaine possible le … », ou « épuisées » : l'aperçu de l'API, la même clé que le dialogue. */
function SuiviDesRelances({ advertiserId }: { readonly advertiserId: number }) {
  const apercu = useQuery({ queryKey: radarKeys.claimReminder(advertiserId), queryFn: () => fetchRadarClaimReminder(advertiserId) });
  return <PhraseDesRelances resume={apercu.data?.data.reminders} className="text-sm" />;
}
