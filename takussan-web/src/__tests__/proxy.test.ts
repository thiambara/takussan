import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import { AUTH_COOKIE_NAME } from '@/lib/constants';
import { LOCALE_COOKIE_NAME, LOCALES } from '@/i18n/config';
import { EXTENSIONS_DE_FICHIERS, SEGMENTS_NON_LOCALISES, estCheminLocalisable } from '@/i18n/routing';
import { doublerLApi } from '@/test/api-simulee';
import { ENTETE_LOCALE_NEXT_INTL, config, proxy } from '../proxy';

// TCK-3022 — une fiche `/{locale}/properties/{slug}` demande `/status` à l'API (410 d'un bien parti) :
// aucun appel ne joint le vrai réseau, et un bien servi n'est jamais `gone`.
doublerLApi().parDefaut({ data: { state: 'available', gone: false } });

/**
 * Le garde de route — TCK-434 / ADR-0026.
 *
 * On appelle la fonction EXPORTÉE, pas une copie de sa logique : c'est la seule forme qui rougisse
 * si la règle bouge dans `proxy.ts`. `NextRequest` est construit tel quel, sans mock — il n'a besoin
 * que d'une URL et d'en-têtes.
 */
function requete(
  chemin: string,
  { cookies = {}, entetes = {} }: { cookies?: Record<string, string>; entetes?: Record<string, string> } = {},
): NextRequest {
  const headers = new Headers(entetes);
  const cookie = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
  if (cookie) headers.set('cookie', cookie);
  return new NextRequest(new URL(chemin, 'https://www.takussan.com'), { headers });
}

const cheminDe = (location: string) => new URL(location, 'https://www.takussan.com').pathname;

describe('AC4 — une URL publique de la forme actuelle ne rend jamais 404', () => {
  it('redirige une fiche de bien vers la même fiche préfixée', async () => {
    const r = await proxy(requete('/properties/studio-meuble-a-parcelles-assainies-5Kyslt'));
    expect(r.status).toBe(307);
    expect(cheminDe(r.headers.get('location')!)).toBe(
      '/fr/properties/studio-meuble-a-parcelles-assainies-5Kyslt',
    );
  });

  it('redirige la racine, la liste et les profils publics', async () => {
    for (const [avant, apres] of [
      ['/', '/fr'],
      ['/properties', '/fr/properties'],
      ['/agencies/immo-dakar', '/fr/agencies/immo-dakar'],
      ['/agents/awa-diop', '/fr/agents/awa-diop'],
    ] as const) {
      const r = await proxy(requete(avant));
      expect(r.status, avant).toBe(307);
      expect(cheminDe(r.headers.get('location')!), avant).toBe(apres);
    }
  });

  it('conserve la chaîne de requête — un lien de recherche partagé garde ses filtres', async () => {
    const r = await proxy(requete('/properties?filter%5Bcity%5D=Dakar&sort=-created_at'));
    const url = new URL(r.headers.get('location')!, 'https://www.takussan.com');
    expect(url.pathname).toBe('/fr/properties');
    expect(url.searchParams.get('filter[city]')).toBe('Dakar');
    expect(url.searchParams.get('sort')).toBe('-created_at');
  });

  it('annonce ce dont la redirection dépend — sans Vary, un cache partagé épinglerait une langue', async () => {
    const r = await proxy(requete('/properties'));
    expect(r.headers.get('Vary')).toBe('Cookie, Accept-Language');
  });

  it('307 et NON 308 : la cible dépend du demandeur, pas de l’URL source', async () => {
    // Un 308 serait mis en cache par le navigateur et par tout cache partagé : la langue du
    // premier visiteur serait servie à tous les suivants — le défaut corrigé, rendu persistant.
    expect((await proxy(requete('/properties'))).status).toBe(307);
    expect((await proxy(requete('/properties'))).status).not.toBe(308);
  });
});

