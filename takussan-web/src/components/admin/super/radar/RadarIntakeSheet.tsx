'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { CheckCircle2, CopyCheck, Loader2, RotateCcw, X } from 'lucide-react';

import { ErrorState } from '@/components/feedback';
import { PiedDeSurface } from '@/components/ui/pied-de-surface';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { ApiError } from '@/lib/api';
import { postRadarListings, radarKeys } from '@/lib/queries/radar';
import {
  RADAR_SOURCE_SITES,
  type RadarIntakePayload,
  type RadarIntakeResponse,
  type RadarIntakeRow,
  type RadarSourceSite,
} from '@/types/radar';
import { CAPTURES_ACCEPT, refusCaptures, type RefusCaptures } from './captures';
import { ERREURS_SAISIE_RADAR } from './codes-radar';
import { Geste } from '@/components/admin/super/briques/Geste';

type Onglet = 'urls' | 'text' | 'captures';

/** Refus jugé dans le navigateur → clé sous `intake.errors`. */
const REFUS_LOCAL: Record<RefusCaptures, string> = {
  tooMany: 'capturesTooMany',
  fileTooLarge: 'captureFileTooLarge',
  totalTooLarge: 'capturesTotalTooLarge',
};

interface DernierEnvoi {
  readonly rows: readonly RadarIntakeRow[];
  /** Les URL envoyées, dans l'ordre : l'API rend une ligne par URL, dans le même ordre. */
  readonly urls?: readonly string[];
}

interface RadarIntakeSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

function lignesNonVides(valeur: string): string[] {
  return valeur.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
}

/** Le rang de l'URL refusée d'un lot (`params.field` = `urls.N`), s'il est donné. */
function rangUrlRefusee(erreur: ApiError): number | undefined {
  const champ = erreur.params.field;
  const rang = typeof champ === 'string' ? /^urls\.(\d+)$/.exec(champ)?.[1] : undefined;
  return rang === undefined ? undefined : Number(rang);
}

/**
 * TCK-2386 (ADR-0077) — la saisie rapide du Radar : URL (une par ligne), texte collé, ou captures
 * d'écran. On colle, on enregistre : le champ se vide, le panneau reste ouvert pour la suivante,
 * et le retour dit, ligne par ligne, « créée », « déjà saisie » (même empreinte, aucun nouveau
 * passage) ou « déjà saisie : extraction relancée » (une fiche en échec, remise en file). Un refus
 * 422 se lit par son code, et nomme l'URL refusée d'un lot quand l'API en donne le rang.
 *
 * Les listes du tableau de bord sont invalidées après chaque envoi réussi.
 */
/** TCK-3037 (ADR-0142 § 2) — `POST radar/listings` : `platform.radar.operate`. Sans le geste, rien n'est rendu. */
export function RadarIntakeSheet(props: RadarIntakeSheetProps) {
  return (
    <Geste geste="platform.radar.operate">
      <RadarIntakeSheetAutorise {...props} />
    </Geste>
  );
}

