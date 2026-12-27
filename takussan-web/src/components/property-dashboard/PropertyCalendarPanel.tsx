'use client';

import { useState, type ReactNode } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { useLocale, useTranslations } from 'next-intl';

import { EchecDeLecture } from '@/components/feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { localeDateFns } from '@/lib/format/dateFnsLocale';
import { lectureManquante } from '@/lib/nature-de-l-erreur';
import { decalerAnnees, decalerJour, jourDeLApi } from '@/lib/jour-de-l-api';
import {
  useCalendarFeeds,
  useCreateCalendarFeed,
  useCreateUnavailability,
  useCutIcalLink,
  useDeleteCalendarFeed,
  useDeleteUnavailability,
  useGenerateIcalLink,
  useIcalLink,
  usePropertyConfirmedStays,
  usePropertyUnavailabilities,
  useSyncCalendarFeed,
} from '@/lib/queries/property-calendar';
import type { PropertyCalendarFeed, PropertyUnavailability } from '@/types/property-calendar';

interface PropertyCalendarPanelProps {
  readonly propertyId: number;
}

const iso = (d: Date) => format(d, 'yyyy-MM-dd');

/** Une plage `[start, end)` en jours inclusifs pour le calendrier : la nuit du départ n'en est pas. */
function nights(start: string, end: string): { from: Date; to: Date } {
  return { from: parseISO(start), to: addDays(parseISO(end), -1) };
}

/**
 * TCK-596 §3B (ADR-0041) — le calendrier d'hôte d'un bien en location courte durée.
 *
 * Trois sources sur une même vue : les réservations confirmées, les dates bloquées à la main, et
 * celles qu'importe un calendrier externe (Airbnb, Booking.com…). L'hôte bloque une plage, gère
 * ses flux importés et copie le lien d'export à donner aux autres plateformes. Ce que l'utilisateur
 * peut faire, l'API en juge (`PropertyPolicy::update`) : un refus s'affiche tel qu'elle le dit.
 */
