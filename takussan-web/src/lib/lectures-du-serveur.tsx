'use client';

import { dehydrate, hydrate, useQueryClient, type DehydratedState, type Query, type QueryClient } from '@tanstack/react-query';
import { useServerInsertedHTML } from 'next/navigation';
import { Suspense, createContext, use, useState, useSyncExternalStore, type ReactNode } from 'react';

/**
 * TCK-4105 (ADR-0178) — **les lectures TanStack d'un écran partent pendant le rendu du serveur**, et arrivent dans la
 * première réponse.
 *
 * Sans ceci, un écran de `/app` rendu sur le serveur n'est que squelettes : ses données ne partaient qu'après
 * l'hydratation. Sur un téléphone lent, elles s'affichaient 3 à 4 secondes après la page, et la poussaient.
 *
 * ```tsx
 * useLecturesDuServeur();      // avant les hooks de lecture
 * const visites = useVisites(…);
 * const taches = useTaches(…);
 * useAttendreLesLectures();    // après : le HTML part avec leurs données
 * ```
 *
 * Sur le serveur, les lectures inscrites entre les deux partent ENSEMBLE, et React reprend le composant une fois les
 * réponses là (ou le délai passé). Aucune clé, aucun chemin n'est recopié : la lecture est celle du hook.
 *
 * Deux livraisons, parce que le premier rendu du navigateur doit redire le HTML reçu :
 * - **attendue** (entre les deux appels) : son HTML la montre, elle entre dans le cache AVANT l'hydratation ;
 * - **en plus** (toute autre lecture de la page) : son HTML montre un squelette, elle entre dans le cache au MONTAGE de
 *   son lecteur, avant qu'il ne la demande. ⚠ Une même clé lue par deux composants du même écran est attendue par les
 *   deux, ou par aucun ; sinon React rejette le HTML (dit dans la console en développement).
 *
 * Une lecture lente ou en échec n'est pas livrée : le navigateur la fait, comme avant. Le `QueryClient` du serveur est
 * créé par rendu (`QueryProvider`) : rien ne se partage d'un visiteur à l'autre. Dans le navigateur, et hors de `/app`,
 * les deux appels ne font rien.
 */

/**
 * Ce qu'une page accepte d'attendre ses lectures. Au-delà, le squelette part et le navigateur lit. Plus court, le pari
 * serait perdu : sous un `loading.tsx` rien n'attend, et le navigateur ne lirait qu'après son JavaScript (0,7 s sur une
 * bonne machine, 3 s et plus sur un téléphone lent).
 */
export const DELAI_DES_LECTURES_MS = 2000;

/** La file que les scripts en ligne remplissent. */
const FILE = '__lectures';

export interface Livraison {
  readonly attendues: DehydratedState | null;
  readonly enPlus: DehydratedState | null;
}

const surLeServeur = typeof window === 'undefined';
const RIEN_A_ATTENDRE = () => {};

/** Les lectures d'UN rendu du serveur. */
export class RegistreDesLectures {
  private readonly parties = new Map<string, Promise<void>>();
  private readonly attendues = new Set<string>();
  private readonly livrees = new Set<string>();
  private readonly promesses = new Map<string, Promise<void>>();
  /** Lues hors d'une fenêtre, sans donnée : leur HTML montre un squelette. */
  private readonly enSquelette = new Set<string>();
  /** Demandées par au moins un lecteur. */
  private readonly voulues = new Set<string>();
  private fenetre: Set<string> | null = null;
  private readonly echeance: Promise<void>;
  private expire = false;

  constructor(
    private readonly client: QueryClient,
    delai: number = DELAI_DES_LECTURES_MS,
  ) {
    this.echeance = new Promise((finir) => {
      setTimeout(() => {
        this.expire = true;
        finir();
      }, delai);
    });
    // Chaque hook de lecture passe par `build` en créant son observateur : c'est là qu'on sait ce qu'un composant lit.
    const cache = client.getQueryCache();
    const construire = cache.build.bind(cache) as typeof cache.build;
    cache.build = ((...args: Parameters<typeof cache.build>) => {
      const requete = construire(...args) as Query;
      this.noter(requete, args[1] as { enabled?: unknown });
      return requete;
    }) as typeof cache.build;
  }

  private noter(requete: Query, options: { enabled?: unknown }): void {
    // Une clé lue par deux composants dont un s'abstient (`enabled: false`) : l'autre la veut, quel que soit leur ordre.
    if (options.enabled !== false) this.voulues.add(requete.queryHash);
    if (this.fenetre) this.fenetre.add(requete.queryHash);
    else if (requete.state.data === undefined) this.enSquelette.add(requete.queryHash);
  }