describe('AC5 — un choix explicite n’est jamais écrasé', () => {
  it('une URL déjà préfixée n’est PAS redirigée, même sous un Accept-Language contradictoire', async () => {
    const r = await proxy(
      requete('/en/properties/x', { entetes: { 'accept-language': 'fr-FR,fr;q=0.9' } }),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get('location')).toBeNull();
  });

  it('sur une URL sans préfixe, le cookie l’emporte sur Accept-Language', async () => {
    const r = await proxy(
      requete('/properties/x', {
        cookies: { [LOCALE_COOKIE_NAME]: 'wo' },
        entetes: { 'accept-language': 'fr-FR,fr;q=0.9' },
      }),
    );
    expect(cheminDe(r.headers.get('location')!)).toBe('/wo/properties/x');
  });

  it('sans cookie, Accept-Language décide', async () => {
    const r = await proxy(requete('/properties/x', { entetes: { 'accept-language': 'en-US,en;q=0.9' } }));
    expect(cheminDe(r.headers.get('location')!)).toBe('/en/properties/x');
  });
});

describe('la langue traverse jusqu’au serveur', () => {
  it('pose l’en-tête que `getRequestConfig({ requestLocale })` lit', async () => {
    const r = await proxy(requete('/wo/properties/x'));
    // ⚠ Sur la RÊQUETE réécrite, pas sur la réponse : c'est ce que `NextResponse.next({ request })`
    // renvoie à Next. Sans cet en-tête, `/wo/…` se rendrait dans la langue du cookie.
    expect(r.headers.get('x-middleware-override-headers')).toContain(
      ENTETE_LOCALE_NEXT_INTL.toLowerCase(),
    );
    expect(r.headers.get(`x-middleware-request-${ENTETE_LOCALE_NEXT_INTL.toLowerCase()}`)).toBe('wo');
  });
});

describe('l’URL propage son choix au cookie — sinon la langue est perdue au premier clic', () => {
  it('pose NEXT_LOCALE quand le visiteur arrive sur une URL de langue sans cookie', async () => {
    // Le cas du lien PARTAGÉ, qui est l'objectif utilisateur du ticket : le destinataire n'a aucun
    // cookie. Sans ce report, son premier clic sur un `href` non préfixé — l'immense majorité des
    // liens du produit — le renverrait en français.
    const r = await proxy(requete('/en/properties/x'));
    const pose = r.cookies.get(LOCALE_COOKIE_NAME);
    expect(pose?.value).toBe('en');
    expect(pose?.path).toBe('/');
  });

  it('corrige un cookie qui contredit l’URL — l’URL gagne, ADR-0026 §5', async () => {
    const r = await proxy(requete('/wo/properties/x', { cookies: { [LOCALE_COOKIE_NAME]: 'fr' } }));
    expect(r.cookies.get(LOCALE_COOKIE_NAME)?.value).toBe('wo');
  });

  it('n’écrit rien quand le cookie dit déjà la même chose', async () => {
    const r = await proxy(requete('/en/properties/x', { cookies: { [LOCALE_COOKIE_NAME]: 'en' } }));
    expect(r.cookies.get(LOCALE_COOKIE_NAME)).toBeUndefined();
  });

  it('une fois le cookie posé, un lien non préfixé mène à la BONNE langue', async () => {
    // La chaîne complète, en deux temps — c'est elle qui porte l'objectif, pas chaque moitié.
    const arrivee = await proxy(requete('/en/properties/x'));
    const cookie = arrivee.cookies.get(LOCALE_COOKIE_NAME)!.value;
    const clic = await proxy(requete('/properties/y', { cookies: { [LOCALE_COOKIE_NAME]: cookie } }));
    expect(cheminDe(clic.headers.get('location')!)).toBe('/en/properties/y');
  });
});

