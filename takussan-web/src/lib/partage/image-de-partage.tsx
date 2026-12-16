import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ImageResponse } from 'next/og';
import sharp from 'sharp';

import { RAYONS } from '@/components/brand/Logo';
import { NOM_DU_SITE } from '@/lib/jsonld-site';
import { PALETTE_CLAIRE } from '@/lib/palette-de-la-charte';

/**
 * Le générateur commun des images de partage — TCK-3023 (ADR-0141).
 *
 * Un lien Takussan partagé sur WhatsApp, Facebook ou X montrait le seul logo, ou la photo brute
 * d'une fiche, sans prix ni lieu. Ce module rend une carte 1200 × 630 aux couleurs de la charte
 * (« Ancrage Local Contemporain ») : un surtitre, une ligne principale en Bricolage (le prix, ou
 * le nom d'un profil), une ligne de lieu en DM Sans, un détail, et la photo en fond quand il y en a
 * une. Les pages de lieu (TCK-3028) et les guides (TCK-3029) le reprennent tel quel.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * TROIS RÈGLES, TOUTES PORTEUSES
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * 1. **Le texte est CENTRÉ.** WhatsApp recadre la vignette en carré, au centre (630 × 630 sur
 *    1200 × 630) : un prix posé à gauche y est coupé. Le prix et le quartier tiennent donc dans la
 *    bande centrale, et le mot-symbole, qui peut se perdre, va au coin.
 * 2. **JPEG, pas PNG.** Mesuré sur une photo du dépôt : le PNG de Satori pèse plusieurs centaines
 *    de kilo-octets, et WhatsApp ignore une image trop lourde. La carte est rendue puis réencodée
 *    par `sharp` (dépendance déjà déclarée). La photo est elle aussi téléchargée PAR NOUS et passée
 *    en `data:` : `next/og` refuse toute adresse locale ou privée (protection SSRF), donc l'API
 *    de développement, et ne lit pas tous les formats que l'API sert.
 * 3. **Jamais d'erreur.** Une photo qui ne vient pas → la carte sans photo ; une carte qui ne se
 *    rend pas (police absente, Satori qui lève) → l'image du site. Le rendu est donc fait EN
 *    ENTIER ici, avant de répondre : un `ImageResponse` rendu en flux échouerait après l'envoi des
 *    en-têtes, en 200 tronqué.
 *
 * Les couleurs sont écrites en clair parce que Satori ne lit pas les jetons CSS ; ce sont celles de
 * `globals.css` (`--foreground`, `--background`, `--primary`), comme l'image du site.
 */

export const TAILLE_IMAGE_DE_PARTAGE = { width: 1200, height: 630 } as const;

/** Le type de la carte générée — `image/jpeg`, cf. règle 2. */
export const TYPE_IMAGE_DE_PARTAGE = 'image/jpeg';

/** L'image du site (le logo), rendue en PNG comme depuis TCK-759. */
export const TYPE_IMAGE_DU_SITE = 'image/png';

/**
 * Les couleurs de la carte, celles de la marque sur sa barre d'encre (TCK-621) : Satori ne lit pas les
 * variables CSS, elles viennent donc du module engendré de la palette (ADR-0145).
 */
const ENCRE = PALETTE_CLAIRE.foreground;
const LIN = PALETTE_CLAIRE.background;
const TERRACOTTA = PALETTE_CLAIRE.primary;

