/**
 * TCK-1519 (P73.03, TCK-546) — le lien d'une pièce KYC, tel que le navigateur doit l'ouvrir.
 *
 * L'API émet `signed_url` sur son propre hôte, et garde `kyc.documents.show` sous `auth:sanctum`
 * en plus de la signature : une navigation n'y porte aucun Bearer, et la pièce rendait 401. Le
 * lien vise donc le relais du front, `/api/kyc/documents/[media]`, qui pose le jeton du cookie. Le
 * chemin est le même des deux côtés : on garde chemin et requête (la signature, relative depuis
 * TCK-1059, ne dépend pas de l'hôte), et on laisse l'origine.
 *
 * Un lien qui ne vise pas une pièce KYC est rendu tel quel.
 */
import { cheminApi } from '@/lib/chemin-api';

const CHEMIN_PIECE_KYC = /^\/api\/kyc\/documents\/\d+$/;

/**
 * TCK-3090 (ADR-0144 § 5) — lue depuis la console, la pièce est signée sur `/api/admin/kyc/documents/{id}` :
 * la vue plateforme ne vaut que sous `/api/admin`. Le relais de la console (`/api/super-admin/[...path]`) la
 * relaie au même chemin de l'API, et la signature relative reste la même.
 */
const CHEMIN_PIECE_KYC_CONSOLE = /^\/api\/admin\/kyc\/documents\/(\d+)$/;

export function lienPieceKyc(signedUrl: string): string {
  let url: URL;
  try {
    url = new URL(signedUrl);
  } catch {
    return signedUrl;
  }
  if (CHEMIN_PIECE_KYC.test(url.pathname)) return `${url.pathname}${url.search}`;
  const console = CHEMIN_PIECE_KYC_CONSOLE.exec(url.pathname);
  return console ? `${cheminApi`/api/super-admin/kyc/documents/${console[1]}`}${url.search}` : signedUrl;
}
