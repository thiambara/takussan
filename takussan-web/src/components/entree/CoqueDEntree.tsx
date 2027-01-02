'use client';

import NextLink from 'next/link';
import { X } from 'lucide-react';
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';

import { Logo } from '@/components/brand/Logo';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { fieldDensityScope } from '@/components/ui/field-density';
import { cn } from '@/lib/utils';

import { useDecalageDuClavier } from './useDecalageDuClavier';

/**
 * TCK-2598 — LA coque des écrans d'entrée : connexion (`(auth)`), onboarding, invitation, `/publish`.
 * Maquettes `app-entree-*` (approche a) : une barre qui porte l'intention et l'avancement du parcours,
 * un contenu d'une colonne, un pied collé AU-DESSUS du clavier ; au bureau, une barre de 64 px et une
 * colonne de 480 px, et l'objet de l'intention (le bien, l'agence, l'aperçu) dans un panneau voisin —
 * sans objet, pas de panneau : ni villa ni slogan.
 *
 * ⚠ **Aucun espace de libellés ici.** La coque sert quatre frontières de dictionnaire (TCK-337) ; un
 * `useTranslations` la ferait transporter à chacune. Ses libellés arrivent en props, lus par le
 * serveur (`libellesDeLaCoque`, `getTranslations` : hors de la table des espaces servis).
 *
 * Deux sources pour ce que la barre montre : les props du layout (le défaut du segment) et ce que la
 * page DÉCLARE (`<DeclarerEntree …/>`, un état de page : l'étape d'un parcours, la saisie en cours, le
 * pied collant). La déclaration l'emporte, champ par champ.
 */

export interface LibellesDeLaCoque {
  /** `common.appName` : le nom accessible de la marque, lien vers l'accueil. */
  readonly marque: string;
  readonly retourAuSite: string;
  readonly fermer: string;
  readonly quitter: string;
  /** « Étape {pas} sur {total} » — gabarit brut, complété ici. */
  readonly avancement: string;
  readonly sortie: {
    readonly titre: string;
    readonly texte: string;
    readonly partir: string;
    readonly rester: string;
  };
}

