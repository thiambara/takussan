'use client';

import { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { ClipboardPaste, ImagePlus, RotateCw, TriangleAlert, Upload } from 'lucide-react';

import { Geste, usePeutAgir } from '@/components/admin/super/briques/Geste';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { ApiError } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { addRadarListingSource, postRadarListings, radarKeys } from '@/lib/queries/radar';
import type { RadarIntakeResponse, RadarListingDetail, RadarListingDetailResponse, RadarListingSource } from '@/types/radar';
import { MOTIFS_RADAR } from '../codes-radar';
import { hrefDeLaFicheAnnonce } from '../annonces/vue';
import { ErreurDialogue } from './DialoguesFiche';

const GESTE = 'platform.radar.operate';
const LIEN = 'rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

/** Une fiche close : rien ne s'y corrige ni ne s'y décide plus (`duplicate`, `discarded`). */
export const estClose = (detail: Pick<RadarListingDetail, 'stage'>): boolean =>
  detail.stage === 'duplicate' || detail.stage === 'discarded';

/**
 * Le libellé d'un `stage_reason` du Radar (échec d'extraction, motif d'écart), repris DANS une phrase après « : » —
 * minuscule initiale, sans son point final ; un code inconnu, brut.
 */
function useMotif() {
  const tRadar = useTranslations('superAdmin.pages.radar');
  return (code: string | null, locale: string): string => {
    if (!code || !MOTIFS_RADAR[code]) return code ?? '';
    const libelle = tRadar(`reasons.${MOTIFS_RADAR[code]}`).replace(/\.$/u, '');
    return libelle.charAt(0).toLocaleLowerCase(locale) + libelle.slice(1);
  };
}

/** Une phrase se ferme par un point, jamais deux (« le 3 déc. » en porte déjà un). */
const fermer = (phrase: string): string => (phrase.endsWith('.') ? phrase : `${phrase}.`);

/**
 * TCK-3066 (audit 12, chantier D) — le bandeau d'une fiche close : ce qui l'a close, par qui et quand
 * (`closed`, lu du journal), le lien vers l'annonce visée. Sans événement au journal, la phrase sans auteur ni date.
 * Le site de l'annonce visée se lit dans les provenances (l'annonce qui fait foi y figure).
 */
export function BandeauClose({ detail }: { readonly detail: RadarListingDetail }) {
  const t = useTranslations('superAdmin.pages.radar.listing.fiche.closed');
  const tRadar = useTranslations('superAdmin.pages.radar');
  const fmt = useFormatteurs();
  const motif = useMotif();
  const locale = useLocale();
  const closed = detail.closed ?? null;
  const visee = detail.duplicate_of_listing_id;
  const site = visee === null ? null : detail.provenances?.find((p) => p.listing_id === visee)?.source_site ?? null;

  const titre = detail.stage === 'discarded'
    ? t('discarded', { motif: motif(detail.stage_reason, locale) })
    : visee !== null
      ? (closed?.event === 'radar_listing_auto_merged' ? t('autoMerged', { id: visee }) : t('duplicateListing', { id: visee }))
      : t('duplicateProperty', { id: detail.duplicate_of_property_id ?? '' });
  const date = closed?.at ? fmt.jourMois(closed.at) : null;
  const auteur = closed?.by && date ? t('by', { name: closed.by.name, date }) : date ? t('on', { date }) : null;
  const morceaux = [site ? tRadar(`sites.${site}`) : null, auteur].filter(Boolean);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-muted/50 px-4 py-3 text-sm" data-testid="radar-fiche-close">
      <p className="min-w-0 flex-1">
        <strong className="font-semibold">{titre}</strong>
        {fermer(morceaux.length > 0 ? ` · ${morceaux.join(' · ')}` : '')} {t('end')}
      </p>
      {visee !== null ? <Link href={hrefDeLaFicheAnnonce(visee)} className={LIEN}>{t('open', { id: visee })}</Link> : null}
    </div>
  );
}

/** « Validée par … le … » : la clôture d'une fiche relue, dite à côté de sa lecture seule. Rien sans auteur. */
export function PhraseDeValidation({ detail }: { readonly detail: RadarListingDetail }) {
  const t = useTranslations('superAdmin.pages.radar.listing.fiche.closed');
  const fmt = useFormatteurs();
  const closed = detail.closed;
  if (detail.stage !== 'reviewed' || !closed?.by || !closed.at) return null;
  return <> {fermer(t('reviewedBy', { name: closed.by.name, date: fmt.jourMois(closed.at) }))}</>;
}

/**
 * TCK-3066 — une extraction échouée se répare SUR la fiche : son motif traduit, puis « Coller le texte » et « Déposer des
 * captures » (`POST listings/{id}/source`, la même annonce repart en extraction), « Relancer l’extraction » pour une
 * saisie par URL seulement (`POST listings` avec l'URL : `requeued`), et « Écarter l’annonce ». Geste
 * `platform.radar.operate`.
 */