describe('les surfaces non localisées gardent leurs URL — ADR-0026 §2', () => {
  it('la console n’est jamais redirigée pour une histoire de langue', async () => {
    const r = await proxy(requete('/app/overview', { cookies: { [AUTH_COOKIE_NAME]: 'jeton' } }));
    expect(r.status).toBe(200);
    expect(r.headers.get('location')).toBeNull();
  });

  it('le BFF n’est jamais préfixé — c’est le mode de défaillance le plus large', async () => {
    for (const chemin of ['/api/auth/me', '/api/me/profiles', '/api/export/properties']) {
      const r = await proxy(requete(chemin));
      expect(r.status, chemin).toBe(200);
      expect(r.headers.get('location'), chemin).toBeNull();
    }
  });

  it('/verification-indisponible garde son URL — c’est la page de secours des gardes fail-closed', async () => {
    // ⚠️ Ce test rougissait. `verification-indisponible` vit dans le groupe `(dashboard)`, donc à la
    // RACINE du chemin, et manquait de `SEGMENTS_NON_LOCALISES` : le proxy la redirigeait vers
    // `/fr/verification-indisponible`, qui n’est pas une route — 404.
    //
    // Ce qui rend le défaut coûteux, c’est QUELLE page c’est : `server-guards.ts` y redirige quand
    // il n’a pas PU vérifier les accès, c’est-à-dire quand l’API est en panne. Un utilisateur qui
    // subissait une panne recevait « nous n’avons pas pu vérifier vos accès » ; il recevait
    // désormais un 404. Le correctif d’une panne remplacé, en silence, par une autre panne.
    const r = await proxy(requete('/verification-indisponible', { cookies: { [AUTH_COOKIE_NAME]: 'jeton' } }));
    expect(r.status).toBe(200);
    expect(r.headers.get('location')).toBeNull();
  });

  it('le `matcher` exclut lui aussi /api — deux barrières, pas une', () => {
    // Ancré, comme Next l'ancre : il passe le `matcher` par `tryToParsePath` (path-to-regexp),
    // qui produit un motif ancré. Un test non ancré passerait sur `/api/auth/me` en trouvant une
    // correspondance partielle, et affirmerait le contraire de ce qui se produit.
    const motif = new RegExp(`^${config.matcher[0]!}$`);
    expect(motif.test('/api/auth/me')).toBe(false);
    expect(motif.test('/robots.txt')).toBe(false);
    expect(motif.test('/_next/static/chunk.js')).toBe(false);
    expect(motif.test('/properties/x')).toBe(true);
    expect(motif.test('/fr/properties/x')).toBe(true);
  });

  it('TOUT chemin localisable passe le `matcher` — invariant, sur un balayage ENGENDRÉ', () => {
    // ── L'INVARIANT, et pourquoi ce n'est pas « les deux disent la même chose » ──────────────────
    //
    // Les deux barrières ne répondent pas à la même question. Le `matcher` décide si le proxy
    // S'EXÉCUTE ; `estCheminLocalisable` décide s'il REDIRIGE. L'implication ne va donc que dans un
    // sens, et c'est celle-là qui est load-bearing :
    //
    //     estCheminLocalisable(c) ⟹ le `matcher` laisse passer c
    //
    // Sa violation est un 404 : un chemin public que le proxy ne voit pas n'est pas redirigé, et il
    // n'existe plus aucune route publique sans préfixe pour le servir.
    //
    // La réciproque est FAUSSE et doit l'être : `/app/overview` passe le `matcher` sans être
    // localisable — le proxy doit le voir pour la garde d'authentification.
    //
    // ⚠️ Ce test s'intitulait « disent EXACTEMENT la même chose » et parcourait DIX chemins écrits à
    // la main. Un titre qui promet un universel sur un échantillon est un faux ami : il a laissé
    // passer `api` non ancré (`/apiary`, `/api-docs` exclus du `matcher`, jugés localisables ici).
    // Le balayage est donc ENGENDRÉ — et sa famille la plus utile est celle des sosies de préfixe,
    // celle qu'aucune liste écrite à la main ne pense à contenir.
    const motif = new RegExp(`^${config.matcher[0]!}$`);

    const chemins = [
      '/', '/properties', '/properties/mon-slug', '/agencies/x', '/agents/y', '/compare',
      '/properties/villa-2.5-pieces',                  // point DANS le slug
      // Un point suivi de lettres et de chiffres seulement : la forme d'une extension, sans en
      // être une. `/agents/owner.agency4` rendait 404 en préproduction (retour du 2026-09-16).
      '/agents/owner.agency4', '/agents/amadou.diallo', '/agencies/immo.sn', '/fr/agents/owner.agency4',
      '/properties/mon-slug?filter[city]=Dakar',
      ...LOCALES.flatMap((l) => [`/${l}`, `/${l}/properties`, `/${l}/properties/mon-slug`]),
      // ── Les SOSIES DE PRÉFIXE : pour chaque surface réservée, un segment qui COMMENCE par elle
      //    sans être elle. `estCheminLocalisable` ne confond pas un préfixe avec un segment ; le
      //    `matcher` le confondait. C'est la famille qui attrape ce défaut, et elle est engendrée
      //    depuis la constante — donc elle grandit toute seule.
      ...SEGMENTS_NON_LOCALISES.flatMap((s) => [`/${s}ary`, `/${s}-docs`, `/${s}s`, `/${s}ing/x`]),
      // Les sosies des surfaces de la garde d'AUTHENTIFICATION, pas seulement du `matcher` :
      // `/apple-icon` a été happé par `startsWith('/app')` en vrai, mesuré sur serveur.
      '/appartements', '/application/x', '/administration', '/authentique', '/authors/x',
    ];

    const violations = chemins.filter((c) => estCheminLocalisable(c.split('?')[0]!) && !motif.test(c.split('?')[0]!));
    expect(
      violations,
      `Ces chemins sont LOCALISABLES mais exclus du \`matcher\` : ${violations.join(', ')}.\n` +
        `    Le proxy ne les voit donc pas, ne les redirige pas, et il n’existe plus de route\n` +
        `    publique sans préfixe pour les servir : ils rendent 404.`,
    ).toEqual([]);

    // Refus de vacuité : un balayage qui ne contiendrait aucun chemin localisable serait vert sans
    // rien avoir éprouvé.
    expect(chemins.filter((c) => estCheminLocalisable(c.split('?')[0]!)).length).toBeGreaterThan(20);
  });

  it('le `matcher` exclut bien ce qu’il doit exclure — l’autre sens, sur les cas réels', () => {
    const motif = new RegExp(`^${config.matcher[0]!}$`);
    for (const chemin of ['/api', '/api/auth/me', '/robots.txt', '/sitemap.xml', '/favicon.ico', '/_next/static/c.js']) {
      expect(motif.test(chemin), `${chemin} devrait être exclu du matcher`).toBe(false);
      expect(estCheminLocalisable(chemin), `${chemin} ne devrait pas être localisable`).toBe(false);
    }
  });

  it('le `matcher` écrit EXACTEMENT la liste d’extensions de `routing.ts`', () => {
    // Next exige un littéral dans `config` : la liste y est donc recopiée, et c'est ici qu'on
    // s'assure que la copie ne diverge pas. Une extension présente d'un seul côté rouvre l'écart
    // qui a produit le 404 de `/agents/owner.agency4`.
    const groupe = /\.\(\?:([a-z0-9|]+)\)\$/.exec(config.matcher[0]!);
    expect(groupe, 'le matcher n’énumère plus ses extensions').not.toBeNull();
    expect(groupe![1]!.split('|').sort()).toEqual([...EXTENSIONS_DE_FICHIERS].sort());
  });

  it('/agents/owner.agency4 est redirigé vers sa langue, pas laissé en 404', async () => {
    const motif = new RegExp(`^${config.matcher[0]!}$`);
    expect(motif.test('/agents/owner.agency4')).toBe(true);
    const r = await proxy(requete('/agents/owner.agency4', { cookies: { [LOCALE_COOKIE_NAME]: 'fr' } }));
    expect(r.status).toBe(307);
    expect(cheminDe(r.headers.get('location')!)).toBe('/fr/agents/owner.agency4');
  });

  it('l’export de configuration s’appelle `config` — Next ne lit rien d’autre', () => {
    // `proxyConfig` était le nom précédent, et Next ne l'a jamais lu : le `matcher` n'a jamais été
    // appliqué. Mesuré dans `next/dist/build/analysis/get-page-static-info.js`
    // (`extractExportedConstValue(ast, 'config')`), et par exécution sur un `next dev`.
    expect(config).toBeDefined();
    expect(Array.isArray(config.matcher)).toBe(true);
  });
});

