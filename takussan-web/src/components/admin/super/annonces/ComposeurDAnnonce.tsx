'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Pause, Radio } from 'lucide-react';

import { Geste } from '@/components/admin/super/briques';
import { BandeauDAnnonce, PointDeSeverite } from '@/components/announcements/GlobalAnnouncementBanner';
import { StatusBadge } from '@/components/console';
import { Button } from '@/components/ui/button';
import { DateTimePicker } from '@/components/ui/date-time-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PanneauDroit } from '@/components/ui/panneau-droit';
import { Textarea } from '@/components/ui/textarea';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import {
  createAdminAnnouncement,
  deactivateAdminAnnouncement,
  fetchAnnouncementAudience,
  patchAdminAnnouncement,
} from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';
import type { Announcement, AnnouncementAudience, AnnouncementPayload, AnnouncementServerState } from '@/types/super-admin';

import { CibleDesAgences, useAgencesCiblables } from './CibleDesAgences';
import { ConfirmationDePublication, type GesteDePublication } from './ConfirmationDePublication';
import {
  champsDeLocaleVides,
  CRITERES,
  debutAVenir,
  dupliquer,
  emptyForm,
  finProposeePour,
  partDe,
  ROLES,
  segmentDe,
  SEVERITES,
  TEXTE_CONSEILLE,
  TONS_DES_ETATS,
  toForm,
  toPayload,
  type FormState,
} from './formulaire';

/** Ce qui ouvre le composeur : une annonce neuve, une modification, ou une copie en brouillon. */
export type OuvertureDuComposeur =
  | { readonly mode: 'nouvelle' }
  | { readonly mode: 'modifier'; readonly annonce: Announcement }
  | { readonly mode: 'dupliquer'; readonly annonce: Announcement };

/** L'anti-rebond du compte d'audience, au changement du public (ticket : 400 ms). */
export const AUDIENCE_DEBOUNCE_MS = 400;

const CLE_DES_ANNONCES = ['super-admin', 'announcements'] as const;

function formulaireInitial(ouverture: OuvertureDuComposeur): FormState {
  if (ouverture.mode === 'modifier') return toForm(ouverture.annonce);
  if (ouverture.mode === 'dupliquer') return dupliquer(ouverture.annonce);
  return emptyForm();
}

/**
 * TCK-3055 — le compte de comptes que le public atteint, par `POST …/audience` (TCK-3054), anti-rebondi. Avec l'id de
 * l'annonce enregistrée, la part progressive se tire exactement ; sans lui, l'API rend une estimation (`exact: false`).
 */
function useAudience(form: FormState, annonceId: number | null) {
  const cle = JSON.stringify(segmentDe(form));
  const temporisee = useDebouncedValue(cle, AUDIENCE_DEBOUNCE_MS);
  return useQuery({
    queryKey: [...CLE_DES_ANNONCES, 'audience', temporisee, annonceId],
    queryFn: async () => (await fetchAnnouncementAudience(JSON.parse(temporisee), annonceId)).data,
    staleTime: 60_000,
    retry: false,
  });
}

interface ComposeurDAnnonceProps {
  readonly ouverture: OuvertureDuComposeur;
  readonly surFermer: () => void;
}

/**
 * TCK-3055 (audit 11 § 7, chantier C ; maquette `console-annonces` a) — **le composeur en tiroir de 560 px** : Message
 * · Sévérité · Public · Quand, puis l'aperçu du bandeau RÉEL au bureau et au téléphone.
 *
 *  · une annonce neuve est un BROUILLON (`is_active: false`), début « dès la publication », fin proposée à 7 jours ;
 *  · « Publier maintenant… » et « Programmer » enregistrent le brouillon, puis ouvrent la confirmation (le public, et
 *    l'audience comptée POUR CETTE annonce) ; seul son verbe passe l'annonce en diffusion ;
 *  · une annonce en diffusion se corrige (« Enregistrer la correction ») ou s'arrête, sans republier ; arrêtée avec une
 *    correction en cours, le tiroir reste ouvert.
 */
