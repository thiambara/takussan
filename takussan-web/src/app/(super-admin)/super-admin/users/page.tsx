import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ListeDesUtilisateurs } from '@/components/admin/super/utilisateurs/ListeDesUtilisateurs';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.personnes.liste');
  return { title: t('metaTitle') };
}

/**
 * TCK-3087 (audit 09, chantier D ; décision 4a) — la liste des personnes, la recherche d'abord. « Consulter en tant que … »
 * n'est plus dans la liste : il vit sur la fiche, seulement si l'API le permet.
 *
 * TCK-3905 (P337.01) — la page est serveur pour son `<title>` : posé par le composant, il était repris par celui du site
 * une seconde après un chargement direct. La liste, son URL et sa lecture restent dans le composant client.
 */
export default async function SuperAdminUsersPage() {
  const reservee = await garderPageDeConsole('/super-admin/users');
  if (reservee) return reservee;
  return <ListeDesUtilisateurs />;
}
