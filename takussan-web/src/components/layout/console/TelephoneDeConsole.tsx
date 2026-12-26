'use client';

import { useRef, useState, type MouseEvent as EvenementDeClic, type ReactNode, type RefObject } from 'react';
import Link from 'next/link';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { ChevronDown, Menu, MoreHorizontal, Search, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { PastilleDeNiveau } from '@/components/admin/super/briques/PastilleDeNiveau';
import { LienFlecheDeRetour } from '@/components/navigation-publique/FlecheDeRetour';
import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { SheetClose, SheetOverlay, SheetPortal, Sheet, SheetTitle } from '@/components/ui/sheet';
import { useVerrouDeDefilement } from '@/hooks/useVerrouDeDefilement';
import {
  DESTINATIONS_D_ONGLET, // TCK-3061
  FAMILLES_D_ONGLET,
  LIBELLES_D_ONGLET,
  ongletAllume, // TCK-3061
  type OngletDuTelephone,
} from '@/lib/navigation/coque-de-console';
import { FAMILLES_DE_CONSOLE, type FamilleDeConsole, type IdDeFamille } from '@/lib/navigation/inventaire-console';
import { libelleDe } from '@/lib/identite';
import { cn } from '@/lib/utils';
import type { User } from '@/types/user';
import { FOCUS_RING, FOCUS_RING_RENTRANT } from '../styles-de-la-barre';
import { AvatarDeLOperateur, LignesDuCompte } from './CompteDeConsole';
import type { EtatDeSante } from './donnees-de-la-coque';
import { PastilleConsole, PointDeSante, compteAffiche } from './NavigationDeConsole';

/**
 * TCK-3036 (T1 à T5 ; ADR-0142 § 8, décision 9 de l'audit 08) — la console au téléphone : un en-tête de 56 px (titre
 * de la page, « Console », « Aller à », « Plus d'actions »), la barre des onglets DU NIVEAU (chacun vers une page que
 * le niveau peut ouvrir) et « Menu », une feuille du bas à 92 % qui porte le compte, le niveau, les familles et la
 * langue. Plus de choix de langue dans l'en-tête : il passe au Menu.
 */

const CIBLE = 'inline-flex size-11 shrink-0 items-center justify-center rounded-full text-encre-douce hover:bg-muted';

interface EnTeteProps {
  readonly titre: string;
  /**
   * Un DÉTAIL déclaré par la page (`DeclarerEnTete forme="detail"`, maquettes `EnTeteConsole retour`) : la flèche
   * de retour à gauche du titre, sans la pastille « Console ». `repli` : où mène la flèche quand rien du site ne
   * précède la page (sinon, l'historique).
   */
  readonly retour?: { readonly repli: string } | null;
  /**
   * Passe des briques (2026-12-04) — les actions qu'un DÉTAIL déclare (`DeclarerEnTete actions`), comme dans `/app`
   * (`EnTeteMobile`) : « ⋯ » les ouvre dans une feuille du bas, suivies de « Menu de la console », pour qu'aucune ne
   * se perde et que le menu reste à un geste. Absentes : « ⋯ » ouvre le menu, comme avant.
   */
  readonly actions?: ReactNode;
  readonly onAllerA: () => void;
  readonly onPlus: () => void;
  readonly refAllerA?: RefObject<HTMLButtonElement | null>;
}

/**
 * T1 — l'en-tête du téléphone. Coque gelée (2026-12-04, ADR-0142) : le titre de la barre est un `span`, jamais un
 * `<h1>` (les maquettes y écrivent un `h1`) — le `<h1>` appartient à la PAGE (`PageHeader`, masqué sous la barre mais
 * lu ; une fiche de détail sans `PageHeader` pose le sien), pour qu'une page n'en lise qu'un, à toute largeur.
 */
export function EnTeteDeConsole({ titre, retour, actions, onAllerA, onPlus, refAllerA }: EnTeteProps) {
  const t = useTranslations('nav.superAdmin.coque');
  const tEnTete = useTranslations('superAdmin.briques.enTete');
  const [actionsOuvertes, setActionsOuvertes] = useState(false);
  const avecActions = Boolean(retour) && actions !== undefined && actions !== null && actions !== false;
  return (
    <header
      data-slot="en-tete-de-la-console"
      data-forme={retour ? 'detail' : undefined}
      className={cn('flex h-14 shrink-0 items-center gap-1 border-b border-border/70 bg-background pr-1 md:hidden', retour ? 'pl-1' : 'pl-4')}
    >
      {retour ? <LienFlecheDeRetour repli={retour.repli} libelle={t('retour')} /> : null}
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className="min-w-0 truncate font-display text-[1.25rem] font-semibold tracking-[-0.02em]">{titre}</span>
        {retour ? null : <PastilleConsole />}
      </span>
      <button ref={refAllerA} type="button" onClick={onAllerA} aria-label={t('allerANom')} className={cn(CIBLE, FOCUS_RING)}>
        <Search className="size-5" strokeWidth={1.75} aria-hidden="true" />
      </button>
      {avecActions ? (
        <FeuilleDuBas
          open={actionsOuvertes}
          onOpenChange={setActionsOuvertes}
          titre={titre}
          declencheur={
            <button type="button" aria-label={t('plusDActions')} data-slot="actions-du-detail" className={cn(CIBLE, FOCUS_RING)}>
              <MoreHorizontal className="size-5 stroke-2" aria-hidden="true" />
            </button>
          }
        >
          <div className="flex flex-col gap-2">
            {/* Coque gelée (2026-12-04) — un geste choisi ferme la feuille : la page ouvre ensuite SON dialogue (l'état
                et les dialogues restent dans la page, la feuille ne porte que des lignes). Le clic remonte après le
                gestionnaire de la ligne. */}
            <div
              className="contents"
              ref={(noeud) => {
                if (!noeud) return undefined;
                const surClic = (evenement: MouseEvent) => {
                  if ((evenement.target as HTMLElement | null)?.closest('button, a')) setActionsOuvertes(false);
                };
                noeud.addEventListener('click', surClic);
                return () => noeud.removeEventListener('click', surClic);
              }}
            >
              {actions}
            </div>
            <button
              type="button"
              onClick={() => {
                setActionsOuvertes(false);
                onPlus();
              }}
              className={cn('flex h-11 items-center gap-3 rounded-lg px-2 text-left text-corps text-encre-douce', FOCUS_RING_RENTRANT)}
            >
              <Menu className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
              {tEnTete('menuDeLaConsole')}
            </button>
          </div>
        </FeuilleDuBas>
      ) : (
        <button type="button" onClick={onPlus} aria-label={t('plusDActions')} aria-haspopup="dialog" className={cn(CIBLE, FOCUS_RING)}>
          <MoreHorizontal className="size-5 stroke-2" aria-hidden="true" />
        </button>
      )}
    </header>
  );
}

const STYLE_CASE =
  'relative flex h-full w-full flex-col items-center justify-center gap-1 px-1 text-legende leading-normal transition-colors';

interface OngletsProps {
  readonly onglets: readonly OngletDuTelephone[];
  readonly entreeActive: string | null;
  readonly comptes: ReadonlyMap<string, number>;
  readonly sante: EtatDeSante | null;
  readonly menuOuvert: boolean;
  readonly rechercheOuverte: boolean;
  readonly onRecherche: () => void;
  readonly onMenu: () => void;
}

/** T2 — la barre d'onglets du niveau, puis « Menu ». 64 px plus la zone sûre (`--barre-onglets-hauteur`). */
export function OngletsDeConsole({ onglets, entreeActive, comptes, sante, menuOuvert, rechercheOuverte, onRecherche, onMenu }: OngletsProps) {
  const t = useTranslations('nav.superAdmin');
  const tCoque = useTranslations('nav.superAdmin.coque');
  const contenu = (Icone: FamilleDeConsole['icone'], libelle: string, enAvant: boolean, compte: number, degradee: boolean) => (
    <>
      {enAvant ? <span aria-hidden="true" className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-primary" /> : null}
      <span className="relative">
        <Icone className={cn('size-5', enAvant && 'text-primary')} strokeWidth={1.75} aria-hidden="true" />
        {degradee ? (
          <span data-slot="point-de-sante" data-etat="degradee" className="absolute -top-0.5 -right-1 size-2.5 rounded-full bg-destructive ring-2 ring-card">
            <span className="sr-only">{tCoque('santeDegradee')}</span>
          </span>
        ) : compte > 0 ? (
          <span
            aria-hidden="true"
            data-slot="pastille-onglet"
            className="absolute -top-1.5 -right-3 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-pastille leading-none font-semibold tabular-nums text-primary-foreground ring-2 ring-card"
          >
            {compteAffiche(compte)}
          </span>
        ) : null}
      </span>
      <span className="max-w-full truncate">{libelle}</span>
    </>
  );
  const rien = menuOuvert || rechercheOuverte;
  // Clôture finale (2026-12-04) — la page Utilisateurs est la RECHERCHE du support (« recherche d'abord », TCK-3087) :
  // la maquette `console-f09-utilisateurs` a-0 téléphone y allume l'onglet « Recherche », pas « Menu ».
  const rechercheEnAvant = rechercheOuverte || (!menuOuvert && entreeActive === 'utilisateurs' && onglets.some((o) => o.type === 'recherche'));
  // Une page qu'aucun onglet ne porte se range sous « Menu », qui passe en avant (maquette `console-alertes` a-0).
  const horsDesOnglets = !onglets.some((o) => o.type !== 'recherche' && ongletAllume(o.entree.id, entreeActive)); // TCK-3061
  const menuEnAvant = menuOuvert || (horsDesOnglets && !rechercheEnAvant);
  return (
    <nav
      aria-label={tCoque('onglets')}
      data-slot="onglets-de-la-console"
      className="h-[var(--barre-onglets-hauteur)] shrink-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="flex h-full">
        {onglets.map((onglet) => {
          if (onglet.type === 'recherche') {
            return (
              <li key="recherche" className="min-w-0 flex-1 basis-0">
                <button
                  type="button"
                  onClick={onRecherche}
                  aria-haspopup="dialog"
                  aria-expanded={rechercheOuverte}
                  className={cn(STYLE_CASE, FOCUS_RING, rechercheEnAvant ? 'font-semibold text-foreground' : 'text-muted-foreground')}
                >
                  {contenu(Search, tCoque('recherche'), rechercheEnAvant, 0, false)}
                </button>
              </li>
            );
          }
          const { entree } = onglet;
          const actif = ongletAllume(entree.id, entreeActive); // TCK-3061
          const enAvant = actif && !rien;
          const compte = comptes.get(entree.id) ?? 0;
          const libelle = t(LIBELLES_D_ONGLET[entree.id] ?? `items.${entree.cleLibelle}`);
          const degradee = entree.id === 'sante' && sante === 'degradee';
          return (
            <li key={entree.id} className="min-w-0 flex-1 basis-0">
              <Link
                href={DESTINATIONS_D_ONGLET[entree.id] ?? entree.href} // TCK-3061
                aria-current={actif ? 'page' : undefined}
                aria-label={compte > 0 ? tCoque('nomAvecCompte', { libelle, compte: t('pendingBadge', { count: compte }) }) : undefined}
                data-onglet={entree.id}
                className={cn(STYLE_CASE, FOCUS_RING, enAvant ? 'font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground')}
              >
                {contenu(FAMILLES_DE_CONSOLE.find((f) => f.id === FAMILLES_D_ONGLET[entree.id])?.icone ?? entree.icone, libelle, enAvant, compte, degradee)}
              </Link>
            </li>
          );
        })}
        <li className="min-w-0 flex-1 basis-0">
          <button
            type="button"
            onClick={onMenu}
            aria-haspopup="dialog"
            aria-expanded={menuOuvert}
            data-onglet="menu"
            className={cn(STYLE_CASE, FOCUS_RING, menuEnAvant ? 'font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground')}
          >
            {contenu(Menu, tCoque('menu'), menuEnAvant, 0, false)}
          </button>
        </li>
      </ul>
    </nav>
  );
}

interface MenuProps {
  readonly user: User;
  readonly ouvert: boolean;
  readonly onOuvertChange: (ouvert: boolean) => void;
  readonly familles: readonly FamilleDeConsole[];
  readonly familleActive: IdDeFamille | null;
  readonly entreeActive: string | null;
  readonly comptes: ReadonlyMap<string, number>;
  readonly sante: EtatDeSante | null;
  /** Reçoit le clic du lien d'une page. */
  readonly onNavigate?: (evenement: EvenementDeClic<HTMLElement>) => void;
}

/** T4 — le Menu : compte et niveau en tête, familles repliables (l'active dépliée), langue et compte au pied. */
export function MenuDeConsole({ user, ouvert, onOuvertChange, familles, familleActive, entreeActive, comptes, sante, onNavigate }: MenuProps) {
  const t = useTranslations('nav.superAdmin');
  const tCoque = useTranslations('nav.superAdmin.coque');
  const tNav = useTranslations('nav');
  const { level } = usePlatformAbilities();
  const libelle = libelleDe(user) ?? tNav('accountFallback');
  // La famille dépliée : celle de la page courante, puis celle qu'on ouvre. Repartie de zéro à chaque ouverture.
  const [ouvertes, setOuvertes] = useState<ReadonlySet<IdDeFamille>>(new Set());
  const [ouverturePrecedente, setOuverturePrecedente] = useState(ouvert);
  if (ouvert !== ouverturePrecedente) {
    setOuverturePrecedente(ouvert);
    if (ouvert) setOuvertes(new Set(familleActive ? [familleActive] : []));
  }
  useVerrouDeDefilement(ouvert);
  const fermer = () => onOuvertChange(false);
  // ADR-0156 § 2 — fermé par le choix d'une page, le Menu ne reprend pas le focus : il va à la page.
  const fermeParUnLien = useRef(false);
  const focusAuRetour = () => {
    const parUnLien = fermeParUnLien.current;
    fermeParUnLien.current = false;
    return !parUnLien;
  };

  return (
    <Sheet open={ouvert} onOpenChange={(o) => onOuvertChange(o)} modal="trap-focus">
      <SheetPortal>
        <SheetOverlay className="bg-foreground/35 md:hidden" />
        <DialogPrimitive.Popup
          aria-modal="true"
          finalFocus={focusAuRetour}
          data-slot="menu-de-la-console"
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 flex h-[92dvh] flex-col rounded-t-2xl bg-card text-card-foreground shadow-feuille outline-none md:hidden',
            'data-open:animate-in data-open:slide-in-from-bottom data-closed:animate-out data-closed:slide-out-to-bottom motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none',
          )}
        >
          <div aria-hidden="true" className="mx-auto mt-2 h-1 w-8 shrink-0 rounded-full bg-border" />
          <div className="flex shrink-0 items-start gap-3 px-4 pt-2 pb-3">
            <AvatarDeLOperateur user={user} className="size-11 text-base" />
            <div className="min-w-0 flex-1">
              <SheetTitle className="truncate text-base font-semibold">{libelle}</SheetTitle>
              {user.email ? <p className="truncate text-ui text-muted-foreground">{user.email}</p> : null}
              {level ? <PastilleDeNiveau niveau={level} className="mt-1.5" /> : null}
            </div>
            <SheetClose aria-label={tCoque('fermer')} className={cn('-mr-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full', FOCUS_RING)}>
              <X className="size-5 stroke-2" aria-hidden="true" />
            </SheetClose>
          </div>
          <nav aria-label={tCoque('familles')} className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-border px-2 py-2">
            {familles.map((famille) => {
              const deplie = ouvertes.has(famille.id);
              const Icone = famille.icone;
              const enAttente = famille.entrees.some((e) => (comptes.get(e.id) ?? 0) > 0);
              const idListe = `menu-famille-${famille.id}`;
              return (
                <div key={famille.id}>
                  <button
                    type="button"
                    aria-expanded={deplie}
                    aria-controls={idListe}
                    onClick={() =>
                      setOuvertes((avant) => {
                        const suivantes = new Set(avant);
                        if (suivantes.has(famille.id)) suivantes.delete(famille.id);
                        else suivantes.add(famille.id);
                        return suivantes;
                      })
                    }
                    className={cn('flex h-12 w-full items-center gap-3 rounded-lg px-2 text-left text-corps font-semibold', FOCUS_RING_RENTRANT)}
                  >
                    <Icone className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
                    <span className="flex-1">{t(`familles.${famille.cleLibelle}`)}</span>
                    {!deplie && enAttente ? <span aria-hidden="true" className="size-2 rounded-full bg-primary" /> : null}
                    <ChevronDown className={cn('size-4 stroke-2 text-muted-foreground', !deplie && '-rotate-90')} aria-hidden="true" />
                  </button>
                  {deplie ? (
                    <ul id={idListe}>
                      {famille.entrees.map((entree) => {
                        const actif = entree.id === entreeActive;
                        const compte = comptes.get(entree.id) ?? 0;
                        return (
                          <li key={entree.id}>
                            <Link
                              href={entree.href}
                              onClick={(evenement) => {
                                fermeParUnLien.current = true;
                                onNavigate?.(evenement);
                                fermer();
                              }}
                              aria-current={actif ? 'page' : undefined}
                              className={cn(
                                'ml-8 flex h-11 items-center gap-2 rounded-lg px-3 text-corps',
                                actif ? 'bg-primary/10 font-medium text-foreground' : 'text-encre-douce',
                                FOCUS_RING_RENTRANT,
                              )}
                            >
                              <span className="min-w-0 flex-1 truncate">{t(`items.${entree.cleLibelle}`)}</span>
                              {/* TCK-3072 (AC2) — tout `ok` : le point est éteint ; il ne s'allume qu'en santé dégradée. */}
                              {entree.id === 'sante' && sante === 'degradee' ? (
                                <PointDeSante sante={sante} />
                              ) : compte > 0 ? (
                                // La pastille porte son chiffre ; le nom lu est son voisin `sr-only` (cf. NavigationDeConsole).
                                <>
                                  <span
                                    aria-hidden="true"
                                    className={cn(
                                      'inline-flex h-[1.125rem] min-w-[1.125rem] shrink-0 items-center justify-center rounded-full px-1.5 text-legende leading-none font-semibold tabular-nums',
                                      actif ? 'bg-primary text-primary-foreground' : 'bg-primary/12 text-primary-deep',
                                    )}
                                  >
                                    {compteAffiche(compte)}
                                  </span>
                                  <span className="sr-only">{t('pendingBadge', { count: compte })}</span>
                                </>
                              ) : null}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </nav>
          <div className="shrink-0 border-t border-border px-4 pt-2 pb-[calc(var(--spacing)*2+env(safe-area-inset-bottom))]">
            <LignesDuCompte taille="pouce" fermer={fermer} />
          </div>
        </DialogPrimitive.Popup>
      </SheetPortal>
    </Sheet>
  );
}