export function ComposeurDAnnonce({ ouverture, surFermer }: ComposeurDAnnonceProps) {
  const t = useTranslations('superAdmin.announcements');
  const tc = useTranslations('superAdmin.announcements.composeur');
  const fmt = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const queryClient = useQueryClient();
  const agences = useAgencesCiblables();

  const enregistree = ouverture.mode === 'modifier' ? ouverture.annonce : null;
  // TCK-3805 (P331.07) — arrêtée depuis ce tiroir, corrections en cours : l'état que l'API a rendu.
  const [arretee, setArretee] = useState<AnnouncementServerState | null>(null);
  const etat: AnnouncementServerState = arretee ?? enregistree?.state ?? 'draft';
  const [form, setForm] = useState<FormState>(() => formulaireInitial(ouverture));
  const [annonceId, setAnnonceId] = useState<number | null>(enregistree?.id ?? null);
  const [tente, setTente] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<GesteDePublication | null>(null);
  const [wolofOuvert, setWolofOuvert] = useState(() => form.titleWo.trim() !== '' || form.bodyWo.trim() !== '');

  const audience = useAudience(form, annonceId);
  const manquants = tente ? champsDeLocaleVides(form) : [];
  const brouillon = etat === 'draft';
  const enDiffusion = etat === 'live' || etat === 'scheduled';

  const invalider = () => {
    void queryClient.invalidateQueries({ queryKey: CLE_DES_ANNONCES });
    void queryClient.invalidateQueries({ queryKey: ['announcements', 'active'] });
  };

  const enregistrement = useMutation({
    mutationFn: (corps: AnnouncementPayload) => (annonceId ? patchAdminAnnouncement(annonceId, corps) : createAdminAnnouncement(corps)),
    onSuccess: (reponse) => {
      setAnnonceId(reponse.data.id);
      invalider();
    },
    onError: (e) => setErreur(messageErreur(e)),
  });

  const arret = useMutation({
    mutationFn: (id: number) => deactivateAdminAnnouncement(id),
    onSuccess: (reponse) => {
      invalider();
      if (JSON.stringify(form) === JSON.stringify(formulaireInitial(ouverture))) {
        surFermer();
        return;
      }
      setArretee(reponse.data.state ?? 'stopped');
      // `is_active: true` lèverait l'arrêt : enregistrer la correction ne doit pas relancer l'annonce.
      changer({ isActive: false });
    },
    onError: (e) => setErreur(messageErreur(e)),
  });

  const valide = () => {
    setTente(true);
    setErreur(null);
    return champsDeLocaleVides(form).length === 0;
  };

  /** Enregistre tel quel (brouillon, correction) et referme. */
  const enregistrer = (corps: AnnouncementPayload) => {
    if (!valide()) return;
    enregistrement.mutate(corps, { onSuccess: surFermer });
  };

  /** Enregistre en brouillon, puis ouvre la confirmation du geste. */
  const preparer = (geste: GesteDePublication) => {
    if (!valide()) return;
    enregistrement.mutate(toPayload({ ...form, isActive: false }), { onSuccess: () => setConfirmation(geste) });
  };

  const changer = (partiel: Partial<FormState>) => setForm((courant) => ({ ...courant, ...partiel }));

  const basculerPublic = (valeur: string) => {
    if (CRITERES.includes(valeur as AnnouncementAudience)) {
      const a = valeur as AnnouncementAudience;
      changer({ audiences: form.audiences.includes(a) ? form.audiences.filter((x) => x !== a) : [...form.audiences, a] });
    } else {
      changer({ roles: form.roles.includes(valeur) ? form.roles.filter((x) => x !== valeur) : [...form.roles, valeur] });
    }
  };

  const changerDebut = (startsAt: string) => {
    changer(form.finProposee ? { startsAt, endsAt: finProposeePour(startsAt) } : { startsAt });
  };

  // Le bouton d'arrêt disparaît avec la diffusion : le focus va au geste qui reste.
  const boutonEnregistrer = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (arretee && !arret.isPending) boutonEnregistrer.current?.focus();
  }, [arretee, arret.isPending]);

  const part = partDe(form);
  const tous = form.audiences.length === 0 && form.roles.length === 0;
  const inconnus = form.roles.filter((r) => !(ROLES as readonly string[]).includes(r));
  const occupe = enregistrement.isPending || arret.isPending;
  const aVenir = debutAVenir(form);
  const titre = ouverture.mode === 'modifier' ? tc('modifier') : tc('nouvelle');

  const pied = (
    <Geste geste={GESTE_SUPER_ADMIN}>
      {brouillon ? (
        // Au téléphone, « Publier maintenant… » d'abord, pleine largeur, et les deux autres dessous (maquette « Nouvelle
        // annonce », téléphone) : trois boutons sur une ligne de 390 px se coupaient (passe de fidélité du 2026-12-03).
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            className="text-encre-douce max-md:flex-1 xl:mr-auto xl:px-0"
            disabled={occupe}
            onClick={() => enregistrer(toPayload({ ...form, isActive: false }))}
          >
            {tc('enregistrerBrouillon')}
          </Button>
          <Button type="button" variant="outline" className="max-md:flex-1" disabled={occupe || !aVenir} onClick={() => preparer('programmer')}>
            {tc('programmer')}
          </Button>
          <Button type="button" className="max-md:order-first max-md:w-full" disabled={occupe || aVenir || form.titleFr.trim() === ''} onClick={() => preparer('publier')}>
            {tc('publier')}
          </Button>
        </div>
      ) : (
        <>
          {enDiffusion && annonceId ? (
            <Button
              type="button"
              variant="ghost"
              className="text-destructive hover:text-destructive xl:mr-auto xl:px-0"
              disabled={occupe}
              onClick={() => arret.mutate(annonceId)}
            >
              <Pause className="size-3.5" aria-hidden="true" />
              {tc('arreterDiffusion')}
            </Button>
          ) : null}
          <Button ref={boutonEnregistrer} type="button" disabled={occupe} onClick={() => enregistrer(toPayload(form))}>
            {etat === 'live' ? tc('enregistrerCorrection') : tc('enregistrer')}
          </Button>
        </>
      )}
    </Geste>
  );

  return (
    <>
      <PanneauDroit
        open
        onOpenChange={(ouvert) => {
          if (!ouvert) surFermer();
        }}
        formulaire
        className="xl:w-[35rem]!"
        titre={
          <span className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{titre}</span>
            <StatusBadge tone={TONS_DES_ETATS[etat]} label={t(`etats.${etat}`)} />
          </span>
        }
        pied={pied}
        data-testid="composeur-d-annonce"
      >
        {etat === 'live' && enregistree ? (
          <p className="-mx-5 -mt-5 mb-4 flex items-center gap-2 border-b border-success/20 bg-success/[0.07] px-5 py-2 text-ui max-xl:-mx-4 max-xl:mt-[-1.25rem]" role="status">
            <Radio className="size-4 flex-none text-success" aria-hidden="true" />
            {tc('noticeDiffusion', { date: fmt.jourMois(enregistree.starts_at) })}
          </p>
        ) : ouverture.mode === 'modifier' && brouillon ? (
          <p className="mb-4 rounded-lg bg-muted px-3 py-2 text-ui text-muted-foreground" role="status">{tc('noticeBrouillon')}</p>
        ) : null}

        <div className="space-y-5">
          <Bloc titre={tc('blocs.message')}>
            <div className="space-y-3">
              <Champ id="annonce-titleFr" libelle={tc('titreFr')} manquant={manquants.includes('titleFr')}>
                <Input
                  profil="phrase"
                  id="annonce-titleFr"
                  value={form.titleFr}
                  placeholder={tc('titreFrAide')}
                  aria-invalid={manquants.includes('titleFr') || undefined}
                  aria-describedby={manquants.includes('titleFr') ? 'annonce-titleFr-erreur' : undefined}
                  onChange={(e) => changer({ titleFr: e.target.value })}
                />
              </Champ>
              <Champ
                id="annonce-bodyFr"
                libelle={tc('texteFr')}
                manquant={manquants.includes('bodyFr')}
                aide={
                  <span className={cn('tabular-nums', form.bodyFr.length > TEXTE_CONSEILLE && 'font-medium text-foreground')}>
                    {tc('compteur', { count: form.bodyFr.length, max: TEXTE_CONSEILLE })}
                  </span>
                }
              >
                <Textarea
                  profil="texte-long"
                  id="annonce-bodyFr"
                  rows={3}
                  value={form.bodyFr}
                  placeholder={tc('texteFrAide')}
                  aria-invalid={manquants.includes('bodyFr') || undefined}
                  aria-describedby={manquants.includes('bodyFr') ? 'annonce-bodyFr-erreur' : undefined}
                  onChange={(e) => changer({ bodyFr: e.target.value })}
                />
              </Champ>
              <fieldset className="space-y-2">
                <legend className="mb-1.5 text-ui font-medium">{tc('anglais')}</legend>
                <Input
                  profil="phrase"
                  id="annonce-titleEn"
                  aria-label={tc('titreEn')}
                  placeholder={tc('titreFrAide')}
                  value={form.titleEn}
                  aria-invalid={manquants.includes('titleEn') || undefined}
                  aria-describedby={manquants.includes('titleEn') ? 'annonce-titleEn-erreur' : undefined}
                  onChange={(e) => changer({ titleEn: e.target.value })}
                />
                <Manquant id="annonce-titleEn" visible={manquants.includes('titleEn')} />
                <Textarea
                  profil="texte-long"
                  id="annonce-bodyEn"
                  rows={2}
                  aria-label={tc('texteEn')}
                  placeholder={tc('texteFrAide')}
                  value={form.bodyEn}
                  aria-invalid={manquants.includes('bodyEn') || undefined}
                  aria-describedby={manquants.includes('bodyEn') ? 'annonce-bodyEn-erreur' : undefined}
                  onChange={(e) => changer({ bodyEn: e.target.value })}
                />
                <Manquant id="annonce-bodyEn" visible={manquants.includes('bodyEn')} />
              </fieldset>
              {wolofOuvert ? (
                <fieldset className="space-y-2">
                  <legend className="mb-1.5 text-ui font-medium">{tc('wolof')}</legend>
                  <Input profil="phrase" aria-label={tc('titreWo')} placeholder={tc('titreFrAide')} value={form.titleWo} onChange={(e) => changer({ titleWo: e.target.value })} />
                  <Textarea profil="texte-long" rows={2} aria-label={tc('texteWo')} placeholder={tc('texteFrAide')} value={form.bodyWo} onChange={(e) => changer({ bodyWo: e.target.value })} />
                  <p className="text-detail text-muted-foreground">{tc('wolofAide')}</p>
                </fieldset>
              ) : (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-detail text-muted-foreground">
                  <span className="font-medium text-encre-douce">{tc('wolof')}</span>
                  <span className="min-w-0 flex-1">{tc('wolofAide')}</span>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setWolofOuvert(true)}>
                    {tc('wolofOuvrir')}
                  </Button>
                </div>
              )}
            </div>
          </Bloc>

          <Bloc titre={tc('blocs.severite')}>
            <div className="flex flex-wrap gap-2" role="group" aria-label={tc('blocs.severite')}>
              {SEVERITES.map((severite) => (
                <Puce key={severite} actif={form.severity === severite} sombre onClick={() => changer({ severity: severite })}>
                  <PointDeSeverite severity={severite} className="ring-1 ring-background/70" />
                  {t(`severities.${severite}`)}
                </Puce>
              ))}
            </div>
          </Bloc>

          <Bloc titre={tc('blocs.public')}>
            <div className="flex flex-wrap gap-2" role="group" aria-label={tc('blocs.public')}>
              <Puce actif={tous} onClick={() => changer({ audiences: [], roles: [] })}>{t('publics.tous')}</Puce>
              {[...CRITERES, ...ROLES, ...inconnus].map((valeur) => (
                <Puce
                  key={valeur}
                  actif={form.audiences.includes(valeur as AnnouncementAudience) || form.roles.includes(valeur)}
                  onClick={() => basculerPublic(valeur)}
                >
                  {t.has(`publics.${valeur}`) ? t(`publics.${valeur}`) : valeur}
                </Puce>
              ))}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <Label htmlFor="annonce-agences" className="mb-1.5 text-ui">{tc('agences')}</Label>
                <CibleDesAgences agencyIds={form.agencyIds} surChangement={(agencyIds) => changer({ agencyIds })} agences={agences} />
              </div>
              <Champ
                id="annonce-part"
                libelle={tc('part')}
                aide={part === undefined || part === 100 ? tc('partTout') : tc('partAide', { part })}
              >
                <Input
                  profil="entier"
                  enterKeyHint="done"
                  id="annonce-part"
                  min={0}
                  max={100}
                  placeholder="100"
                  value={form.rollout}
                  onChange={(e) => changer({ rollout: e.target.value })}
                />
              </Champ>
            </div>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 text-ui" data-testid="audience-du-composeur" aria-live="polite">
              {audience.data ? (
                <>
                  <span className="font-semibold tabular-nums">
                    {tc(audience.data.exact ? 'personnes' : 'personnesEstime', { count: audience.data.count })}
                  </span>{' '}
                  <span className="text-muted-foreground">{tc('verront', { count: audience.data.count })}</span>
                </>
              ) : audience.isError ? (
                <span className="text-muted-foreground">{tc('audienceIndisponible')}</span>
              ) : (
                <span className="text-muted-foreground">{tc('audienceCalcul')}</span>
              )}
            </p>
            {form.audiences.map((a) => (
              <p key={a} className="mt-0.5 text-detail text-muted-foreground">{tc(`${a}Aide`)}</p>
            ))}
          </Bloc>

          <Bloc titre={tc('blocs.quand')}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Champ id="annonce-debut" libelle={tc('debut')}>
                <DateTimePicker id="annonce-debut" value={form.startsAt} placeholder={tc('debutMaintenant')} onValueChange={changerDebut} />
              </Champ>
              <Champ
                id="annonce-fin"
                libelle={tc('fin')}
                aide={
                  form.endsAt ? (
                    <span className="flex flex-wrap items-center gap-x-2">
                      {form.finProposee ? <span>{tc('finAide')}</span> : null}
                      <button type="button" className="font-medium text-foreground underline-offset-2 hover:underline" onClick={() => changer({ endsAt: '', finProposee: false })}>
                        {tc('finEffacer')}
                      </button>
                    </span>
                  ) : null
                }
              >
                <DateTimePicker
                  id="annonce-fin"
                  value={form.endsAt}
                  placeholder={tc('sansFin')}
                  onValueChange={(endsAt) => changer({ endsAt, finProposee: false })}
                />
              </Champ>
            </div>
          </Bloc>

          {erreur ? <p className="text-ui text-destructive" role="alert">{erreur}</p> : null}

          <Apercu form={form} />
        </div>
      </PanneauDroit>

      <ConfirmationDePublication
        geste={confirmation}
        surChangementOuvert={(ouvert) => {
          if (!ouvert) setConfirmation(null);
        }}
        form={form}
        audience={audience.data}
        audienceEnCours={audience.isFetching}
        surConfirmer={() => {
          const id = annonceId as number;
          return patchAdminAnnouncement(
            id,
            confirmation === 'publier' ? { is_active: true, starts_at: new Date().toISOString() } : { is_active: true },
          );
        }}
        surSucces={() => {
          invalider();
          setConfirmation(null);
          surFermer();
        }}
      />
    </>
  );
}