export function PropertyCalendarPanel({ propertyId }: PropertyCalendarPanelProps) {
  const t = useTranslations('propertyDashboard.calendar');
  const messageErreur = useMessageErreurApi();
  const dfLocale = localeDateFns(useLocale());
  const [today] = useState(() => iso(new Date()));
  const [horizon] = useState(() => iso(addDays(new Date(), 365)));

  const stays = usePropertyConfirmedStays(propertyId);
  const blocks = usePropertyUnavailabilities(propertyId, today, horizon);
  const feeds = useCalendarFeeds(propertyId);

  const stayRanges = (stays.data?.data ?? []).flatMap((b) =>
    b.start_date && b.end_date ? [nights(b.start_date.slice(0, 10), b.end_date.slice(0, 10))] : [],
  );
  const rows = blocks.data?.data ?? [];
  const manual = rows.filter((u) => u.source === 'manual');
  const imported = rows.filter((u) => u.source === 'ical');

  // `PP` : la date moyenne DE LA LOCALE (« 8 oct. 2026 », « Oct 8, 2026 ») — pas un motif écrit en dur.
  const longDate = (day: string) => format(parseISO(day), 'PP', { locale: dfLocale });
  const errorOf = (e: unknown) => messageErreur(e, t('genericError'));

  return (
    <div className="space-y-6" data-testid="property-calendar-panel">
      <section className="rounded-xl bg-card p-4 sm:p-6">
        <header className="space-y-1">
          <h2 className="font-display text-base font-semibold text-foreground">{t('title')}</h2>
          <p className="text-pretty text-sm text-muted-foreground">{t('description')}</p>
        </header>
        {stays.isLoading || blocks.isLoading ? (
          <Skeleton className="mt-4 h-72 w-full max-w-sm" />
        ) : [stays, blocks].some(lectureManquante) ? (
          // P269.06 (TCK-3275) — une source qui manque montrerait libres des nuits prises : pas de grille.
          <EchecDeLecture lectures={[stays, blocks]} className="mt-4" />
        ) : (
          <>
            <Calendar
              className="mt-4 rounded-lg border border-border"
              mode="single"
              disabled={() => true}
              modifiers={{
                booked: stayRanges,
                blocked: manual.map((u) => nights(u.starts_on, u.ends_on)),
                imported: imported.map((u) => nights(u.starts_on, u.ends_on)),
              }}
              modifiersClassNames={{
                booked: 'bg-primary/20 text-foreground font-semibold',
                blocked: 'bg-accent/25 text-foreground',
                imported: 'bg-secondary text-secondary-foreground line-through',
              }}
            />
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label={t('legend')}>
              <li className="flex items-center gap-1.5">
                <span aria-hidden className="size-3 rounded-sm bg-primary/20" />
                {t('legendBooked')}
              </li>
              <li className="flex items-center gap-1.5">
                <span aria-hidden className="size-3 rounded-sm bg-accent/25" />
                {t('legendBlocked')}
              </li>
              <li className="flex items-center gap-1.5">
                <span aria-hidden className="size-3 rounded-sm bg-secondary" />
                {t('legendImported')}
              </li>
            </ul>
          </>
        )}
      </section>

      <BlockDatesSection propertyId={propertyId} today={today} errorOf={errorOf} />

      <section className="rounded-xl bg-card p-4 sm:p-6" data-testid="calendar-blocks">
        <h2 className="font-display text-base font-semibold text-foreground">{t('blocksTitle')}</h2>
        {!blocks.data ? (
          <EchecDeLecture lectures={[blocks]} className="mt-3" />
        ) : rows.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t('blocksEmpty')}</p>
        ) : (
          <ul className="mt-3 divide-y divide-border text-sm">
            {rows.map((u) => (
              <BlockRow key={u.id} propertyId={propertyId} row={u} longDate={longDate} errorOf={errorOf} />
            ))}
          </ul>
        )}
      </section>

      <FeedsSection propertyId={propertyId} feeds={feeds.data?.data ?? []} echec={<EchecDeLecture lectures={[feeds]} className="mt-3" />} errorOf={errorOf} />

      <ExportLinkSection propertyId={propertyId} errorOf={errorOf} />
    </div>
  );
}

function BlockDatesSection({
  propertyId,
  today,
  errorOf,
}: {
  readonly propertyId: number;
  readonly today: string;
  readonly errorOf: (e: unknown) => string;
}) {
  const t = useTranslations('propertyDashboard.calendar');
  const create = useCreateUnavailability(propertyId);
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  // `StorePropertyUnavailabilityRequest` : `ends_on` `after:starts_on` et `before_or_equal:` le jour
  // de l'API + 24 mois. La première nuit s'arrête donc la veille de cette borne (P230.02).
  const [derniereReprise] = useState(() => decalerAnnees(jourDeLApi(), 2));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await create.mutateAsync({ starts_on: startsOn, ends_on: endsOn, reason: reason || undefined });
      // P378.04 (TCK-4078) — ce qui a été saisi pendant l'envoi reste : c'est le blocage suivant.
      setStartsOn((courant) => (courant === startsOn ? '' : courant));
      setEndsOn((courant) => (courant === endsOn ? '' : courant));
      setReason((courant) => (courant === reason ? '' : courant));
    } catch (err) {
      setError(errorOf(err));
    }
  }

  return (
    <section className="rounded-xl bg-card p-4 sm:p-6">
      <h2 className="font-display text-base font-semibold text-foreground">{t('blockTitle')}</h2>
      <p className="mt-1 text-pretty text-sm text-muted-foreground">{t('blockHint')}</p>
      <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3" data-testid="calendar-block-form">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span className="text-foreground">{t('blockFrom')}</span>
            <DatePicker required value={startsOn} onValueChange={setStartsOn} min={today} max={decalerJour(derniereReprise, -1)} placeholder={t('blockFrom')} />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-foreground">{t('blockTo')}</span>
            <DatePicker required value={endsOn} onValueChange={setEndsOn} min={decalerJour(startsOn || today, 1)} max={derniereReprise} placeholder={t('blockTo')} />
          </label>
        </div>
        <label className="block space-y-1 text-sm">
          <span className="text-foreground">{t('blockReason')}</span>
          <Input profil="phrase" placeholder={t('blockReasonExemple')} value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} />
        </label>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={create.isPending || !startsOn || !endsOn}>
            {t('blockSubmit')}
          </Button>
        </div>
      </form>
    </section>
  );
}