describe('les fichiers de métadonnées de Next gardent leur URL racine', () => {
  it('/icon, /opengraph-image, /twitter-image ne sont jamais redirigés', async () => {
    // Servis par `src/app/icon.tsx` & co, à la racine, SANS extension. Mesuré sur `next dev` proxy
    // neutralisé : `/icon` → 200 image/png. Redirigés vers `/fr/icon`, ils rendaient 404 —
    // l'icône du site et l'image de partage social cessaient d'être servies.
    for (const chemin of ['/icon', '/apple-icon', '/opengraph-image', '/twitter-image']) {
      const r = await proxy(requete(chemin));
      expect(r.status, chemin).toBe(200);
      expect(r.headers.get('location'), chemin).toBeNull();
    }
  });

  it('le suffixe numérique est couvert — Next sert /icon1, pas /icon/1', async () => {
    // Mesuré : `icon1.tsx` sert `/icon1` (200) ; `/icon/1` rend 404. Le suffixe est OUVERT, d'où
    // une règle de forme plutôt qu'une liste.
    for (const chemin of ['/icon1', '/icon2', '/opengraph-image1', '/twitter-image3']) {
      expect((await proxy(requete(chemin))).headers.get('location'), chemin).toBeNull();
    }
  });

  it('mais /manifest.webmanifest, /sitemap.xml et /robots.txt le sont par leur EXTENSION', async () => {
    // Mesuré : `manifest.ts` sert `/manifest.webmanifest` (200), pas `/manifest`. Réserver
    // `manifest` comme segment réserverait une URL qu'aucune route ne sert.
    for (const chemin of ['/manifest.webmanifest', '/sitemap.xml', '/robots.txt']) {
      expect((await proxy(requete(chemin))).headers.get('location'), chemin).toBeNull();
    }
    expect(estCheminLocalisable('/manifest')).toBe(true);
  });
});

