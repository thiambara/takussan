'use client';

import { useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { MessagesSquare, SquarePen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  useConversation,
  useMarkConversationUnread,
  useConversationsInfinite,
  usePropertyConversation,
  type MessagingContact,
} from '@/lib/queries/conversations';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { REQUETE_DES_LG, REQUETE_DES_XL, REQUETE_SOUS_LG } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';
import { ConversationList } from './ConversationList';
import { EtatVideDeLaMessagerie } from './EtatVideDeLaMessagerie';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { ActionDEnTete } from '@/components/layout/EnTeteMobile';
import { ChatView } from './ChatView';
import { useBrouillonsParFil } from './composeur/brouillonsParFil';
import { PropertyDraftChatView } from './PropertyDraftChatView';
import { NouvelleConversation } from '@/components/dialogues-a-la-demande/NouvelleConversation';
import { BrouillonDirect } from './BrouillonDirect';
import { usePeutProposerUnGroupe } from './espaceActif';
import { ColonneDeContexte } from './ColonneDeContexte';
import { InfosDuGroupe } from './InfosDuGroupe';
import { FeuilleDuFil } from './FeuilleDuFil';
import { DialogueElargirLeFil, DialogueSignaler, type GestesDuFil } from './GestesDuFil';
import { autreParticipant } from './ConversationList';
import { useAuth } from '@/context/AuthContext';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
// TCK-2963 — la salle d'un bail ou d'une réservation : bandeau, dossier, raison de la lecture seule. Montés
// par la PAGE seule (comme la colonne de contexte) : le widget flottant n'a pas à lire bail ni réservation.
import { estUneSalle } from './salle/salle';
import { BandeauDeLaSalle } from './salle/BandeauDeLaSalle';
import { DossierDuFil } from './salle/DossierDuFil';
import { LectureSeuleDeLaSalle } from './salle/LectureSeuleDeLaSalle';
// TCK-2968 (ADR-0128 § 7) — les gestes de la boîte de pilotage, tenus par la page (jamais par le widget).
import { usePilotageDeLaBoite } from './boite/PilotageDeLaBoite';
// TCK-2973 — l'onglet « Engagements ».
import { EngagementsDeLaMessagerie } from './engagements/EngagementsDeLaMessagerie';
import { OngletsDeLaMessagerie, type OngletDeLaMessagerie } from './engagements/OngletsDeLaMessagerie';
import { relaisImpersonationActif } from '@/lib/impersonation';
import { isAgencyAdmin, isAgent } from '@/lib/roles';
import { typeDuProfilActif } from '@/lib/navigation/personas';
import { SuiviDeLaFenetre } from '@/lib/fenetre';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';

const AUCUN_ABONNEMENT = () => () => undefined;

/**
 * Le point de rupture est `lg` (TCK-501, déplacé de `md` à `lg` par TCK-505 #4), pour les classes
 * CSS (`lg:flex`) comme pour le gate JS : les deux couches doivent basculer au même pixel, sinon il
 * existe une largeur où l'une montre deux colonnes et l'autre une seule. D'où des requêtes en `rem`
 * (`seuils-d-ecran.ts`, TCK-3414) : en pixels, elles décrochaient du CSS police agrandie.
 * Dès `xl` (TCK-2860), la colonne de droite est une colonne ; entre `lg` et `xl`, un panneau superposé.
 *
 * ⚠️ Pourquoi `lg` et non `md` : entre 768 et 1023 px la coque `/app` montre déjà sa barre
 * latérale de 256 px. Une grille `320px 1fr` dans les ≈ 464 px restants laissait ≈ 150 px au
 * fil et au composeur — des bulles d'un mot par ligne, mesurées le 2026-09-02 sur tablette en
 * portrait. `md` n'est pas « bureau » dans `/app`.
 *
 * Two-pane messaging layout: conversation list on the left, active chat on
 * the right. Selection is held locally; the initial value can be seeded
 * from a `?conversation=ID` query param (TCK-274) so the floating chat
 * widget can deep-link into this page (mobile FAB, "Manage group" link).
 *
 * TCK-500 — second point d'entrée : `?property=<slug>`, posé par la fiche d'un bien EN DESSOUS
 * du point de rupture `md`, où le panneau flottant ne tient pas. La page résout elle-même le
 * bien et ouvre soit le fil existant, soit un fil qui n'existe pas encore avec son brouillon.
 *
 * ⚠️ **L'URL ne porte que le slug, jamais le texte du message.** Le brouillon est reconstruit
 * ICI, dans la locale de la page. Un `?draft=<texte>` aurait été plus simple à écrire et aurait
 * laissé n'importe qui forger un lien qui pré-remplit une phrase dans le composeur d'un tiers.
 *
 * TCK-501 — **sous le point de rupture, la page montre UNE chose à la fois** : la liste, ou la conversation
 * avec un retour vers la liste. Les deux panneaux tenaient jusque-là dans une grille
 * `320px 1fr` sans variante mobile : à 390 px de large il restait 70 px pour le fil et le
 * composeur, qui se coupaient en une colonne d'un mot par ligne.
 *
 * ⚠️ Le partage n'est PAS fait en cachant un panneau en CSS. Les deux panneaux montent chacun
 * un sondage réseau — `ConversationList` toutes les 10 s, `ChatView` toutes les 3 s — et un
 * `hidden` les laisserait tourner tous les deux sur un téléphone. Le gate est donc en JS, sur
 * la MÊME valeur de point de rupture que la classe Tailwind ci-dessus.
 */
interface MessagesPageProps {
  /** Titre et sous-titre de la page, déjà traduits par la page serveur (`dashboard.pages.messages`). */
  readonly titre: string;
  readonly sousTitre: string;
}

/**
 * Easing standard de la charte (`docs/design-guidelines.md`, « Animations standard »).
 * L'entrée n'existe que sous le point de rupture, là où la liste et la conversation se REMPLACENT :
 * au pouce, la conversation arrive du côté où l'on lit la suite, et la liste revient en fondu. Elle
 * ne joue que sur un geste (`transition`), jamais au premier rendu — après l'hydratation, `compact`
 * passe de `false` à `true` sur un élément déjà monté, et une classe d'animation posée à ce
 * moment-là la ferait jouer au chargement de la page.
 */
const ENTREE_CONVERSATION =
  'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-8 motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]';
const ENTREE_LISTE = 'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200';

export function MessagesPage({ titre, sousTitre }: MessagesPageProps) {
  const t = useTranslations('messaging');
  const searchParams = useSearchParams();
  const initialId = (() => {
    const raw = searchParams?.get('conversation');
    if (!raw) return null;
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : null;
  })();
  const propertySlug = searchParams?.get('property') || null;

  /**
   * Trois états, pas deux — et le troisième est ce que TCK-501 avait besoin d'exprimer.
   *
   *   · `undefined` — aucun choix explicite : on suit ce que l'URL a amené (`?conversation=`
   *     ou la résolution de `?property=`), brouillon compris ;
   *   · un nombre   — une conversation choisie, dans la liste ou à la naissance d'un fil ;
   *   · `null`      — « retour à la liste », qui est un choix lui aussi et doit donc l'emporter
   *     sur l'URL. Sans lui, le bouton retour d'un lien `?conversation=42` rendait la main à
   *     l'URL, qui rouvrait aussitôt la même conversation : le cul-de-sac de la contrainte 1.
   *
   * Il remplace le booléen `brouillonEcarte` : « un choix a été fait » et « le brouillon est
   * écarté » sont le même fait, et deux états pour un fait finissent par se contredire.
   */
  const [choix, setChoix] = useState<number | null | undefined>(initialId ?? undefined);
  /** TCK-2632 — « Nouvelle conversation », et la personne SANS fil qu'on y a choisie (AC4). */
  const [nouvelleOuverte, setNouvelleOuverte] = useState(false);
  const [brouillonDirect, setBrouillonDirect] = useState<MessagingContact | null>(null);
  /** Le dernier geste qui a fait passer de la liste à la conversation, ou l'inverse. */
  const [transition, setTransition] = useState<'aller' | 'retour' | null>(null);
  useLecturesDuServeur();
  const peutCreerGroupe = usePeutProposerUnGroupe();

  const { data: resolution } = usePropertyConversation(propertySlug);
  const bien = resolution?.data ?? null;

  const compact = useMatchesMedia(REQUETE_SOUS_LG);
  /**
   * TCK-4105 — pendant l'hydratation, « au bureau » n'est qu'une supposition tirée de l'agent (`EcranPresume`) : un iPad
   * s'annonce comme un Mac. L'arrivée ci-dessous ouvre un fil, et l'ouvrir le marque lu : elle attend la vraie largeur.
   */
  const bureau = useMatchesMedia(REQUETE_DES_LG);
  const largeurMesuree = useSyncExternalStore(AUCUN_ABONNEMENT, () => true, () => false);
  // La même requête que la liste sans filtre (même clé) : rien de plus ne part.
  const { data: listeSansFiltre } = useConversationsInfinite();
  const premierePage = listeSansFiltre?.pages[0];

  /**
   * TCK-2632 (AC5) — au bureau, l'arrivée ouvre le fil non lu le plus récent (à défaut, le plus
   * récent) au lieu d'un panneau vide. Un VERROU, posé une seule fois : ouvrir le fil le marque lu,
   * et la relecture de la liste toutes les 10 s changerait « le plus récent non lu » sous les yeux
   * de la personne. Jamais quand l'URL a amené un fil (`?conversation=`, `?property=`), ni après un
   * choix, ni au téléphone.
   */
  const [arrivee, setArrivee] = useState<number | null | undefined>(undefined);
  if (arrivee === undefined && largeurMesuree && bureau && premierePage) {
    const sansConsigne = choix === undefined && initialId === null && propertySlug === null;
    const fils = premierePage.data;
    setArrivee(sansConsigne ? ((fils.find((c) => (c.unread_count ?? 0) > 0) ?? fils[0])?.id ?? null) : null);
  }

  const brouillon =
    choix === undefined && bien && bien.can_message && bien.conversation_id === null ? bien : null;
  // Un choix explicite dans la liste l'emporte toujours sur ce que l'URL avait amené.
  const conversationAffichee = choix !== undefined ? choix : (bien?.conversation_id ?? arrivee ?? null);
  /** La colonne de contexte du bureau (dès `xl`), repliable depuis l'en-tête du fil. */
  const [contexteOuvert, setContexteOuvert] = useState(true);
  /**
   * TCK-2860 — entre 1024 et 1279, le contexte n'a pas la place d'une colonne : le bouton de l'en-tête
   * l'ouvre en panneau SUPERPOSÉ au fil (maquette l. 1047, « à 1024 le bouton du panneau l'ouvre »).
   * Un état à part, fermé d'office : sinon l'arrivée couvrirait le fil. Changer de fil le referme.
   */
  const large = useMatchesMedia(REQUETE_DES_XL);
  const [panneauSuperpose, setPanneauSuperpose] = useState(false);
  /** TCK-2632 (maquette a/2) — au téléphone, la feuille du fil que « ⋯ » d'un fil direct ouvre. */
  const [feuilleDuFil, setFeuilleDuFil] = useState(false);
  /** TCK-2963 — sous `xl`, la feuille du dossier d'une salle (« Dossier » du bandeau, sous-ligne de l'en-tête). */
  const [dossierOuvert, setDossierOuvert] = useState(false);
  const contexte = large
    ? { ouvert: contexteOuvert, onBasculer: () => setContexteOuvert((o) => !o) }
    : { ouvert: panneauSuperpose, onBasculer: () => setPanneauSuperpose((o) => !o) };
  /** TCK-2860 — le dialogue d'un geste du « ⋯ » (signaler, ajouter un participant à un fil direct). */
  const [dialogue, setDialogue] = useState<'signaler' | 'elargir' | null>(null);
  const { user, activeProfileId } = useAuth();
  // TCK-3795 (P331.01) — un brouillon par conversation : tenus ici, ils survivent au retour à la liste.
  const brouillons = useBrouillonsParFil();
  /**
   * TCK-2748 (AC2) — au bureau, la colonne de droite d'un fil de GROUPE est « Infos du groupe » ; celle
   * d'un fil direct reste la colonne de contexte. Le type se lit sur la conversation que `ChatView`
   * charge déjà (même clé, même requête) : rien de plus ne part. Tant qu'il est inconnu, aucune des
   * deux colonnes : l'une remplacerait l'autre sous les yeux.
   */
  const filDuBureau = bureau && !brouillonDirect && !brouillon ? conversationAffichee : null;
  const { data: detailDuFil } = useConversation(filDuBureau);
  const typeDuFil = detailDuFil?.data?.id === filDuBureau ? detailDuFil?.data?.type : undefined;
  const comptes = premierePage?.meta.counts;
  const gestesAttendus = premierePage?.meta.gestes;
  // TCK-2968 (maquette D) — « 5 gestes attendus · 14 conversations » quand l'API rend `meta.gestes`.
  const sousTitreBureau = comptes
    ? comptes.all === 0
      ? t('bureau.aucune')
      : gestesAttendus !== undefined
        ? t('boite.sousTitre', { gestes: gestesAttendus, n: comptes.all })
        : t('bureau.sousTitre', { nonLues: comptes.unread, total: comptes.all })
    : sousTitre;
  const panneauOuvert = brouillonDirect !== null || brouillon !== null || conversationAffichee !== null;
  const afficheListe = !compact || !panneauOuvert;
  const affichePanneau = !compact || panneauOuvert;
  /** Le retour n'existe que là où il a un sens : au-dessus de `lg`, la liste n'a jamais disparu. */
  const quitterLeFil = () => {
    setTransition('retour');
    setBrouillonDirect(null);
    setChoix(null);
  };
  const retourALaListe = compact ? quitterLeFil : undefined;

  function choisir(id: number): void {
    setBrouillonDirect(null);
    setPanneauSuperpose(false);
    setDossierOuvert(false);
    setChoix(id);
  }

  function ouvrirUnBrouillon(personne: MessagingContact): void {
    setTransition('aller');
    setBrouillonDirect(personne);
  }

  const ouvrirNouvelle = () => setNouvelleOuverte(true);

  function ouvrirDepuisLaListe(id: number): void {
    setTransition('aller');
    choisir(id);
  }

  /**
   * TCK-2860 — les gestes du « ⋯ » du fil ouvert. « Ajouter un participant » n'existe que pour un fil
   * DIRECT dont on connaît l'autre partie : il ouvre un nouveau groupe (ADR-0114), que `choisir` ouvre.
   */
  const filOuvert = !brouillonDirect && !brouillon ? conversationAffichee : null;
  const { data: detailDuFilOuvert } = useConversation(filOuvert);
  useAttendreLesLectures();
  const conversationOuverte = detailDuFilOuvert?.data?.id === filOuvert ? detailDuFilOuvert?.data : undefined;
  const autre = conversationOuverte?.type === 'direct' ? autreParticipant(conversationOuverte, user?.id) : null;
  const marquerNonLue = useMarkConversationUnread(filOuvert ?? 0);
  /**
   * TCK-2968 — sous impersonation, la messagerie est en lecture seule : aucun geste de la boîte (l'API les
   * refuserait, `EnforceImpersonationReadOnly`). Le témoin est un cookie du navigateur : le serveur rend
   * « lecture seule », le client corrige à l'hydratation.
   */
  const lectureSeule = useSyncExternalStore(AUCUN_ABONNEMENT, relaisImpersonationActif, () => true);
  // TCK-2973 — l'onglet de la colonne de liste : les conversations, ou les engagements.
  const [onglet, setOnglet] = useState<OngletDeLaMessagerie>('conversations');
  // TCK-2973 — au bureau, l'onglet « Engagements » ouvre le tableau dans le panneau ; une ligne ouvre son fil.
  const [tableauOuvert, setTableauOuvert] = useState(false);
  const changerDOnglet = (o: OngletDeLaMessagerie) => {
    setOnglet(o);
    setTableauOuvert(o === 'engagements');
  };
  const boite = usePilotageDeLaBoite({ actif: !lectureSeule });
  const typeActif = typeDuProfilActif(activeProfileId ?? user?.active_profile_id);
  const duPersonnel =
    typeActif !== null ? typeActif === 'agent' || typeActif === 'agency_admin' : isAgent(user?.roles ?? []) || isAgencyAdmin(user?.roles ?? []);
  // « Confier » : une salle ou un groupe (jamais le fil d'un prospect), par le personnel, hors impersonation.
  const confiable =
    boite.pilotage?.onConfier !== undefined && duPersonnel && conversationOuverte !== undefined && (conversationOuverte.type === 'group' || estUneSalle(conversationOuverte));
  const gestes: GestesDuFil = {
    onMarquerNonLue: ({ onSuccess, onError }) => marquerNonLue.mutate(undefined, { onSuccess: () => onSuccess?.(), onError }),
    onSignaler: () => setDialogue('signaler'),
    ...(autre ? { onAjouterUnParticipant: () => setDialogue('elargir') } : {}),
    ...(confiable && conversationOuverte ? { onConfier: () => boite.pilotage?.onConfier?.(conversationOuverte) } : {}),
  };

  /**
   * TCK-2963 — la salle ouverte. Son dossier : la colonne de droite dès `xl` (à la place du contexte), le
   * panneau superposé entre `lg` et `xl`, et une FEUILLE sous `xl` que « Dossier » du bandeau ouvre.
   */
  const salleOuverte = conversationOuverte && estUneSalle(conversationOuverte) ? conversationOuverte : null;
  const salle = salleOuverte
    ? {
        bandeau: <BandeauDeLaSalle conversation={salleOuverte} onDossier={() => setDossierOuvert(true)} />,
        lectureSeule: <LectureSeuleDeLaSalle conversation={salleOuverte} />,
        onDossier: () => setDossierOuvert(true),
      }
    : undefined;
  const salleDuBureau = typeDuFil === 'lease' || typeDuFil === 'booking' ? (detailDuFil?.data ?? null) : null;

  const enConversation = compact && panneauOuvert;
  const entreeListe = compact && transition === 'retour' ? ENTREE_LISTE : '';
  const entreePanneau = compact && transition === 'aller' ? ENTREE_CONVERSATION : '';
  /**
   * TCK-645 — sous `lg`, la page déborde la gouttière de la coque pour que la liste occupe la
   * largeur de l'écran, et descend jusqu'à son bord bas ; une conversation ouverte en remonte aussi
   * jusqu'au bord haut, comme dans une application de messagerie.
   *
   * ⚠ Couplage assumé avec la coque. L'enveloppe du contenu : `px-4 py-6 md:px-6 md:py-8`. Sous
   * `md` seulement, l'en-tête compact (`h-14`) et la barre d'onglets (`--barre-onglets-hauteur`,
   * TCK-2481), sœurs du `<main>` : il rétrécit de leur hauteur, le cadre s'en retire aussi, sans
   * quoi le composeur passe sous le pli. Dès `md`, ni l'un ni l'autre (ADR-0090 § 2) : la liste ne
   * retire que la marge haute qu'elle garde (`md:py-8`, 8 pas), le fil rien (TCK-3422). Les marges
   * négatives et les `calc` ci-dessous en sont le miroir exact ; si la coque change de gouttière,
   * ils changent avec elle. Au-dessus de `lg`, rien de tout cela : la page garde son en-tête et sa
   * carte d'avant.
   */
  // TCK-2617 — une conversation ouverte prend tout l'écran du téléphone : la coque n'y rend ni son
  // en-tête ni sa barre d'onglets (déclaré ci-dessous) ; le cadre n'en retire donc plus rien.
  const cadre = enConversation
    ? '-mx-4 -my-6 h-dvh md:-mx-6 md:-my-8'
    : // TCK-2632 — au téléphone, la liste commence sous l'en-tête de la coque (maquette : le champ à
      // 12 px du filet), sans la marge haute de l'enveloppe (`py-6`) : le cadre la reprend.
      '-mx-4 -my-6 h-[calc(100dvh-var(--spacing)*14-var(--barre-onglets-hauteur))] md:-mx-6 md:mt-0 md:-mb-8 md:h-[calc(100dvh-var(--spacing)*8)]';

  return (
    <>
      {/* TCK-2617 — l'ÉTAT de la page, pas sa route : `?conversation=…` ne change pas le chemin. */}
      {/* TCK-2632 — sous `md`, « Nouvelle conversation » est l'action de la page racine (TCK-2617). */}
      <DeclarerEnTete
        // TCK-2632 — au téléphone, la page porte le nom de son onglet (« Messages », TCK-2618) ; la
        // colonne du bureau garde « Messagerie », comme la maquette.
        titre={t('titreTelephone')}
        conversation={enConversation}
        action={
          enConversation ? undefined : (
            <ActionDEnTete libelle={t('nouvelle.titre')} icone={<SquarePen className="size-5" aria-hidden />} onClick={ouvrirNouvelle} primaire />
          )
        }
      />
      {/* ADR-0133, amendement (TCK-2996) — la route est en boîte, la coque ne s'y abonne pas : la messagerie le fait,
          pour que `<html>` porte la saisie et la fenêtre visible. */}
      {compact ? <SuiviDeLaFenetre /> : null}
      <div
        data-testid="messagerie"
        // ADR-0133, amendement (TCK-2996) — la conversation ouverte au téléphone : en saisie, le cadre se cale sur
        // la fenêtre visible, l'en-tête se compacte (`globals.css`, `[data-cadre-de-conversation]`).
        data-cadre-de-conversation={enConversation ? '' : undefined}
        className={cn(
          // TCK-3422 — le plancher ne vaut que sous `md` : dès `md`, un téléphone couché (390 px) est plus bas que lui.
          'flex min-h-96 flex-col md:min-h-0',
          cadre,
          // TCK-2632 — au bureau aussi, la messagerie occupe toute la zone de contenu (maquette
          // `CadreBureau`) : elle déborde la marge de l'enveloppe (`lg:px-8`, `md:py-8`) et tient
          // l'écran — pas d'en-tête de coque dès `md` —, en colonnes qui défilent chacune.
          'lg:-mx-8 lg:-my-8 lg:h-dvh',
        )}
      >
        {/*
          Entre `md` et `lg`, UNE ligne : le titre et l'action (sous `md`, l'en-tête de la coque les
          porte). Au bureau, le titre vit en tête de la colonne de liste (TCK-2632 : un seul titre,
          plus « Messagerie / Vos conversations / Conversations »). Il disparaît quand une
          conversation occupe l'écran : elle a son propre en-tête, avec son retour.
        */}
        {afficheListe && (
          <header
            data-testid="messagerie-entete-compact"
            // Sous `md`, l'en-tête de la coque porte le titre ET l'action : celui-ci n'existe qu'entre
            // `md` et `lg` (rail de la coque, pas d'en-tête mobile).
            className={cn('flex items-center justify-between gap-3 px-4 pb-3 max-md:hidden lg:hidden', entreeListe)}
          >
            <h1 className="min-w-0 truncate font-display text-2xl font-bold tracking-tight text-foreground">
              {titre}
            </h1>
            <Button
              type="button"
              variant="secondary"
              className="shrink-0 rounded-full"
              onClick={ouvrirNouvelle}
              data-testid="nouvelle-conversation-compact"
            >
              <SquarePen className="size-4" aria-hidden />
              {t('nouvelle.bouton')}
            </Button>
          </header>
        )}
        {/*
          La hauteur est en `dvh`, pas en `vh` (TCK-501, contrainte 2) : sur un téléphone la barre
          d'adresse fait varier `100vh`, qui vaut la hauteur BARRE RÉTRACTÉE. Le composeur — la
          dernière ligne de l'écran — passait donc sous le pli tant que la barre était déployée.
          `dvh` suit le viewport réellement visible. C'est le cadre ci-dessus qui porte la hauteur
          (TCK-645), et la grille le remplit (`flex-1`).

          `grid-rows-[minmax(0,1fr)]` + `min-h-0` (revue design 2026-09-16) : sans eux, la rangée
          implicite prenait la hauteur de son CONTENU. Mesuré à 1366 avec 22 conversations : la liste
          mesurait 1429 px pour une grille de 707 px, sans défilement possible (scrollHeight =
          clientHeight) — les conversations 11 à 22 étaient inatteignables — et le composeur d'une
          conversation ouverte tombait à y = 1631, sous le `overflow-hidden` de la grille.

          TCK-645 — la carte arrondie et bordée n'existe qu'à partir de `lg`. En dessous, la liste
          est la surface elle-même, d'un bord à l'autre de l'écran, sous un simple filet.
        */}
        <div
          data-testid="messagerie-grille"
          // TCK-2632 — au bureau, trois colonnes (liste · fil · contexte), sans carte : la liste à
          // 340 px (94,4 pas de 3,6 px), réduite avec la largeur dès `xl` pour que le fil garde le
          // nom de la personne (maquette : « pleins à 1440, ≈ 295 à 1280 ») ; le contexte dès `xl`.
          // TCK-2860 — `relative` : le panneau superposé de 1024-1279 s'y positionne.
          className="relative grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden bg-background md:border-t md:border-border lg:flex lg:border-t-0"
        >
          {afficheListe && (
            <aside
              className={cn(
                'flex min-h-0 min-w-0 flex-col lg:w-[calc(var(--spacing)*94.4)] lg:flex-none lg:border-r lg:border-border xl:w-[min(calc(var(--spacing)*94.4),29.3%)]',
                entreeListe,
              )}
            >
              <div data-testid="messagerie-entete-bureau" className="hidden flex-none px-4 pt-6 pb-3 lg:block">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <h1 className="truncate font-display text-2xl font-semibold tracking-titre text-foreground">
                      {titre}
                    </h1>
                    <p className="mt-0.5 truncate text-ui tabular-nums text-muted-foreground">{sousTitreBureau}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={ouvrirNouvelle}
                    data-testid="nouvelle-conversation-bureau"
                  >
                    <SquarePen className="size-4" aria-hidden />
                    {t('nouvelle.bouton')}
                  </Button>
                </div>
              </div>
              {/* TCK-2973 — l'onglet « Engagements », à côté de « Conversations ». */}
              <OngletsDeLaMessagerie onglet={onglet} onChange={changerDOnglet} />
              <div className="flex-1 overflow-y-auto">
                {onglet === 'engagements' && compact ? (
                  <EngagementsDeLaMessagerie onOuvrir={ouvrirDepuisLaListe} dense={!compact} />
                ) : (
                  <ConversationList
                    selectedId={conversationAffichee}
                    onSelect={ouvrirDepuisLaListe}
                    dense={!compact}
                    onNouvelle={ouvrirNouvelle}
                    pilotage={boite.pilotage}
                  />
                )}
              </div>
            </aside>
          )}
          {affichePanneau && (
            <section className={cn('flex min-h-0 min-w-0 flex-col overflow-hidden lg:flex-1', entreePanneau)}>
              {!compact && onglet === 'engagements' && tableauOuvert ? (
                <div className="min-h-0 flex-1 overflow-y-auto pt-4">
                  <EngagementsDeLaMessagerie
                    forme="tableau"
                    onOuvrir={(id) => {
                      setTableauOuvert(false);
                      ouvrirDepuisLaListe(id);
                    }}
                  />
                </div>
              ) : brouillonDirect ? (
                <BrouillonDirect
                  key={brouillonDirect.id}
                  personne={brouillonDirect}
                  onBack={retourALaListe}
                  onCreated={choisir}
                />
              ) : brouillon ? (
                <PropertyDraftChatView
                  key={brouillon.property.slug}
                  property={brouillon.property}
                  recipientName={brouillon.recipient?.name ?? null}
                  recipientAvatarUrl={brouillon.recipient?.avatar_url ?? null}
                  onBack={retourALaListe}
                  onCreated={choisir}
                />
              ) : conversationAffichee ? (
                <ChatView
                  conversationId={conversationAffichee}
                  brouillons={brouillons}
                  onBack={retourALaListe}
                  onQuitter={quitterLeFil}
                  contexte={bureau ? contexte : undefined}
                  // TCK-2963 — une salle garde le menu « ⋯ » : la feuille du fil est celle d'une directe.
                  onPlusDActions={compact && !salle ? () => setFeuilleDuFil(true) : undefined}
                  gestes={gestes}
                  salle={salle}
                />
              ) : !compact && comptes?.all === 0 ? (
                // TCK-2632 (a-4 bureau) — une messagerie sans aucun fil : le panneau dit d'où
                // vient une conversation, au lieu de « Sélectionnez une conversation ».
                <EtatVideDeLaMessagerie bureau onNouvelle={ouvrirNouvelle} />
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-muted/50 p-8 text-center text-sm text-pretty text-muted-foreground">
                  <MessagesSquare className="size-8 text-muted-foreground/70" aria-hidden />
                  {t('emptyState')}
                </div>
              )}
            </section>
          )}
          {filDuBureau && salleDuBureau && large ? (
            contexteOuvert ? <DossierDuFil key={filDuBureau} conversation={salleDuBureau} forme="colonne" /> : null
          ) : filDuBureau && salleDuBureau && panneauSuperpose ? (
            <div data-testid="panneau-superpose" className="absolute inset-y-0 right-0 z-20 flex shadow-panneau">
              <DossierDuFil key={filDuBureau} conversation={salleDuBureau} forme="superpose" />
            </div>
          ) : filDuBureau && typeDuFil !== undefined && large ? (
            typeDuFil === 'group' ? (
              contexteOuvert ? <InfosDuGroupe key={filDuBureau} conversationId={filDuBureau} /> : null
            ) : (
              <ColonneDeContexte
                conversationId={filDuBureau}
                ouverte={contexteOuvert}
                onOuvrir={() => setContexteOuvert(true)}
              />
            )
          ) : filDuBureau && typeDuFil !== undefined && panneauSuperpose ? (
            // TCK-2860 — entre 1024 et 1279 : le panneau superposé, à droite, au-dessus du fil.
            <div
              data-testid="panneau-superpose"
              className="absolute inset-y-0 right-0 z-20 flex shadow-panneau"
            >
              {typeDuFil === 'group' ? (
                <InfosDuGroupe key={filDuBureau} conversationId={filDuBureau} superposee />
              ) : (
                <ColonneDeContexte conversationId={filDuBureau} ouverte onOuvrir={() => undefined} superposee />
              )}
            </div>
          ) : null}
        </div>
      </div>
      {/*
        Hors de la grille, délibérément : en `grid-cols-1` un troisième enfant deviendrait une
        deuxième RANGÉE et volerait la moitié de la hauteur au fil, y compris dialogue fermé.
      */}
      {salleOuverte && !large ? (
        <FeuilleDuBas open={dossierOuvert} onOpenChange={setDossierOuvert} titre={t('salle.dossier.titre')}>
          <DossierDuFil key={salleOuverte.id} conversation={salleOuverte} forme="feuille" />
        </FeuilleDuBas>
      ) : null}
      {/* TCK-2968 — le toast de « Traité », la feuille « Rappelez-le-moi », « Confier » (absents sous impersonation). */}
      {boite.rendu}
      {compact && conversationAffichee && !brouillonDirect && !brouillon && !salleOuverte ? (
        <FeuilleDuFil conversationId={conversationAffichee} open={feuilleDuFil} onOpenChange={setFeuilleDuFil} gestes={gestes} />
      ) : null}
      {filOuvert ? (
        <>
          <DialogueSignaler
            key={`signaler-${filOuvert}`}
            conversationId={filOuvert}
            open={dialogue === 'signaler'}
            onOpenChange={(o) => setDialogue(o ? 'signaler' : null)}
          />
          {autre ? (
            <DialogueElargirLeFil
              key={`elargir-${filOuvert}`}
              conversationId={filOuvert}
              nomDeLAutre={autre.full_name}
              exclus={[autre.id, ...(user ? [user.id] : [])]}
              open={dialogue === 'elargir'}
              onOpenChange={(o) => setDialogue(o ? 'elargir' : null)}
              onCree={(id) => {
                setTransition('aller');
                choisir(id);
              }}
            />
          ) : null}
        </>
      ) : null}
      <NouvelleConversation
        open={nouvelleOuverte}
        onClose={() => setNouvelleOuverte(false)}
        onOuvrir={ouvrirDepuisLaListe}
        onBrouillon={ouvrirUnBrouillon}
        // TCK-2861 — le groupe se crée dans ce dialogue aux deux formats ; TCK-2860 a retiré `NewGroupDialog`.
        groupePossible={peutCreerGroupe}
        bureau={bureau}
      />
    </>
  );
}
