# ADR-0177 — Une lecture ne demande pas deux fois la même chose à la base

- **Statut** : Accepté le 2027-01-02 par la session, sur la demande de performance du porteur
- **Date** : 2027-01-02
- **Ticket** : TCK-4104
- **Voisins** : [ADR-0020](0020-postgresql-sur-tous-les-environnements.md) (PostgreSQL partout), [ADR-0028](0028-auto-hebergement-conteneurise-sur-le-vps.md) (la pile)

## Contexte

Les 968 appels que pose le site, rejoués sur une base de 45 000 loyers, montrent quatre causes communes aux cent plus lourds :

- le compilateur JIT de PostgreSQL passait de 0,5 à 5 s à compiler des plans qui s'exécutent en moins de 200 ms ;
- chaque requête SQL coûtait trois allers-retours (préparer, exécuter, libérer), et chaque appel HTTP rouvrait sa connexion (7 à 17 ms) ;
- une liste juge ses lignes une à une, et chaque jugement reposait la même question d'appartenance : 102 fois sur une page de messages ;
- Eloquent refait par ligne lue un travail qui ne dépend que de la classe.

En image, l'application compilée demande plus que les 128 Mo d'opcache : les fichiers arrivés après le plein se recompilaient à chaque appel.

## Décision

1. **La connexion** (`config/database.php`) coupe le JIT et les requêtes préparées côté serveur. Les paramètres restent liés par le protocole.
2. **La connexion se garde d'une requête HTTP à la suivante** (`DB_PERSISTENT`), au seul service `api`. Rien ne doit donc modifier la
   SESSION PostgreSQL : `SET` sans `LOCAL`, verrou consultatif de session, table temporaire. Le code n'en a aucun.
3. **`MemoDeLecture`** garde, le temps d'un `GET` ou d'un `HEAD` et pas au-delà, ce que les règles d'accès ont déjà lu (profils, délégations, rôles,
   agence, réglages). Il est fermé pour toute écriture, commande, tâche de file ou appel direct : une écriture qui change un profil puis le
   rejuge relit la base. On y met une réponse qui se redemande par ligne, jamais une liste métier.
4. **`HydratationRapide`** clone un prototype par classe de modèle au lieu de reconstruire chaque ligne.
5. **Des totaux se lisent en lignes nues** (`toBase()`), groupées une fois ; un modèle ne se construit que pour une ligne rendue.
6. **La dernière activité d'un jeton s'écrit à la minute près**, non à chaque appel.
7. Opcache passe à 256 Mo et 48 Mo de chaînes ; la limite du conteneur `api` suit, à 576 Mo.

## Conséquences

- Aucune réponse ne change : les corps d'avant et d'après sont comparés octet par octet (relevé dans le ticket).
- La déconnexion pour inactivité peut tomber jusqu'à une minute plus tôt. La borne la plus courte est de 30 minutes.
- Un droit retiré pendant qu'un `GET` s'exécute vaut à l'appel suivant.
- Un trait de modèle dont l'initialiseur poserait un objet le partagerait entre les lignes : un test parcourt tous les modèles.
- Quinze index de plus, tous lus par un appel mesuré ; l'index `causer` du journal, devenu préfixe d'un autre, part.

## Application

`MemoDeLecture`, `OuvrirLeMemoDeLecture`, `HydratationRapide`, `AccessTokenGate`, `docker/php.ini`, `deploy/takussan/compose.api.yml`. Gardé par
`OuvrirLeMemoDeLectureTest`, `HydratationRapideTest`, `ReglagesDeConnexionTest` et `TokenLifetimeTest`.