export interface DeclarationDEntree {
  /** L'intention, titre de la barre (« Publier votre bien »). */
  readonly titre?: string;
  /**
   * TCK-2604 — le titre de la seule barre du bureau (64 px), quand il diffère de celui du téléphone.
   * Absent : `titre`. TCK-2936 — sans effet avec un `panneau`, qui remplace cette barre dès 1024.
   */
  readonly titreDeBureau?: string;
  /** L'avancement du parcours ENTIER, compte compris. */
  readonly pas?: number;
  readonly total?: number;
  /**
   * TCK-2613 — « Étape 1 sur 2 » ÉCRIT à côté des pastilles (sous l'intention au téléphone), comme la barre des
   * assistants d'invité de la maquette `app-entree-assistants`. Absent : les pastilles seules, dont le libellé
   * reste le nom accessible — le texte écrit est masqué aux lecteurs d'écran, qui l'entendraient deux fois.
   */
  readonly avancementEcrit?: boolean;
  /** Une saisie existe : quitter demande confirmation. */
  readonly saisie?: boolean;
  /** Où la reprendre, dit par la confirmation (sinon le texte par défaut de la coque). */
  readonly reprise?: string;
  /**
   * Le bouton principal, collé en bas au téléphone (au-dessus du clavier), sous la colonne au bureau.
   * ⚠ Monté par la coque, HORS du `<form>` de la page : un bouton d'envoi y porte `form="<id du
   * formulaire>"`, et ne voit pas les contextes que la page monte sous la coque.
   */
  readonly pied?: ReactNode;
  /** L'objet de l'intention, en panneau voisin au bureau (dès `lg`). */
  readonly objet?: ReactNode;
  /**
   * TCK-2604 — l'en-tête du téléphone, À LA PLACE de la barre de 56 px : la photo du bien quitté
   * (176 px, `EnTeteBien`) ou la barre du bien (`BarreIntention`). Il défile avec la page — collé,
   * il mangerait la place que le clavier laisse.
   */
  readonly enTete?: ReactNode;
  /**
   * TCK-2604 — au bureau, le panneau de GAUCHE de la maquette `DeuxColonnes` : 45 % de la largeur,
   * pleine hauteur, et la barre passe dans la colonne de droite (retour à gauche, marque à droite),
   * au-dessus d'un formulaire de 400 px. Un pourcentage, jamais une piste fixe.
   * TCK-2936 — dès `lg` (1024), plus seulement dès `xl` : la maquette parle sous 1280 (sa carte porte
   * des variantes `max-lg:`), ADR-0106 § 4 s'efface devant elle. Avec un panneau, la barre de 64 px
   * n'est donc jamais rendue.
   */
  readonly panneau?: ReactNode;
  /** La pastille de retour du bureau, quand la page en dit une plus juste (« Retour à l'annonce »). */
  readonly retourBureau?: ReactNode;
  /**
   * TCK-2600 — la page remplit l'écran sous la barre (l'assistant de publication) : la coque devient
   * une boîte bornée (`h-dvh`), sans colonne ni marges, et la page gère son défilement et son pied.
   */
  readonly pleinEcran?: boolean;
  /** TCK-2600 — au bureau, avant la sortie : l'état du brouillon (« Brouillon gardé dans ce navigateur »). */
  readonly noteDeBarre?: ReactNode;
  /**
   * TCK-2601 (AC5) — la page tient une tâche à finir à côté de la barre (le panneau de compte de
   * `/publish`, au bureau, que plus aucun voile ne couvre ; ses écritures) : la sortie et la marque
   * sont inertes — `aria-disabled`, hors de la tabulation, le clic ne mène nulle part.
   */
  readonly sortieBloquee?: boolean;
  /**
   * TCK-2611 — l'objet à GAUCHE au bureau large (dès `xl`, maquette `app-entree-invitation`,
   * `DeuxColonnes`) : 1080 px au plus, l'objet en piste souple, le formulaire en colonne de 400 px à
   * droite. Sous 1280, l'objet n'est pas rendu : la page le dit elle-même dans sa colonne (l'agence qui
   * invite, au téléphone). Absent : l'objet reste à droite de la colonne, ou dessous (TCK-2598).
   */
  readonly objetAGauche?: boolean;
  /**
   * TCK-2608 — la largeur de la colonne, quand elle change d'un écran à l'autre d'une même page
   * (l'orientation : un composant client, trois écrans). L'emporte sur la prop du layout.
   *  · `portes` : 880 px dès `lg` (les trois cartes de la maquette `app-entree-orientation` a-1) ;
   *  · `volets` : 560 px dès `lg`, l'objet DESSOUS jusqu'à 1280, à DROITE dès `xl` dans 1040 px
   *    (« DeuxVolets », a-2 à a-4).
   */
  readonly largeur?: LargeurDeColonne;
  /**
   * TCK-2941 — ce que la page pose À LA PLACE de « Retour au site », à droite des deux barres (maquette
   * `app-entree-invitation` : « Aide » au téléphone, « Besoin d'aide ? » au bureau ; le compte connecté).
   * La marque reste la sortie, avec sa garde. Absent : « Retour au site ».
   */
  readonly aDroite?: { readonly telephone: ReactNode; readonly bureau: ReactNode };
  /**
   * TCK-2988 — une ligne sous l'intention, dans la barre du téléphone (le résumé de l'annonce de `/publish`,
   * maquette « L'écran économe »). Elle prend la place de « Étape N sur M » écrit.
   */
  readonly sousTitre?: ReactNode;
  /**
   * TCK-2988 — la page porte l'avancement elle-même (le pied de l'assistant de publication) : la barre du
   * téléphone ne montre pas les pastilles. Celle du bureau les garde.
   */
  readonly avancementAuPied?: boolean;
  /**
   * TCK-2988 — le brouillon est GARDÉ : partir ne perd rien. La confirmation de sortie devient la feuille du
   * bas de la maquette « L'écran économe » (dialogue centré dès `sm`) : partir est le geste principal
   * (« Reprendre plus tard »), rester le second, et `effacer` (le brouillon, puis partir) le troisième. Les
   * libellés viennent de la page, comme tout ce que la coque affiche (aucun espace de libellés ici). Absent :
   * la confirmation d'avant, qui met « Rester » en avant — partir y perdrait la saisie.
   */
  readonly sortieAvecBrouillon?: SortieAvecBrouillon;
}

export interface SortieAvecBrouillon {
  /** « Quitter la publication ? » */
  readonly titre: string;
  /** « Votre brouillon reste sur ce téléphone : vous reprendrez là où vous en êtes. » */
  readonly texte: string;
  /** « Reprendre plus tard » — le geste principal : partir. */
  readonly partir: string;
  /** « Continuer la publication » — rester. */
  readonly rester: string;
  readonly effacer?: { readonly libelle: string; readonly effacer: () => void | Promise<void> };
}

/**
 * La largeur de la colonne. `etroite`, `large`, `assistant` : les valeurs du layout (cf.
 * `CoqueDEntreeProps.largeur`) ; `portes` et `volets` (TCK-2608) : déclarées par un écran.
 */
