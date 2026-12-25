/**
 * TCK-2477 (ADR-0089 §1) — les pages de `/app` qui n'ont PAS d'entrée de menu, et pourquoi.
 *
 * Clé : le motif de route tel que `MOTIFS_DE_ROUTE` le calcule (groupes `(…)` retirés). Une page
 * neuve sans entrée ni ligne ici fait rougir `arborescence.test.ts`.
 */
export const HORS_MENU: Readonly<Record<string, string>> = {
  '/app/[...introuvable]': 'Attrape-tout des URL inconnues : rend l’« introuvable » du tableau de bord.',
  '/app/account/privacy': 'Atteinte depuis le profil (confidentialité, effacement du compte).',
  '/app/crm': 'Redirection permanente vers /app/customers (TCK-042), gardée pour les anciens favoris.',
  '/app/crm/pipeline': 'Atteinte depuis la liste des clients (le tableau du pipeline, TCK-083).',
  '/app/notifications': 'Atteinte par la cloche de la barre haute.',
  '/app/overview': 'Redirection vers « Rapports » (TCK-2628, ADR-0096 § 4), gardée pour les signets, les e-mails et les notifications.',
  '/app/overview/agency': 'Redirection vers « Rapports » (TCK-2628, ADR-0096 § 4), gardée pour les signets, les e-mails et les notifications.',
  '/app/overview/agent': 'Redirection vers « Rapports » (TCK-2628, ADR-0096 § 4), gardée pour les signets, les e-mails et les notifications.',
  '/app/overview/alerts': 'Redirection vers « Rapports » (TCK-2628, ADR-0096 § 4), gardée pour les signets, les e-mails et les notifications.',
  '/app/overview/exports': 'Redirection vers « Rapports » (TCK-2628, ADR-0096 § 4), gardée pour les signets, les e-mails et les notifications.',
  '/app/overview/kpis': 'Redirection vers « Rapports » (TCK-2628, ADR-0096 § 4), gardée pour les signets, les e-mails et les notifications.',
  '/app/overview/owner': 'Redirection vers « Rapports » (TCK-2628, ADR-0096 § 4), gardée pour les signets, les e-mails et les notifications.',
  '/app/overview/tenant': 'Redirection vers l’accueil, qui porte « Ma situation » (TCK-2625), gardée pour les anciens liens.',
  '/app/pieces': 'Atteinte par l’étape « Pièces » (ou `kyc` du bailleur) du groupe « Démarrer » (TCK-2614).',
  '/app/profile': 'Atteinte par la carte du compte, en pied de barre latérale.',
  '/app/profile/contact': 'Rubrique du sommaire du profil, TCK-2635 (coordonnées : téléphone, courriel).',
  '/app/profile/delete-account': 'Rubrique du sommaire du profil, TCK-2635 (suppression du compte).',
  '/app/profile/directory': 'Rubrique du sommaire du profil, TCK-2635 (annuaire public du bailleur, où il ne paraît que s’il le choisit).',
  '/app/profile/language': 'Rubrique du sommaire du profil, TCK-2635 (langue de l’interface).',
  '/app/profile/menu': 'Rubrique du sommaire du profil, TCK-2635 (menu et affichage : menu par défaut, barre latérale de cet appareil).',
  '/app/profile/notifications': 'Atteinte depuis le profil (préférences de notification).',
  '/app/profile/payouts': 'Rubrique du sommaire du profil, TCK-2635 (moyens de versement).',
  '/app/profile/professional': 'Rubrique du sommaire du profil, TCK-2635 (profil professionnel : l’agent ou le prestataire).',
  '/app/profile/public-profile': 'Rubrique du sommaire du profil, TCK-2635 (profil public).',
  '/app/profile/search-preferences': 'Rubrique du sommaire du profil, TCK-2635 (préférences de recherche).',
  '/app/profile/security': 'Rubrique du sommaire du profil, TCK-2635 (double authentification, téléphone, courriel, sessions actives).',
  '/app/profile/security/linked-accounts': 'Retour de Google ou Facebook après « Lier », depuis la rubrique « Sécurité » (TCK-3602) : aucun lien n’y mène.',
  '/app/profile/spaces': 'Rubrique du sommaire du profil, TCK-2635 (mes espaces).',
  '/app/profile/timezone': 'Rubrique du sommaire du profil, TCK-2635 (fuseau horaire).',
  '/app/settings/agency/upgrade': 'Atteinte par la carte « Passer en pro » (TCK-267).',
};
