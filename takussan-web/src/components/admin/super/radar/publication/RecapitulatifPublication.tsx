'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { ErrorState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { nomAffichable } from '@/lib/identite';
import { fetchRadarPublishedMessage, radarKeys } from '@/lib/queries/radar';
import {
  RADAR_MESSAGE_LOCALES,
  type RadarMessageLocale,
  type RadarPublication,
  type RadarPublicationListing,
  type RadarPublishedMessageResponse,
  type RadarPublishedProperty,
} from '@/types/radar';
import type { ApiError } from '@/lib/api';
import { useMessageEchecAnnonceur } from '../annonceur/useMessageEchecAnnonceur';

interface LiensPublicsProps {
  readonly biens: readonly Pick<RadarPublishedProperty, 'id' | 'title' | 'public_url'>[];
}

/** Les adresses publiques des biens publiés : chacune s'ouvre à part, et s'écrit en clair pour qui veut la recopier. */
export function LiensPublics({ biens }: LiensPublicsProps) {
  const t = useTranslations('superAdmin.pages.radar.publication.recap');

  return (
    <ul className="space-y-1.5" aria-label={t('links')}>
      {biens.map((bien) => (
        <li key={bien.id} className="flex flex-wrap items-center gap-2 text-sm">
          <a
            href={bien.public_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ExternalLink className="size-3.5" aria-hidden="true" />
            {bien.title || t('untitled', { id: bien.id })}
          </a>
          <span className="break-all text-detail text-muted-foreground">{bien.public_url}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Le second message, « vos annonces sont en ligne » : le texte fixe versionné que l'API compose pour TOUS les biens que le
 * Radar a publiés pour l'annonceur, son lien WhatsApp et la copie. Il ne dépend pas de la réponse d'un `publish` : le
 * récapitulatif et la section « déjà en ligne » le lisent de la même façon. Le français par défaut ; la langue se change.
 */
export function SecondMessage({ advertiserId, sousMandat = false }: { readonly advertiserId: number; readonly sousMandat?: boolean }) {
  const t = useTranslations('superAdmin.pages.radar.publication.recap');
  const messageEchec = useMessageEchecAnnonceur();
  const [locale, setLocale] = useState<RadarMessageLocale>('fr');
  const [copie, setCopie] = useState<'idle' | 'ok' | 'ko'>('idle');

  const message = useQuery<RadarPublishedMessageResponse, ApiError>({
    queryKey: [...radarKeys.publication(advertiserId), 'message', locale],
    queryFn: () => fetchRadarPublishedMessage(advertiserId, locale),
    staleTime: Infinity,
  });
  const texte = message.data?.data;

  const copier = async () => {
    if (!texte) return;
    try {
      await navigator.clipboard.writeText(texte.text);
      setCopie('ok');
    } catch {
      setCopie('ko');
    }
  };

  return (
    <section id="radar-publication-message" aria-label={t('message.heading')} className="scroll-mt-20 space-y-3 rounded-xl border bg-card p-4" data-testid="radar-publication-message">
      <h2 className="font-display text-base font-semibold text-foreground">{t('message.heading')}</h2>
      {/* TCK-2421 — `mandat.v2` porte le lien de la reprise ; `mandat.v1`, composé quand ce lien ne s'ouvrirait pas, n'en porte aucun. */}
      <p className="text-detail text-muted-foreground">
        {!sousMandat ? t('message.hint') : texte?.version === 'mandat.v2' ? t('message.hintMandateTakeBack') : t('message.hintMandate')}
      </p>

      <fieldset className="flex flex-wrap items-center gap-3">
        <legend className="sr-only">{t('message.locale')}</legend>
        {RADAR_MESSAGE_LOCALES.map((code) => (
          <label key={code} className="inline-flex items-center gap-1.5 text-sm text-foreground">
            <input
              type="radio"
              name="radar-publication-locale"
              className="size-4 accent-primary"
              checked={locale === code}
              onChange={() => { setLocale(code); setCopie('idle'); }}
            />
            {t(`message.locales.${code}`)}
          </label>
        ))}
      </fieldset>

      {message.isError ? (
        <ErrorState message={`${t('message.loadError')} ${messageEchec(message.error)}`} onRetry={() => void message.refetch()} retryLabel={t('message.retry')} />
      ) : texte ? (
        <>
          <pre
            className="max-h-80 overflow-auto rounded-md bg-muted px-3 py-2 font-sans text-sm break-words whitespace-pre-wrap [overflow-wrap:anywhere] text-foreground"
            data-testid="radar-publication-message-texte"
          >
            {texte.text}
          </pre>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={texte.wa_me}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              {t('message.whatsapp')}
            </a>
            <Button type="button" size="sm" variant="outline" onClick={() => void copier()}>
              {copie === 'ok' ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
              {t('message.copy')}
            </Button>
            {copie === 'ok' ? <p role="status" className="text-detail text-muted-foreground">{t('message.copied')}</p> : null}
            {copie === 'ko' ? <p role="alert" className="text-detail text-destructive">{t('message.copyFailed')}</p> : null}
          </div>
        </>
      ) : (
        <Skeleton className="h-32 w-full" aria-busy="true" />
      )}
    </section>
  );
}

interface RecapitulatifPublicationProps {
  readonly advertiserId: number;
  readonly publication: RadarPublication;
  /** TCK-3068 — les annonces couvertes que cette publication n'a pas mises en ligne : « Reste à faire ». */
  readonly reste?: readonly RadarPublicationListing[];
}

const LIEN = 'rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

/**
 * TCK-2389 — après la publication : ce qui existe désormais (le compte, l'espace, chaque bien avec son lien public) et
 * le second message.
 */
export function RecapitulatifPublication({ advertiserId, publication, reste = [] }: RecapitulatifPublicationProps) {
  const t = useTranslations('superAdmin.pages.radar.publication.recap');
  // TCK-2394 — sous mandat, aucun compte : la phrase nomme l'espace des mandats.
  const nom = publication.user ? nomAffichable(publication.user) : '';
  const phrase = publication.mandate === true || publication.user === null
    ? t('mandatePublished', { space: publication.agency.name })
    : publication.created_account
      ? t('accountCreated', { name: nom, space: publication.agency.name })
      : t('accountExisting', { name: nom, space: publication.agency.name });

  const moderee = publication.agency.moderated === true;

  return (
    <div className="space-y-6" data-testid="radar-publication-recap">
      <section aria-label={t('created')} className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="font-display text-base font-semibold text-foreground">{t('created')}</h2>
        <p role="status" className="text-sm text-foreground" data-testid="radar-publication-recap-compte">
          {phrase}
          {/* TCK-3068 — le compte créé ou repris se voit d'un clic (la page est au `super_admin`, qui ouvre les comptes). */}
          {publication.user ? (
            <>
              {' '}
              <Link href={`/super-admin/users/${publication.user.id}`} className={LIEN} data-testid="radar-publication-recap-voir-compte">
                {t('seeAccount')}
              </Link>
            </>
          ) : null}
        </p>
        {/* TCK-3195 — l'espace modère ses biens : ils ne sont pas en ligne, leurs liens publics ne s'ouvriraient pas. */}
        {moderee ? (
          <>
            <p className="text-sm text-foreground" data-testid="radar-publication-recap-moderation">{t('moderated')}</p>
            <ul className="space-y-1.5 text-sm text-foreground" aria-label={t('moderatedList')}>
              {publication.properties.map((bien) => <li key={bien.id}>{bien.title || t('untitled', { id: bien.id })}</li>)}
            </ul>
          </>
        ) : (
          <LiensPublics biens={publication.properties} />
        )}
      </section>

      {/* TCK-3068 (maquette « Récapitulatif ») — ce qui reste : les annonces non publiées, puis prévenir l'annonceur. */}
      {moderee && reste.length === 0 ? null : (
        <section aria-labelledby="radar-publication-reste" className="space-y-2 rounded-xl border bg-card p-4" data-testid="radar-publication-reste">
          <h2 id="radar-publication-reste" className="font-display text-base font-semibold text-foreground">{t('remaining.heading')}</h2>
          <ul className="space-y-2 text-sm">
            {reste.map((annonce) => (
              <li key={annonce.id} className="flex flex-wrap items-center gap-3">
                <span className="size-2 flex-none rounded-full bg-warning" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-foreground">
                  {t('remaining.listing', { title: annonce.title || t('untitled', { id: annonce.id }), id: annonce.id })}
                </span>
                <Link href={`/super-admin/radar/${annonce.id}`} aria-label={t('remaining.completeAria', { id: annonce.id })} className={LIEN}>
                  {t('remaining.complete')}
                </Link>
              </li>
            ))}
            {moderee ? null : (
              <li className="flex flex-wrap items-center gap-3">
                <span className="size-2 flex-none rounded-full bg-accent" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-foreground">{t('remaining.notify')}</span>
                <a href="#radar-publication-message" className={LIEN}>{t('remaining.prepare')}</a>
              </li>
            )}
          </ul>
        </section>
      )}

      {/* Le second message dit « vos annonces sont en ligne » : rien à envoyer tant que l'agence n'a pas validé. */}
      {moderee ? null : <SecondMessage advertiserId={advertiserId} sousMandat={publication.mandate === true} />}
    </div>
  );
}