export type LargeurDeColonne = 'etroite' | 'large' | 'assistant' | 'portes' | 'volets';

/**
 * La sortie du segment : « Retour au site » (onboarding, invitation : un lien texte à droite), ou
 * « Quitter » (`/publish` : « ✕ » à gauche au téléphone, « Quitter » à droite au bureau).
 */
export interface SortieDeLEntree {
  readonly href: string;
  readonly forme: 'retour-au-site' | 'quitter';
}

export interface CoqueDEntreeProps extends Omit<DeclarationDEntree, 'saisie' | 'reprise'> {
  readonly libelles: LibellesDeLaCoque;
  /**
   * Le retour vers la page publique quittée (`RetourAuth`, TCK-568) : la flèche unique au téléphone,
   * la pastille « ← Retour au site » au bureau. Absent : la marque ouvre la barre.
   */
  readonly retour?: { readonly telephone: ReactNode; readonly bureau: ReactNode };
  readonly sortie?: SortieDeLEntree;
  /**
   * `etroite` : la colonne de 480 px des maquettes. `large` : la largeur des assistants d'onboarding
   * d'avant (rail d'étapes et formulaires à deux colonnes), tant que leurs tickets ne les refont pas.
   * `assistant` (TCK-2613) : les assistants d'invité — `30rem` au téléphone, `40rem` de `lg` à `xl`, `67.5rem`
   * dès `xl`, où l'écran pose sa colonne voisine (les 480, 640 et 1080 px de la maquette `app-entree-assistants`).
   */
  readonly largeur?: 'etroite' | 'large' | 'assistant';
  /** Les champs à 44 px (`fieldDensityScope`), comme le panneau de connexion d'avant. */
  readonly densiteDesChamps?: boolean;
  readonly children: ReactNode;
}

type Declarer = (id: string, declaration: DeclarationDEntree | null) => void;

/** Deux contextes : qui déclare ne se re-rend pas quand la déclaration change (pas de boucle). */
const ContexteDeclarer = createContext<Declarer | null>(null);

type ClicDeSortie = (evenement: MouseEvent<HTMLAnchorElement>) => void;

/** TCK-2598 (r1) — la garde de sortie, prêtée aux liens de sortie que la page DÉCLARE (`enTete`). */
const ContexteSortie = createContext<ClicDeSortie | undefined>(undefined);

/**
 * TCK-2598 (r1) — le `onClick` d'un lien de sortie qu'une page pose elle-même dans ce qu'elle déclare
 * (la marque d'un `enTete`, qui remplace la barre de la coque au téléphone) : il passe par la même
 * confirmation que « Retour au site » quand une saisie est déclarée. À poser sur le LIEN lui-même —
 * le lien de Next navigue dans son propre gestionnaire, un parent qui écoute le clic arrive trop tard.
 * Hors de la coque : `undefined`, le lien sort sans demander.
 */
export function useClicDeSortie(): ClicDeSortie | undefined {
  return useContext(ContexteSortie);
}

function fusionner(declarations: ReadonlyMap<string, DeclarationDEntree>): DeclarationDEntree {
  const sortie: Record<string, unknown> = {};
  for (const declaration of declarations.values()) {
    for (const [cle, valeur] of Object.entries(declaration)) if (valeur !== undefined) sortie[cle] = valeur;
  }
  // TCK-2598 (r2) — la saisie est un OU : une page déclare en plusieurs endroits (l'invitation : les
  // noms et le numéro d'un côté, le mot de passe de l'autre), et un `false` posé après un `true` ne
  // doit pas l'effacer — la sortie demanderait, puis ne demanderait plus, selon l'ordre de montage.
  const saisie = [...declarations.values()].some((declaration) => declaration.saisie === true);
  if (saisie) sortie.saisie = true;
  return sortie as DeclarationDEntree;
}

/**
 * Déclare à la coque d'entrée. Ne rend rien ; hors de la coque (un test isolé), ne fait rien.
 * `useLayoutEffect` : sur une navigation douce, la barre est juste AVANT la peinture.
 */
export function DeclarerEntree(declaration: DeclarationDEntree) {
  const declarer = useContext(ContexteDeclarer);
  return declarer ? <Declarant declarer={declarer} declaration={declaration} /> : null;
}