/**
 * L'aperçu, collé au bas du tiroir (maquette) : le bandeau RÉEL (`BandeauDAnnonce`, la pièce de présentation de
 * `GlobalAnnouncementBanner`) à la sévérité choisie, au bureau et au téléphone.
 */
function Apercu({ form }: { readonly form: FormState }) {
  const tc = useTranslations('superAdmin.announcements.composeur');
  const titre = form.titleFr.trim();
  return (
    <section
      aria-label={tc('blocs.apercu')}
      data-testid="apercu-de-l-annonce"
      className="-mx-5 md:sticky md:-bottom-5 -mb-5 border-t border-border bg-muted px-5 pt-2.5 pb-3 max-xl:-mx-4 max-xl:-bottom-8 max-xl:-mb-8"
    >
      <SousTitre>{tc('blocs.apercu')}</SousTitre>
      {titre ? (
        <div className="flex gap-3">
          <div className="min-w-0 flex-1 overflow-hidden rounded-lg border border-border bg-background max-md:hidden" data-testid="apercu-bureau">
            <p className="border-b border-border bg-muted/50 px-2 py-1 text-[0.625rem] text-muted-foreground">{tc('apercuBureau')}</p>
            <div className="p-2">
              <BandeauDAnnonce apercu severity={form.severity} title={form.titleFr} body={form.bodyFr} />
              <div className="mt-2 space-y-1.5" aria-hidden="true">
                <span className="block h-2 w-2/3 rounded bg-muted" />
                <span className="block h-2 w-1/2 rounded bg-muted" />
              </div>
            </div>
          </div>
          <div className="w-[8.25rem] flex-none overflow-hidden rounded-[1.125rem] max-md:w-full border border-border bg-background p-1.5" data-testid="apercu-telephone">
            <p className="pb-1 text-center text-[0.5625rem] text-muted-foreground">{tc('apercuTelephone')}</p>
            <BandeauDAnnonce apercu compact severity={form.severity} title={form.titleFr} body="" />
            <div className="mt-1.5 space-y-1" aria-hidden="true">
              <span className="block h-1.5 w-3/4 rounded bg-muted" />
              <span className="block h-1.5 w-1/2 rounded bg-muted" />
            </div>
          </div>
        </div>
      ) : (
        <p className="rounded-lg bg-card px-3 py-3 text-center text-ui text-muted-foreground">{tc('apercuVide')}</p>
      )}
    </section>
  );
}

