'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheckBig, Info, Lock, Mail, Mails, MessageSquareText, RotateCcw, TriangleAlert } from 'lucide-react';

import { Geste, PageDeConsole } from '@/components/admin/super/briques';
import { StatusBadge } from '@/components/console/StatusBadge';
import { EmptyState } from '@/components/feedback';
import { DialogueDeSortie } from '@/components/forms/DialogueDeSortie';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useDemanderAvant } from '@/hooks/useDemanderAvant';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { ApiError } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { fetchNotificationTemplates, patchNotificationTemplate, previewNotificationTemplate } from '@/lib/queries/super-admin';
import { equivalentGsm, mesurerSms, type MesureSms } from '@/lib/sms-segments';
import { cn } from '@/lib/utils';
import type {
  NotificationTemplateChannel,
  NotificationTemplateDetail,
  NotificationTemplateLocale,
  NotificationTemplatesResponse,
} from '@/types/super-admin';

/**
 * TCK-3058 — « Modèles de notification » (`/super-admin/templates`) : la liste des événements ouverts à l'édition,
 * l'éditeur, et l'APERÇU VIVANT de la saisie (la prévisualisation de l'API reçoit le sujet et le corps en cours
 * d'édition, anti-rebondie à 400 ms, annulée à la frappe suivante). La portée est dite (`meta` de la liste, en codes
 * de notification), le compteur de SMS compte les caractères étendus (`@/lib/sms-segments`), et rien ne se perd sans
 * `DialogueDeSortie` (ADR-0154).
 *
 * Les gestes (Enregistrer, la bascule, « Revenir au texte par défaut ») sont ceux de `admin.notification-templates.*`,
 * route sans geste déclaré : `super_admin` seul (`<Geste geste="super_admin">`).
 */

const LOCALES: NotificationTemplateLocale[] = ['fr', 'en', 'wo'];
const CLE_DE_LA_LISTE = ['super-admin', 'notification-templates'] as const;
const CLE_DE_L_APERCU = [...CLE_DE_LA_LISTE, 'apercu'] as const;
const DELAI_DE_L_APERCU = 400;
const APOSTROPHES = new Set(['’', '‘', 'ʼ', '‚', '′']);

type Textes = NotificationTemplateDetail['templates'];
type Champ = 'subject' | 'body';

interface Selection {
  readonly event: string;
  readonly channel: NotificationTemplateChannel;
  readonly locale: NotificationTemplateLocale;
}

type ChampsSaisis = Partial<Record<NotificationTemplateLocale, Partial<Record<Champ, string>>>>;

/**
 * La saisie non enregistrée d'un couple événement × canal : les SEULS champs changés (TCK-3573, P303.07). Le reste se
 * lit dans la dernière liste reçue : une copie des trois langues renverrait l'ancien anglais d'un modèle qu'un autre
 * opérateur vient de corriger.
 */
interface Saisie {
  readonly cle: string;
  readonly textes: ChampsSaisis;
  /** `undefined` : l'état n'a pas été changé. */
  readonly isActive?: boolean;
}

const cleDe = (event: string, channel: string) => `${event}:${channel}`;

/** Les langues dont le texte saisi diffère de la dernière lecture. */
function languesModifiees(detail: NotificationTemplateDetail, textes: ChampsSaisis): NotificationTemplateLocale[] {
  return LOCALES.filter((l) => Object.entries(textes[l] ?? {}).some(([champ, valeur]) => valeur !== (detail.templates[l]?.[champ as Champ] ?? '')));
}

/** Le nombre de champs saisis qui diffèrent de la dernière lecture, toutes langues comprises. */
function champsModifies(detail: NotificationTemplateDetail, textes: ChampsSaisis): number {
  return LOCALES.flatMap((l) => Object.entries(textes[l] ?? {}).filter(([champ, valeur]) => valeur !== (detail.templates[l]?.[champ as Champ] ?? ''))).length;
}

/** Les textes affichés : la dernière lecture, sous les champs saisis. */
function textesAffiches(detail: NotificationTemplateDetail, textes: ChampsSaisis): Textes {
  return Object.fromEntries(LOCALES.map((l) => [l, { ...detail.templates[l], ...textes[l] }])) as Textes;
}