function Declarant({ declarer, declaration }: { readonly declarer: Declarer; readonly declaration: DeclarationDEntree }) {
  const id = useId();
  // TCK-2941 — `aDroite` déclaré comme les autres champs (oublié ici, il ne parviendrait jamais à la coque).
  // TCK-2988 — `sousTitre`, `avancementAuPied`, `sortieAvecBrouillon` : déclarés comme les autres (même raison).
  const { titre, titreDeBureau, pas, total, avancementEcrit, saisie, reprise, pied, objet, enTete, panneau, retourBureau, pleinEcran, noteDeBarre, sortieBloquee, objetAGauche, largeur, aDroite, sousTitre, avancementAuPied, sortieAvecBrouillon } = declaration;
  useLayoutEffect(() => {
    declarer(id, { titre, titreDeBureau, pas, total, avancementEcrit, saisie, reprise, pied, objet, enTete, panneau, retourBureau, pleinEcran, noteDeBarre, sortieBloquee, objetAGauche, largeur, aDroite, sousTitre, avancementAuPied, sortieAvecBrouillon });
  }, [declarer, id, titre, titreDeBureau, pas, total, avancementEcrit, saisie, reprise, pied, objet, enTete, panneau, retourBureau, pleinEcran, noteDeBarre, sortieBloquee, objetAGauche, largeur, aDroite, sousTitre, avancementAuPied, sortieAvecBrouillon]);
  useLayoutEffect(() => () => declarer(id, null), [declarer, id]);
  return null;
}

/** L'avancement du parcours : une pastille par écran, la courante allongée (maquette `Pastilles`). */
export function Pastilles({ pas, total, gabarit, className }: { readonly pas: number; readonly total: number; readonly gabarit: string; readonly className?: string }) {
  const libelle = gabarit.replace('{pas}', String(pas)).replace('{total}', String(total));
  return (
    <span role="img" aria-label={libelle} className={cn('flex items-center gap-1', className)}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={cn('h-1.5 rounded-full', i + 1 === pas ? 'w-4 bg-primary' : i + 1 < pas ? 'w-1.5 bg-primary' : 'w-1.5 bg-foreground/15')}
        />
      ))}
    </span>
  );
}

/**
 * La marque, lien vers l'accueil : une SORTIE comme les autres. TCK-2598 (r1) — elle passe par la garde
 * (`auClicDeSortie`) : avec une saisie déclarée, elle demande ; bloquée (TCK-2601, AC5), le clic est
 * retenu par la garde elle-même, et le lien s'annonce désactivé, hors de la tabulation.
 */
function Marque({
  nom,
  className,
  bloquee = false,
  onClick,
}: {
  readonly nom: string;
  readonly className?: string;
  readonly bloquee?: boolean;
  readonly onClick: ClicDeSortie;
}) {
  return (
    <NextLink
      href="/"
      onClick={onClick}
      {...(bloquee ? { 'aria-disabled': true, tabIndex: -1 } : {})}
      className={cn('inline-flex rounded-md py-1 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring aria-disabled:pointer-events-none aria-disabled:opacity-50', className)}
    >
      <Logo nom={nom} />
    </NextLink>
  );
}

const CLASSES_LIEN_TEXTE =
  'inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring';
/** TCK-2601 (AC5) — une sortie inerte se voit (`sortieBloquee`). */
const CLASSES_INERTES = 'aria-disabled:pointer-events-none aria-disabled:opacity-50';