function SousTitre({ children }: { readonly children: ReactNode }) {
  return <p className="mb-1.5 text-detail font-semibold tracking-[0.06em] text-muted-foreground uppercase">{children}</p>;
}

function Bloc({ titre, children }: { readonly titre: string; readonly children: ReactNode }) {
  return (
    <section>
      <SousTitre>{titre}</SousTitre>
      {children}
    </section>
  );
}

function Manquant({ id, visible }: { readonly id: string; readonly visible: boolean }) {
  const tc = useTranslations('superAdmin.announcements.composeur');
  if (!visible) return null;
  return (
    <p id={`${id}-erreur`} className="text-legende text-destructive" role="alert">
      {tc('requis')}
    </p>
  );
}

function Champ({
  id,
  libelle,
  aide,
  manquant = false,
  children,
}: {
  readonly id: string;
  readonly libelle: string;
  readonly aide?: ReactNode;
  readonly manquant?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <Label htmlFor={id} className="mb-1.5 text-ui">{libelle}</Label>
      {children}
      <Manquant id={id} visible={manquant} />
      {aide ? <div className="mt-1 text-detail text-muted-foreground">{aide}</div> : null}
    </div>
  );
}

function Puce({
  actif,
  sombre = false,
  onClick,
  children,
}: {
  readonly actif: boolean;
  /** La sévérité choisie se marque en encre pleine (maquette) ; le public, en primaire. */
  readonly sombre?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={actif}
      onClick={onClick}
      className={cn(
        'inline-flex h-[1.875rem] items-center gap-1.5 rounded-full border px-3 text-ui font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
        actif
          ? sombre ? 'border-foreground bg-foreground text-background' : 'border-primary bg-primary/[0.08] text-primary-deep'
          : 'border-border bg-card text-encre-douce hover:bg-muted',
      )}
    >
      {children}
    </button>
  );
}
