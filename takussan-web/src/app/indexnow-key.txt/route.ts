/**
 * `/indexnow-key.txt` — le fichier de clé IndexNow (TCK-3021, ADR-0141 § 4).
 *
 * L'API notifie IndexNow (`App\Services\Seo\IndexNow`) en désignant ce fichier par `keyLocation` ;
 * le moteur le lit pour vérifier que l'hôte lui a bien confié la clé. À la RACINE : un fichier de
 * clé ne couvre que les URL de son dossier, et celui-ci couvre `/fr`, `/en` et `/wo`.
 *
 * ⚠ **Un nom FIXE, et non `/{clé}.txt` comme le ticket l'écrivait.** Une route dynamique à la racine
 * (`app/[cle].txt`) côtoierait `app/[locale]`, et Next refuse deux segments dynamiques de noms
 * différents au même niveau. Le protocole admet tout nom à la racine dès que `keyLocation` le
 * désigne. Hors de la surface localisée : `.txt` est une extension de `EXTENSIONS_DE_FICHIERS`
 * (ADR-0026 § 2).
 *
 * `INDEXNOW_KEY` est une clé SERVEUR, lue à l'exécution — la même valeur que la clé homonyme de
 * l'API. Absente ou mal formée : **404**, comme le serait une clé qui n'existe pas. Elle n'est pas
 * un secret (le protocole la publie ici), mais elle ne passe pas par `config-publique.ts` : aucun
 * navigateur n'en a l'usage.
 */
export const dynamic = 'force-dynamic';

/** Le format d'une clé selon le protocole : 8 à 128 caractères `[a-zA-Z0-9-]`. */
const MOTIF_DE_CLE = /^[a-zA-Z0-9-]{8,128}$/;

export function GET(): Response {
  const cle = (process.env.INDEXNOW_KEY ?? '').trim();

  if (!MOTIF_DE_CLE.test(cle)) return new Response(null, { status: 404 });

  return new Response(cle, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
}
