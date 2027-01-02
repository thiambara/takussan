'use client';

import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Loader2, Lock } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/components/ui/toast';
import {
  getNotificationPreferencesAction,
  updateNotificationPreferencesAction,
} from '@/app/actions/notification-preferences';
import {
  EVENEMENTS_DE_PREFERENCE,
  GROUPES_DE_PREFERENCES,
  GROUPE_DES_IMPOSES,
  vueDuCatalogue,
  type LigneDuCatalogue,
  type NotificationChannel,
  type NotificationPreferenceCell,
  type NotificationPreferencesResponse,
} from '@/lib/notification-preferences';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import { cn } from '@/lib/utils';

/**
 * TCK-070 — les préférences de notification, événement × canal, enregistrées à chaque case.
 *
 * TCK-2636 (maquette `app-profil` a-2, décision 7 (a) du porteur) — DEUX DESSINS d'une même donnée :
 *
 *  · sous `lg`, UNE RANGÉE PAR ÉVÉNEMENT, groupée sous son titre (les deux premiers groupes ouverts,
 *    les autres repliés sur leur résumé, contenu monté), les canaux en PUCES cochables qui
 *    passent à la ligne. La matrice de cinq colonnes ne tenait pas à 390 : la carte de chaque groupe
 *    était en `overflow-hidden`, l'en-tête « WhatsApp » commençait à x = 373 pour une carte qui
 *    s'arrêtait à 374 — le canal par défaut au Sénégal ne se réglait pas au téléphone ;
 *  · dès `lg`, LA MATRICE (elle a la place), en-têtes en français, une carte par groupe, et un cadre
 *    qui défile lui-même s'il manque de largeur (jamais `overflow-hidden`).
 *
 * Un seul des deux est monté (`useMatchesMedia`), pas deux cachés par CSS : sinon chaque case
 * existerait deux fois pour l'assistance et pour les tests.
 *
 * Icônes au trait 2 de la maquette (`stroke-2`, ADR-0106 § 2 : « trait d'icône de la maquette ») :
 * la portée de `/app` en pose 1,75 puis 1,5 par défaut.
 *
 * Une case `locked` dit pourquoi : en sous-ligne au téléphone (« SMS et WhatsApp : vérifiez votre
 * téléphone… »), en infobulle et dans le nom accessible au bureau. Deux cas se disent autrement :
 *  · `inapp_always_on` — « Appli » est toujours active : elle se dessine cochée, sans cadenas
 *    (la maquette la dessine ainsi), et ne se décoche pas ;
 *  · `channel_unavailable` — aucun envoi ne l'honorerait (TCK-588). Au téléphone la puce n'est pas
 *    proposée, et une ligne du groupe le dit (« Notification mobile : pas encore disponible. ») ; au
 *    bureau la case reste, verrouillée.
 */

const PREFS_KEY = ['notifications', 'preferences'] as const;
const CANAL_PUSH = 'push';
const RAISON_INDISPONIBLE = 'channel_unavailable';
const RAISON_TOUJOURS_ACTIVE = 'inapp_always_on';
/** `lg` (64rem) : la matrice. `matchMedia` lit le `rem` initial, 16 px, comme Tailwind. */
const REQUETE_MATRICE = '(min-width: 64rem)';
/** Groupes ouverts au chargement, au téléphone (maquette `PrefsParEvenement`, `ouverts = 2`). */
const GROUPES_OUVERTS = 2;

function cellKey(event: string, channel: string): string {
  return `${event}|${channel}`;
}

function normalizePreferencesResponse(
  next: Partial<NotificationPreferencesResponse>,
  previous?: NotificationPreferencesResponse,
): NotificationPreferencesResponse {
  return {
    preferences: Array.isArray(next.preferences)
      ? next.preferences
      : (previous?.preferences ?? []),
    events: Array.isArray(next.events) ? next.events : (previous?.events ?? []),
    channels: Array.isArray(next.channels)
      ? next.channels
      : (previous?.channels ?? ['inapp', 'email', 'push', 'sms', 'whatsapp']),
    phone_verified:
      typeof next.phone_verified === 'boolean'
        ? next.phone_verified
        : (previous?.phone_verified ?? false),
    // TCK-2864 — le catalogue survit à la réponse d'un enregistrement qui ne le porterait pas.
    catalog: Array.isArray(next.catalog) ? next.catalog : previous?.catalog,
  };
}