  ouvrir(): void {
    this.fenetre = new Set();
  }

  /** Ferme la fenêtre du composant et lance ses lectures ; rend ce qu'il faut attendre, ou `null`. */
  fermer(): Promise<void> | null {
    const lues = [...(this.fenetre ?? [])];
    this.fenetre = null;
    if (this.expire) {
      for (const hash of lues) if (this.client.getQueryCache().get(hash)?.state.data === undefined) this.enSquelette.add(hash);
      return null;
    }
    for (const hash of lues) {
      this.attendues.add(hash);
      this.lancer(this.client.getQueryCache().get(hash));
      if (process.env.NODE_ENV === 'development' && this.enSquelette.has(hash)) {
        console.error(`[lectures-du-serveur] ${hash} est attendue ici et lue sans attente ailleurs : le HTML sera rejeté.`);
      }
    }
    return this.promesseDe(lues);
  }

  /** Les lectures que personne n'attendait : lancées en dernier, livrées après l'hydratation. */
  lancerLeReste(): Promise<void> | null {
    if (this.expire) return null;
    for (const requete of this.client.getQueryCache().getAll()) this.lancer(requete);
    return this.promesseDe(this.client.getQueryCache().getAll().map((q) => q.queryHash));
  }

  /** La même promesse pour les mêmes lectures en cours : React la retrouve à chaque reprise du composant. */
  private promesseDe(hashes: readonly string[]): Promise<void> | null {
    const enCours = hashes.filter((h) => this.client.getQueryCache().get(h)?.state.fetchStatus === 'fetching').sort();
    if (enCours.length === 0) return null;
    const cle = enCours.join('\n');
    let promesse = this.promesses.get(cle);
    if (!promesse) {
      promesse = Promise.race([Promise.all(enCours.map((h) => this.parties.get(h))).then(() => undefined), this.echeance]);
      this.promesses.set(cle, promesse);
    }
    return promesse;
  }

  private lancer(requete: Query | undefined): void {
    if (!requete || this.parties.has(requete.queryHash) || requete.state.data !== undefined) return;
    const { enabled, queryFn } = requete.options as { enabled?: unknown; queryFn?: unknown };
    // `enabled` : une lecture inscrite au-dessus de ce registre, avant lui, n'est pas passée par `noter`.
    if ((enabled === false && !this.voulues.has(requete.queryHash)) || typeof queryFn !== 'function') return;
    this.parties.set(
      requete.queryHash,
      // Sans nouvel essai : le navigateur relira. Un échec remet la requête à neuf, pour que le HTML montre le squelette
      // que le premier rendu du navigateur montrera aussi, jamais une erreur qu'il ne connaît pas.
      requete.fetch({ ...requete.options, retry: false }).then(RIEN_A_ATTENDRE, () =>
        requete.setState({ status: 'pending', fetchStatus: 'idle', error: null, errorUpdateCount: 0, fetchFailureCount: 0, fetchFailureReason: null }),
      ),
    );
  }

  /** Les lectures arrivées depuis le dernier appel ; `null` s'il n'y en a pas. */
  vider(): Livraison | null {
    const prendre = (choisie: (hash: string) => boolean): DehydratedState | null => {
      const etat = dehydrate(this.client, {
        shouldDehydrateQuery: (q) =>
          q.state.status === 'success' && this.parties.has(q.queryHash) && !this.livrees.has(q.queryHash) && choisie(q.queryHash),
        shouldDehydrateMutation: () => false,
      });
      for (const q of etat.queries) this.livrees.add(q.queryHash);
      return etat.queries.length > 0 ? etat : null;
    };
    const attendues = prendre((h) => this.attendues.has(h) && !this.enSquelette.has(h));
    const enPlus = prendre(() => true);
    return attendues || enPlus ? { attendues, enPlus } : null;
  }
}

/** Un JSON posé dans un `<script>` : rien n'y ferme la balise, et il reste un littéral JavaScript valide. */
export function scriptDesLectures(livraison: Livraison): string {
  const json = JSON.stringify(livraison).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `(self.${FILE}=self.${FILE}||[]).push(${json})`;
}

/**
 * Dans le navigateur, pendant le premier rendu : les lectures attendues entrent dans le cache avant les enfants ; celles
 * en plus, quand le premier composant qui les lit est monté. À cet instant il est hydraté, et TanStack n'a pas encore
 * décidé de lire (`observerAdded` précède `shouldFetchOnMount`) : le squelette du HTML est redit, puis la donnée
 * s'affiche, sans requête. Une page sous un `loading.tsx` s'hydrate APRÈS la coque : rien de global ne conviendrait.
 *
 * La file garde tout : si React rejette le HTML reçu et reprend l'arbre à neuf, le nouveau cache les retrouve.
 */
