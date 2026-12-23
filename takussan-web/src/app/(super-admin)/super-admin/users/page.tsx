'use client';

import { ListeDesUtilisateurs } from '@/components/admin/super/utilisateurs/ListeDesUtilisateurs';

/**
 * TCK-3087 (audit 09, chantier D ; décision 4a) — la liste des personnes, la recherche d'abord. La page reste cliente :
 * la coque la garde (`GardeDePageDeConsole`) avant de la monter, et son `<title>` (« Utilisateurs · Console Takussan »)
 * est posé par le composant (`<title>` de React 19). « Consulter en tant que … » n'est plus dans la liste : il vit sur
 * la fiche, seulement si l'API le permet.
 */
export default function SuperAdminUsersPage() {
  return <ListeDesUtilisateurs />;
}