function BlockRow({
  propertyId,
  row,
  longDate,
  errorOf,
}: {
  readonly propertyId: number;
  readonly row: PropertyUnavailability;
  readonly longDate: (day: string) => string;
  readonly errorOf: (e: unknown) => string;
}) {
  const t = useTranslations('propertyDashboard.calendar');
  const remove = useDeleteUnavailability(propertyId);
  const [error, setError] = useState<string | null>(null);
  const lastNight = format(addDays(parseISO(row.ends_on), -1), 'yyyy-MM-dd');

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0 space-y-0.5">
        <p className="font-medium text-foreground">
          {t('range', { from: longDate(row.starts_on), to: longDate(lastNight) })}
        </p>
        <p className="text-xs text-muted-foreground">
          {row.source === 'ical' ? t('importedFrom', { feed: row.feed_name ?? '' }) : (row.reason ?? t('manual'))}
        </p>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        {row.conflict_booking_id !== null && <Badge variant="destructive">{t('conflict')}</Badge>}
        {row.source === 'manual' && (
          <Button
            type="button"
            variant="outline"
            className="h-10 sm:h-8"
            disabled={remove.isPending}
            onClick={() => {
              setError(null);
              remove.mutateAsync({ id: row.id }).catch((e: unknown) => setError(errorOf(e)));
            }}
          >
            {t('unblock')}
          </Button>
        )}
      </div>
    </li>
  );
}

function FeedsSection({
  propertyId,
  feeds,
  echec,
  errorOf,
}: {
  readonly propertyId: number;
  readonly feeds: readonly PropertyCalendarFeed[];
  /** L'échec de leur lecture, s'il y en a un. */
  readonly echec: ReactNode;
  readonly errorOf: (e: unknown) => string;
}) {
  const t = useTranslations('propertyDashboard.calendar');
  const create = useCreateCalendarFeed(propertyId);
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await create.mutateAsync({ url, label: label || undefined });
      // P378.04 — de même pour le calendrier suivant.
      setUrl((courant) => (courant === url ? '' : courant));
      setLabel((courant) => (courant === label ? '' : courant));
    } catch (err) {
      setError(errorOf(err));
    }
  }

  return (
    <section className="rounded-xl bg-card p-4 sm:p-6" data-testid="calendar-feeds">
      <h2 className="font-display text-base font-semibold text-foreground">{t('feedsTitle')}</h2>
      <p className="mt-1 text-pretty text-sm text-muted-foreground">{t('feedsHint')}</p>
      {echec}
      {feeds.length > 0 && (
        <ul className="mt-3 divide-y divide-border text-sm">
          {feeds.map((feed) => (
            <FeedRow key={feed.id} propertyId={propertyId} feed={feed} errorOf={errorOf} />
          ))}
        </ul>
      )}
      <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <label className="space-y-1 text-sm">
            <span className="text-foreground">{t('feedUrl')}</span>
            <Input
              profil="url"
              required
              placeholder="https://"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-foreground">{t('feedLabel')}</span>
            <Input profil="mots" placeholder={t('feedLabelExemple')} enterKeyHint="done" value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} />
          </label>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={create.isPending || url === ''}>
            {t('feedAdd')}
          </Button>
        </div>
      </form>
    </section>
  );
}