/**
 * TCK-2864 — les groupes tels que le compte les voit : les événements qu'il reçoit, et, en tête de
 * leur groupe, les événements imposés (« Vérification d'identité »). Un groupe vide n'est pas rendu.
 */
type GroupeVisible = {
  readonly cle: (typeof GROUPES_DE_PREFERENCES)[number]['cle'];
  readonly evenements: readonly string[];
  readonly imposes: readonly LigneDuCatalogue[];
};

function groupesVisibles(
  reglables: ReadonlySet<string> | null,
  imposes: readonly LigneDuCatalogue[],
): readonly GroupeVisible[] {
  return GROUPES_DE_PREFERENCES.map((g) => ({
    cle: g.cle,
    evenements: (g.evenements as readonly string[]).filter((e) => reglables === null || reglables.has(e)),
    imposes: imposes.filter((i) => GROUPE_DES_IMPOSES[i.event_type] === g.cle),
  })).filter((g) => g.evenements.length + g.imposes.length > 0);
}

/** Une cellule que l'utilisateur ne peut pas changer et qui n'est pas « toujours active ». */
function verrouAvecRaison(cell: NotificationPreferenceCell): boolean {
  return cell.locked && cell.reason !== RAISON_TOUJOURS_ACTIVE;
}

/**
 * TCK-2864, TCK-3875 — `personas` : celle de la coque (le profil actif) et celles des rôles dérivés du
 * compte (`personasDuCompte`). L'écran ne montre que les événements que l'une d'elles reçoit (catalogue de
 * l'API), chacun une fois ; sans persona, tous.
 */
