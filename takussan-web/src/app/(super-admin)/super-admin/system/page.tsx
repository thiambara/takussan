import { redirect } from 'next/navigation';

/**
 * TCK-3035 (ADR-0142 § 4) — `/super-admin/system` n'est plus une page : son index de quatre liens a laissé la place
 * à l'entrée « Santé » (onglets État · Tâches en échec · Planificateur) et à « Maintenance ». L'URL reste servie, et
 * renvoie vers Santé avec sa requête : un lien ancien, un favori ou une URL partagée arrivent encore quelque part.
 *
 * Déclarée dans `REDIRECTIONS_DE_CONSOLE` (`@/lib/navigation/inventaire-console`) ; la garde de recensement vérifie
 * qu'elle ne rend rien d'autre qu'une redirection.
 */
export default async function RedirectionVersLaSante({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const requete = new URLSearchParams();
  for (const [cle, valeur] of Object.entries(await searchParams)) {
    for (const v of Array.isArray(valeur) ? valeur : valeur === undefined ? [] : [valeur]) requete.append(cle, v);
  }
  const suite = requete.toString();
  redirect(`/super-admin/system/health${suite ? `?${suite}` : ''}`);
}
