import { redirect } from 'next/navigation';

/**
 * TCK-3078 — `/super-admin/ai` n'est plus une page : l'IA vit en quatre onglets adressables (Rôles · Usages ·
 * Fournisseurs et modèles · Coûts), un onglet par route. L'URL reste servie, et renvoie vers Rôles avec sa requête : un
 * lien ancien (la sonde `ai_providers` de Santé, un favori) arrive encore quelque part.
 *
 * Déclarée dans `REDIRECTIONS_DE_CONSOLE` (`@/lib/navigation/inventaire-console`) ; la garde de recensement vérifie
 * qu'elle ne rend rien d'autre qu'une redirection.
 */
export default async function RedirectionVersLesRoles({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const requete = new URLSearchParams();
  for (const [cle, valeur] of Object.entries(await searchParams)) {
    for (const v of Array.isArray(valeur) ? valeur : valeur === undefined ? [] : [valeur]) requete.append(cle, v);
  }
  const suite = requete.toString();
  redirect(`/super-admin/ai/roles${suite ? `?${suite}` : ''}`);
}