export function recevoirLesLectures(client: QueryClient): void {
  const porteur = window as unknown as Record<string, Livraison[] | undefined>;
  const file = [...(porteur[FILE] ?? [])];
  const enPlus = new Map<string, DehydratedState['queries'][number]>();
  const verser = (livraison: Livraison) => {
    if (livraison.attendues) hydrate(client, livraison.attendues);
    for (const requete of livraison.enPlus?.queries ?? []) {
      // Arrivée après le montage de son lecteur : elle entre tout de suite.
      if (client.getQueryCache().get(requete.queryHash)?.getObserversCount()) hydrate(client, { mutations: [], queries: [requete] });
      else enPlus.set(requete.queryHash, requete);
    }
  };
  file.forEach(verser);
  file.push = (...livraisons) => {
    livraisons.forEach(verser);
    return Array.prototype.push.apply(file, livraisons);
  };
  porteur[FILE] = file;
  client.getQueryCache().subscribe((evenement) => {
    if (evenement.type !== 'observerAdded') return;
    const requete = enPlus.get(evenement.query.queryHash);
    if (!requete) return;
    enPlus.delete(evenement.query.queryHash);
    hydrate(client, { mutations: [], queries: [requete] });
  });
}

const sansAbonnement = () => () => {};

const Registre = createContext<RegistreDesLectures | null>(null);
const InstantDuServeur = createContext<number | null>(null);

/**
 * Le fournisseur, une fois autour de la coque de `/app`. `instant` : l'heure du rendu du serveur, que les âges affichés
 * (« il y a 3 min ») reprennent pendant l'hydratation — sans elle, une minute qui tourne entre les deux fait
 * rejeter le HTML reçu.
 */
export function LecturesDuServeur({
  actif,
  instant,
  children,
}: {
  /** Faux sous impersonation : ses lectures passent par le relais du navigateur (ADR-0055). */
  readonly actif: boolean;
  readonly instant: number;
  readonly children: ReactNode;
}) {
  const client = useQueryClient();
  const [registre] = useState(() => {
    if (surLeServeur) return actif ? new RegistreDesLectures(client) : null;
    recevoirLesLectures(client);
    return null;
  });
  useServerInsertedHTML(() => {
    const livraison = registre?.vider() ?? null;
    return livraison ? <script dangerouslySetInnerHTML={{ __html: scriptDesLectures(livraison) }} /> : null;
  });
  return (
    <Registre.Provider value={registre}>
      <InstantDuServeur.Provider value={instant}>
        {children}
        <Suspense fallback={null}>
          <ResteDesLectures />
        </Suspense>
      </InstantDuServeur.Provider>
    </Registre.Provider>
  );
}

function ResteDesLectures() {
  const attente = use(Registre)?.lancerLeReste() ?? null;
  if (attente) throw attente;
  return null;
}

/** À appeler avant les hooks de lecture d'un composant ; {@link useAttendreLesLectures} les suit. */
export function useLecturesDuServeur(): void {
  use(Registre)?.ouvrir();
}

/**
 * À appeler après les hooks de lecture : sur le serveur, le composant rend son HTML avec leurs données.
 * ⚠ Il peut s'y suspendre : jamais au-dessus d'une page (`notFound`, `redirect`).
 */
export function useAttendreLesLectures(): void {
  const attente = use(Registre)?.fermer() ?? null;
  // Lancée, et non `use(attente)` : à la reprise, `use` rend la promesse déjà résolue de la MÊME place, et une lecture qui
  // dépend d'une première (celle qu'on vient d'obtenir) ne serait plus attendue.
  if (attente) throw attente;
}

/**
 * L'heure du rendu du serveur pendant l'hydratation de CE composant, `null` ensuite, et pour un écran monté par le navigateur.
 * ⚠ La valeur du contexte, elle, ne change jamais : React abandonne le HTML encore en route sous un contexte qui change, et
 * refait l'écran (donc ses lectures) dans le navigateur.
 */
export function useInstantDuServeur(): number | null {
  const instant = use(InstantDuServeur);
  const enHydratation = useSyncExternalStore(sansAbonnement, () => false, () => true);
  return enHydratation ? instant : null;
}

/**
 * L'heure d'arrivée sur un écran, figée : celle du serveur s'il l'a rendu. Une borne de lecture (« à partir de
 * maintenant ») entre dans la clé d'une requête : sans la même heure des deux côtés, la réponse reçue ne sert à rien.
 */
export function useInstantDArrivee(): Date {
  const duServeur = useInstantDuServeur();
  const [instant] = useState(() => new Date(duServeur ?? Date.now()));
  return instant;
}
