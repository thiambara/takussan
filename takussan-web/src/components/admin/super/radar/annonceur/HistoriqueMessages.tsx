'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { StatusBadge } from '@/components/console';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { RadarClaimReminderSent, RadarOutreach } from '@/types/radar';
import { CanalMessage, EtatDeRemise } from './CanalMessage';
import { ReponseVerdict } from './ReponseVerdict';
import { reponsesRecentesDabord } from './reponses';

interface HistoriqueMessagesProps {
  /** Du plus récent au plus ancien, tels que l'API les rend. */
  readonly messages: readonly RadarOutreach[];
  /** TCK-3062 — replié sous « Historique (n) » dans la fiche : le titre est celui du repli. */
  readonly sansTitre?: boolean;
  /** TCK-3063 — les relances de réclamation envoyées : un type d'envoi distinct, rangé par date avec les messages. */
  readonly relances?: readonly RadarClaimReminderSent[];
}

/**
 * TCK-2388 — les messages déjà envoyés à l'annonceur : date, auteur, langue, canal (TCK-2426), version des clauses,
 * annonces couvertes, statut et issue ; le texte exact, enregistré à l'envoi, se replie. Un message encore préparé
 * n'est pas ici : il a son aperçu.
 */
export function HistoriqueMessages({ messages, sansTitre = false, relances = [] }: HistoriqueMessagesProps) {
  const t = useTranslations('superAdmin.pages.radar.advertiser.history');
  const fmt = useFormatteurs();
  // TCK-3063 — une relance s'insère à sa date, sans déranger l'ordre des messages rendu par l'API : avant le
  // premier message plus ancien qu'elle.
  const dateDuMessage = (m: RadarOutreach) => m.sent_at ?? m.created_at;
  const aPlacer = [...relances].sort((a, b) => (a.sent_at < b.sent_at ? 1 : a.sent_at > b.sent_at ? -1 : 0));
  const lignes: { cle: string; message: RadarOutreach | null; relance: RadarClaimReminderSent | null }[] = [];
  for (const message of messages) {
    while (aPlacer.length > 0 && aPlacer[0].sent_at > dateDuMessage(message)) {
      const relance = aPlacer.shift()!;
      lignes.push({ cle: `r-${relance.id}`, message: null, relance });
    }
    lignes.push({ cle: `m-${message.id}`, message, relance: null });
  }
  for (const relance of aPlacer) lignes.push({ cle: `r-${relance.id}`, message: null, relance });

  return (
    <section aria-label={t('heading')} className="space-y-3" data-testid="radar-annonceur-historique">
      {sansTitre ? null : <h2 className="font-display text-base font-semibold text-foreground">{t('heading')}</h2>}
      {lignes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('none')}</p>
      ) : (
        <ul className="space-y-3">
          {lignes.map(({ cle, message, relance }) => (relance !== null ? (
            <li key={cle} className="space-y-2 rounded-xl border bg-card p-4" data-testid="radar-annonceur-historique-relance">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone="neutral" label={t('claimReminder.badge')} />
              </div>
              <dl className="grid gap-x-6 gap-y-1 text-detail sm:grid-cols-[max-content_1fr]">
                <dt className="text-muted-foreground">{t('date')}</dt>
                <dd className="text-foreground">{t('sentAt', { date: fmt.dateTime(relance.sent_at) })}</dd>
                <dt className="text-muted-foreground">{t('author')}</dt>
                <dd className="text-foreground">{relance.sent_by?.name ?? t('unknownAuthor')}</dd>
                <dt className="text-muted-foreground">{t('locale')}</dt>
                <dd className="text-foreground uppercase">{relance.locale}</dd>
                <dt className="text-muted-foreground">{t('channel')}</dt>
                <dd className="text-foreground">{t(`claimReminder.channels.${relance.channel === 'whatsapp_cloud' ? (relance.provider_status === 'ambiguous' ? 'ambiguous' : 'api') : 'manual'}`)}<EtatDeRemise envoi={relance} /></dd>
                <dt className="text-muted-foreground">{t('claimReminder.version')}</dt>
                <dd className="text-foreground">{relance.version}</dd>
              </dl>
              <details className="text-sm">
                <summary className="cursor-pointer rounded-sm text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                  {t('text')}
                </summary>
                <pre className="mt-2 rounded-md bg-muted p-3 font-sans text-sm whitespace-pre-wrap text-foreground" data-testid="radar-annonceur-historique-relance-texte">{relance.message}</pre>
              </details>
            </li>
          ) : message === null ? null : (
            <li key={cle} className="space-y-2 rounded-xl border bg-card p-4" data-testid="radar-annonceur-historique-ligne">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  tone={message.status === 'closed' ? 'success' : 'info'}
                  label={t(`statuses.${message.status}`)}
                />
                <span className="text-sm font-medium text-foreground">
                  {message.outcome === null ? t('noOutcome') : t(`outcomes.${message.outcome}`)}
                </span>
              </div>
              <dl className="grid gap-x-6 gap-y-1 text-detail sm:grid-cols-[max-content_1fr]">
                <dt className="text-muted-foreground">{t('date')}</dt>
                <dd className="text-foreground">
                  {message.sent_at === null ? fmt.dateTime(message.created_at) : t('sentAt', { date: fmt.dateTime(message.sent_at) })}
                </dd>
                <dt className="text-muted-foreground">{t('author')}</dt>
                <dd className="text-foreground">{message.created_by?.name ?? t('unknownAuthor')}</dd>
                <dt className="text-muted-foreground">{t('locale')}</dt>
                <dd className="text-foreground uppercase">{message.locale}</dd>
                <dt className="text-muted-foreground">{t('channel')}</dt>
                <dd className="text-foreground"><CanalMessage message={message} /></dd>
                <dt className="text-muted-foreground">{t('clauses')}</dt>
                <dd className="text-foreground">{message.clauses_version}</dd>
                <dt className="text-muted-foreground">{t('listings')}</dt>
                <dd className="flex flex-wrap gap-x-2 text-foreground">
                  {message.listing_ids.map((id) => (
                    <Link
                      key={id}
                      href={`/super-admin/radar/${id}`}
                      className="rounded-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {t('number', { id })}
                    </Link>
                  ))}
                </dd>
              </dl>
              <details className="text-sm">
                <summary className="cursor-pointer rounded-sm text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                  {t('text')}
                </summary>
                <pre className="mt-2 rounded-md bg-muted p-3 font-sans text-sm whitespace-pre-wrap text-foreground">{message.message}</pre>
              </details>
              {/* Un message clos garde ses réponses, en lecture : un message ouvert les montre dans son suivi. */}
              {message.status === 'closed' && message.consents.length > 0 ? (
                <details className="text-sm">
                  <summary className="cursor-pointer rounded-sm text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                    {t('replies')}
                  </summary>
                  <div className="mt-2 space-y-3">
                    {reponsesRecentesDabord(message.consents).map((reponse) => (
                      <ReponseVerdict key={reponse.id} reponse={reponse} message={message.message} />
                    ))}
                  </div>
                </details>
              ) : null}
            </li>
          )))}
        </ul>
      )}
    </section>
  );
}
