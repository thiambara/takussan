# ADR-0178 — Les lectures d'un écran partent pendant le rendu du serveur, et arrivent avec la page

- **Statut** : Accepté le 2027-01-02 par la session, sur délégation (demande du porteur : « améliorer les performances du front au maximum »)
- **Date** : 2027-01-02
- **Ticket** : TCK-4105
- **Voisins** : [ADR-0022](0022-le-dictionnaire-i18n-est-decoupe-par-groupe-de-routes.md) (amendée le même jour : le dictionnaire quitte le
  document), [ADR-0069](0069-une-image-pour-tous-les-environnements.md) (l'entrée du conteneur)

## Contexte

Un écran de `/app` rendu par le serveur n'était que squelettes : ses lectures TanStack partaient après l'hydratation. Sur un téléphone
lent simulé (1,6 Mbit/s, 150 ms, processeur ÷ 4), l'accueil d'un bailleur se remplissait vers 6 s alors que la page arrivait à 1,5 s, et
ses blocs poussaient ce qu'on lisait déjà.

Trois voies :

1. **Lire dans la page serveur et passer la donnée** (`AmorceLectures`, TCK-1828). Juste, mais chaque clé et chaque chemin se recopient,
   page par page. Quelques écrans l'avaient en trois mois.
2. **`useSuspenseQuery`.** Il sert un autre contrat (ni `isPending`, ni `isError`), et part une lecture après l'autre dans un composant.
3. **Attendre, sur le serveur seulement, les lectures que le composant vient d'inscrire.** Le hook existant reste la seule source.

## Décision

**La voie 3**, par deux appels qui encadrent les hooks de lecture d'un composant (`src/lib/lectures-du-serveur.tsx`) :

```tsx
useLecturesDuServeur();
const visites = useVisites(…);
const taches = useTaches(…);
useAttendreLesLectures();
```

1. Sur le serveur, les lectures inscrites entre les deux partent ensemble, et le composant reprend avec leurs données. Une seconde vague
   (une lecture qui dépend de la première) est attendue de même. Dans le navigateur, les deux appels ne font rien.
2. **2 s au plus** pour toute la page (`DELAI_DES_LECTURES_MS`). Au-delà, ou sur un échec, le squelette part et le navigateur lit, comme
   avant : une API lente ne retient pas l'écran, et un échec n'est jamais servi dans le HTML.
3. Le premier rendu du navigateur redit le HTML reçu. Une lecture **attendue** entre dans le cache avant l'hydratation ; toute autre lecture
   de la page, faite elle aussi par le serveur, n'y entre qu'**au montage de son lecteur**, avant qu'il ne la demande.
4. Une même clé lue par deux composants d'un écran est attendue par les deux, ou par aucun. En développement, la console le dit.
5. Une borne « maintenant » qui entre dans une clé ou dans un âge affiché se prend par `useInstantDArrivee()` ou `useMinuteCourante()` :
   l'heure du rendu du serveur, des deux côtés.
6. Un changement d'espace ou de compte oublie aussi ce que la page a reçu (`oublierLesLecturesRecues`) : les clés ne portent ni l'un
   ni l'autre.
7. Rien sous impersonation : ses lectures passent par le relais du navigateur (ADR-0055).

Trois décisions de la même passe :

- **Ce que toute la coque lit est lu par son layout** : les espaces du compte (`['me','profiles']`), en même temps que les droits, et plus
  l'un après l'autre.
- **Les fichiers de `_next/static` partent en Brotli 11**, compressés à la construction de l'image (`docker/compresser-statique.mjs`) et
  servis devant Next (`docker/servir-statique.mjs`), qui ne sait que le gzip à la volée.
- **Ce qui ne sert qu'à un geste se charge au geste, ou quand le navigateur n'a plus rien à faire** (`src/lib/a-l-inactivite.ts`) : favoris
  de l'en-tête, recherche au téléphone, palette de commandes, édition du menu, feuille des notifications. Un accueil ne charge que les
  blocs de son persona (`components/accueil/par-profil.tsx`).
- **Un dialogue à formulaire et un calendrier se chargent à leur ouverture** (`components/dialogues-a-la-demande/`,
  `components/calendrier-a-la-demande.tsx`) : react-hook-form et zod pesaient 90 à 125 Ko gzip sur des fiches qui n'en montrent que le
  bouton. Un écran importe le dialogue de là, pas de son fichier.

### La largeur d'écran que le serveur suppose

Le serveur ne connaît pas l'écran : `useMatchesMedia` y rendait `false`, il préparait donc la version de bureau (et ses lectures)
pour un téléphone, qui la refaisait après l'hydratation. Le layout de `/app` lit l'agent (`largeurSelonLAgent`) : 390 px pour un
téléphone, 1 440 px pour un ordinateur, rien pour une tablette ; `useMatchesMedia` répond d'après cette largeur, le navigateur
mesure la vraie aussitôt après. Une supposition fausse coûte ce que coûtait l'absence de supposition. Seules les requêtes de
largeur seule en `rem` sont jugées ; le reste rend `false`.

Un geste qui a un effet (ouvrir un fil le marque lu) attend la largeur mesurée, jamais la supposée (`MessagesPage`).

Une clé que la coque lit sans l'attendre (un compte du menu) et qu'un écran affiche aussi : l'écran ne la montre qu'une fois hydraté
(`useInstantDuServeur() !== null` : il ne l'est pas encore), sinon React rejette le HTML (`ModerationWorkspace`).

## Conséquences

- Le serveur du front fait les requêtes que le navigateur faisait. Leur nombre par écran ne monte pas ; elles partent du même réseau que
  l'API, avec l'identité réseau du visiteur, donc dans son seau de limitation.
- Le premier octet d'un écran de `/app` attend sa coque, pas ses lectures, quand la page a un `loading.tsx` ; sinon il les attend, 2 s
  au plus.
- Le HTML d'un écran porte ses données une fois en texte, une fois en JSON. Le dictionnaire, sorti du document, pesait bien plus.
- Un écran neuf qui oublie les deux appels marche : il se remplit plus tard. Rien ne casse, rien ne le signale non plus.

## Application

- `src/lib/lectures-du-serveur.tsx`, monté par `src/app/(dashboard)/app/layout.tsx` ; environ 80 composants l'emploient.
- `src/lib/__tests__/lectures-du-serveur.test.ts` : vagues, délai, échec, réception sans nouvelle requête, échappement du script.
- `src/lib/__tests__/servir-statique.test.ts` ; `deploy/takussan/smoke-web.sh` exige le Brotli et le dictionnaire hors du document sur
  l'image réelle.
- `src/app/__tests__/zod-hors-de-la-coque.test.ts` : zod ne revient ni dans la coque, ni au chargement d'une fiche (bail, client,
  intervention) ou de la messagerie.