describe('la garde d’authentification est ANCRÉE sur une frontière de segment', () => {
  it('les sosies de /app et /auth ne sont pas happés par la console', async () => {
    // ⚠️ Mesuré AVANT correctif : `/apple-icon` rendait 307 vers
    // `/auth/login?redirect=%2Fapple-icon` — la garde d'authentification, pas la redirection de
    // langue. `pathname.startsWith('/app')` confond un préfixe et un segment, la MÊME faute que le
    // `matcher` et que l'exclusion des fichiers. Trois fois dans un seul fichier.
    for (const chemin of ['/apple-icon', '/appartements', '/application/x', '/admins', '/administration', '/authentique', '/authors/x']) {
      const location = (await proxy(requete(chemin))).headers.get('location');
      expect(location ?? '', `${chemin} ne doit pas partir sur la connexion`).not.toContain('/auth/login');
    }
  });

  it('mais /app et /auth EUX-MÊMES le sont toujours — nus comme suivis d’un segment', async () => {
    // L'ancrage ne doit pas relâcher la garde : c'est l'autre moitié, et c'est celle qu'un
    // correctif d'ancrage rate quand il oublie le `$`.
    for (const chemin of ['/app', '/app/overview', '/app/agency', '/app/agency/team']) {
      const url = (await proxy(requete(chemin))).headers.get('location');
      expect(url, chemin).toContain('/auth/login');
    }
    for (const chemin of ['/auth', '/auth/login']) {
      const url = (await proxy(requete(chemin, { cookies: { [AUTH_COOKIE_NAME]: 'jeton' } }))).headers.get('location');
      expect(cheminDe(url!), chemin).toBe('/app');
    }
  });
});

