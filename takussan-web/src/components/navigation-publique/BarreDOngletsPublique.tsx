'use client';

import { Suspense } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useSearchParams } from 'next/navigation';
import { CircleUserRound, Compass, Heart, MessageSquare, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/context/AuthContext';
import { hrefDuCompte, porteLaBarrePublique } from '@/lib/navigation/barre-publique';
import { caseActive, CasesDeLaBarre, type CaseDeBarre } from './CasesDeLaBarre';

// TCK-4105 — la barre d'un compte connecté compose le menu de son espace (catalogue, dispositions,
// compteurs) : ce poids ne part plus vers le visiteur anonyme. Le temps qu'elle arrive, la barre
// anonyme tient sa place : mêmes cinq cases, rien ne bouge.
const BarreConnectee = dynamic(() => import('./BarreConnectee').then((m) => m.BarreConnectee), {
  loading: () => <BarreEnAttente />,
});

/**
 * TCK-2493 (ADR-0091) — la barre d'onglets du SITE PUBLIC, sous `lg` : cinq cases égales, fixées en bas.
 *
 * - Anonyme : Explorer · Favoris · Publier · Messages · Compte (décision 2a).
 * - Connecté : Explorer · les deux cases du persona (`casesDuPersona`, dérivées de `DISPOSITIONS`) ·
 *   Messages · Moi. Mêmes compteurs que le menu de `/app` (`useCompteursDuMenu`), sondés sous `lg`
 *   seulement. Changer d'espace change la barre sans recharger : le persona suit `activeProfileId`.
 * - Absente là où une autre couche d'action tient le bas de l'écran (`porteLaBarrePublique`) : fiche,
 *   tunnels, pages par lien ; la carte plein écran la masque par CSS.
 *
 * `data-barre-onglets-publique` : `globals.css` en tire la réserve de `body` (rien de la page sous la
 * barre, TCK-503) et l'assise du dock flottant (la pastille du comparateur se pose au-dessus).
 *
 * `presente` (TCK-2568) — la surcharge d'une PAGE dont le bas ne dépend pas que du chemin : le bien
 * retiré vit sous `/properties/<slug>`, chemin d'une fiche (sa barre d'actions tient le bas), mais
 * n'a pas de barre d'actions — la maquette (Erreurs A, « Bien retiré ») lui donne la barre d'onglets.
 * La page la monte elle-même ; celle du layout, qui suit le chemin, reste absente : une seule barre.
 */
export function BarreDOngletsPublique({ presente = false }: { readonly presente?: boolean } = {}) {
  const pathname = usePathname();
  const { user } = useAuth();
  if (!presente && !porteLaBarrePublique(pathname)) return null;
  if (user) return <BarreConnectee user={user} pathname={pathname} />;
  // La requête n'entre que dans le lien « Compte » : `useSearchParams` sous sa propre frontière, la
  // barre entière est rendue au serveur (sans la requête) même sur une page statique.
  return (
    <Suspense fallback={<BarreAnonyme pathname={pathname} requete="" />}>
      <BarreAnonymeAvecRequete pathname={pathname} />
    </Suspense>
  );
}

function BarreAnonymeAvecRequete({ pathname }: { readonly pathname: string | null }) {
  return <BarreAnonyme pathname={pathname} requete={useSearchParams()?.toString() ?? ''} />;
}

function BarreEnAttente() {
  return <BarreAnonyme pathname={usePathname()} requete="" />;
}

function BarreAnonyme({ pathname, requete }: { readonly pathname: string | null; readonly requete: string }) {
  const t = useTranslations('navigationPublique.onglets');
  const cases: CaseDeBarre[] = [
    { id: 'explorer', href: '/', libelle: t('explorer'), icone: Compass },
    { id: 'favoris', href: '/favorites', libelle: t('favoris'), icone: Heart },
    { id: 'publier', href: '/publish', libelle: t('publier'), icone: Plus },
    // Messages demande une session : `/app/messages` passe par la connexion (`proxy.ts`), et revient.
    { id: 'messages', href: '/app/messages', libelle: t('messages'), icone: MessageSquare },
    // TCK-568 — « Se connecter » ramènera à la page quittée, filtres compris.
    { id: 'compte', href: hrefDuCompte(requete ? `${pathname}?${requete}` : pathname), libelle: t('compte'), icone: CircleUserRound },
  ];
  return <CasesDeLaBarre cases={cases} actif={caseActive(pathname)} />;
}
