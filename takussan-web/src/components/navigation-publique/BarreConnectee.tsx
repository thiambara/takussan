'use client';

import { Compass, MessageSquare, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { AnnonceDesNonLus } from '@/components/layout/AnnonceDesNonLus';
import { useCompteursDuMenu } from '@/components/layout/useCompteursDuMenu';
import type { EntreeRendue } from '@/components/layout/useMenuDeLEspace';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { initialesDe } from '@/lib/identite';
import { HREF_COMPTE, libellePublic, REQUETE_BARRE_PUBLIQUE } from '@/lib/navigation/barre-publique';
import type { User } from '@/types/user';
import { caseActive, CasesDeLaBarre, type CaseDeBarre } from './CasesDeLaBarre';
import { useEspacePublic } from './useEspacePublic';
import { useLibelleDuCompteur } from './useLibelleDuCompteur';

export function BarreConnectee({ user, pathname }: { readonly user: User; readonly pathname: string | null }) {
  const t = useTranslations('navigationPublique.onglets');
  const tNav = useTranslations('nav.sidebar');
  const tAdmin = useTranslations('nav.admin');
  const sousLg = useMatchesMedia(REQUETE_BARRE_PUBLIQUE);
  const espace = useEspacePublic(user);
  const messagerie = espace.entrees.find((e) => e.id === 'messagerie') ?? null;
  const comptees = messagerie ? [...espace.cases, messagerie] : espace.cases;
  const compteurs = useCompteursDuMenu(comptees, { agencyIsStandard: espace.agencyIsStandard, actif: sousLg });
  const libelleCompteur = useLibelleDuCompteur();
  const libelleDe = (e: EntreeRendue) => {
    // Un libellé propre au site public (« Loyer »), sinon celui de l'entrée de menu (`nav.sidebar`,
    // déjà abrégé par `ongletsDuMenu`).
    const court = libellePublic(e.id, espace.persona);
    if (court) return t(court);
    return e.labelSpace === 'nav.admin' ? tAdmin(e.labelKey) : tNav(e.labelKey);
  };
  const compter = (e: EntreeRendue) => {
    const compte = e.counterKey ? compteurs[e.counterKey] : 0;
    return e.counterKey && compte > 0 ? { compte, libelleCompteur: libelleCompteur(e.counterKey, compte) } : {};
  };
  const initiales = initialesDe(user);
  const cases: CaseDeBarre[] = [
    { id: 'explorer', href: '/', libelle: t('explorer'), icone: Compass },
    ...espace.cases.map((e) => ({ id: e.id, href: e.href, libelle: libelleDe(e), icone: e.icon, ...compter(e) })),
    {
      id: 'messages',
      href: '/app/messages',
      libelle: t('messages'),
      icone: MessageSquare,
      ...(messagerie ? compter(messagerie) : {}),
    },
    {
      id: 'compte',
      href: HREF_COMPTE,
      libelle: t('moi'),
      avatar: initiales ?? <UserRound className="size-3.5" aria-hidden />,
    },
  ];
  return (
    <CasesDeLaBarre cases={cases} actif={caseActive(pathname)}>
      {/* La pastille est muette (`aria-hidden`) : la région live annonce les nouveaux non-lus (WCAG 4.1.3). */}
      <AnnonceDesNonLus compte={compteurs.unreadMessages} actif={sousLg} />
    </CasesDeLaBarre>
  );
}