export function CoqueDEntree({
  libelles,
  retour,
  sortie,
  largeur: largeurDuLayout = 'etroite',
  densiteDesChamps = false,
  children,
  ...parDefaut
}: CoqueDEntreeProps) {
  const [declarations, setDeclarations] = useState<ReadonlyMap<string, DeclarationDEntree>>(() => new Map());
  const [declarer] = useState<Declarer>(() => (id: string, declaration: DeclarationDEntree | null) => {
    setDeclarations((avant) => {
      if (declaration === null && !avant.has(id)) return avant;
      const apres = new Map(avant);
      if (declaration === null) apres.delete(id);
      else apres.set(id, declaration);
      return apres;
    });
  });
  const declaree = fusionner(declarations);
  const titre = declaree.titre ?? parDefaut.titre;
  const titreDeBureau = declaree.titreDeBureau ?? parDefaut.titreDeBureau ?? titre;
  const pas = declaree.pas ?? parDefaut.pas;
  const total = declaree.total ?? parDefaut.total;
  const pied = declaree.pied ?? parDefaut.pied;
  const objet = declaree.objet ?? parDefaut.objet;
  const enTete = declaree.enTete ?? parDefaut.enTete;
  const panneau = declaree.panneau ?? parDefaut.panneau;
  const retourBureau = declaree.retourBureau ?? parDefaut.retourBureau ?? retour?.bureau;
  const saisie = declaree.saisie === true;
  const pleinEcran = declaree.pleinEcran === true;
  const noteDeBarre = declaree.noteDeBarre ?? null;
  const sortieBloquee = declaree.sortieBloquee === true;
  const objetAGauche = declaree.objetAGauche === true || parDefaut.objetAGauche === true;
  // TCK-2608 — la largeur déclarée par l'écran l'emporte sur celle du layout.
  const largeur = declaree.largeur ?? largeurDuLayout;
  const volets = largeur === 'volets';

  const decalage = useDecalageDuClavier();

  // La sortie retenue tant qu'on n'a pas confirmé : le lien lui-même, rejoué après « Quitter ».
  const [enAttente, setEnAttente] = useState<HTMLAnchorElement | null>(null);
  const laisserPasser = useRef(false);

  // TCK-2598 (r1) — TOUTES les sorties y passent : « Retour au site », « ✕ », « Quitter », la marque.
  function auClicDeSortie(evenement: MouseEvent<HTMLAnchorElement>) {
    if (sortieBloquee) {
      evenement.preventDefault();
      return;
    }
    if (!saisie || laisserPasser.current) return;
    if (evenement.metaKey || evenement.ctrlKey || evenement.shiftKey || evenement.altKey || evenement.button !== 0) return;
    evenement.preventDefault();
    setEnAttente(evenement.currentTarget);
  }

  // TCK-2988 — effacer (le brouillon), puis partir par le même lien. Pendant l'écriture, les gestes attendent.
  const [enEffacement, setEnEffacement] = useState(false);
  async function effacerPuisPartir() {
    const effacer = sortieAvecBrouillon?.effacer;
    if (!effacer) return;
    setEnEffacement(true);
    try {
      await effacer.effacer();
    } finally {
      setEnEffacement(false);
    }
    partir();
  }

  function partir() {
    const lien = enAttente;
    setEnAttente(null);
    if (!lien) return;
    laisserPasser.current = true;
    try {
      lien.click();
    } finally {
      laisserPasser.current = false;
    }
  }

  // TCK-2598 (r1) — la garde prêtée aux pages (`useClicDeSortie`) est une fonction STABLE qui appelle la
  // dernière : une valeur de contexte neuve à chaque rendu re-rendrait la page qui la lit, qui
  // re-déclarerait son `enTete`, qui re-rendrait la coque — une boucle sans fin.
  const derniereGarde = useRef(auClicDeSortie);
  useLayoutEffect(() => {
    derniereGarde.current = auClicDeSortie;
  });
  const [gardePretee] = useState<ClicDeSortie>(() => (evenement: MouseEvent<HTMLAnchorElement>) => derniereGarde.current(evenement));

  // La sortie garde `auClicDeSortie` (qui retient aussi le clic bloqué) : seuls l'annonce et la tabulation s'ajoutent.
  const inerte = sortieBloquee ? { 'aria-disabled': true, tabIndex: -1 } : {};
  const avancement = pas && total ? <Pastilles pas={pas} total={total} gabarit={libelles.avancement} /> : null;
  const etapeEcrite =
    (declaree.avancementEcrit === true || parDefaut.avancementEcrit === true) && pas && total
      ? libelles.avancement.replace('{pas}', String(pas)).replace('{total}', String(total))
      : null;
  // TCK-2941 — la page peut poser autre chose à cette place (« Aide », le compte connecté).
  const aDroite = declaree.aDroite ?? parDefaut.aDroite ?? null;
  const sousTitre = declaree.sousTitre ?? null;
  // TCK-2988 — l'avancement porté par la page : rien dans la barre du téléphone.
  const avancementAuTelephone = declaree.avancementAuPied === true ? null : avancement;
  const sortieAvecBrouillon = declaree.sortieAvecBrouillon ?? null;
  const retourAuSite =
    sortie?.forme === 'retour-au-site' ? (
      <NextLink href={sortie.href} onClick={auClicDeSortie} {...inerte} className={cn(CLASSES_LIEN_TEXTE, CLASSES_INERTES)}>
        {libelles.retourAuSite}
      </NextLink>
    ) : null;

  return (
    <ContexteDeclarer.Provider value={declarer}>
      <ContexteSortie.Provider value={gardePretee}>
      <div
        className={cn(
          'flex bg-background',
          pleinEcran ? 'h-dvh' : 'min-h-dvh',
          // TCK-4105 — la page déclare son en-tête photo et son panneau APRÈS l'hydratation. Le HTML du serveur leur garde
          // leur place, dite par `data-en-tete-photo` dans la page : sans elle, le formulaire sautait de 120 px au téléphone.
          'lg:has-[[data-en-tete-photo]]:not-has-[[data-panneau-d-entree]]:pl-[45%]',
          // ADR-0133 (TCK-2988) — au téléphone, pendant la saisie seulement, le cadre se cale sur la fenêtre VISIBLE :
          // le clavier d'iPhone ne réduit qu'elle, et le pied se retrouve au-dessus de lui sans un calcul. Hors saisie,
          // il reste dans le flux : une hauteur mesurée restait figée quand Chrome iOS repliait ses barres.
          pleinEcran &&
            'max-lg:saisie:fixed max-lg:saisie:inset-x-0 max-lg:saisie:top-[var(--vue-top,0px)] max-lg:saisie:z-30 max-lg:saisie:h-[var(--vue-h,100dvh)]',
        )}
        data-coque-d-entree=""
      >
        {panneau ? (
          <aside
            data-panneau-d-entree=""
            className="sticky top-0 hidden h-dvh w-[45%] flex-none self-start overflow-hidden lg:block"
          >
            {panneau}
          </aside>
        ) : null}
        <div className={cn('flex min-w-0 flex-1 flex-col', pleinEcran && 'min-h-0')}>
          {enTete ? (
            <div data-en-tete-d-entree="" className="flex-none lg:hidden">
              {enTete}
            </div>
          ) : (
            /* Téléphone : 56 px — retour, « ✕ » ou la marque ; l'intention ; l'avancement, la sortie. */
            <header
              className={cn(
                'sticky top-0 z-20 flex h-14 flex-none items-center gap-1 border-b border-border/70 bg-background px-1 lg:hidden',
                'in-[[data-coque-d-entree]:has([data-en-tete-photo])]:h-44 in-[[data-coque-d-entree]:has([data-en-tete-photo])]:bg-muted',
                // ADR-0133 — en saisie, 44 px, sans la ligne sous l'intention.
                pleinEcran && 'saisie:h-11',
              )}
            >
              {retour ? (
                retour.telephone
              ) : sortie?.forme === 'quitter' ? (
                <NextLink
                  href={sortie.href}
                  onClick={auClicDeSortie}
                  {...inerte}
                  aria-label={libelles.fermer}
                  className={cn('inline-flex size-11 flex-none items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', CLASSES_INERTES)}
                >
                  <X className="size-5" aria-hidden="true" />
                </NextLink>
              ) : (
                <Marque nom={libelles.marque} className="ml-3" bloquee={sortieBloquee} onClick={auClicDeSortie} />
              )}
              {/* L'intention au téléphone quand la barre s'ouvre sur un retour ou « ✕ » (maquettes
                  `BarreEntree`, `EnTeteFormulaire`) ; ouverte sur la marque, la barre n'a que la marque et
                  l'avancement (orientation a-0/a-1) — l'intention passe à la barre du bureau. */}
              {titre && (retour || sortie?.forme === 'quitter') ? (
                sousTitre ? (
                  // TCK-2988 — maquette « L'écran économe » : l'intention, et dessous ce qu'on est en train d'en faire.
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate text-action font-semibold">{titre}</p>
                    <p data-sous-titre-d-entree="" className="truncate text-ui text-muted-foreground tabular-nums saisie:hidden">
                      {sousTitre}
                    </p>
                  </div>
                ) : etapeEcrite ? (
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate text-action font-semibold">{titre}</p>
                    <p data-avancement-ecrit="" aria-hidden="true" className="text-ui text-muted-foreground">
                      {etapeEcrite}
                    </p>
                  </div>
                ) : (
                  <p className="min-w-0 flex-1 truncate text-action font-semibold">{titre}</p>
                )
              ) : retour ? (
                // `first:pl-3` : là où le retour ne paraît pas (vérification d'e-mail, réinitialisation,
                // retour OAuth), la marque ouvre la barre et garde la marge de la maquette.
                <span className="flex flex-1 items-center first:pl-3">
                  <Marque nom={libelles.marque} bloquee={sortieBloquee} onClick={auClicDeSortie} />
                </span>
              ) : (
                <span className="flex-1" />
              )}
              {avancementAuTelephone || retourAuSite || aDroite ? (
                <span className={cn('flex flex-none items-center gap-2', declaree.avancementAuPied === true && aDroite ? 'pr-1' : 'pr-3')}>
                  {avancementAuTelephone}
                  {aDroite ? aDroite.telephone : retourAuSite}
                </span>
              ) : null}
            </header>
          )}

          {panneau ? (
            /* Bureau à deux colonnes (`DeuxColonnes`, dès 1024 — TCK-2936) : la barre de la colonne de droite, sans filet. */
            <header className="hidden h-16 flex-none items-center justify-between px-10 lg:flex">
              {retourBureau ?? <span />}
              <Marque nom={libelles.marque} bloquee={sortieBloquee} onClick={auClicDeSortie} />
            </header>
          ) : null}
          {/* Bureau : 64 px — retour et marque ; l'intention et l'avancement au centre ; la sortie.
              Avec un panneau, jamais : la barre de la colonne de droite la remplace dès 1024 (TCK-2936). */}
          {panneau ? null : (
          <header className="sticky top-0 z-20 hidden h-16 flex-none items-center border-b border-border bg-background px-8 lg:flex">
            <div className="flex flex-1 items-center gap-5 whitespace-nowrap">
              {retourBureau ?? null}
              <Marque nom={libelles.marque} bloquee={sortieBloquee} onClick={auClicDeSortie} />
            </div>
            {titreDeBureau ? (
              /* Le titre seul se tronque : le retour et la marque gardent leur ligne (`whitespace-nowrap`), un titre long
                 ne repliait pas le titre mais la pastille « Retour à l’annonce », sur deux lignes, collée à la marque. */
              <div className="mx-6 flex min-w-0 items-center gap-3.5">
                <p className="truncate text-corps font-semibold">{titreDeBureau}</p>
                {etapeEcrite ? (
                  <span data-avancement-ecrit="" aria-hidden="true" className="flex-none text-sm text-muted-foreground">
                    {etapeEcrite}
                  </span>
                ) : null}
                {avancement}
              </div>
            ) : null}
            <div className="flex flex-1 items-center justify-end gap-4">
              {noteDeBarre}
              {sortie?.forme === 'quitter' ? (
                <NextLink
                  href={sortie.href}
                  onClick={auClicDeSortie}
                  {...inerte}
                  className={cn('inline-flex h-9 items-center justify-center rounded-full border border-input/45 bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring', CLASSES_INERTES)}
                >
                  {libelles.quitter}
                </NextLink>
              ) : aDroite ? (
                aDroite.bureau
              ) : (
                retourAuSite
              )}
            </div>
          </header>
          )}

          {pleinEcran ? (
            <main {...(densiteDesChamps ? fieldDensityScope() : {})} className="flex min-h-0 flex-1 flex-col">
              {children}
            </main>
          ) : (
          <main
            {...(densiteDesChamps ? fieldDensityScope() : {})}
            className={cn('flex-1 px-4 pb-8 pt-5', panneau ? 'lg:px-10 lg:pb-16 lg:pt-12' : 'lg:px-8 lg:pb-16 lg:pt-16', volets ? 'lg:pt-14' : null)}
          >
            {/* Sous 1280, la colonne et l'objet s'empilent : aucun panneau ne reste à côté du contenu. */}
            <div
              className={cn(
                'mx-auto w-full',
                objet && !panneau ? (objetAGauche ? 'xl:flex xl:max-w-[67.5rem] xl:items-start xl:gap-20' : 'xl:flex xl:max-w-[65rem] xl:items-start xl:gap-20') : null,
              )}
            >
              {objet && !panneau && objetAGauche ? (
                // TCK-2611 — à gauche dès 1280, absent en dessous (la page le dit dans sa colonne).
                <aside data-objet-de-l-intention="" className="hidden min-w-0 xl:block xl:flex-1">
                  {objet}
                </aside>
              ) : null}
              <div
                className={cn(
                  'mx-auto w-full',
                  largeur === 'etroite'
                    ? 'max-w-[30rem]'
                    : largeur === 'assistant'
                      ? 'max-w-[30rem] lg:max-w-[40rem] xl:max-w-[67.5rem]'
                      : largeur === 'portes'
                        ? 'max-w-[30rem] lg:max-w-[55rem]'
                        : volets
                          ? 'max-w-[30rem] lg:max-w-[35rem]'
                          : 'max-w-4xl',
                  panneau ? 'lg:max-w-[25rem]' : objet ? (objetAGauche ? 'xl:mx-0 xl:w-[25rem] xl:flex-none xl:pt-4' : volets ? 'xl:mx-0 xl:w-[35rem] xl:flex-none' : 'xl:mx-0 xl:w-[30rem] xl:flex-none') : null,
                )}
              >
                {children}
              </div>
              {objet && !panneau && !objetAGauche ? (
                <aside
                  data-objet-de-l-intention=""
                  className={cn('mx-auto mt-10 hidden w-full max-w-[30rem] lg:block xl:sticky xl:top-24 xl:mt-0 xl:max-w-none xl:min-w-0 xl:flex-1', volets ? 'lg:max-w-[35rem]' : null)}
                >
                  {objet}
                </aside>
              ) : null}
            </div>
          </main>
          )}

          {pied ? (
            // Téléphone : collé en bas, et remonté de ce que le clavier cache (`visualViewport`). Au
            // bureau, sous la colonne, dans le flux.
            <div
              data-pied-d-entree=""
              // ADR-0133 — plein écran, le cadre se cale lui-même sur la fenêtre visible pendant la saisie : le décalage
              // compterait le clavier deux fois.
              style={{ bottom: pleinEcran ? undefined : decalage }}
              className="sticky z-20 flex-none border-t border-border bg-card px-4 pb-5 pt-3 shadow-barre-collante lg:static lg:mx-auto lg:w-full lg:max-w-[30rem] lg:border-0 lg:bg-transparent lg:px-0 lg:pb-16 lg:pt-0 lg:shadow-none"
            >
              {pied}
            </div>
          ) : null}
        </div>
      </div>

      {enAttente ? (
        // TCK-2988 — la sortie, au téléphone, est une feuille du bas (maquette « L'écran économe ») : gestes pleine
        // largeur empilés, le geste sûr en tête et focalisé à l'ouverture. Dès `sm`, le dialogue centré.
        //  - brouillon gardé : partir (« Reprendre plus tard ») ne perd rien, il est en tête ; effacer est à part ;
        //  - sans brouillon : partir perd la saisie, c'est « Rester » qui est en tête, et partir se dit en rouge.
        <Dialog open onOpenChange={(ouvert) => (ouvert ? null : setEnAttente(null))}>
          <DialogContent
            showCloseButton={false}
            data-feuille-de-sortie=""
            data-sortie-avec-brouillon={sortieAvecBrouillon ? '' : undefined}
            className={cn(
              'max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0',
              'max-sm:gap-0 max-sm:rounded-none max-sm:rounded-t-3xl max-sm:bg-card max-sm:px-5 max-sm:pt-2 max-sm:pb-[max(calc(var(--spacing)*4),env(safe-area-inset-bottom))] max-sm:ring-0',
              'max-sm:data-open:slide-in-from-bottom max-sm:data-closed:slide-out-to-bottom max-sm:duration-300',
            )}
          >
            <span aria-hidden="true" className="mx-auto mb-4 block h-1 w-10 rounded-full bg-border sm:hidden" />
            <DialogHeader className="max-sm:gap-1">
              <DialogTitle className="max-sm:font-display max-sm:text-lg max-sm:font-semibold">
                {sortieAvecBrouillon ? sortieAvecBrouillon.titre : libelles.sortie.titre}
              </DialogTitle>
              <DialogDescription className="max-sm:text-ui">
                {sortieAvecBrouillon ? sortieAvecBrouillon.texte : (declaree.reprise ?? libelles.sortie.texte)}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="max-sm:mx-0 max-sm:mb-0 max-sm:mt-5 max-sm:flex-col max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0">
              {sortieAvecBrouillon ? (
                <>
                  <Button type="button" disabled={enEffacement} onClick={partir} className="max-sm:h-12 max-sm:rounded-full max-sm:text-action max-sm:font-semibold sm:order-last">
                    {sortieAvecBrouillon.partir}
                  </Button>
                  <Button type="button" variant="outline" disabled={enEffacement} onClick={() => setEnAttente(null)} className="max-sm:h-12 max-sm:rounded-full max-sm:border-input max-sm:text-action max-sm:font-semibold">
                    {sortieAvecBrouillon.rester}
                  </Button>
                  {sortieAvecBrouillon.effacer ? (
                    <Button type="button" variant="ghost" disabled={enEffacement} onClick={() => void effacerPuisPartir()} className="text-destructive max-sm:h-12 max-sm:rounded-full max-sm:text-action sm:order-first sm:mr-auto">
                      {sortieAvecBrouillon.effacer.libelle}
                    </Button>
                  ) : null}
                </>
              ) : (
                <>
                  <Button type="button" onClick={() => setEnAttente(null)} className="max-sm:h-12 max-sm:rounded-full max-sm:text-action max-sm:font-semibold sm:order-last">
                    {libelles.sortie.rester}
                  </Button>
                  <Button type="button" variant="outline" onClick={partir} className="max-sm:h-12 max-sm:rounded-full max-sm:border-0 max-sm:bg-transparent max-sm:text-action max-sm:text-destructive max-sm:shadow-none">
                    {libelles.sortie.partir}
                  </Button>
                </>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
      </ContexteSortie.Provider>
    </ContexteDeclarer.Provider>
  );
}