function RadarIntakeSheetAutorise({ open, onOpenChange }: RadarIntakeSheetProps) {
  const t = useTranslations('superAdmin.pages.radar');
  const tErreurs = useTranslations('superAdmin.pages.radar.intake.errors');
  const messageErreur = useMessageErreurApi({ tables: [{ t: tErreurs, codes: ERREURS_SAISIE_RADAR }], validation: true });
  const queryClient = useQueryClient();

  const [onglet, setOnglet] = useState<Onglet>('urls');
  const [urls, setUrls] = useState('');
  const [texte, setTexte] = useState('');
  const [captures, setCaptures] = useState<File[]>([]);
  const [site, setSite] = useState<RadarSourceSite>('other');
  const [dernier, setDernier] = useState<DernierEnvoi | null>(null);
  const [refusLocal, setRefusLocal] = useState<RefusCaptures | null>(null);
  // Après un envoi réussi, le champ de l'onglet reprend le focus : on colle la suivante sans souris.
  const champUrls = useRef<HTMLTextAreaElement>(null);
  const champTexte = useRef<HTMLTextAreaElement>(null);
  const champCaptures = useRef<HTMLInputElement>(null);

  const mutation = useMutation<RadarIntakeResponse, ApiError, RadarIntakePayload>({
    mutationFn: postRadarListings,
    onSuccess: (reponse, payload) => {
      setDernier({ rows: reponse.data, urls: payload.kind === 'urls' ? payload.urls : undefined });
      if (payload.kind === 'urls') setUrls('');
      if (payload.kind === 'text') setTexte('');
      if (payload.kind === 'captures') {
        setCaptures([]);
        // Un champ fichier ne se vide que par sa valeur, et seulement vers la chaîne vide.
        if (champCaptures.current) champCaptures.current.value = '';
      }
      ({ urls: champUrls, text: champTexte, captures: champCaptures })[payload.kind].current?.focus();
      void queryClient.invalidateQueries({ queryKey: radarKeys.all });
    },
  });

  // TCK-3008 — la cascade (code de la saisie → validation → message de l'API → repli) est celle du hook ; restent ici
  // les deux cas propres à la saisie : le 413, et l'URL refusée d'un lot nommée après le libellé de son code.
  const messageEchec = (erreur: ApiError): string => {
    // Le 413 de l'image de l'API (`post_max_size`) : la cause et le geste propres au Radar.
    if (erreur.status === 413 || erreur.codeMetier === 'payload_too_large') return tErreurs('payloadTooLarge');
    const libelle = messageErreur(erreur, t('intake.failed'));
    const code = erreur.codeMetier;
    const rang = code && ERREURS_SAISIE_RADAR[code] ? rangUrlRefusee(erreur) : undefined;
    const url = rang !== undefined && mutation.variables?.kind === 'urls' ? mutation.variables.urls[rang] : undefined;
    return url ? `${libelle} ${t('intake.errors.refusedUrl', { url })}` : libelle;
  };

  const lignes = lignesNonVides(urls);
  const pret = onglet === 'urls' ? lignes.length > 0 : onglet === 'text' ? texte.trim() !== '' : captures.length > 0;

  const envoyer = (event: FormEvent) => {
    event.preventDefault();
    if (!pret || mutation.isPending) return;
    setDernier(null);
    if (onglet === 'captures') {
      const refus = refusCaptures(captures);
      setRefusLocal(refus);
      if (refus) {
        mutation.reset();
        return;
      }
    }
    if (onglet === 'urls') mutation.mutate({ kind: 'urls', urls: lignes });
    else if (onglet === 'text') mutation.mutate({ kind: 'text', text: texte, sourceSite: site });
    else mutation.mutate({ kind: 'captures', files: captures, sourceSite: site });
  };

  const siteOptions = RADAR_SOURCE_SITES.map((s) => ({ value: s, label: t(`sites.${s}`) }));
  const choixDuSite = (
    <div className="space-y-1.5">
      <Label id="radar-intake-site-label">{t('intake.sourceSiteLabel')}</Label>
      <Select value={site} onValueChange={(next) => { if (next) setSite(next as RadarSourceSite); }} items={siteOptions}>
        <SelectTrigger className="w-full" aria-labelledby="radar-intake-site-label">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {siteOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full max-w-md border-l border-border sm:max-w-lg" data-testid="radar-intake-sheet">
        <div className="flex items-start justify-between gap-3 border-b border-border p-4">
          <SheetHeader className="min-w-0">
            <SheetTitle className="font-display text-lg tracking-tight">{t('intake.title')}</SheetTitle>
            <SheetDescription>{t('intake.description')}</SheetDescription>
          </SheetHeader>
          <Button type="button" variant="ghost" size="icon" onClick={() => onOpenChange(false)} aria-label={t('intake.close')}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <form onSubmit={envoyer} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            <Tabs
              value={onglet}
              onValueChange={(v) => {
                setOnglet(v as Onglet);
                // Le retour et les refus parlent de l'onglet quitté : ils partent avec lui.
                mutation.reset();
                setDernier(null);
                setRefusLocal(null);
              }}
            >
              {/* Un envoi en cours garde son onglet : son retour s'affiche là où il a été saisi. */}
              <TabsList>
                <TabsTrigger value="urls" disabled={mutation.isPending}>{t('intake.tabs.urls')}</TabsTrigger>
                <TabsTrigger value="text" disabled={mutation.isPending}>{t('intake.tabs.text')}</TabsTrigger>
                <TabsTrigger value="captures" disabled={mutation.isPending}>{t('intake.tabs.captures')}</TabsTrigger>
              </TabsList>

              <TabsContent value="urls" className="space-y-1.5 pt-3">
                <Label htmlFor="radar-intake-urls">{t('intake.urlsLabel')}</Label>
                <Textarea
                  profil="liens"
                  placeholder={t('intake.urlsPlaceholder')}
                  ref={champUrls}
                  id="radar-intake-urls"
                  value={urls}
                  onChange={(e) => setUrls(e.target.value)}
                  rows={6}
                  className="min-h-32 font-mono text-sm"
                  aria-describedby="radar-intake-urls-hint"
                  autoComplete="off"
                />
                <p id="radar-intake-urls-hint" className="text-detail text-muted-foreground">{t('intake.urlsHint')}</p>
              </TabsContent>

              <TabsContent value="text" className="space-y-4 pt-3">
                <div className="space-y-1.5">
                  <Label htmlFor="radar-intake-text">{t('intake.textLabel')}</Label>
                  <Textarea
                    profil="texte-long"
                    placeholder={t('intake.textPlaceholder')}
                    ref={champTexte}
                    id="radar-intake-text"
                    value={texte}
                    onChange={(e) => setTexte(e.target.value)}
                    rows={8}
                    className="min-h-40"
                    aria-describedby="radar-intake-text-hint"
                  />
                  <p id="radar-intake-text-hint" className="text-detail text-muted-foreground">{t('intake.textHint')}</p>
                </div>
                {choixDuSite}
              </TabsContent>

              <TabsContent value="captures" className="space-y-4 pt-3">
                <div className="space-y-1.5">
                  <Label htmlFor="radar-intake-captures">{t('intake.capturesLabel')}</Label>
                  <Input
                    ref={champCaptures}
                    id="radar-intake-captures"
                    type="file"
                    multiple
                    accept={CAPTURES_ACCEPT}
                    className="py-1.5"
                    aria-describedby="radar-intake-captures-hint"
                    onChange={(e) => {
                      setCaptures(Array.from(e.target.files ?? []));
                      setRefusLocal(null);
                    }}
                  />
                  <p id="radar-intake-captures-hint" className="text-detail text-muted-foreground">
                    {t('intake.capturesHint')} {t('intake.capturesSelected', { count: captures.length })}
                  </p>
                </div>
                {choixDuSite}
              </TabsContent>
            </Tabs>

            {refusLocal ? <ErrorState message={t(`intake.errors.${REFUS_LOCAL[refusLocal]}`)} /> : null}
            {mutation.isError ? <ErrorState message={messageEchec(mutation.error)} /> : null}

            {/* Toujours montée : une région vivante insérée avec son contenu n'est pas annoncée. */}
            <div role="status" aria-label={t('intake.resultsTitle')}>
            {dernier ? (
              <section className="space-y-2 rounded-xl border border-border bg-muted/40 p-3">
                <h3 className="text-detail font-medium uppercase tracking-[0.12em] text-muted-foreground">{t('intake.resultsTitle')}</h3>
                <ul className="space-y-1.5 text-sm">
                  {dernier.rows.map((row, index) => (
                    <li key={`${row.id}-${index}`} className="flex items-start gap-2">
                      {row.requeued
                        ? <RotateCcw className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                        : row.existing
                          ? <CopyCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />}
                      <span className="min-w-0">
                        <span className="text-foreground">
                          {row.requeued
                            ? t('intake.requeued', { id: row.id })
                            : row.existing ? t('intake.existing', { id: row.id }) : t('intake.created', { id: row.id })}
                        </span>
                        {dernier.urls?.[index] ? (
                          <span className="block truncate text-detail text-muted-foreground">{dernier.urls[index]}</span>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            </div>
          </div>

          <PiedDeSurface className="flex justify-end gap-2 border-t border-border p-4">
            <Button type="submit" disabled={!pret || mutation.isPending}>
              {mutation.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {mutation.isPending ? t('intake.submitting') : t('intake.submit')}
            </Button>
          </PiedDeSurface>
        </form>
      </SheetContent>
    </Sheet>
  );
}