/** L'encre à l'opacité `alpha`, pour le voile posé sur la photo. */
function encreA(alpha: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(ENCRE.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Le nom en capitales, comme le `Logo` (qui les obtient par `uppercase`). */
const MARQUE = NOM_DU_SITE.toUpperCase();

/** La qualité JPEG de la carte et de la photo : sous 200 Kio pour une photo chargée, mesuré. */
const QUALITE_JPEG = 80;

/** Délai et plafond de la photo : au-delà, la carte part sans elle. */
const DELAI_PHOTO_MS = 3000;
const PLAFOND_PHOTO_OCTETS = 5 * 1024 * 1024;

/** Ce qu'une carte de partage affiche. Tout est déjà traduit : le générateur n'a pas de langue. */
export interface CarteDePartage {
  /** Au-dessus de la ligne principale, en terracotta : « En location », « Agence immobilière ». */
  readonly surtitre?: string | null;
  /** La ligne principale, en Bricolage : le prix d'un bien, le nom d'un profil. */
  readonly principal: string;
  /** Le complément de la ligne principale, plus petit : « / mois ». */
  readonly complement?: string | null;
  /** Le lieu, ou ce qui en tient lieu : « Mermoz · Dakar ». */
  readonly lieu?: string | null;
  /** Une dernière ligne, coupée à deux lignes : le titre de l'annonce, « 12 biens · ★ 4,8 ». */
  readonly detail?: string | null;
  /** L'URL d'une photo de fond ; `null` → fond d'encre. */
  readonly photo?: string | null;
  /** L'URL d'une image ronde au-dessus du texte : le logo d'une agence, la photo d'un agent. */
  readonly vignette?: string | null;
}

/** Le diamètre de la vignette ronde. */
const DIAMETRE_VIGNETTE = 168;

interface PoliceSatori {
  readonly name: string;
  readonly data: Buffer;
  readonly weight: 500 | 700;
  readonly style: 'normal';
}

/**
 * Les polices du dépôt (`src/app/fonts/`, provenance dans son README) : Satori ne lit ni le
 * `woff2` ni une fonte variable, d'où des `woff` statiques — Bricolage 700, DM Sans 500, chacune
 * en `latin` et `latin-ext` (le « ŋ » du wolof). Lues une fois par processus.
 */
let polices: Promise<PoliceSatori[]> | null = null;

function chargerPolices(): Promise<PoliceSatori[]> {
  const dossier = join(process.cwd(), 'src', 'app', 'fonts');
  const lire = (fichier: string) => readFile(join(dossier, fichier));
  polices ??= Promise.all([
    lire('bricolage-grotesque-latin-700-normal.woff'),
    lire('bricolage-grotesque-latin-ext-700-normal.woff'),
    lire('dm-sans-latin-500-normal.woff'),
    lire('dm-sans-latin-ext-500-normal.woff'),
  ]).then(([bricolage, bricolageExt, dmSans, dmSansExt]) => [
    { name: 'Bricolage Grotesque', data: bricolage, weight: 700, style: 'normal' },
    { name: 'Bricolage Grotesque', data: bricolageExt, weight: 700, style: 'normal' },
    { name: 'DM Sans', data: dmSans, weight: 500, style: 'normal' },
    { name: 'DM Sans', data: dmSansExt, weight: 500, style: 'normal' },
  ]);
  // Une lecture ratée ne reste pas en mémoire : la requête suivante réessaie.
  polices.catch(() => {
    polices = null;
  });
  return polices;
}

/**
 * Une image distante, téléchargée, recadrée et passée en `data:` — `null` sur toute panne (délai,
 * statut, type, poids, décodage) : la carte part alors sans elle. La photo de fond sort en JPEG à
 * la taille de la carte ; la vignette en PNG carré (un logo garde sa transparence).
 */
export async function imageEnDonnees(
  url: string | null | undefined,
  forme: 'fond' | 'vignette' = 'fond',
): Promise<string | null> {
  if (!url) return null;
  try {
    const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_PHOTO_MS) });
    if (!reponse.ok) return null;
    if (!(reponse.headers.get('content-type') ?? '').startsWith('image/')) return null;
    const octets = Buffer.from(await reponse.arrayBuffer());
    if (octets.byteLength === 0 || octets.byteLength > PLAFOND_PHOTO_OCTETS) return null;
    if (forme === 'vignette') {
      const cote = DIAMETRE_VIGNETTE * 2;
      const png = await sharp(octets).resize(cote, cote, { fit: 'cover' }).png().toBuffer();
      return `data:image/png;base64,${png.toString('base64')}`;
    }
    const jpeg = await sharp(octets)
      .resize(TAILLE_IMAGE_DE_PARTAGE.width, TAILLE_IMAGE_DE_PARTAGE.height, { fit: 'cover' })
      .jpeg({ quality: QUALITE_JPEG })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
  } catch {
    return null;
  }
}

/** Le symbole « lever de toit » du logo, mêmes tracés que `SymboleTakussan`. */
function Symbole({ largeur }: { readonly largeur: number }) {
  return (
    <svg width={largeur} height={(largeur * 30) / 42.8} viewBox="2.6 11.6 42.8 30" fill="none">
      {RAYONS.map((d) => (
        <path key={d} d={d} stroke={TERRACOTTA} strokeWidth={2.6} strokeLinecap="round" />
      ))}
      <path d="M13 33 24 23l11 10" stroke={LIN} strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 39.5H43" stroke={LIN} strokeWidth={3} strokeLinecap="round" />
    </svg>
  );
}