/** Une saisie qui part : les textes, l'état choisi, et la version qu'elle modifie. */
type Envoi = Pick<Saisie, 'textes' | 'isActive'> & { readonly depuis: NotificationTemplateDetail };

/**
 * P378.06 (TCK-4078) — ce qui a été retapé pendant l'envoi, un retour au texte d'avant compris. `null` : rien.
 */
function resteApresLEnvoi(saisie: Saisie, envoi: Envoi): Saisie | null {
  const { depuis } = envoi;
  const affiches = textesAffiches(depuis, saisie.textes);
  const partis = textesAffiches(depuis, envoi.textes);
  const textes: ChampsSaisis = Object.fromEntries(
    LOCALES.map((l) => [
      l,
      Object.fromEntries((['subject', 'body'] as const).filter((c) => (affiches[l][c] ?? '') !== (partis[l][c] ?? '')).map((c) => [c, affiches[l][c] ?? ''])),
    ]),
  );
  const etat = saisie.isActive ?? depuis.is_active;
  const isActive = etat === (envoi.isActive ?? depuis.is_active) ? undefined : etat;
  const rien = isActive === undefined && Object.values(textes).every((champs) => Object.keys(champs ?? {}).length === 0);
  return rien ? null : { cle: saisie.cle, textes, isActive };
}

/** Le composant client de la page : la garde de page (serveur) a déjà écarté tout autre niveau que `super_admin`. */
export function ModelesDeNotification() {
  const tPage = useTranslations('superAdmin.pages.templates');
  const t = useTranslations('superAdmin.templates');
  const queryClient = useQueryClient();
  const query = useQuery<NotificationTemplatesResponse, ApiError>({
    queryKey: CLE_DE_LA_LISTE,
    queryFn: fetchNotificationTemplates,
    staleTime: 30_000,
  });
  const items = query.data?.data ?? [];
  const meta = query.data?.meta;

  const [choix, setChoix] = useState<Selection | null>(null);
  const [saisie, setSaisie] = useState<Saisie | null>(null);
  const [enregistreA, setEnregistreA] = useState<Date | null>(null);

  const premier = items[0];
  const event = choix?.event ?? premier?.event ?? '';
  const detail = items.find((i) => i.event === event && i.channel === (choix?.channel ?? 'email'))
    ?? items.find((i) => i.event === event)
    ?? null;
  const selection: Selection | null = detail ? { event: detail.event, channel: detail.channel, locale: choix?.locale ?? 'fr' } : null;
  const cle = detail ? cleDe(detail.event, detail.channel) : '';
  const saisieCourante = saisie && saisie.cle === cle ? saisie : null;
  const modifies = detail && saisieCourante
    ? champsModifies(detail, saisieCourante.textes) + Number((saisieCourante.isActive ?? detail.is_active) !== detail.is_active)
    : 0;
  const modifie = modifies > 0;
  const { demander: demanderAvant, ...sortie } = useDemanderAvant(modifie);

  function appliquer(suivante: Selection) {
    setChoix(suivante);
    setSaisie(null);
    setEnregistreA(null);
  }

  /** Changer d'événement, de canal ou de langue : sans saisie non enregistrée, tout de suite ; sinon, on demande. */
  function demander(suivante: Selection) {
    if (selection && suivante.event === selection.event && suivante.channel === selection.channel && suivante.locale === selection.locale) return;
    demanderAvant(() => appliquer(suivante));
  }

  function remplacerDansLaListe(nouveau: NotificationTemplateDetail) {
    queryClient.setQueryData<NotificationTemplatesResponse>(CLE_DE_LA_LISTE, (avant) => avant && {
      ...avant,
      data: avant.data.map((i) => (i.event === nouveau.event && i.channel === nouveau.channel ? nouveau : i)),
    });
  }

  const description = (
    <>
      {tPage('subtitle')}
      {meta ? ` ${tPage('portee', { editable: meta.editable, total: meta.total })}` : null}
    </>
  );

  return (
    <PageDeConsole
      title={tPage('title')}
      description={description}
      lecture={{ chargement: false, erreur: query.error, donnee: query.data, onRetry: () => void query.refetch() }}
    >
      {query.isPending ? (
        <ChargementDesModeles />
      ) : detail && selection ? (
        <div
          className="grid items-start gap-4 lg:grid-cols-[13.5rem_minmax(0,1fr)] xl:grid-cols-[13.5rem_minmax(0,1fr)_minmax(18.75rem,34%)]"
          data-testid="modeles-de-notification"
        >
          <ListeDesEvenements
            items={items}
            selection={selection}
            modifie={modifie}
            autres={meta ? meta.total - meta.editable : null}
            onSelect={(e) => demander({ event: e, channel: 'email', locale: selection.locale })}
          />
          <Editeur
            key={`${cle}:${selection.locale}`}
            detail={detail}
            selection={selection}
            saisie={saisieCourante}
            modifie={modifie}
            enregistreA={enregistreA}
            channels={items.filter((i) => i.event === detail.event).map((i) => i.channel)}
            onSaisie={(textes, isActive) => setSaisie({ cle, textes, isActive })}
            onSelect={demander}
            onEnregistre={(nouveau, quand, envoi) => {
              remplacerDansLaListe(nouveau);
              const enregistre = cleDe(nouveau.event, nouveau.channel);
              // La réponse d'un modèle quitté pendant l'envoi ne touche pas à la saisie du suivant.
              setSaisie((courante) => (courante?.cle !== enregistre ? courante : envoi ? resteApresLEnvoi(courante, envoi) : null));
              if (enregistre === cle) setEnregistreA(quand);
              void queryClient.invalidateQueries({ queryKey: CLE_DE_LA_LISTE });
            }}
          />
        </div>
      ) : (
        <EmptyState icon={<Mails className="size-8" aria-hidden="true" />} title={t('empty_title')} description={t('empty_description')} />
      )}
      <DialogueDeSortie {...sortie} nombre={modifies} />
    </PageDeConsole>
  );
}

