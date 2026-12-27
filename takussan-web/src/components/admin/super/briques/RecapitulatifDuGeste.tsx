'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { ArrowRight, KeyRound, XIcon } from 'lucide-react';

import { PiedDeSurface } from '@/components/ui/pied-de-surface';
import { Button } from '@/components/ui/button';
import { DialogOverlay, DialogPortal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { avecGardeDoubleFacteur, codeDoubleFacteur } from '@/lib/double-facteur';
import { cn } from '@/lib/utils';

/**
 * TCK-3070 (audit 13, décision 6a) — **le récapitulatif du geste qui touche toute la plateforme** : avant de fermer
 * Takussan, de couper une IA, de rejouer une tâche d'argent, d'ouvrir une fonction à toutes les agences ou de changer
 * une règle de toutes les agences, l'opérateur lit en une phrase ce qui va se passer et pour qui (`effet`), puis prouve
 * qui il est (le step-up de l'API). Le second facteur dit QUI agit ; le récapitulatif dit CE QU'IL FAIT.
 *
 * ```tsx
 * <RecapitulatifDuGeste
 *   ouvert={ouvert}
 *   surChangementOuvert={setOuvert}
 *   titre="Programmer cette maintenance ?"
 *   effet={<p><strong>Fermer Takussan jeudi 26 nov. de 22:00 à 23:00.</strong> …</p>}
 *   libelleConfirmer="Programmer"
 *   ton="primary"
 *   surConfirmer={() => scheduleMaintenance(corps)}
 *   surSucces={() => queryClient.invalidateQueries(…)}
 * />
 * ```
 *
 * Ce que la brique tient, et que l'appelant n'a pas à refaire :
 *  · `surConfirmer` est une fonction ASYNCHRONE simple (jamais un `mutate`) : la brique l'appelle DANS
 *    `avecGardeDoubleFacteur` — un 403 `two_factor_step_up_required` ouvre la boîte de code, puis l'appel est rejoué
 *    une fois ; une preuve annulée n'affiche rien et laisse le récapitulatif ouvert ;
 *  · l'envoi : un second clic pendant l'envoi ne renvoie rien, et le dialogue ne se ferme pas pendant ;
 *  · l'erreur : lue DANS le dialogue, au-dessus des boutons, par `useMessageErreurApi` (jamais le `message` brut) ;
 *    `surErreur` rend `true` pour une erreur que l'appelant traite lui-même (le 409 « pas sûre à rejouer » de
 *    TCK-3072 change l'avertissement et le verbe, le dialogue reste ouvert et muet) ;
 *  · la fermeture : au succès seulement, après `surSucces`.
 *
 * Au bureau, un dialogue centré ; sous `md`, la même arborescence en feuille du bas (un seul dialogue restylé : la
 * phrase saisie et l'envoi en cours survivent à un changement d'orientation), boutons pleine largeur de 48 px, le pied
 * hors de la zone qui défile — le verbe reste visible.
 *
 * Ce n'est pas une confirmation générique : `effet` est obligatoire, et un verbe « Confirmer », « OK » ou « Valider »
 * est refusé (il lève hors production). `phraseARetaper` est réservée aux gestes de masse irréversibles (tout rejouer,
 * supprimer) — la garde `gestes-de-plateforme.test.ts` la refuse ailleurs. Un geste sur UN objet (bloquer un compte)
 * garde `ConfirmActionDialog`.
 */

/** Une ligne « avant → après » d'un récapitulatif de réglages. */
export interface ChangementDuGeste {
  readonly cle: string;
  readonly libelle: ReactNode;
  readonly avant: ReactNode;
  readonly apres: ReactNode;
  /** La phrase d'effet de CE changement, sous la ligne. */
  readonly effet?: ReactNode;
}

export interface RecapitulatifDuGesteProps<R = unknown> {
  readonly ouvert: boolean;
  readonly surChangementOuvert: (ouvert: boolean) => void;
  /** Le geste en verbe et objet : « Programmer cette maintenance ? », « Couper « Extraction des annonces » ? ». */
  readonly titre: ReactNode;
  /** OBLIGATOIRE : ce qui va se passer, pour qui et quand. */
  readonly effet: ReactNode;
  readonly changements?: readonly ChangementDuGeste[];
  /** Encadré d'avertissement (« Cette tâche n'est pas sûre à rejouer : … »). */
  readonly avertissement?: ReactNode;
  /** Le verbe du geste — jamais « Confirmer », « OK » ni « Valider ». */
  readonly libelleConfirmer: string;
  /**
   * Lot fidélité 5 — l'icône du verbe, AU TÉLÉPHONE seulement : la feuille de la maquette la dessine (`x` de « Annuler
   * la maintenance », f13-maintenance a-7), le dialogue du bureau jamais.
   */
  readonly icone?: ReactNode;
  /** Le bouton qui renonce (« Garder la maintenance ») ; « Annuler » par défaut. */
  readonly libelleRenoncer?: string;
  readonly ton: 'destructive' | 'primary';
  /** Gestes de masse irréversibles seulement : le verbe reste inactif tant que la phrase n'est pas retapée à l'identique. */
  readonly phraseARetaper?: string;
  /** La mutation, appelée dans `avecGardeDoubleFacteur`. */
  readonly surConfirmer: () => Promise<R>;
  /** Après le succès, avant la fermeture. */
  readonly surSucces?: (resultat: R) => void | Promise<unknown>;
  /** `true` : l'appelant a traité l'erreur, la brique n'affiche rien et reste ouverte. */
  readonly surErreur?: (erreur: unknown) => boolean;
  /** Le libellé de repli d'une erreur sans code connu. */
  readonly repliDErreur?: string;
  /** Largeur au bureau, celle de la maquette du geste (560 par défaut). */
  readonly largeur?: 520 | 540 | 560 | 600;
  // TCK-3084 — un geste qui se CHOISIT avant de se récapituler (« Changer de plan » : le plan visé).
  /** Le choix rendu AU-DESSUS du récapitulatif (une liste de plans) : l'effet se lit sous lui. */
  readonly choix?: ReactNode;
  /** Le verbe reste inactif tant que le récapitulatif n'est pas lisible (aucun plan choisi, aperçu en cours). */
  readonly confirmerInactif?: boolean;
  // TCK-3088 — « Changer le niveau » : l'état d'aujourd'hui sous le titre, et le motif SOUS le récapitulatif.
  /** Une ligne sous le titre (« Aujourd'hui : Support · coopté par … »). */
  readonly sousTitre?: ReactNode;
  /** Rendu SOUS le récapitulatif et le second facteur (le champ du motif), au-dessus de l'erreur. */
  readonly apres?: ReactNode;
}

/** Les verbes que la brique refuse : un récapitulatif n'est pas un « OK ». */
const VERBES_GENERIQUES = new Set(['confirmer', 'confirm', 'ok', 'valider', 'validate', 'oui', 'yes']);

export function estVerbeGenerique(libelle: string): boolean {
  return VERBES_GENERIQUES.has(libelle.trim().toLocaleLowerCase('fr').replace(/[.!…]+$/u, ''));
}

const LARGEURS = { 520: 'md:w-[32.5rem]', 540: 'md:w-[33.75rem]', 560: 'md:w-[35rem]', 600: 'md:w-[37.5rem]' } as const; // 600 : TCK-3084

export function RecapitulatifDuGeste<R = unknown>({
  ouvert,
  surChangementOuvert,
  titre,
  effet,
  changements,
  avertissement,
  libelleConfirmer,
  icone,
  libelleRenoncer,
  ton,
  phraseARetaper,
  surConfirmer,
  surSucces,
  surErreur,
  repliDErreur,
  largeur = 560,
  choix, // TCK-3084
  confirmerInactif = false, // TCK-3084
  sousTitre, // TCK-3088
  apres, // TCK-3088
}: RecapitulatifDuGesteProps<R>) {
  if (process.env.NODE_ENV !== 'production' && estVerbeGenerique(libelleConfirmer)) {
    throw new Error(`RecapitulatifDuGeste : « ${libelleConfirmer} » n'est pas le verbe d'un geste (TCK-3070).`);
  }
  const t = useTranslations('superAdmin.recapitulatifDuGeste');
  const messageErreur = useMessageErreurApi();
  const garde = useGardeDoubleFacteur();
  const [envoi, setEnvoi] = useState(false);
  const enCours = useRef(false);
  const [erreur, setErreur] = useState<unknown>(null);
  const [saisie, setSaisie] = useState('');
  const idSaisie = useId();

  const phraseOk = phraseARetaper === undefined || saisie === phraseARetaper;

  const changerOuvert = (o: boolean) => {
    if (!o && enCours.current) return;
    if (!o) {
      setErreur(null);
      setSaisie('');
    }
    surChangementOuvert(o);
  };

  const confirmer = async () => {
    if (enCours.current || !phraseOk || confirmerInactif) return; // TCK-3084 — confirmerInactif
    enCours.current = true;
    setEnvoi(true);
    setErreur(null);
    try {
      const resultat = await avecGardeDoubleFacteur(surConfirmer, garde);
      await surSucces?.(resultat);
      enCours.current = false;
      setSaisie('');
      surChangementOuvert(false);
    } catch (err) {
      // Une preuve annulée rend le refus d'origine : l'opérateur a renoncé, rien à lui apprendre.
      if (codeDoubleFacteur(err) === null && !surErreur?.(err)) setErreur(err);
    } finally {
      enCours.current = false;
      setEnvoi(false);
    }
  };

  return (
    <DialogPrimitive.Root open={ouvert} onOpenChange={changerOuvert}>
      <DialogPortal>
        <DialogOverlay className="max-md:bg-foreground/35" />
        <DialogPrimitive.Popup
          data-slot="recapitulatif-du-geste"
          data-testid="recapitulatif-du-geste"
          className={cn(
            'fixed z-50 flex flex-col bg-card text-card-foreground outline-none',
            // Téléphone : la feuille du bas de la maquette (`f11-pieces`), pleine largeur.
            'inset-x-0 bottom-0 max-h-[88dvh] rounded-t-2xl shadow-2xl',
            // Bureau : dialogue centré, largeur de la maquette.
            'md:inset-x-auto md:bottom-auto md:left-1/2 md:top-[4rem] md:max-h-[calc(100dvh-8rem)] md:-translate-x-1/2 md:rounded-xl md:border md:border-border',
            LARGEURS[largeur],
            'duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none',
          )}
        >
          <div className="mx-auto mt-2 h-1 w-8 flex-none rounded-full bg-border md:hidden" aria-hidden="true" />
          <div className="flex flex-none items-start gap-2 pl-4 pr-1 pt-1 md:border-b md:border-border md:py-3.5 md:pl-5 md:pr-2">
            {/* TCK-3088 — la ligne sous le titre, hors du nom accessible du dialogue */}
            {sousTitre ? (
              <div className="min-w-0 flex-1 py-2.5 md:py-0">
                <DialogPrimitive.Title className="text-titre-court font-semibold leading-normal">{titre}</DialogPrimitive.Title>
                <p className="mt-0.5 text-ui text-muted-foreground" data-testid="recapitulatif-sous-titre">{sousTitre}</p>
              </div>
            ) : (
              <DialogPrimitive.Title className="min-w-0 flex-1 py-2.5 text-titre-court font-semibold leading-normal md:py-0">
                {titre}
              </DialogPrimitive.Title>
            )}
            <DialogPrimitive.Close
              disabled={envoi}
              render={<Button variant="ghost" size="icon" className="size-11 flex-none md:size-9" />}
            >
              <XIcon className="size-5 text-foreground" aria-hidden="true" />
              <span className="sr-only">{t('fermer')}</span>
            </DialogPrimitive.Close>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-3 md:space-y-4 md:px-5 md:py-5">
            {choix ?? null /* TCK-3084 */}
            <div className="space-y-3">
              <div className="rounded-lg border border-border bg-muted/40 px-4 py-3">
                <p className="text-legende font-semibold uppercase tracking-[0.06em] text-muted-foreground">{t('surtitre')}</p>
                {/* Lot fidélité 5 — interligne 1,5 (15/22,5 au téléphone, 14/21 au bureau) : toutes les maquettes du geste (f09
                    opérateurs, f13 maintenance, IA, paramètres, santé) le mesurent ainsi, `leading-relaxed` donnait 22,8. */}
                <DialogPrimitive.Description render={<div />} className="mt-1.5 text-corps leading-normal md:text-[0.875rem]">
                  {effet}
                </DialogPrimitive.Description>
                {changements && changements.length > 0 ? (
                  <div className="mt-1 divide-y divide-border">
                    {changements.map((c) => (
                      <AvantApres key={c.cle} libelle={c.libelle} avant={c.avant} apres={c.apres} effet={c.effet} />
                    ))}
                  </div>
                ) : null}
              </div>
              {avertissement ? (
                <div className="rounded-lg border border-warning/30 bg-warning/[0.08] px-4 py-3 text-corps leading-normal text-foreground md:text-ui">
                  {avertissement}
                </div>
              ) : null}
              <SecondFacteur />
            </div>

            {phraseARetaper !== undefined ? (
              <div className="space-y-2">
                <label htmlFor={idSaisie} className="block text-xs font-semibold text-muted-foreground">
                  {t('phraseARetaper')}{' '}
                  <code className="rounded bg-muted px-1 font-mono text-foreground">{phraseARetaper}</code>
                </label>
                <Input
                  profil="confirmation"
                  id={idSaisie}
                  placeholder={phraseARetaper}
                  value={saisie}
                  onChange={(e) => setSaisie(e.target.value)}
                  data-testid="recapitulatif-phrase"
                />
              </div>
            ) : null}

            {apres ?? null /* TCK-3088 */}

            {erreur ? (
              <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                {messageErreur(erreur, repliDErreur ?? t('echec'))}
              </p>
            ) : null}
          </div>

          <PiedDeSurface centreDesMd className="flex flex-none gap-2 border-t border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:items-center md:justify-end md:px-5 md:pb-3">
            {/* Lot fidélité 5 — au téléphone, le pied de `FeuilleBas` (f11-pieces) : 44 px, 15 px, rayon `md`, chaque
                bouton à la largeur de son verbe au moins (sans `min-w-0` : « Annuler la maintenance » ne se coupe pas). */}
            <Button
              type="button"
              // Téléphone : bouton bordé, à parts égales avec le verbe ; bureau : discret, à gauche.
              variant="outline"
              className="h-11 flex-1 rounded-md px-4 text-corps md:px-bouton-x md:mr-auto md:h-controle md:flex-none md:rounded-bouton md:border-transparent md:bg-transparent md:text-bouton md:shadow-none"
              disabled={envoi}
              onClick={() => changerOuvert(false)}
            >
              {libelleRenoncer ?? t('renoncer')}
            </Button>
            <Button
              type="button"
              data-testid="recapitulatif-confirmer"
              variant={ton === 'destructive' ? 'destructive' : 'default'}
              className="h-11 flex-1 rounded-md px-4 text-corps md:px-bouton-x md:h-controle md:flex-none md:rounded-bouton md:text-bouton"
              disabled={!phraseOk || envoi || confirmerInactif /* TCK-3084 */}
              aria-busy={envoi || undefined}
              onClick={() => void confirmer()}
            >
              {icone && !envoi ? (
                <span className="inline-flex md:hidden [&_svg]:size-4" aria-hidden="true">
                  {icone}
                </span>
              ) : null}
              {envoi ? t('enCours') : libelleConfirmer}
            </Button>
          </PiedDeSurface>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </DialogPrimitive.Root>
  );
}

/** Une ligne « avant → après » : libellé, ancienne valeur barrée, nouvelle, phrase d'effet en dessous. */
export function AvantApres({
  libelle,
  avant,
  apres,
  effet,
}: {
  readonly libelle: ReactNode;
  readonly avant: ReactNode;
  readonly apres: ReactNode;
  readonly effet?: ReactNode;
}) {
  const t = useTranslations('superAdmin.recapitulatifDuGeste');
  return (
    <div className="py-2.5">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.875rem]">
        <span className="font-semibold">{libelle}</span>
        <span className="text-muted-foreground" aria-hidden="true">:</span>
        <span className="sr-only">{t('avant')}</span>
        <del className="tabular-nums text-muted-foreground decoration-foreground/30">{avant}</del>
        <ArrowRight className="size-3.5 flex-none stroke-2 text-muted-foreground" aria-hidden="true" />
        <span className="sr-only">{t('apres')}</span>
        <ins className="font-semibold tabular-nums no-underline">{apres}</ins>
      </p>
      {effet ? <p className="mt-0.5 text-ui text-muted-foreground">{effet}</p> : null}
    </div>
  );
}

/**
 * La mention du second facteur : « Un second facteur vous sera demandé. », la phrase de toutes les maquettes qui
 * dessinent le récapitulatif (f09 opérateurs, f13). Lot fidélité 5 — l'exception de TCK-3070 (« peut vous être
 * demandé », le step-up valant 10 min sur le jeton) est levée à la demande du porteur : la maquette fait foi.
 */
export function SecondFacteur({ className }: { readonly className?: string }) {
  const t = useTranslations('superAdmin.recapitulatifDuGeste');
  return (
    <p className={cn('flex items-center gap-1.5 text-detail text-muted-foreground', className)}>
      <KeyRound className="size-3.5 flex-none" strokeWidth={1.75} aria-hidden="true" />
      {t('secondFacteur')}
    </p>
  );
}
