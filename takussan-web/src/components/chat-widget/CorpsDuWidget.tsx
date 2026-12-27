'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { MessageSquare, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { ConversationList } from '@/components/messages/ConversationList';
import { ChatView } from '@/components/messages/ChatView';
import { useBrouillonsParFil } from '@/components/messages/composeur/brouillonsParFil';
import { PropertyDraftChatView } from '@/components/messages/PropertyDraftChatView';
import { useChatDraft } from '@/context/ChatDraftContext';
import { useBasLibreDuDock, useFloatingDockSlot } from '@/components/floating-dock';
import { estDansLaConsole, estPleinEcran, porteLaBarreDOnglets } from '@/components/layout/plein-ecran';
import { estSurLeSitePublic } from '@/lib/navigation/barre-publique';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { REQUETE_ECRAN_NON_BAS, REQUETE_SOUS_LG, REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';
import { CHAT_FAB_MOBILE_HEIGHT_PX, CHAT_LAUNCHER_DESKTOP_HEIGHT_PX } from './reserve';
import { useUnreadCount } from './useUnreadCount';

/*
 * Static logical heights of the chat launchers (TCK-644 : dans `./reserve`, à côté de la place
 * qu'une page doit leur laisser en bas), used by the FloatingDock to
 * decide where neighbouring slots stack. We intentionally measure only the
 * pill (not the open panel) so the comparator pill above us doesn't jump
 * 500 px when the user toggles the chat — standard Messenger / Intercom UX.
 */

/**
 * TCK-743 (P33.02) — **le corps du widget, chargé à part.** `ChatWidget` (même dossier) le monte
 * par `next/dynamic` et seulement pour un utilisateur connecté : ce module, la messagerie, zod et
 * react-hook-form n'entrent plus dans le JS initial de toutes les routes. Il garde ses propres
 * règles de visibilité par route, pour que son état survive à un passage par `/app/messages`.
 *
 * TCK-274 — Floating messaging widget mounted once at the root layout.
 *
 * Visibility: rendered only for authenticated users, hidden on `/auth/*`,
 * `/onboarding/*`, `/maintenance`, and `/app/messages` (which already shows
 * the dedicated inbox).
 *
 * UX:
 *   - Desktop (≥ md): pill-shaped launcher bottom-right opens a 360 × 520
 *     panel that holds the conversation list and, on selection, a compact
 *     `ChatView` (`variant="widget"`). One conversation open at a time.
 *   - Mobile (< md): the desktop launcher is hidden via Tailwind, replaced
 *     by a circular FAB that simply navigates to `/app/messages`.
 *
 * TCK-565 — **les deux lanceurs portent leur NOM, « Messagerie », en toutes lettres.** Retour
 * testeur du 2026-09-23 (M15) : le rond terracotta à bulle unique, sans texte, « fait penser à un
 * assistant de service clientèle ». Il ouvre la messagerie de l'utilisateur — ses conversations
 * avec des agents, des propriétaires, des locataires —, et rien à l'écran ne le disait : le nom
 * n'existait que dans l'`aria-label`, donc pour les seuls lecteurs d'écran. Le libellé visible
 * reprend le mot de l'entrée « Messagerie » de la barre latérale, qui porte la même icône : le
 * bouton se lit comme un raccourci vers elle, pas comme un chatbot. La hauteur ne change pas
 * (48 / 56 px), donc les créneaux du FloatingDock non plus ; seule la largeur croît.
 * L'`aria-label` contient le libellé visible (WCAG 2.5.3, « label in name »), dans les trois
 * langues : « Ouvrir la messagerie » ⊃ « Messagerie », « Open messaging » ⊃ « Messaging »,
 * « Ubbil waxtaan » ⊃ « Waxtaan ».
 *
 * Polling: this component does not introduce any new query — `ConversationList`
 * already polls every 10 s through `useConversations`, and `ChatView` polls
 * the open conversation every 3 s. The shared React Query cache means the
 * `/app/messages` page sees the same data with no duplicate network traffic.
 */
export function CorpsDuWidget() {
  const t = useTranslations('messaging.widget');
  const pathname = usePathname() ?? '/';
  const { user } = useAuth();
  const unread = useUnreadCount();
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  // TCK-3795 (P331.01) — un brouillon par conversation : tenus ici, ils survivent au retour à la liste.
  const brouillons = useBrouillonsParFil();

  /**
   * TCK-500 — la discussion demandée depuis la fiche d'un bien.
   *
   * ⚠️ **La cible est DÉRIVÉE au rendu, jamais recopiée dans un état local par un effet.**
   * La version qui la recopiait était refusée par `react-hooks/set-state-in-effect`, et la
   * règle avait raison sur le fond : deux sources pour un même fait — le contexte et l'état
   * local — se désynchronisent dès qu'on ferme le panneau sans vider l'une des deux. Ici la
   * cible EST la vérité, et fermer le panneau la consomme.
   *
   * `brouillon` ne vaut QUE pour « le fil n'existe pas encore ». Quand la résolution a trouvé un
   * fil, on ouvre `ChatView` dessus : le brouillon ouvre une discussion, il n'en continue pas
   * une, et retrouver « Bonjour, je suis intéressé(e) par… » au quatrième échange avec le même
   * agent serait absurde.
   */
  const chatDraft = useChatDraft();
  const cible = chatDraft?.cible ?? null;
  const consommerCible = chatDraft?.consommerCible;
  const brouillon = cible && cible.conversation_id === null ? cible : null;
  const conversationAffichee = cible?.conversation_id ?? selectedId;

  /** Le panneau est ouvert soit par le lanceur, soit parce qu'une fiche a demandé une discussion. */
  const panelOpen = open || cible !== null;

  /** Referme et remet à zéro les deux sources. Un brouillon non envoyé est perdu, délibérément. */
  const fermerPanneau = useCallback(() => {
    setOpen(false);
    setSelectedId(null);
    consommerCible?.();
  }, [consommerCible]);

  /**
   * « Retour » revient à la LISTE, il ne referme pas le panneau.
   *
   * ⚠️ `setOpen(true)` n'est pas redondant : quand le panneau a été ouvert depuis la fiche d'un
   * bien, `open` est resté `false` et c'est la cible seule qui le tenait ouvert. Consommer la
   * cible sans lever `open` faisait donc disparaître le panneau entier sur un clic qui promet
   * de reculer d'un cran.
   */
  const retourALaListe = useCallback(() => {
    setOpen(true);
    setSelectedId(null);
    consommerCible?.();
  }, [consommerCible]);

  // Restore focus to the launcher on close (a11y).
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (wasOpenRef.current && !panelOpen) {
      launcherRef.current?.focus();
    }
    wasOpenRef.current = panelOpen;
  }, [panelOpen]);

  // Escape closes the panel (a11y).
  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fermerPanneau();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panelOpen, fermerPanneau]);

  // Visibility gates — derived booleans first so we can wire them into the
  // FloatingDock `enabled` flag without violating the Rules of Hooks (hooks
  // must run unconditionally on every render).
  const isHiddenByRoute =
    pathname === '/maintenance' ||
    pathname === '/app/messages' ||
    pathname.startsWith('/app/messages/') ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/onboarding/') ||
    // TCK-2611 — la page d'invitation est une page d'entrée (coque d'onboarding) : la bulle se posait sur
    // son pied collé, au téléphone.
    pathname.startsWith('/invitations/') ||
    // TCK-631 — le parcours de publication est plein écran : la bulle se posait sur son pied.
    estPleinEcran(pathname) ||
    // TCK-2619 — la console, à toute largeur. `ChatWidget` ne monte déjà plus ce corps sous `/app` ;
    // la règle est redite ici pour qui le monterait directement.
    estDansLaConsole(pathname);
  const isVisible = Boolean(user) && !isHiddenByRoute;
  // TCK-2481 — sous `md`, la barre d'onglets de `/app` porte « Messagerie » chez les huit personas
  // (garde : `lib/navigation/__tests__/onglets.test.ts`) : le bouton flottant mobile se posait sur
  // elle. Il ne se rend plus sur `/app` et ne réclame aucun créneau du dock ; le lanceur de bureau
  // ne change pas.
  //
  // TCK-2493 (ADR-0091 §4) — sur le SITE PUBLIC non plus : sous `lg`, la barre d'onglets publique
  // porte « Messages », et là où elle s'efface (fiche, tunnels), une autre couche d'action tient le bas
  // de l'écran — une seule à la fois. Le lanceur de bureau ne se montre sur le site public qu'à partir
  // de `lg`, où la barre n'existe plus ; le panneau, lui, reste ouvrable par une fiche dès `md`.
  const surLeSitePublic = estSurLeSitePublic(pathname);
  const sansBoutonMobile = porteLaBarreDOnglets(pathname) || surLeSitePublic;
  const sousLg = useMatchesMedia(REQUETE_SOUS_LG);
  const lanceurDeBureauMasque = surLeSitePublic && sousLg;

  // Register both launchers with the FloatingDock orchestrator (TCK-275).
  // Tailwind hides one of them visually (`hidden md:block` vs `md:hidden`) —
  // we mirror that gate here so the *invisible* launcher never claims a slot
  // in the dock. Otherwise its declared height would push every higher-priority
  // slot (e.g. the comparator pill) up by ~48 px of phantom space, and the
  // 3 mm gap the user sees would no longer be 3 mm.
  const isMobile = useMatchesMedia(REQUETE_SOUS_MD);
  const desktopSlot = useFloatingDockSlot({
    id: 'chat-widget-desktop',
    corner: 'bottom-right',
    priority: 0,
    height: CHAT_LAUNCHER_DESKTOP_HEIGHT_PX,
    enabled: isVisible && !isMobile && !lanceurDeBureauMasque,
  });
  const mobileSlot = useFloatingDockSlot({
    id: 'chat-widget-mobile-fab',
    corner: 'bottom-right',
    priority: 0,
    height: CHAT_FAB_MOBILE_HEIGHT_PX,
    enabled: isVisible && isMobile && !sansBoutonMobile,
  });

  // TCK-3428 — sans lanceur, aucun créneau : le panneau ouvert par une fiche se posait sur sa barre basse, sur
  // « Réserver ». Il se pose au-dessus, et sa hauteur se réduit d'autant pour que sa croix reste à l'écran. Pas sur un
  // écran bas (téléphone couché) : il n'y resterait presque rien à lire, et la voie y reste à décider.
  const basLibre = useBasLibreDuDock();
  const ecranNonBas = useMatchesMedia(REQUETE_ECRAN_NON_BAS);
  const auDessusDeLaBarre = lanceurDeBureauMasque && ecranNonBas;

  // Bail out late — after every hook has run.
  if (!isVisible) return null;

  const badgeLabel = unread > 9 ? '9+' : String(unread);
  const launcherAria =
    unread > 0 ? t('launcherAriaWithUnread', { count: unread }) : t('launcherAria');

  return (
    <>
      {/* Desktop launcher + panel */}
      <div
        style={{ bottom: auDessusDeLaBarre ? basLibre : desktopSlot.bottom }}
        className={cn(
          // `md:flex … items-end` : le lanceur reste au BORD DROIT quand le panneau s'ouvre. En
          // bloc, il s'alignait à gauche du panneau (mesuré à 1366 : x = 991 au lieu de 1294) —
          // le bouton qui ferme le panneau n'était plus là où l'on venait de cliquer.
          'pointer-events-none fixed right-4 hidden md:flex md:flex-col md:items-end',
          // Fermé : z-40, comme ce qui flotte sur la page ; un dialogue (z-50) le couvre.
          // TCK-2485 — ouvert : z-50, le z des dialogues, ni plus ni moins. Il valait `z-[1000]`
          // pour passer au-dessus des calques de Leaflet, que `.leaflet-container` enferme depuis
          // (`globals.css`) ; il passait aussi sur la palette ⌘K et sur tout `Dialog`. À z égal,
          // l'ordre du document tranche : un dialogue est porté au bout de `<body>` à son
          // ouverture (dessus), la barre publique fixe (`z-50`) vit dans `{children}`, que ce
          // widget suit dans le layout racine (dessous). Garde : `ChatWidget.test.tsx`.
          panelOpen ? 'z-50' : 'z-40',
        )}
      >
        {panelOpen && (
          <div
            role="dialog"
            aria-label={t('panelAriaLabel')}
            // TCK-3637 (P307.02) — en `rem` : le contenu suit la police du navigateur, le panneau aussi (360 × 520 à 16 px).
            // `* 7` : la marge basse du panneau (`mb-3`) et 16 px sous le haut de l'écran.
            style={auDessusDeLaBarre ? { maxHeight: `calc(100dvh - ${basLibre} - var(--spacing) * 7)` } : undefined}
            className="pointer-events-auto mb-3 flex h-[min(32.5rem,calc(100dvh-var(--spacing)*28))] w-[22.5rem] flex-col overflow-hidden rounded-2xl bg-background shadow-xl ring-1 ring-foreground/10"
            data-testid="chat-widget-panel"
          >
            <header className="flex items-center justify-between border-b border-border/60 bg-background px-4 py-3">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold text-foreground">
                  {t('panelTitle')}
                </h2>
                {unread > 0 && (
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {t('unreadInline', { count: unread })}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={fermerPanneau}
                aria-label={t('closePanel')}
                className="-mr-1 inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                data-testid="chat-widget-close"
              >
                <X className="size-4" aria-hidden />
              </button>
            </header>

            {brouillon ? (
              <div className="flex flex-1 flex-col overflow-hidden">
                <PropertyDraftChatView
                  // P368.01 — le panneau survit à la navigation : un autre bien repart de SON brouillon.
                  key={brouillon.property.slug}
                  property={brouillon.property}
                  recipientName={brouillon.recipient?.name ?? null}
                  recipientAvatarUrl={brouillon.recipient?.avatar_url ?? null}
                  onBack={retourALaListe}
                  onCreated={(id) => {
                    // Le fil vient de naître : on quitte le brouillon pour la vraie
                    // conversation, sans rechargement ni navigation (AC4).
                    setSelectedId(id);
                    setOpen(true);
                    consommerCible?.();
                  }}
                />
              </div>
            ) : conversationAffichee ? (
              <div className="flex flex-1 flex-col overflow-hidden">
                <ChatView
                  conversationId={conversationAffichee}
                  variant="widget"
                  brouillons={brouillons}
                  onBack={retourALaListe}
                />
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto">
                  <ConversationList
                    selectedId={conversationAffichee}
                    onSelect={(id) => setSelectedId(id)}
                  />
                </div>
                <footer className="border-t border-border/60 bg-background px-4 py-2 text-center">
                  <Link
                    href="/app/messages"
                    onClick={fermerPanneau}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    {t('viewAll')}
                  </Link>
                </footer>
              </>
            )}
          </div>
        )}

        <button
          ref={launcherRef}
          type="button"
          onClick={() => {
            // ⚠ `panelOpen`, pas `open` : le panneau peut être ouvert par une fiche de bien
            // sans que `open` l'ait jamais été. Le lire ici ferait « ouvrir » un panneau déjà
            // visible, et il faudrait deux clics pour le fermer.
            if (panelOpen) {
              // Un brouillon non envoyé est PERDU à la fermeture, délibérément (TCK-500,
              // « Hors périmètre »). Le rouvrir depuis la fiche le reconstruit à l'identique.
              fermerPanneau();
            } else {
              setOpen(true);
            }
          }}
          aria-expanded={panelOpen}
          aria-label={launcherAria}
          data-testid="chat-widget-launcher"
          className={cn(
            'pointer-events-auto relative inline-flex h-14 items-center justify-center gap-2 rounded-full bg-primary pr-6 pl-5 text-sm font-semibold text-primary-foreground shadow-lg transition-transform hover:scale-[1.03] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring motion-reduce:hover:scale-100 motion-reduce:active:scale-100',
            open && 'scale-95',
            // TCK-2493 — même plage que `lanceurDeBureauMasque`, par le CSS : rien ne clignote avant
            // que la requête média ne réponde.
            surLeSitePublic && 'hidden lg:inline-flex',
          )}
        >
          <MessageSquare className="size-5 shrink-0" aria-hidden />
          <span data-testid="chat-widget-launcher-label">{t('launcherLabel')}</span>
          {unread > 0 && (
            <span
              data-testid="chat-widget-badge"
              aria-live="polite"
              className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[0.6875rem] font-bold leading-none text-background ring-2 ring-background"
            >
              <span aria-hidden>{badgeLabel}</span>
              <span className="sr-only">
                {t('unreadInline', { count: unread })}
              </span>
            </span>
          )}
        </button>
      </div>

      {/* Mobile FAB — redirects to the full inbox page (no popup on phones). TCK-2481 — absent de
          `/app`, où la barre d'onglets porte déjà « Messagerie ». */}
      {sansBoutonMobile ? null : (
        <Link
          href="/app/messages"
          aria-label={launcherAria}
          data-testid="chat-widget-mobile-fab"
          style={{ bottom: mobileSlot.bottom }}
          className="fixed right-4 z-40 inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary pr-5 pl-4 text-sm font-semibold text-primary-foreground shadow-lg transition-transform active:scale-[0.96] md:hidden focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring motion-reduce:active:scale-100"
        >
          <MessageSquare className="size-5 shrink-0" aria-hidden />
          <span data-testid="chat-widget-mobile-fab-label">{t('launcherLabel')}</span>
          {unread > 0 && (
            <span
              data-testid="chat-widget-mobile-badge"
              aria-live="polite"
              className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[0.6875rem] font-bold leading-none text-background ring-2 ring-background"
            >
              <span aria-hidden>{badgeLabel}</span>
              <span className="sr-only">
                {t('unreadInline', { count: unread })}
              </span>
            </span>
          )}
        </Link>
      )}
    </>
  );
}