/* ──────────────────────────────────────────── Événements ──────────────────────────────────────────── */

export function ListeDesEvenements({
  items,
  selection,
  modifie,
  autres,
  onSelect,
}: {
  readonly items: NotificationTemplateDetail[];
  readonly selection: Selection;
  readonly modifie: boolean;
  /** `meta.total − meta.editable` : les codes dont le texte est fixe. `null` tant que la liste n'est pas lue. */
  readonly autres: number | null;
  readonly onSelect: (event: string) => void;
}) {
  const t = useTranslations('superAdmin.templates');
  const evenements = [...new Map(items.map((i) => [i.event, i])).values()];
  const domaines = [...new Set(evenements.map((e) => e.domain))];
  const canauxDe = (event: string) => items.filter((i) => i.event === event).map((i) => t(`canaux.${i.channel}`)).join(' · ');
  const personnaliseDe = (event: string) => items.some((i) => i.event === event && i.customized);

  return (
    <>
      {/* Téléphone et tablette : l'événement se choisit dans une liste déroulante (l'écran téléphone de la maquette). */}
      <div className="block text-sm font-medium lg:hidden">
        <span className="mb-1 block max-md:sr-only" aria-hidden="true">{t('evenement')}</span>
        <Select
          value={selection.event}
          onValueChange={(v) => { if (typeof v === 'string') onSelect(v); }}
          items={evenements.map((e) => ({ value: e.event, label: e.name }))}
        >
          <SelectTrigger className="w-full bg-card" aria-label={t('evenement')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {evenements.map((e) => (
              <SelectItem key={e.event} value={e.event}>{e.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <nav aria-label={t('eventsNav')} className="hidden overflow-hidden rounded-xl border border-border bg-card lg:block">
        {domaines.map((domaine) => (
          <div key={domaine}>
            <p className="px-3 pb-1 pt-3 text-legende font-semibold uppercase tracking-[0.06em] text-muted-foreground">{domaine}</p>
            {evenements.filter((e) => e.domain === domaine).map((e) => {
              const actif = e.event === selection.event;
              return (
                <button
                  key={e.event}
                  type="button"
                  aria-current={actif ? 'true' : undefined}
                  onClick={() => onSelect(e.event)}
                  className={cn('mx-1.5 block w-[calc(100%-var(--spacing)*3)] rounded-md px-2.5 py-2 text-left hover:bg-muted', actif && 'bg-primary/[0.08] hover:bg-primary/[0.08]')}
                >
                  <span className={cn('block text-ui', actif ? 'font-semibold' : 'font-medium')}>{e.name}</span>
                  <span className="mt-0.5 block text-legende text-muted-foreground">
                    {actif && modifie ? (
                      <span className="font-semibold text-warning">{t('modifie')}</span>
                    ) : (
                      t(personnaliseDe(e.event) ? 'personnalise' : 'defaut')
                    )}
                    {' · '}
                    {canauxDe(e.event)}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
        {autres !== null ? (
          <div className="mt-2 border-t border-border px-3 py-3" data-testid="modeles-fixes">
            <p className="flex items-center gap-1.5 text-detail font-medium text-muted-foreground">
              <Lock className="size-3.5 stroke-2" aria-hidden="true" />
              {t('autres', { count: autres })}
            </p>
            <p className="mt-2 text-legende leading-snug text-muted-foreground">{t('autresExplication')}</p>
          </div>
        ) : null}
      </nav>
    </>
  );
}

/* ──────────────────────────────────────────── Éditeur ──────────────────────────────────────────── */

function Bascule<T extends string>({
  libelle,
  options,
  valeur,
  onChange,
  className,
}: {
  readonly libelle: string;
  readonly options: readonly { valeur: T; libelle: ReactNode }[];
  readonly valeur: T;
  readonly onChange: (v: T) => void;
  readonly className?: string;
}) {
  return (
    <div role="group" aria-label={libelle} className={cn('inline-flex rounded-md bg-muted p-0.5 text-detail font-medium', className)}>
      {options.map((o) => (
        <button
          key={o.valeur}
          type="button"
          aria-pressed={o.valeur === valeur}
          onClick={() => onChange(o.valeur)}
          className={cn('inline-flex items-center gap-1 rounded-[0.3125rem] px-2.5 py-1', o.valeur === valeur ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground')}
        >
          {o.libelle}
        </button>
      ))}
    </div>
  );
}

export function Editeur({
  detail,
  selection,
  saisie,
  modifie,
  enregistreA,
  channels,
  onSaisie,
  onSelect,
  onEnregistre,
}: {
  readonly detail: NotificationTemplateDetail;
  readonly selection: Selection;
  readonly saisie: Saisie | null;
  readonly modifie: boolean;
  readonly enregistreA: Date | null;
  /** Les canaux que l'API sert pour l'événement : ceux qu'un envoi lit (TCK-1124). */
  readonly channels: NotificationTemplateChannel[];
  readonly onSaisie: (textes: ChampsSaisis, isActive: boolean | undefined) => void;
  readonly onSelect: (s: Selection) => void;
  /** `envoi` : la saisie partie ; absent quand « Revenir au texte par défaut » l'abandonne. */
  readonly onEnregistre: (detail: NotificationTemplateDetail, quand: Date, envoi?: Envoi) => void;
}) {
  const t = useTranslations('superAdmin.templates');
  const { heure } = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const queryClient = useQueryClient();
  const [erreur, setErreur] = useState<string | null>(null);
  const [revenir, setRevenir] = useState(false);
  const champSujet = useRef<HTMLInputElement>(null);
  const champCorps = useRef<HTMLTextAreaElement>(null);
  const dernierChamp = useRef<Champ>('body');

  const { locale } = selection;
  const textes = saisie?.textes ?? {};
  const templates = textesAffiches(detail, textes);
  const isActive = saisie?.isActive ?? detail.is_active;
  const courant = templates[locale];
  const email = detail.channel === 'email';

  function ecrire(champ: Champ, valeur: string) {
    // Écrire un texte, c'est vouloir l'utiliser : la bascule se rallume (AC7 — « Enregistrer » le rend personnalisé).
    const { [champ]: _, ...autres } = textes[locale] ?? {};
    // Revenu au texte lu, le champ n'est plus une saisie : il suit de nouveau les relectures.
    const deLaLangue = valeur === (detail.templates[locale][champ] ?? '') ? autres : { ...autres, [champ]: valeur };
    onSaisie({ ...textes, [locale]: deLaLangue }, isActive ? saisie?.isActive : true);
  }

  function inserer(variable: string) {
    const champ = dernierChamp.current === 'subject' && email ? 'subject' : 'body';
    const el = champ === 'subject' ? champSujet.current : champCorps.current;
    const texte = (champ === 'subject' ? courant.subject : courant.body) ?? '';
    const debut = el?.selectionStart ?? texte.length;
    const fin = el?.selectionEnd ?? texte.length;
    const morceau = `{{ ${variable} }}`;
    ecrire(champ, texte.slice(0, debut) + morceau + texte.slice(fin));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(debut + morceau.length, debut + morceau.length);
    });
  }

  // L'aperçu vivant : la saisie anti-rebondie, la requête précédente annulée dès la frappe suivante.
  const sujetSaisi = courant.subject ?? '';
  const sujetDiffere = useDebouncedValue(sujetSaisi, DELAI_DE_L_APERCU);
  const corpsDiffere = useDebouncedValue(courant.body, DELAI_DE_L_APERCU);
  const enCours = corpsDiffere !== courant.body || (email && sujetDiffere !== sujetSaisi);
  useEffect(() => {
    if (enCours) void queryClient.cancelQueries({ queryKey: CLE_DE_L_APERCU });
  }, [enCours, courant.body, sujetSaisi, queryClient]);
  const apercu = useQuery({
    queryKey: [...CLE_DE_L_APERCU, detail.event, detail.channel, locale, email ? sujetDiffere : null, corpsDiffere],
    queryFn: ({ signal }) => previewNotificationTemplate(
      detail.event,
      detail.channel,
      locale,
      email ? { subject: sujetDiffere, body: corpsDiffere } : { body: corpsDiffere },
      signal,
    ),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const rendu = apercu.data?.data;
  const mesure = detail.channel === 'sms' ? mesurerSms(rendu?.body ?? courant.body) : null;

  const enregistrer = useMutation({
    // Les langues changées seules, plus le français de la dernière lecture : l'API l'exige toujours (TCK-748).
    mutationFn: (_envoi: Envoi) => patchNotificationTemplate(detail.event, detail.channel, {
      templates: Object.fromEntries([...new Set<NotificationTemplateLocale>(['fr', ...languesModifiees(detail, textes)])].map((l) => [l, templates[l]])),
      ...(isActive !== detail.is_active ? { is_active: isActive } : {}),
    }),
    onSuccess: (reponse, envoi) => {
      setErreur(null);
      onEnregistre(reponse.data, new Date(), envoi);
    },
    onError: (err: ApiError) => setErreur(messageErreur(err)),
  });
  // « Revenir au texte par défaut » DÉSACTIVE le gabarit (le texte enregistré reste en base) : la version enregistrée,
  // pas la saisie, part avec `is_active = false` — `update` exige le corps français.
  const desactiver = useMutation({
    mutationFn: () => patchNotificationTemplate(detail.event, detail.channel, { templates: detail.templates, is_active: false }),
    onSuccess: (reponse) => {
      setErreur(null);
      setRevenir(false);
      onEnregistre(reponse.data, new Date());
    },
    onError: (err: ApiError) => {
      setRevenir(false);
      setErreur(messageErreur(err));
    },
  });

  const erreurDApercu = apercu.error ? messageErreur(apercu.error as ApiError) : null;

  return (
    <>
      {/* CLO-11 — au téléphone, l'éditeur s'empile sans cadre (maquette `console-modeles`, « l'écran téléphone fait foi pour
          l'empilement ») : le nom est déjà dans la liste d'événements, sa tête se tait. */}
      <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card max-md:overflow-visible max-md:rounded-none max-md:border-0 max-md:bg-transparent" aria-labelledby="titre-du-modele">
        <div className="flex min-h-12 flex-none flex-wrap items-center gap-3 border-b border-border px-4 py-2 max-md:sr-only">
          <h2 id="titre-du-modele" className="min-w-0 flex-1 text-corps font-semibold" title={t('cleTechnique', { cle: detail.event })}>
            {detail.name}
          </h2>
          {modifie ? (
            <StatusBadge tone="attention" label={t('modifie')} icon={<span className="size-1.5 rounded-full bg-current" aria-hidden="true" />} data-testid="etat-du-modele" />
          ) : (
            <StatusBadge tone={detail.customized ? 'info' : 'neutral'} label={t(detail.customized ? 'personnalise' : 'defaut')} data-testid="etat-du-modele" />
          )}
        </div>
        <div className="flex flex-none flex-wrap items-center gap-2 border-b border-border px-4 py-2 max-md:border-0 max-md:px-0 max-md:pt-0">
          <Bascule
            libelle={t('canal')}
            valeur={detail.channel}
            onChange={(channel) => onSelect({ ...selection, channel })}
            options={channels.map((c) => ({
              valeur: c,
              libelle: (
                <>
                  {c === 'sms' ? <MessageSquareText className="size-3.5 stroke-2" aria-hidden="true" /> : <Mail className="size-3.5 stroke-2" aria-hidden="true" />}
                  {t(`canaux.${c}`)}
                </>
              ),
            }))}
          />
          <Bascule
            libelle={t('langue')}
            className="ml-auto"
            valeur={locale}
            onChange={(l) => onSelect({ ...selection, locale: l })}
            options={LOCALES.map((l) => ({ valeur: l, libelle: t(`langues.${l}`) }))}
          />
        </div>

        <div className="space-y-4 px-4 py-4 max-md:px-0">
          {email ? (
            <label className="block text-sm font-medium">
              <span className="mb-1.5 block text-ui">{t('subject')}</span>
              <Input
                ref={champSujet}
                profil="phrase"
                placeholder={t('subjectPlaceholder')}
                value={courant.subject ?? ''}
                onFocus={() => { dernierChamp.current = 'subject'; }}
                onChange={(e) => ecrire('subject', e.target.value)}
              />
            </label>
          ) : null}
          <label className="block text-sm font-medium">
            <span className="mb-1.5 block text-ui">{email ? t('body') : t('smsBody')}</span>
            <Textarea
              ref={champCorps}
              profil="texte-long"
              placeholder={t('bodyPlaceholder')}
              rows={email ? 12 : 6}
              // `rows` ne suffit pas : le profil `texte-long` ajuste la hauteur au contenu ; le plancher garde 12 lignes
              // en e-mail et 6 en SMS (inventaire « à garder » de l'audit).
              className={email ? 'min-h-72' : 'min-h-36'}
              value={courant.body}
              aria-invalid={erreurDApercu ? true : undefined}
              aria-describedby={erreurDApercu ? 'modele-corps-erreur' : undefined}
              onFocus={() => { dernierChamp.current = 'body'; }}
              onChange={(e) => ecrire('body', e.target.value)}
            />
          </label>
          {erreurDApercu ? <p id="modele-corps-erreur" role="alert" className="text-sm text-destructive">{erreurDApercu}</p> : null}
          {mesure && mesure.segments > 1 ? (
            <AlerteSms mesure={mesure} rendu={rendu?.body ?? courant.body} onRemplacer={() => ecrire('body', Array.from(courant.body, (c) => equivalentGsm(c) ?? c).join(''))} />
          ) : null}

          <div>
            <p className="mb-1.5 text-detail text-muted-foreground">{t('variables')}</p>
            <div className="flex flex-wrap gap-1.5">
              {detail.placeholders.map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-label={t('inserer', { variable: v })}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => inserer(v)}
                  className="inline-flex h-6 items-center rounded-md border border-border bg-muted/50 px-1.5 font-mono text-legende text-encre-douce hover:bg-muted"
                >
                  {`{{ ${v} }}`}
                </button>
              ))}
            </div>
          </div>
          {/* La bascule n'a de sens que pour un texte déjà enregistré (actif ou mis de côté). */}
          {detail.customized || !detail.is_active ? (
            <Geste geste={GESTE_SUPER_ADMIN}>
              <label className="flex cursor-pointer items-center gap-3 text-sm">
                <Switch checked={isActive} onCheckedChange={(v) => onSaisie(textes, v === detail.is_active ? undefined : v)} />
                <span>{t('utiliser')}</span>
              </label>
            </Geste>
          ) : null}
          <p className="flex items-start gap-1.5 text-detail text-muted-foreground">
            <Info className="mt-px size-3.5 flex-none stroke-2" aria-hidden="true" />
            {t('wolofEnPause')}
          </p>
          {erreur ? <p role="alert" className="text-sm text-destructive">{erreur}</p> : null}
        </div>

        <div className="flex flex-none flex-wrap items-center gap-2 border-t border-border px-4 py-3 max-md:border-0 max-md:px-0">
          <span className="flex-1">
            {/* Pas pendant une saisie : le geste repartirait de la version enregistrée et la perdrait sans le dire. */}
            {detail.customized && !modifie ? (
              <Geste geste={GESTE_SUPER_ADMIN}>
                <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={() => setRevenir(true)}>
                  <RotateCcw className="size-3.5 stroke-2" aria-hidden="true" />
                  {t('revenir')}
                </Button>
              </Geste>
            ) : null}
          </span>
          {enregistreA && !modifie ? (
            <span className="inline-flex items-center gap-1.5 text-ui font-medium text-success" role="status">
              <CircleCheckBig className="size-4 stroke-2" aria-hidden="true" />
              {t('enregistreA', { heure: heure(enregistreA) })}
            </span>
          ) : null}
          <Geste geste={GESTE_SUPER_ADMIN}>
            <Button type="button" variant={modifie ? 'default' : 'outline'} disabled={!modifie || enregistrer.isPending} onClick={() => enregistrer.mutate({ textes, isActive: saisie?.isActive, depuis: detail })}>
              {t('enregistrer')}
            </Button>
          </Geste>
        </div>
      </section>

      <Apercu channel={detail.channel} rendu={rendu} mesure={mesure} destinataire={prenomDExemple(detail)} indisponible={Boolean(apercu.error) && !rendu} />

      <Dialog open={revenir} onOpenChange={(o) => !o && setRevenir(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('revenirTitre')}</DialogTitle>
            <DialogDescription>{t('revenirCorps', { nom: detail.name, canal: t(`canaux.${detail.channel}`) })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setRevenir(false)}>{t('annuler')}</Button>
            <Button type="button" onClick={() => desactiver.mutate()} disabled={desactiver.isPending}>{t('revenir')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function prenomDExemple(detail: NotificationTemplateDetail): string | null {
  const user = detail.sample_data.user as { first_name?: unknown } | undefined;
  return typeof user?.first_name === 'string' ? user.first_name : null;
}

/** L'alerte douce d'un SMS au-delà d'un segment : elle nomme le caractère étendu et propose son remplacement. */
function AlerteSms({ mesure, rendu, onRemplacer }: { readonly mesure: MesureSms; readonly rendu: string; readonly onRemplacer: () => void }) {
  const t = useTranslations('superAdmin.templates');
  const fautifs = mesure.horsAlphabet;
  const remplaçables = fautifs.length > 0 && fautifs.every((c) => equivalentGsm(c) !== null);
  const apres = remplaçables ? mesurerSms(Array.from(rendu, (c) => equivalentGsm(c) ?? c).join('')) : null;
  const cibles = [...new Set(fautifs.map((c) => equivalentGsm(c)))];
  let cause: string;
  if (fautifs.length === 0) cause = t('smsPlusieursSegments');
  else if (fautifs.length === 1) cause = APOSTROPHES.has(fautifs[0]) ? t('smsEtenduApostrophe', { c: fautifs[0] }) : t('smsEtenduCaractere', { c: fautifs[0] });
  else cause = t('smsEtenduPlusieurs', { liste: fautifs.map((c) => `« ${c} »`).join(', ') });

  return (
    <div className="flex items-start gap-2 rounded-lg bg-warning/[0.08] px-3 py-2.5 text-ui leading-snug" data-testid="alerte-sms">
      <TriangleAlert className="mt-0.5 size-4 flex-none text-warning stroke-2" aria-hidden="true" />
      <span className="flex-1">
        <strong className="font-semibold">{t('smsMesure', { caracteres: mesure.caracteres, segments: mesure.segments })}.</strong> {cause}
        {apres && apres.segments < mesure.segments ? (
          <span className="mt-1.5 flex">
            <Button type="button" variant="outline" size="sm" onClick={onRemplacer}>
              {cibles.length === 1 ? t('remplacerPar', { par: cibles[0] ?? '', segments: apres.segments }) : t('remplacerTous', { segments: apres.segments })}
            </Button>
          </span>
        ) : null}
      </span>
    </div>
  );
}

/* ──────────────────────────────────────────── Aperçu ──────────────────────────────────────────── */

function Apercu({
  channel,
  rendu,
  mesure,
  destinataire,
  indisponible,
}: {
  readonly channel: NotificationTemplateChannel;
  readonly rendu: { subject: string; body: string } | undefined;
  readonly mesure: MesureSms | null;
  readonly destinataire: string | null;
  readonly indisponible: boolean;
}) {
  const t = useTranslations('superAdmin.templates');
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-muted/30 lg:col-start-2 xl:col-start-3 xl:row-start-1" aria-labelledby="titre-de-l-apercu" data-testid="apercu">
      <div className="flex min-h-12 flex-none items-center gap-2 border-b border-border bg-card px-4 py-2">
        <h2 id="titre-de-l-apercu" className="flex-none text-onglet font-semibold">{t('apercu')}</h2>
        <span className="truncate text-detail text-muted-foreground">{t('apercuExemple')}</span>
      </div>
      <div className="p-4">
        <p className="mb-1.5 text-detail font-semibold uppercase tracking-[0.06em] text-muted-foreground">{channel === 'sms' ? t('apercuSms') : t('apercuEmail')}</p>
        {indisponible ? (
          <p className="text-sm text-muted-foreground">{t('apercuIndisponible')}</p>
        ) : !rendu ? (
          <Skeleton className="h-48 rounded-lg" aria-hidden="true" />
        ) : channel === 'sms' ? (
          <div className="mx-auto w-full max-w-[16.25rem] rounded-[1.75rem] border border-border bg-card p-3 shadow-sm">
            <p className="pb-2 text-center text-legende text-muted-foreground">{t('smsEntete')}</p>
            <div className="whitespace-pre-wrap rounded-2xl rounded-bl-md bg-muted px-3 py-2 text-ui leading-snug" data-testid="apercu-corps">{rendu.body}</div>
            {mesure ? (
              <div className="mt-3 grid grid-cols-2 gap-2 text-center text-legende">
                <span className={cn('rounded-md py-1.5', mesure.segments > 1 ? 'bg-warning/12 font-semibold text-warning' : 'bg-muted text-muted-foreground')} data-testid="apercu-segments">
                  {t('smsMesure', { caracteres: mesure.caracteres, segments: mesure.segments })}
                </span>
                <span className="rounded-md bg-muted py-1.5 text-muted-foreground">{t('smsCout', { segments: mesure.segments })}</span>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border bg-card text-ui">
            <div className="space-y-0.5 border-b border-border bg-muted/40 px-4 py-2.5 text-detail">
              <p><span className="text-muted-foreground">{t('de')}</span> <span className="font-medium">{t('expediteur')}</span></p>
              {destinataire ? <p><span className="text-muted-foreground">{t('a')}</span> {destinataire}</p> : null}
              <p className="pt-1 text-onglet font-semibold" data-testid="apercu-sujet">{rendu.subject}</p>
            </div>
            <div className="space-y-3 px-4 py-4 leading-relaxed">
              <p className="font-display text-corps font-semibold tracking-[0.14em] text-primary">{t('marque')}</p>
              <p className="whitespace-pre-wrap" data-testid="apercu-corps">{rendu.body}</p>
            </div>
          </div>
        )}
        <p className="mt-3 text-detail text-muted-foreground">{t('apercuSuit')}</p>
      </div>
    </section>
  );
}

/* ──────────────────────────────────────────── États ──────────────────────────────────────────── */

function ChargementDesModeles() {
  return (
    <div className="grid gap-4 lg:grid-cols-[13.5rem_minmax(0,1fr)] xl:grid-cols-[13.5rem_minmax(0,1fr)_minmax(18.75rem,34%)]" aria-hidden="true" data-testid="modeles-chargement">
      <div className="space-y-4 rounded-xl border border-border bg-card p-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="space-y-1.5">
            <Skeleton className="h-2.5 w-3/4" />
            <Skeleton className="h-2.5 w-1/2" />
          </div>
        ))}
      </div>
      <div className="space-y-4 rounded-xl border border-border bg-card p-4">
        <Skeleton className="h-2.5 w-1/3" />
        <Skeleton className="h-11 rounded-lg" />
        <Skeleton className="h-36 rounded-lg" />
      </div>
      <div className="space-y-3 rounded-xl border border-border bg-card p-4 lg:col-start-2 xl:col-start-3 xl:row-start-1">
        <Skeleton className="h-2.5 w-1/4" />
        <Skeleton className="h-56 rounded-lg" />
      </div>
    </div>
  );
}