describe('la garde d’authentification est intacte', () => {
  it('/app sans jeton part vers la connexion, avec son chemin de retour', async () => {
    const r = await proxy(requete('/app/overview'));
    expect(r.status).toBe(307);
    const url = new URL(r.headers.get('location')!, 'https://www.takussan.com');
    expect(url.pathname).toBe('/auth/login');
    expect(url.searchParams.get('redirect')).toBe('/app/overview');
  });

  // P97.02 (TCK-1121) — le lien d'un courriel ouvert hors session (`/app/messages?conversation=42`,
  // cible `conversation`) perdait sa requête : `redirect` ne gardait que le chemin, et la personne
  // arrivait, connectée, sur la liste des messages sans la conversation annoncée.
  it.each([
    ['/app/messages?conversation=42'],
    ['/app/leads?lead=7'],
    ['/app/customers?status=active&q=a%20b'],
  ])('%s sans jeton : `redirect` garde la chaîne de requête', async (chemin) => {
    const r = await proxy(requete(chemin));
    expect(r.status).toBe(307);
    const url = new URL(r.headers.get('location')!, 'http://localhost');
    expect(url.pathname).toBe('/auth/login');
    expect(url.searchParams.get('redirect')).toBe(chemin);
  });

  // P97.03 (TCK-1241) — la console n'était pas gardée par le proxy : sa mise en page renvoyait
  // vers la connexion avec la destination FIXE `/super-admin`, et le lien d'un courriel
  // (`/super-admin/agency-upgrade-requests/12`) ouvert hors session menait, après connexion, à
  // l'accueil de la console sans la demande à instruire.
  it.each([
    ['/super-admin/agency-upgrade-requests/12'],
    ['/super-admin/kyc'],
    ['/super-admin'],
    ['/super-admin/users?status=banned&q=a%20b'],
  ])('%s sans jeton : connexion, avec chemin et requête de retour', async (chemin) => {
    const r = await proxy(requete(chemin));
    expect(r.status).toBe(307);
    const url = new URL(r.headers.get('location')!, 'http://localhost');
    expect(url.pathname).toBe('/auth/login');
    expect(url.searchParams.get('redirect')).toBe(chemin);
  });

  it('/super-admin avec un jeton passe : la mise en page juge l’opérateur, comme avant', async () => {
    const r = await proxy(requete('/super-admin/agency-upgrade-requests/12', { cookies: { [AUTH_COOKIE_NAME]: 'jeton' } }));
    expect(r.headers.get('location')).toBeNull();
    expect(r.status).toBe(200);
  });

  it('les sosies de /super-admin ne partent pas sur la connexion', async () => {
    for (const chemin of ['/super-administrateur', '/super-admins']) {
      const location = (await proxy(requete(chemin))).headers.get('location');
      expect(location ?? '', chemin).not.toContain('/auth/login');
    }
  });

  it('/app/agency sans jeton aussi — l’administration d’agence vit sous /app (TCK-649)', async () => {
    const r = await proxy(requete('/app/agency/team'));
    expect(r.status).toBe(307);
    const url = new URL(r.headers.get('location')!, 'https://www.takussan.com');
    expect(url.pathname).toBe('/auth/login');
    expect(url.searchParams.get('redirect')).toBe('/app/agency/team');
  });

  // TCK-649 (ADR-0064 §4) — l'ancien préfixe de la console n'est ni gardé ni redirigé : il est
  // laissé au routeur, qui n'y sert plus rien (404). Ni vers la connexion (une garde sur une URL
  // morte promettrait une page après connexion), ni vers une URL préfixée d'une langue.
  it.each([[false], [true]])('/admin/* est laissé au routeur, sans redirection (jeton : %s)', async (avecJeton) => {
    for (const chemin of ['/admin', '/admin/team', '/admin/agency/kyc']) {
      const r = await proxy(requete(chemin, avecJeton ? { cookies: { [AUTH_COOKIE_NAME]: 'jeton' } } : undefined));
      expect(r.headers.get('location'), chemin).toBeNull();
      expect(r.status, chemin).toBe(200);
    }
  });

  it('/auth avec un jeton revient sur la console', async () => {
    const r = await proxy(requete('/auth/login', { cookies: { [AUTH_COOKIE_NAME]: 'jeton' } }));
    expect(cheminDe(r.headers.get('location')!)).toBe('/app');
  });

  it('TCK-624 — /auth avec un jeton rend la destination demandée, assainie', async () => {
    const jeton = { cookies: { [AUTH_COOKIE_NAME]: 'jeton' } };
    const publier = await proxy(requete('/auth/login?redirect=%2Fpublish', jeton));
    expect(cheminDe(publier.headers.get('location')!)).toBe('/publish');
    // Une destination hors du site retombe sur la console, jamais ailleurs.
    const dehors = await proxy(requete('/auth/login?redirect=%2F%2Fevil.example', jeton));
    expect(new URL(dehors.headers.get('location')!).host).toBe('www.takussan.com');
    expect(cheminDe(dehors.headers.get('location')!)).toBe('/app');
  });

  it('/auth sans jeton passe, et n’est pas préfixé d’une langue', async () => {
    const r = await proxy(requete('/auth/login'));
    expect(r.status).toBe(200);
    expect(r.headers.get('location')).toBeNull();
  });
});