export function NotificationPreferencesMatrix({ personas = null }: { readonly personas?: readonly string[] | null } = {}) {
  const t = useTranslations('profile.notifications');
  const tCommon = useTranslations('common.status');
  const locale = useLocale();
  const messageErreur = useMessageErreurApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const auBureau = useMatchesMedia(REQUETE_MATRICE);
  const [localError, setLocalError] = useState<string | null>(null);
  // Les deux premiers groupes ouverts, les autres repliés sur leur résumé, comme la maquette
  // (arbitrage du 2026-11-11 : la fidélité au pixel). Le contenu replié reste MONTÉ (`hidden`) :
  // chaque événement reste atteignable, à un geste, et compté (AC3).
  // TCK-2864 — les deux premiers groupes VISIBLES (ceux du compte) : `null` tant qu'aucun
  // toucher ne l'a changé.
  const [ouvertsChoisis, setOuverts] = useState<ReadonlySet<string> | null>(null);

  // Repli sur le jeton brut pour un événement que le back émettrait sans que le front ne le connaisse.
  const labelEvenement = (event: string) =>
    (EVENEMENTS_DE_PREFERENCE as readonly string[]).includes(event)
      ? t(`events.${event}`)
      : event in GROUPE_DES_IMPOSES
        ? t(`imposes.${event}`)
        : event;

  useLecturesDuServeur();
  const query = useQuery<NotificationPreferencesResponse, Error>({
    queryKey: PREFS_KEY,
    queryFn: async () => {
      const res = await getNotificationPreferencesAction();
      if (!res.ok) throw new Error(res.message);
      return res.data;
    },
  });
  useAttendreLesLectures();

  const mutation = useMutation({
    mutationFn: async (entry: {
      event_type: string;
      channel: NotificationChannel;
      enabled: boolean;
    }) => {
      const res = await updateNotificationPreferencesAction([entry]);
      if (!res.ok) throw new Error(res.message);
      return res.data;
    },
    onMutate: async (entry) => {
      await queryClient.cancelQueries({ queryKey: PREFS_KEY });
      const previous =
        queryClient.getQueryData<NotificationPreferencesResponse>(PREFS_KEY);
      if (previous) {
        queryClient.setQueryData<NotificationPreferencesResponse>(PREFS_KEY, {
          ...previous,
          preferences: previous.preferences.map((c) =>
            c.event_type === entry.event_type &&
            c.channel === entry.channel &&
            !c.locked
              ? { ...c, enabled: entry.enabled }
              : c,
          ),
        });
      }
      return { previous };
    },
    onError: (err, _entry, context) => {
      setLocalError(messageErreur(err));
      if (context?.previous) {
        queryClient.setQueryData(PREFS_KEY, context.previous);
      }
    },
    onSuccess: (data) => {
      queryClient.setQueryData<NotificationPreferencesResponse>(
        PREFS_KEY,
        (previous) => normalizePreferencesResponse(data, previous),
      );
      setLocalError(null);
      // « Enregistré » à CHAQUE changement : un toast par enregistrement, annoncé par sa région
      // vivante. Le `<p role="status">` d'avant gardait le même texte d'un enregistrement à
      // l'autre — un lecteur d'écran ne l'annonçait qu'une fois.
      toast.add({ title: t('saved'), type: 'success' });
    },
  });

  const data = query.data
    ? normalizePreferencesResponse(query.data)
    : undefined;

  const cellMap = useMemo(() => {
    const map = new Map<string, NotificationPreferenceCell>();
    if (data) {
      for (const cell of data.preferences) {
        map.set(cellKey(cell.event_type, cell.channel), cell);
      }
    }
    return map;
  }, [data]);

  // La case en cours d'enregistrement (TCK-2636, m2). Un seul envoi à la fois : pendant qu'il
  // part, les AUTRES cases n'envoient rien — et le DISENT (`aria-disabled`, voile, curseur
  // d'attente), au lieu d'avaler le toucher en silence. Pas de `disabled` : il ôterait la case
  // du parcours au clavier et ferait sauter le focus à chaque enregistrement.
  const envoiEnCours =
    mutation.isPending && mutation.variables
      ? cellKey(mutation.variables.event_type, mutation.variables.channel)
      : null;

  function toggle(cell: NotificationPreferenceCell) {
    // Une case verrouillée n'envoie rien ; un toucher pendant l'enregistrement précédent non plus,
    // mais la case le montre (`etatDEnvoi`).
    if (cell.locked || mutation.isPending) return;
    setLocalError(null);
    mutation.mutate({ event_type: cell.event_type, channel: cell.channel, enabled: !cell.enabled });
  }

  if (query.isError && !data) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {messageErreur(query.error)}
      </p>
    );
  }
  if (!data) {
    return <p className="text-sm text-muted-foreground">{tCommon('loading')}</p>;
  }

  const channels = data.channels;
  const { reglables, imposes } = vueDuCatalogue(data.catalog, personas);
  const groupes = groupesVisibles(reglables, imposes);
  const ouverts = ouvertsChoisis ?? new Set(groupes.slice(0, GROUPES_OUVERTS).map((g) => g.cle));
  // Un canal que l'API ajoute avant le dictionnaire (`whatsapp`, relevé le 2026-09-16) faisait
  // lever `MISSING_MESSAGE` et renvoyait TOUTE la page vers la frontière d'erreur du tableau de
  // bord. Le libellé retombe sur la valeur brute plutôt que de casser l'écran.
  const channelLabel = (channel: string): string => {
    const key = `channels.${channel}`;
    return t.has(key) ? t(key) : channel;
  };
  const liste = (canaux: readonly string[]) =>
    new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(canaux.map(channelLabel));
  const raisonLongue = (reason: string | undefined): string | undefined =>
    reason === RAISON_TOUJOURS_ACTIVE
      ? t('reasons.inappAlwaysOn')
      : reason === 'phone_not_verified'
        ? t('reasons.phoneNotVerified')
        : reason === RAISON_INDISPONIBLE
          ? t('reasons.channelUnavailable')
          : reason === 'phone_without_whatsapp'
            ? t('reasons.phoneWithoutWhatsapp')
            : undefined;
  const nomDeLaCase = (cell: NotificationPreferenceCell) => {
    const nom = t('toggleAria', { event: labelEvenement(cell.event_type), channel: channelLabel(cell.channel) });
    const raison = cell.locked ? raisonLongue(cell.reason) : undefined;
    return raison ? `${nom} (${raison})` : nom;
  };
  const pushToujoursIndisponible = (evenements: readonly string[]) =>
    channels.includes(CANAL_PUSH) &&
    evenements.every((e) => {
      const cell = cellMap.get(cellKey(e, CANAL_PUSH));
      return !cell || cell.reason === RAISON_INDISPONIBLE;
    });
  const displayError = localError ?? (query.error ? messageErreur(query.error) : null);

  return (
    <div className="space-y-6">
      {displayError ? (
        <p role="alert" className="text-sm text-destructive">
          {displayError}
        </p>
      ) : null}

      {!data.phone_verified ? (
        <p className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
          {t('smsDisabled')}{' '}
          <Link href="/app/profile/contact" className="font-semibold underline">
            {t('verifyPhone')}
          </Link>
        </p>
      ) : null}

      {auBureau ? (
        <Matrice
          channels={channels}
          cellMap={cellMap}
          channelLabel={channelLabel}
          labelEvenement={labelEvenement}
          nomDeLaCase={nomDeLaCase}
          raisonLongue={raisonLongue}
          onToggle={toggle}
          envoiEnCours={envoiEnCours}
          pushIndisponible={pushToujoursIndisponible(groupes.flatMap((g) => g.evenements))}
          groupes={groupes}
        />
      ) : (
        <div className="divide-y divide-border">
          {groupes.map((groupe) => (
            <GroupeEnRangees
              key={groupe.cle}
              groupe={groupe}
              ouvert={ouverts.has(groupe.cle)}
              onBasculer={() =>
                setOuverts(() => {
                  const apres = new Set(ouverts);
                  if (apres.has(groupe.cle)) apres.delete(groupe.cle);
                  else apres.add(groupe.cle);
                  return apres;
                })
              }
              channels={channels}
              cellMap={cellMap}
              channelLabel={channelLabel}
              liste={liste}
              labelEvenement={labelEvenement}
              nomDeLaCase={nomDeLaCase}
              onToggle={toggle}
              envoiEnCours={envoiEnCours}
              pushIndisponible={pushToujoursIndisponible(groupe.evenements)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface RenduCommunProps {
  readonly channels: readonly NotificationChannel[];
  readonly cellMap: ReadonlyMap<string, NotificationPreferenceCell>;
  readonly channelLabel: (channel: string) => string;
  readonly labelEvenement: (event: string) => string;
  readonly nomDeLaCase: (cell: NotificationPreferenceCell) => string;
  readonly onToggle: (cell: NotificationPreferenceCell) => void;
  /** `cellKey` de la case dont l'enregistrement part, `null` au repos (TCK-2636, m2). */
  readonly envoiEnCours: string | null;
  /** La notification mobile n'a pas de transport : elle se dit en une ligne, pas en puces mortes. */
  readonly pushIndisponible: boolean;
}

interface GroupeEnRangeesProps extends RenduCommunProps {
  readonly groupe: GroupeVisible;
  readonly ouvert: boolean;
  readonly onBasculer: () => void;
  readonly liste: (canaux: readonly string[]) => string;
}

/** Téléphone et tablette : le groupe, repliable, puis une rangée par événement. */
function GroupeEnRangees({
  groupe,
  ouvert,
  onBasculer,
  channels,
  cellMap,
  channelLabel,
  liste,
  labelEvenement,
  nomDeLaCase,
  onToggle,
  envoiEnCours,
  pushIndisponible,
}: GroupeEnRangeesProps) {
  const t = useTranslations('profile.notifications');
  const idListe = `prefs-${groupe.cle}`;
  const evenements: readonly string[] = groupe.evenements;

  // Les canaux qu'aucun envoi n'honore pour un événement (TCK-588) : pas de puce, une ligne.
  const absents = channels.filter(
    (c) =>
      !(c === CANAL_PUSH && pushIndisponible) &&
      evenements.some((e) => cellMap.get(cellKey(e, c))?.reason === RAISON_INDISPONIBLE),
  );
  const absentsPartout = absents.filter((c) =>
    evenements.every((e) => cellMap.get(cellKey(e, c))?.reason === RAISON_INDISPONIBLE),
  );
  const absentsParfois = absents.filter((c) => !absentsPartout.includes(c));
  const actifs = [...channels]
    .reverse()
    .filter((c) => evenements.some((e) => cellMap.get(cellKey(e, c))?.enabled));

  return (
    <section>
      <h2>
        <button
          type="button"
          aria-expanded={ouvert}
          aria-controls={idListe}
          onClick={onBasculer}
          className="flex min-h-14 w-full items-center gap-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-corps font-semibold text-foreground">{t(`groups.${groupe.cle}`)}</span>
            {ouvert ? null : (
              <span className="block truncate text-ui text-muted-foreground">
                {t('resume', { nombre: evenements.length + groupe.imposes.length, canaux: actifs.map(channelLabel).join(', ') })}
              </span>
            )}
          </span>
          <ChevronDown
            className={cn('size-5 flex-none stroke-2 text-muted-foreground transition-transform', ouvert && 'rotate-180')}
            aria-hidden="true"
          />
        </button>
      </h2>
      <ul id={idListe} hidden={!ouvert} className="pb-2">
        {groupe.imposes.map((impose) => (
          <RangeeImposee key={impose.event_type} impose={impose} label={labelEvenement(impose.event_type)} channelLabel={channelLabel} />
        ))}
        {evenements.map((event) => {
          const cellules = channels
            .map((c) => cellMap.get(cellKey(event, c)))
            .filter((c): c is NotificationPreferenceCell => c !== undefined && c.reason !== RAISON_INDISPONIBLE);
          const parRaison = new Map<string, string[]>();
          for (const c of cellules) {
            if (!verrouAvecRaison(c)) continue;
            const raison = c.reason ?? 'autre';
            parRaison.set(raison, [...(parRaison.get(raison) ?? []), c.channel]);
          }
          return (
            <li key={event} className="border-t border-border/60 py-3" data-evenement={event}>
              <p className="text-corps text-foreground">{labelEvenement(event)}</p>
              {cellules.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {cellules.map((cell) => (
                    <PuceDeCanal
                      key={cell.channel}
                      cell={cell}
                      nom={channelLabel(cell.channel)}
                      nomAccessible={nomDeLaCase(cell)}
                      onToggle={onToggle}
                      envoi={etatDEnvoi(cell, envoiEnCours)}
                    />
                  ))}
                </div>
              ) : null}
              {[...parRaison].map(([raison, canaux]) => (
                <p key={raison} className="mt-1.5 text-xs text-muted-foreground">
                  {raison === 'phone_not_verified'
                    ? t('verrous.phoneNotVerified', { canaux: liste(canaux) })
                    : raison === 'phone_without_whatsapp'
                      ? t('verrous.phoneWithoutWhatsapp', { canaux: liste(canaux) })
                      : t('verrous.autre', { canaux: liste(canaux) })}
                </p>
              ))}
            </li>
          );
        })}
        {pushIndisponible ? <NoteVerrou>{t('pushIndisponible')}</NoteVerrou> : null}
        {absentsPartout.length > 0 ? (
          <NoteVerrou>{t('canauxAbsents.tous', { canaux: liste(absentsPartout) })}</NoteVerrou>
        ) : null}
        {absentsParfois.length > 0 ? (
          <NoteVerrou>{t('canauxAbsents.autres', { canaux: liste(absentsParfois) })}</NoteVerrou>
        ) : null}
      </ul>
    </section>
  );
}

function NoteVerrou({ children }: { readonly children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5 border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
      <Lock className="size-3.5 flex-none stroke-2" aria-hidden="true" />
      {children}
    </li>
  );
}

/**
 * Où en est une case pendant un enregistrement (TCK-2636, m2) : celle qui part est `occupee`
 * (`aria-busy`), les autres sont `en-attente` (`aria-disabled`, voile) — elles restent au clavier
 * et le disent. Une case verrouillée garde son propre état.
 */
type EtatDEnvoi = 'repos' | 'occupee' | 'en-attente';

/**
 * Le voile des cases en attente n'apparaît qu'après 300 ms : un enregistrement local dure 250 ms
 * environ (mesuré au navigateur le 2026-11-12), et un voile immédiat faisait clignoter toute la
 * grille à chaque toucher — ce que le commentaire d'avant voulait éviter. Le retard ne vaut qu'à
 * l'entrée (la classe part avec l'état) : la grille se rallume aussitôt. `aria-disabled`, lui, est
 * immédiat.
 */
const VOILE_D_ATTENTE = 'opacity-60 delay-300';

function etatDEnvoi(cell: NotificationPreferenceCell, envoiEnCours: string | null): EtatDEnvoi {
  if (envoiEnCours === null || cell.locked) return 'repos';
  return envoiEnCours === cellKey(cell.event_type, cell.channel) ? 'occupee' : 'en-attente';
}

interface PuceDeCanalProps {
  readonly cell: NotificationPreferenceCell;
  readonly nom: string;
  readonly nomAccessible: string;
  readonly onToggle: (cell: NotificationPreferenceCell) => void;
  readonly envoi: EtatDEnvoi;
}

/**
 * La puce d'un canal (maquette `PuceCanal`) : 32 px de rendu, 44 px de cible par le pseudo-élément
 * (même mécanique que `PuceDeFiltre`). Cochée : aplat `secondary`, encre `primary-deep`, coche.
 * Verrouillée : grisée, cadenas, et elle n'envoie rien. « Appli », toujours active, reste cochée.
 */
function PuceDeCanal({ cell, nom, nomAccessible, onToggle, envoi }: PuceDeCanalProps) {
  const verrou = verrouAvecRaison(cell);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={cell.enabled}
      aria-label={nomAccessible}
      aria-busy={envoi === 'occupee' || undefined}
      aria-disabled={envoi === 'en-attente' || undefined}
      disabled={cell.locked}
      data-canal={cell.channel}
      onClick={() => onToggle(cell)}
      className={cn(
        'relative inline-flex h-8 flex-none items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-ui font-medium outline-none select-none',
        'transition-[color,background-color,border-color,box-shadow,opacity] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring',
        'before:absolute before:inset-x-0 before:top-1/2 before:h-controle before:-translate-y-1/2',
        cell.enabled ? 'border-primary/40 bg-secondary text-primary-deep' : 'border-border bg-card text-encre-douce',
        verrou && 'opacity-70',
        cell.locked && 'cursor-not-allowed',
        envoi !== 'repos' && 'cursor-wait',
        envoi === 'en-attente' && VOILE_D_ATTENTE,
      )}
    >
      {verrou ? (
        <Lock className="size-3 stroke-2" aria-hidden="true" />
      ) : envoi === 'occupee' ? (
        <Loader2 className="size-3.5 animate-spin stroke-2 motion-reduce:animate-none" aria-hidden="true" />
      ) : cell.enabled ? (
        <Check className="size-3.5 stroke-2" aria-hidden="true" />
      ) : null}
      {nom}
    </button>
  );
}

interface MatriceProps extends RenduCommunProps {
  readonly raisonLongue: (reason: string | undefined) => string | undefined;
  readonly groupes: readonly GroupeVisible[];
}

/**
 * Bureau : la matrice, une carte par groupe sous une rangée d'en-têtes commune (maquette
 * `MatricePrefs`). Chaque groupe est une table pour l'assistance — sa légende, ses en-têtes (lus,
 * non affichés : la rangée visible est commune). Sous 1280, le cadre défile, il ne rogne pas.
 */
function Matrice({
  channels,
  cellMap,
  channelLabel,
  labelEvenement,
  nomDeLaCase,
  raisonLongue,
  onToggle,
  envoiEnCours,
  pushIndisponible,
  groupes,
}: MatriceProps) {
  const t = useTranslations('profile.notifications');
  // Une colonne de 76 px par canal (sur l'échelle : la densité du bureau s'y applique), l'événement
  // prend le reste. Le nombre de canaux vient de l'API.
  const colonnes = { gridTemplateColumns: `minmax(0,1fr) repeat(${channels.length}, calc(var(--spacing) * 19))` };
  const rangee = 'grid items-center';

  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-140 gap-4">
        <div
          aria-hidden="true"
          className={cn(rangee, '-mb-1 px-4 py-2 text-xs font-medium text-muted-foreground')}
          style={colonnes}
        >
          <span>{t('eventColumn')}</span>
          {channels.map((c) => (
            <span key={c} className="text-center">
              {channelLabel(c)}
            </span>
          ))}
        </div>
        {groupes.map((groupe) => (
          <section key={groupe.cle} className="overflow-hidden rounded-xl border border-border bg-card">
            <h2 className="border-b border-border bg-muted/40 px-4 py-2.5 text-sm font-semibold text-foreground">
              {t(`groups.${groupe.cle}`)}
            </h2>
            <div role="table" aria-label={t(`groups.${groupe.cle}`)}>
              <div role="rowgroup" className="sr-only">
                <div role="row">
                  <span role="columnheader">{t('eventColumn')}</span>
                  {channels.map((c) => (
                    <span key={c} role="columnheader">
                      {channelLabel(c)}
                    </span>
                  ))}
                </div>
              </div>
              <div role="rowgroup">
                {groupe.imposes.map((impose) => (
                  <div
                    key={impose.event_type}
                    role="row"
                    data-evenement={impose.event_type}
                    className={cn(rangee, 'min-h-12 border-b border-border/60 px-4 py-1 last:border-b-0')}
                    style={colonnes}
                  >
                    <span role="rowheader" className="min-w-0 text-sm text-foreground">
                      {labelEvenement(impose.event_type)}
                      <span className="block text-xs text-muted-foreground">{t('imposeRaison')}</span>
                    </span>
                    {channels.map((channel) => (
                      <span key={channel} role="cell" className="flex justify-center">
                        {impose.channels?.includes(channel) ? (
                          <CaseImposee
                            nomAccessible={`${t('toggleAria', { event: labelEvenement(impose.event_type), channel: channelLabel(channel) })} (${t('imposeRaison')})`}
                            canal={channel}
                          />
                        ) : (
                          <span aria-hidden="true" className="text-muted-foreground">
                            —
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                ))}
                {groupe.evenements.map((event) => (
                  <div
                    key={event}
                    role="row"
                    className={cn(rangee, 'min-h-12 border-b border-border/60 px-4 py-1 last:border-b-0')}
                    style={colonnes}
                  >
                    <span role="rowheader" className="min-w-0 text-sm text-foreground">
                      {labelEvenement(event)}
                    </span>
                    {channels.map((channel) => {
                      const cell = cellMap.get(cellKey(event, channel));
                      return (
                        <span key={channel} role="cell" className="flex justify-center">
                          {cell ? (
                            <CaseDeLaMatrice
                              cell={cell}
                              nomAccessible={nomDeLaCase(cell)}
                              raison={cell.locked ? raisonLongue(cell.reason) : undefined}
                              onToggle={onToggle}
                              envoi={etatDEnvoi(cell, envoiEnCours)}
                            />
                          ) : (
                            <span aria-hidden="true" className="text-muted-foreground">
                              —
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </section>
        ))}
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="size-3.5 flex-none stroke-2" aria-hidden="true" />
          {pushIndisponible ? `${t('pushIndisponible')} ` : null}
          {t('enregistrementImmediat')}
        </p>
      </div>
    </div>
  );
}

/**
 * TCK-2864 — la case d'un canal IMPOSÉ (maquette `MatricePrefs`, `Case verrou` active) : cochée, figée,
 * en aplat `primary/35` ; elle n'envoie rien.
 */
function CaseImposee({ nomAccessible, canal }: { readonly nomAccessible: string; readonly canal: string }) {
  return (
    <span className="inline-flex size-10 cursor-not-allowed items-center justify-center rounded-md">
      <span
        role="checkbox"
        aria-checked="true"
        aria-disabled="true"
        aria-label={nomAccessible}
        data-canal={canal}
        className="inline-flex size-icone items-center justify-center rounded-case bg-primary/35 text-primary-foreground"
      >
        <Check className="size-3.5 stroke-2" aria-hidden="true" />
      </span>
    </span>
  );
}

/**
 * TCK-2864 — au téléphone, la rangée d'un événement imposé (maquette `PrefsParEvenement`, `impose`) :
 * ses canaux fixes en puces cochées, au cadenas, désactivées ; puis « Toujours envoyée : sécurité du
 * compte. ». Les autres canaux ne sont pas proposés : aucun réglage ne les ouvrirait.
 */
function RangeeImposee({
  impose,
  label,
  channelLabel,
}: {
  readonly impose: LigneDuCatalogue;
  readonly label: string;
  readonly channelLabel: (channel: string) => string;
}) {
  const t = useTranslations('profile.notifications');
  return (
    <li className="border-t border-border/60 py-3" data-evenement={impose.event_type}>
      <p className="text-corps text-foreground">{label}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {(impose.channels ?? []).map((channel) => (
          <button
            key={channel}
            type="button"
            role="checkbox"
            aria-checked="true"
            aria-label={`${t('toggleAria', { event: label, channel: channelLabel(channel) })} (${t('imposeRaison')})`}
            disabled
            data-canal={channel}
            className="relative inline-flex h-8 flex-none cursor-not-allowed items-center gap-1 whitespace-nowrap rounded-full border border-primary/40 bg-secondary px-2.5 text-ui font-medium text-primary-deep opacity-70"
          >
            <Lock className="size-3 stroke-2" aria-hidden="true" />
            {channelLabel(channel)}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">{t('imposeRaison')}</p>
    </li>
  );
}

interface CaseDeLaMatriceProps {
  readonly cell: NotificationPreferenceCell;
  readonly nomAccessible: string;
  readonly raison: string | undefined;
  readonly onToggle: (cell: NotificationPreferenceCell) => void;
  readonly envoi: EtatDEnvoi;
}

/**
 * La case : `Checkbox` du produit (18 px) dans une cible de 40 px. Verrouillée, la maquette la
 * dessine en aplat — cadenas sur `muted`, ou coche sur `primary/35` si elle est active ; « Appli »,
 * toujours active, reste une case cochée. La raison est l'infobulle et la fin du nom accessible.
 */
function CaseDeLaMatrice({ cell, nomAccessible, raison, onToggle, envoi }: CaseDeLaMatriceProps) {
  const cible = 'inline-flex size-10 items-center justify-center rounded-md';
  if (verrouAvecRaison(cell)) {
    return (
      <span className={cn(cible, 'cursor-not-allowed')} title={raison}>
        <span
          role="checkbox"
          aria-checked={cell.enabled}
          aria-disabled="true"
          aria-label={nomAccessible}
          data-canal={cell.channel}
          className={cn(
            'inline-flex size-icone items-center justify-center rounded-case',
            cell.enabled ? 'bg-primary/35 text-primary-foreground' : 'bg-muted text-muted-foreground',
          )}
        >
          {cell.enabled ? <Check className="size-3.5 stroke-2" aria-hidden="true" /> : <Lock className="size-3 stroke-2" aria-hidden="true" />}
        </span>
      </span>
    );
  }
  return (
    <label
      className={cn(
        cible,
        'transition-opacity',
        cell.locked ? 'cursor-default' : envoi === 'repos' ? 'cursor-pointer hover:bg-muted' : 'cursor-wait',
        envoi === 'en-attente' && VOILE_D_ATTENTE,
      )}
      title={raison}
    >
      <Checkbox
        checked={cell.enabled}
        aria-busy={envoi === 'occupee' || undefined}
        aria-disabled={envoi === 'en-attente' || undefined}
        // « Appli » : cochée, figée, sans le voile des cases désactivées (elle est active).
        readOnly={cell.locked}
        aria-readonly={cell.locked || undefined}
        aria-label={nomAccessible}
        data-canal={cell.channel}
        onCheckedChange={() => onToggle(cell)}
      />
    </label>
  );
}