function Carte({
  carte,
  photo,
  vignette,
}: {
  readonly carte: CarteDePartage;
  readonly photo: string | null;
  readonly vignette: string | null;
}) {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        position: 'relative',
        background: ENCRE,
        color: LIN,
        fontFamily: 'DM Sans',
      }}
    >
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element -- Satori ne rend que `<img>`.
        <img
          src={photo}
          alt=""
          width={TAILLE_IMAGE_DE_PARTAGE.width}
          height={TAILLE_IMAGE_DE_PARTAGE.height}
          style={{ position: 'absolute', top: 0, left: 0, objectFit: 'cover' }}
        />
      )}
      {photo && (
        // Le voile : le texte en lin reste lisible sur une photo claire.
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            backgroundImage: `linear-gradient(180deg, ${encreA(0.35)} 0%, ${encreA(0.82)} 100%)`,
          }}
        />
      )}
      <div
        style={{
          position: 'absolute',
          top: 40,
          left: 48,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
        }}
      >
        <Symbole largeur={56} />
        <div style={{ fontFamily: 'Bricolage Grotesque', fontSize: 28, letterSpacing: '0.14em' }}>{MARQUE}</div>
      </div>
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 96px',
          textAlign: 'center',
        }}
      >
        {vignette && (
          // eslint-disable-next-line @next/next/no-img-element -- Satori ne rend que `<img>`.
          <img
            src={vignette}
            alt=""
            width={DIAMETRE_VIGNETTE}
            height={DIAMETRE_VIGNETTE}
            style={{ borderRadius: 999, border: `4px solid ${LIN}`, background: LIN, marginBottom: 24 }}
          />
        )}
        {carte.surtitre && (
          <div
            style={{
              display: 'flex',
              padding: '8px 22px',
              borderRadius: 999,
              background: TERRACOTTA,
              color: LIN,
              fontSize: 30,
              marginBottom: 24,
            }}
          >
            {carte.surtitre}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', flexWrap: 'wrap' }}>
          <div style={{ fontFamily: 'Bricolage Grotesque', fontSize: 92, lineHeight: 1.05 }}>{carte.principal}</div>
          {carte.complement && <div style={{ fontSize: 44, marginLeft: 14, opacity: 0.9 }}>{carte.complement}</div>}
        </div>
        {carte.lieu && <div style={{ fontSize: 50, marginTop: 18 }}>{carte.lieu}</div>}
        {carte.detail && (
          <div
            style={{
              display: 'block',
              fontSize: 32,
              marginTop: 22,
              opacity: 0.85,
              maxWidth: 960,
              lineClamp: 2,
            }}
          >
            {carte.detail}
          </div>
        )}
      </div>
    </div>
  );
}

/** Rend l'élément jusqu'au bout — c'est ici, et non à la lecture du flux, qu'une panne se voit. */
async function rendre(element: React.ReactElement, options: ConstructorParameters<typeof ImageResponse>[1]) {
  return Buffer.from(await new ImageResponse(element, options).arrayBuffer());
}

/** Les en-têtes d'une image de partage : elle suit la fiche, dont le cache vaut cinq minutes. */
function reponse(octets: Buffer, type: string): Response {
  return new Response(new Uint8Array(octets), {
    headers: { 'content-type': type, 'cache-control': 'public, max-age=300, stale-while-revalidate=3600' },
  });
}

/**
 * L'image du site : le symbole et le nom, sur la tuile d'encre — TCK-759. C'est l'image par
 * défaut du groupe public ET le repli de toute carte qui ne se rend pas. Aucune police chargée :
 * elle ne dépend de rien qui puisse manquer.
 */
export function elementImageDuSite() {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 48,
        background: ENCRE,
      }}
    >
      <Symbole largeur={428} />
      {/* Le nom en capitales, comme le `Logo` (qui les obtient par `uppercase`). */}
      <div style={{ color: LIN, fontSize: 88, fontWeight: 600, letterSpacing: '0.14em' }}>{MARQUE}</div>
    </div>
  );
}

export function imageDuSite(): ImageResponse {
  return new ImageResponse(elementImageDuSite(), TAILLE_IMAGE_DE_PARTAGE);
}

/**
 * La carte de partage, prête à servir. `null` → l'image du site (la page n'a rien à montrer : API
 * en panne, entité introuvable). Ne lève jamais.
 */
export async function imageDePartage(carte: CarteDePartage | null): Promise<Response> {
  if (carte) {
    try {
      const fonts = await chargerPolices();
      const [photo, vignette] = await Promise.all([
        imageEnDonnees(carte.photo, 'fond'),
        imageEnDonnees(carte.vignette, 'vignette'),
      ]);
      const png = await rendre(<Carte carte={carte} photo={photo} vignette={vignette} />, { ...TAILLE_IMAGE_DE_PARTAGE, fonts });
      const jpeg = await sharp(png).jpeg({ quality: QUALITE_JPEG, mozjpeg: true }).toBuffer();
      return reponse(jpeg, TYPE_IMAGE_DE_PARTAGE);
    } catch (err: unknown) {
      // Le journal du serveur, pour l'exploitant : jamais rendu.
      console.error(`[image de partage] « ${carte.principal} » non rendue, repli sur l’image du site : `, err);
    }
  }
  return reponse(await rendre(elementImageDuSite(), TAILLE_IMAGE_DE_PARTAGE), TYPE_IMAGE_DU_SITE);
}
