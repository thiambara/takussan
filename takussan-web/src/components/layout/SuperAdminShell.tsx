'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { User } from '@/types/user';
import { BandeauxDuSite } from '@/components/announcements/BandeauxDuSite';
import { LienEvitement } from '@/components/shared/LienEvitement';
import { PlatformAbilitiesProvider, usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import { GardeDePageDeConsole } from '@/components/admin/super/briques/GardeDePageDeConsole';
import { useAutorisation } from '@/components/admin/super/briques/Geste';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { entreeDeLaRoute, familleDeLaRoute, ongletsDuTelephone } from '@/lib/navigation/coque-de-console';
import { consolePour, routeDeConsole, type IdDeFamille } from '@/lib/navigation/inventaire-console';
import { cn } from '@/lib/utils';
import { FournisseurDEnTete, useDeclarationDEnTete } from './en-tete-de-la-coque';
import { useRaccourciDeLaPalette } from './usePaletteDeCommandes';
import { ChangementDePage } from './changement-de-page/ChangementDePage';
import { useChoixDUnePage } from './changement-de-page/useFocusDeLaPage';
import { useSurApple } from './useSurApple';
import { BandeauDImpersonationDeConsole } from './console/BandeauDImpersonationDeConsole';
import { useComptesDeLaConsole, useSanteDeLaCoque } from './console/donnees-de-la-coque';
import { ColonneDeConsole, RailDeConsole } from './console/NavigationDeConsole';
import { PaletteDeConsole } from './console/PaletteDeConsole';
import { TitresDeLaBarreDeConsole } from './console/titre-de-la-barre';
import { EnTeteDeConsole, MenuDeConsole, OngletsDeConsole } from './console/TelephoneDeConsole';

interface SuperAdminShellProps {
  user: User;
  /** TCK-600 — les gestes de l'opérateur, résolus par le layout : ils filtrent toute la console. */
  abilities: PlatformAbilities;
  children: React.ReactNode;
}

/**
 * Cible du lien d'évitement (TCK-359). Exporté parce que le test le vérifie et parce qu'un
 * `id` recopié à deux endroits est un `id` qui divergera : le lien et le `<main>` le lisent ici.
 */
export const SUPER_ADMIN_MAIN_ID = 'super-admin-main';

/**
 * La coque de la console `/super-admin` (TCK-145), refaite par TCK-3036 sur la maquette `console-coque` a=c
 * (ADR-0142, ADR-0106) : **Lin, deux niveaux**.
 *
 * - **Liseré** `primary` de 4 px, permanent, au-dessus de tout (TCK-358 : le signal cross-tenant est ce liseré).
 * - **Bandeau d'impersonation** sous le liseré quand une session est ouverte (lu avec les route handlers dédiés,
 *   aucun jeton dans la page, ADR-0055).
 * - **Bureau (`lg`)** : le rail des familles (56 px) + la colonne de la famille vue (224 px) ; **tablette (`md` à
 *   `lg`)** : le rail seul, la colonne s'ouvre en panneau SUPERPOSÉ au clic d'une famille (`Échap` le ferme), sans
 *   repousser le contenu ; **téléphone** : en-tête de 56 px, onglets du niveau, Menu en feuille.
 * - **« Aller à »** (`⌘ K` / `Ctrl K`) : la palette de la console, sur le moteur de celle de `/app`.
 * - **Contenu** sur `background` (plus `muted`), qui défile seul, sous la portée de densité de `/app`
 *   (`data-portee-app`, ADR-0107, TCK-2685), et sous la portée de la console (`data-portee-console`, ADR-0142,
 *   amendement du 2026-12-03) ; `data-barre-onglets` relève le toast et le dock au-dessus des onglets.
 *
 * Plus de surface sombre : la classe `dark` a quitté la coque (décision 1a). Plus de `UserMenu`, de `GlobalSearch`,
 * ni de « Retour à l'espace perso » : le compte est au pied de la colonne et dans le Menu.
 *
 * TCK-503 — `h-dvh`, jamais `h-screen` : au téléphone, la barre d'adresse ne se rétracte que sur un défilement du
 * DOCUMENT, et ici c'est le `<main>` qui défile ; `100vh` laisserait la dernière bande de contenu sous le pli.
 */
export function SuperAdminShell({ user, abilities, children }: SuperAdminShellProps) {
  return (
    <PlatformAbilitiesProvider value={abilities}>
      {/* Ce qu'une page DÉCLARE à l'en-tête du téléphone (le mécanisme de `/app`, TCK-2617) : la console n'en lit
          que le détail (flèche de retour, titre, sans onglets), cf. `CoqueDeLaConsole`. */}
      <FournisseurDEnTete>
        <CoqueDeLaConsole user={user}>{children}</CoqueDeLaConsole>
      </FournisseurDEnTete>
    </PlatformAbilitiesProvider>
  );
}

function CoqueDeLaConsole({ user, children }: { readonly user: User; readonly children: React.ReactNode }) {
  const pathname = usePathname();
  const t = useTranslations('nav.superAdmin');
  const tCoque = useTranslations('nav.superAdmin.coque');
  const tPalette = useTranslations('nav.palette');
  const peut = useAutorisation();
  const { level } = usePlatformAbilities();
  const surApple = useSurApple();
  const sante = useSanteDeLaCoque();

  // Les seules familles du niveau : une entrée filtrée n'est pas montée, donc son compte ne part pas.
  const familles = consolePour(peut);
  const comptes = useComptesDeLaConsole(familles);
  const route = routeDeConsole(pathname);
  const familleActive = familleDeLaRoute(pathname);
  const entreeActive = entreeDeLaRoute(pathname)?.id ?? null;

  // La famille VUE : celle de la page, jusqu'à ce qu'on en choisisse une au rail ; une navigation la rend à la page.
  const [choix, setChoix] = useState<{ readonly chemin: string | null; readonly famille: IdDeFamille } | null>(null);
  const familleVue = choix && choix.chemin === pathname ? choix.famille : (familleActive ?? familles[0]?.id ?? null);
  const familleMontree = familles.find((f) => f.id === familleVue) ?? familles[0] ?? null;

  const [paletteOuverte, setPaletteOuverte] = useState(false);
  const [menuOuvert, setMenuOuvert] = useState(false);
  const [menuDuCompteOuvert, setMenuDuCompteOuvert] = useState(false);
  const [panneauOuvert, setPanneauOuvert] = useState(false);
  const retourDuFocus = useRef<HTMLElement | null>(null);
  // P337.05 (ADR-0156 § 2) — une page choisie dans la colonne, le Menu ou « Aller à » : le focus ira à son `<main>`.
  const choixDUnePage = useChoixDUnePage();

  const ouvrirPalette = () => {
    retourDuFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPanneauOuvert(false);
    setPaletteOuverte(true);
  };
  useRaccourciDeLaPalette({
    actif: true,
    ouverte: paletteOuverte,
    changer: (o) => (o ? ouvrirPalette() : setPaletteOuverte(false)),
  });

  // AC-F6 — le panneau de la tablette se ferme à `Échap`.
  useEffect(() => {
    if (!panneauOuvert) return undefined;
    const surTouche = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanneauOuvert(false);
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [panneauOuvert]);

  const choisirFamille = (famille: IdDeFamille) => {
    setChoix({ chemin: pathname, famille });
    setPanneauOuvert((ouvert) => !(ouvert && famille === familleVue));
  };

  // L'ENTRÉE titre l'en-tête du téléphone (« Alertes » sur « Règles ») : ses onglets sont dans la page (maquettes
  // `console-alertes`, `console-f10-rapports`).
  // ADR-0142 (amendement du 2026-12-03) — le libellé COURT de l'entrée quand l'inventaire en a un (« Modèles »,
  // pas « Modèles de notific… ») : la barre du téléphone n'a la place que d'un mot ou deux.
  const cle = route?.entree.cleLibelle ?? null;
  const titreLong = cle ? t(`items.${cle}`) : tCoque('titreParDefaut');
  const titre = cle && t.has(`itemsCourts.${cle}`) ? t(`itemsCourts.${cle}`) : titreLong;
  // ADR-0142 (amendement du 2026-12-03) — une page de DÉTAIL (une fiche, un dossier) se déclare par `DeclarerEnTete
  // forme="detail"` : au téléphone, la barre porte « ← » et le nom de l'objet, les onglets s'effacent (maquettes
  // `EcranConsole sansOnglets entete={<EnTeteConsole retour>}`). La console ne lit QUE cette forme : le titre que
  // `PageHeader` déclare de lui-même (sans forme) ne change rien ici.
  const declaration = useDeclarationDEnTete();
  const detail = declaration.forme === 'detail';
  // Clôture du 2026-12-04 — un détail efface les onglets du téléphone, sauf s'il déclare les garder (portefeuille,
  // reversement, alerte : maquettes `EnTeteConsole retour` SANS `sansOnglets`).
  const sansOnglets = detail && declaration.gardeLesOnglets !== true;
  // Lot fidélité 5 — une RACINE nommée : la carte d'une famille réservée (`FamilleReservee`) titre la barre du nom de
  // la famille (« Radar », maquette f12-annonces a-8 au téléphone), pas de l'entrée (« Annonces »). Aucune autre
  // page de la console ne déclare `forme="racine"`.
  const racineNommee = declaration.forme === 'racine' && declaration.titre ? declaration.titre : null;
  const titreDeLaBarre = detail && declaration.titre ? declaration.titre : (racineNommee ?? titre);
  const titresDeLaBarre = [...new Set([titreDeLaBarre, titre, titreLong])];
  const raccourci = surApple ? tPalette('raccourciMac') : tPalette('raccourciAutre');

  return (
    <div
      className="relative flex h-dvh flex-col bg-background text-foreground"
      // TCK-3036 — la portée de densité de `/app` (ADR-0107) : jetons, trait d'icône et primitives des 50 pages.
      data-portee-app=""
      // ADR-0142, amendement du 2026-12-03 — et la portée de la console, qui redéfinit ENSUITE les jetons de
      // quelques briques (bouton, sélecteur, table, pastille, puce, libellé, titres de calque) : `globals.css`,
      // bloc `portee-de-la-console`.
      data-portee-console=""
      data-barre-onglets={sansOnglets ? undefined : ''}
    >
      <div className="h-[0.25rem] shrink-0 bg-primary" aria-hidden="true" />
      {/* TCK-359 — PREMIER élément focalisable du document. */}
      <LienEvitement cible={SUPER_ADMIN_MAIN_ID} />
      <BandeauDImpersonationDeConsole />
      <EnTeteDeConsole
        titre={titreDeLaBarre}
        retour={detail ? { repli: declaration.repli ?? route?.entree.href ?? '/super-admin' } : null}
        // Passe des briques (2026-12-04) — les actions qu'un détail déclare : derrière « ⋯ », aucune perdue.
        actions={detail ? declaration.actions : undefined}
        onAllerA={ouvrirPalette}
        onPlus={() => setMenuOuvert(true)}
      />
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className="hidden md:flex md:h-full">
          <RailDeConsole
            familles={familles}
            familleActive={familleActive}
            familleVue={familleVue}
            comptes={comptes}
            sante={sante}
            onChoisir={choisirFamille}
          />
          <ColonneDeConsole
            user={user}
            famille={familleMontree}
            entreeActive={entreeActive}
            comptes={comptes}
            sante={sante}
            raccourci={raccourci}
            onAllerA={ouvrirPalette}
            onNavigate={choixDUnePage.choisir}
            menuDuCompteOuvert={menuDuCompteOuvert}
            onMenuDuCompte={setMenuDuCompteOuvert}
            className="hidden lg:flex"
          />
        </div>
        {panneauOuvert ? (
          // Entre `md` et `lg` : la colonne en panneau superposé, contre le rail ; un appui à côté le ferme.
          <div className="absolute inset-0 z-30 hidden md:block lg:hidden" data-slot="panneau-de-la-tablette">
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              className="absolute inset-0 cursor-default bg-transparent"
              onClick={() => setPanneauOuvert(false)}
            />
            <ColonneDeConsole
              user={user}
              famille={familleMontree}
              entreeActive={entreeActive}
              comptes={comptes}
              sante={sante}
              raccourci={raccourci}
              onAllerA={ouvrirPalette}
              onNavigate={(evenement) => {
                choixDUnePage.choisir(evenement);
                setPanneauOuvert(false);
              }}
              menuDuCompteOuvert={false}
              onMenuDuCompte={() => undefined}
              forme="panneau"
              className="absolute inset-y-0 left-[3.5rem] shadow-panneau"
            />
          </div>
        ) : null}
        <main
          id={SUPER_ADMIN_MAIN_ID}
          // `-1` : hors du parcours de tabulation, mais focalisable par programme (lien d'évitement).
          tabIndex={-1}
          className={cn('relative min-h-0 min-w-0 flex-1 overflow-y-auto bg-background focus:outline-none')}
        >
          {/* TCK-572 — les bandeaux du site DANS la zone qui défile, comme `AppShell`. */}
          <BandeauxDuSite emplacement="page" />
          {/* TCK-3037 (ADR-0142 § 2) — la garde de page, AVANT de monter la page.
              Clôture du 2026-12-04 — au téléphone, 16 px (`p-4` des maquettes `EcranConsole`), et 0 en haut quand la
              page porte des onglets collants (ils commencent sous la barre ; `PageHeader` de la console pose les 8 px
              de `pt-2` dans ce qui colle, y = 68). Au bureau, 21,6 px au lieu de 25,2 quand la page porte un fil
              d'Ariane (maquettes : le fil à `pt-6`, puis la tête à `pt-2`). */}
          <div className="px-4 py-4 max-md:has-[[data-onglets-de-page]]:pt-0 md:px-6 md:py-8 lg:px-8 lg:pt-7 lg:has-[[data-fil-de-console]]:pt-6">
            <TitresDeLaBarreDeConsole value={titresDeLaBarre}>
              <GardeDePageDeConsole>{children}</GardeDePageDeConsole>
            </TitresDeLaBarreDeConsole>
          </div>
        </main>
      </div>
      {sansOnglets ? null : (
        <OngletsDeConsole
          onglets={ongletsDuTelephone(level, peut)}
          entreeActive={entreeActive}
          comptes={comptes}
          sante={sante}
          menuOuvert={menuOuvert}
          rechercheOuverte={paletteOuverte}
          onRecherche={ouvrirPalette}
          onMenu={() => setMenuOuvert(true)}
        />
      )}
      <MenuDeConsole
        user={user}
        ouvert={menuOuvert}
        onOuvertChange={setMenuOuvert}
        familles={familles}
        familleActive={familleActive}
        entreeActive={entreeActive}
        comptes={comptes}
        sante={sante}
        onNavigate={choixDUnePage.choisir}
      />
      <PaletteDeConsole ouverte={paletteOuverte} onOuverteChange={setPaletteOuverte} comptes={comptes} retourDuFocus={retourDuFocus} onChoisirUnePage={choixDUnePage.choisir} />
      <ChangementDePage contenu={SUPER_ADMIN_MAIN_ID} choix={choixDUnePage} />
    </div>
  );
}