function FeedRow({
  propertyId,
  feed,
  errorOf,
}: {
  readonly propertyId: number;
  readonly feed: PropertyCalendarFeed;
  readonly errorOf: (e: unknown) => string;
}) {
  const t = useTranslations('propertyDashboard.calendar');
  const sync = useSyncCalendarFeed(propertyId);
  const remove = useDeleteCalendarFeed(propertyId);
  const [error, setError] = useState<string | null>(null);
  const failing = feed.last_status === 'failed';
  const pending = feed.last_status === 'pending';

  const run = (action: Promise<unknown>) => {
    setError(null);
    action.catch((e: unknown) => setError(errorOf(e)));
  };

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0 space-y-0.5">
        <p className="truncate font-medium text-foreground">{feed.label || feed.url_host}</p>
        <p className="text-xs text-muted-foreground">
          {feed.url_host}
          {' · '}
          {failing
            ? t('feedFailing', { count: feed.consecutive_failures })
            : pending
              ? t('feedPending')
              : t('feedOk')}
        </p>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-10 sm:h-8"
          disabled={sync.isPending}
          onClick={() => run(sync.mutateAsync({ id: feed.id }))}
        >
          {t('feedSync')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-10 sm:h-8"
          disabled={remove.isPending}
          onClick={() => run(remove.mutateAsync({ id: feed.id }))}
        >
          {t('feedRemove')}
        </Button>
      </div>
    </li>
  );
}

/**
 * TCK-3291 (ADR-0041, amendement du 2026-12-23) — l'écran dit qu'un lien est actif AVANT d'en générer un autre, qui
 * coupe l'ancien, et permet de le couper. Tant que l'état n'est pas lu, ou si sa lecture échoue, « Générer » reste
 * fermé : il couperait sans prévenir le lien donné à une plateforme.
 */
function ExportLinkSection({
  propertyId,
  errorOf,
}: {
  readonly propertyId: number;
  readonly errorOf: (e: unknown) => string;
}) {
  const t = useTranslations('propertyDashboard.calendar');
  const tActions = useTranslations('common.actions');
  const etat = useIcalLink(propertyId);
  const generate = useGenerateIcalLink(propertyId);
  const cut = useCutIcalLink(propertyId);
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGenerate() {
    setError(null);
    setCopied(false);
    try {
      const res = await generate.mutateAsync();
      setUrl(res.data.url);
    } catch (e) {
      setError(errorOf(e));
    }
  }

  async function handleCut() {
    setError(null);
    try {
      await cut.mutateAsync();
      setUrl(null);
      setCopied(false);
    } catch (e) {
      setError(errorOf(e));
    }
    setConfirmer(false);
  }

  const lu = etat.data !== undefined;
  const actif = url !== null || etat.data?.data.active === true;
  const occupe = generate.isPending || cut.isPending;

  async function handleCopy() {
    if (url === null) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="rounded-xl bg-card p-4 sm:p-6" data-testid="calendar-export">
      <h2 className="font-display text-base font-semibold text-foreground">{t('exportTitle')}</h2>
      <p className="mt-1 text-pretty text-sm text-muted-foreground">{t('exportHint')}</p>
      {url !== null && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input readOnly value={url} aria-label={t('exportUrl')} className="min-w-0 flex-1" />
          <Button type="button" variant="outline" onClick={() => void handleCopy()}>
            {copied ? t('exportCopied') : t('exportCopy')}
          </Button>
        </div>
      )}
      {url !== null && <p className="mt-2 text-pretty text-xs text-muted-foreground">{t('exportOnce')}</p>}
      {url === null && actif && <p className="mt-3 text-pretty text-sm text-foreground">{t('exportActive')}</p>}
      <EchecDeLecture lectures={[etat]} className="mt-3" />
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {actif && (
          <Button type="button" variant="ghost" className="text-destructive" disabled={occupe} onClick={() => setConfirmer(true)}>
            {t('exportCut')}
          </Button>
        )}
        <Button type="button" variant="outline" disabled={!lu || occupe} onClick={() => void handleGenerate()}>
          {t('exportGenerate')}
        </Button>
      </div>
      <Dialog open={confirmer} onOpenChange={(ouvert) => (cut.isPending ? undefined : setConfirmer(ouvert))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('exportCut')}</DialogTitle>
            <DialogDescription>{t('exportCutHint')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={cut.isPending} onClick={() => setConfirmer(false)}>
              {tActions('cancel')}
            </Button>
            <Button type="button" variant="destructive" disabled={cut.isPending} onClick={() => void handleCut()}>
              {t('exportCut')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