export function BandeauEchouee({ detail, onEcarter }: { readonly detail: RadarListingDetail; readonly onEcarter: () => void }) {
  const t = useTranslations('superAdmin.pages.radar.listing.fiche.failed');
  const motif = useMotif();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const peut = usePeutAgir(GESTE);
  const [coller, setColler] = useState(false);
  const [envoye, setEnvoye] = useState<string | null>(null);
  const fichiers = useRef<HTMLInputElement>(null);
  const idFichiers = useId();

  const relire = () => void queryClient.invalidateQueries({ queryKey: radarKeys.all });
  const source = useMutation<RadarListingDetailResponse, ApiError, RadarListingSource>({
    mutationFn: (s) => addRadarListingSource(detail.id, s),
    onSuccess: () => {
      setColler(false);
      setEnvoye(t('sent'));
      relire();
    },
  });
  const relance = useMutation<RadarIntakeResponse, ApiError, string>({
    mutationFn: (url) => postRadarListings({ kind: 'urls', urls: [url] }),
    onSuccess: () => {
      setEnvoye(t('retried'));
      relire();
    },
  });
  const enCours = source.isPending || relance.isPending;
  const urlDeSaisie = detail.source_kind === 'url' ? detail.source_url : null;

  return (
    <div className="rounded-xl border border-destructive/25 bg-destructive/[0.06] p-4 text-sm" data-testid="radar-fiche-echouee">
      <p className="flex items-start gap-2">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
        <span>
          <strong className="font-semibold">{t('title', { motif: motif(detail.stage_reason, locale) })}</strong>
          <span className="mt-0.5 block text-foreground/75">{t('hint')}</span>
        </span>
      </p>
      <Geste geste={GESTE}>
        <div className="mt-3 flex flex-wrap items-center gap-2 sm:pl-6">
          <Button type="button" disabled={!peut || enCours} onClick={() => { source.reset(); setColler(true); }}>
            <ClipboardPaste className="size-4" aria-hidden="true" />
            {t('pasteText')}
          </Button>
          <Button type="button" variant="outline" disabled={!peut || enCours} onClick={() => fichiers.current?.click()}>
            <Upload className="size-4" aria-hidden="true" />
            {t('dropCaptures')}
          </Button>
          <input
            ref={fichiers}
            id={idFichiers}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            aria-label={t('capturesLabel')}
            tabIndex={-1}
            onChange={(event) => {
              const liste = Array.from(event.target.files ?? []);
              event.target.value = '';
              if (liste.length > 0) source.mutate({ kind: 'captures', files: liste });
            }}
          />
          {urlDeSaisie ? (
            <Button type="button" variant="ghost" disabled={!peut || enCours} onClick={() => relance.mutate(urlDeSaisie)}>
              <RotateCw className="size-3.5" aria-hidden="true" />
              {t('retry')}
            </Button>
          ) : null}
          <Button type="button" variant="ghost" className="sm:ml-auto" disabled={!peut || enCours} onClick={onEcarter}>
            {t('discard')}
          </Button>
        </div>
      </Geste>
      {!coller && (source.error || relance.error) ? <div className="mt-3"><ErreurDialogue erreur={source.error ?? relance.error} /></div> : null}
      {envoye ? <p role="status" className="mt-3 text-muted-foreground">{envoye}</p> : null}
      {coller ? (
        <DialogueColler
          pending={source.isPending}
          erreur={source.error}
          onOpenChange={(ouvert) => { if (!ouvert) setColler(false); }}
          onConfirm={(text) => source.mutate({ kind: 'text', text })}
        />
      ) : null}
    </div>
  );
}

function DialogueColler({ pending, erreur, onOpenChange, onConfirm }: {
  readonly pending: boolean;
  readonly erreur: unknown;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirm: (text: string) => void;
}) {
  const t = useTranslations('superAdmin.pages.radar.listing');
  const id = useId();
  const [texte, setTexte] = useState('');
  const valide = texte.trim().length >= 20;
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('fiche.failed.pasteDialog.title')}</DialogTitle>
          <DialogDescription>{t('fiche.failed.pasteDialog.description')}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (valide && !pending) onConfirm(texte.trim());
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={id}>{t('fiche.failed.pasteDialog.label')}</Label>
            <Textarea
              profil="texte-long"
              id={id}
              rows={8}
              placeholder={t('fiche.failed.pasteDialog.placeholder')}
              value={texte}
              onChange={(event) => setTexte(event.target.value)}
            />
          </div>
          <ErreurDialogue erreur={erreur} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('dialogs.cancel')}</Button>
            <Button type="submit" disabled={!valide || pending}>
              {pending ? t('gestures.working') : t('fiche.failed.pasteDialog.confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Ce qui remplace les champs tant qu'il n'y a rien de lu : extraction échouée, ou en cours. */
export function ChampsAVenir({ enCours }: { readonly enCours: boolean }) {
  const t = useTranslations('superAdmin.pages.radar.listing.fiche.failed');
  return (
    <div className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground" data-testid="radar-champs-a-venir">
      <ImagePlus className="mx-auto mb-2 size-6" strokeWidth={1.5} aria-hidden="true" />
      {enCours ? t('extracting') : t('placeholder')}
    </div>
  );
}