describe('TCK-589 — la vérification d’e-mail reste ouverte à la session que l’inscription vient d’ouvrir', () => {
  it('/auth/verify-email avec un jeton n’est pas renvoyée vers /app, et garde son redirect', async () => {
    const reponse = await proxy(requete('/auth/verify-email?redirect=%2Fproperties%2Fx', { cookies: { [AUTH_COOKIE_NAME]: 'jeton' } }));
    expect(reponse.headers.get('location')).toBeNull();
  });

  it('les autres pages d’entrée renvoient toujours une session ouverte vers /app', async () => {
    for (const chemin of ['/auth/login', '/auth/register', '/auth/verify-email-x']) {
      const reponse = await proxy(requete(chemin, { cookies: { [AUTH_COOKIE_NAME]: 'jeton' } }));
      expect(cheminDe(reponse.headers.get('location') ?? ''), chemin).toBe('/app');
    }
  });
});

describe('P296.06 (TCK-3602) — le retour d’une liaison Google ou Facebook, session ouverte', () => {
  const RETOUR = '/auth/oauth/google/callback?code=abc&state=xyz&scope=email';
  const location = async (chemin: string, cookies: Record<string, string>) =>
    (await proxy(requete(chemin, { cookies }))).headers.get('location');

  it('mène à la page qui finit la liaison, avec `code` et `state` seuls', async () => {
    const url = new URL((await location(RETOUR, { [AUTH_COOKIE_NAME]: 'jeton', oauth_liaison: '1' })) ?? '');
    expect(`${url.pathname}${url.search}`).toBe('/app/profile/security/linked-accounts?provider=google&code=abc&state=xyz');
  });

  it('un refus du fournisseur (sans `code`) y mène aussi', async () => {
    const url = new URL((await location('/auth/oauth/facebook/callback?error=access_denied', { [AUTH_COOKIE_NAME]: 'jeton', oauth_liaison: '1' })) ?? '');
    expect(`${url.pathname}${url.search}`).toBe('/app/profile/security/linked-accounts?provider=facebook');
  });

  it.each([
    ['sans départ de liaison', RETOUR, { [AUTH_COOKIE_NAME]: 'jeton' }],
    ['une autre page d’entrée', '/auth/login', { [AUTH_COOKIE_NAME]: 'jeton', oauth_liaison: '1' }],
    ['un fournisseur inconnu', '/auth/oauth/pirate/callback?code=a&state=b', { [AUTH_COOKIE_NAME]: 'jeton', oauth_liaison: '1' }],
  ])('%s : vers /app, comme avant', async (_cas, chemin, cookies) => {
    expect(cheminDe((await location(chemin, cookies)) ?? '')).toBe('/app');
  });

  it('sans session, le retour reste celui de la connexion', async () => {
    expect(await location(RETOUR, { oauth_liaison: '1' })).toBeNull();
  });
});
