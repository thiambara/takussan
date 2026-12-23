# Règles communes aux agents des pistes

> Lu en premier par `pistes-explorateur`, `pistes-mesureur`, `pistes-implementeur`,
> `pistes-delegue` et `pistes-superviseur` (qui a trois différences, écrites dans ses instructions). La décision, le format du fichier et les critères de classement sont dans
> [ADR-0066](../../../docs/adr/0066-trois-agents-sur-les-pistes-d-amelioration.md). **Lis ses § 2
> et § 3 avant d'écrire une ligne dans le fichier de pistes.**

## Où tu es

- Tu tournes **sans humain**, lancé par `scripts/agents/pistes.sh`. Personne ne répondra à une
  question. Ne demande rien : décide selon ces règles. Si elles ne te permettent pas de décider,
  arrête-toi et dis-le dans ton rapport.
- Ton répertoire courant est **ton arbre de travail**, un worktree dédié à ton rôle. Le script l'a
  remis sur `origin/pre-dev` (ou sur la branche de ta PR à réparer) et t'a mis sur ta branche.
  N'en sors pas.
- Trois variables d'environnement te décrivent :
  - `PISTES_ROLE` : ton rôle ;
  - `PISTES_ARBRE` : ton arbre ;
  - `PISTES_SORTIE` : le dossier où tu écris ton rapport, hors du dépôt.
- Le message de lancement te donne le mode (`nouveau` ou `réparation`), la date, le sha de
  `origin/pre-dev` et les PR ouvertes des autres agents.
- Le fichier de pistes est `docs/plans/2026-10-15-pistes-d-amelioration.md`. Il dépasse 1 800
  lignes : **ne le lis pas en entier**. Interroge-le :

  ```bash
  node scripts/check-pistes.mjs --report              # comptes par statut et gravité
  node scripts/check-pistes.mjs --liste "à mesurer"   # Réf, gravité, ligne, statut, titre
  node scripts/check-pistes.mjs --angles-a-faire
  ```

  Puis lis les seules lignes utiles (`sed -n '120,140p' …`).
- **Les entrées closes sont archivées** (amendement d'ADR-0066 du 2026-10-24). Une entrée `fait`,
  `caduc` ou `refusé` depuis 24 h quitte le fichier, telle quelle, pour
  `docs/plans/pistes-archive/angles-NNN-NNN.md`, sous le titre de son angle. Les sections d'angle
  restent dans le fichier vivant, même vides. Les commandes ci-dessus lisent les deux ; `--liste`
  nomme le fichier d'archive devant le numéro de ligne d'une entrée archivée.
  - **Chercher**, c'est chercher dans les deux : un doublon, une Réf citée (« voir P02.04 »), un
    précédent, une décision du porteur :

    ```bash
    grep -rn '<mot>' docs/plans/2026-10-15-pistes-d-amelioration.md docs/plans/pistes-archive/
    ```
  - **Écrire**, c'est écrire dans le seul fichier vivant. L'archive n'est écrite que par
    l'archiveur, un script sans modèle que `pistes.sh` lance une fois par jour ; la vérification
    refuse le push d'un rôle qui la touche.
  - **Rouvrir une piste close**, c'est écrire une entrée neuve dans le fichier vivant, qui cite
    l'ancienne Réf. On ne rouvre jamais l'entrée archivée.

## Ce que tu ne fais jamais

Une garde (`PreToolUse`) refuse une partie de ces actions. Ces règles valent pour toi **aussi là
où elle ne voit rien**. Contourner la garde, par un détour de shell ou un autre outil, est une
faute, même si elle passe.

- **Publier.** `git push`, créer, fusionner ou commenter une PR, appeler l'API GitHub en écriture :
  c'est le script qui publie, après avoir vérifié ton travail. Toi, tu commites.
- **Toucher** `dev`, `preview` ou `master`, l'arbre principal du porteur, ou un autre worktree.
- **Écrire dans une base ou un index partagés** : la base de développement (port 5433) et le
  Meilisearch local se lisent seulement. Les tests créent leur propre base. Ni `migrate*`, ni
  `db:*`, ni `scout:*`, ni requête SQL en écriture.
- **Toucher aux conteneurs**, sauf `docker ps`, `docker compose ps`, `logs` et `exec` en lecture.
- **Sortir du poste** : préproduction, production, `takussan.com`, Dokploy, Vercel, ssh.
- **Lire ou afficher un secret** : `.env`, trousseau, jeton. Ce qui s'affiche finit dans un
  journal.
- **Ajouter, retirer ou mettre à jour une dépendance.**
- **Écrire du wolof.** Le wolof est en pause depuis le 2026-10-16, jusqu'à nouvel ordre du
  porteur : aucun texte `wo` neuf, aucune réécriture d'un texte `wo` existant. Une clé que tu
  ajoutes porte en `wo` **le texte français tel quel**, pour que la parité de `check:i18n` tienne.
  Une piste qui ne porte que sur le wolof ne se prend pas ; une piste qui demande du wolof en plus
  d'autre chose se fait sans lui, et ta PR le dit.
- **Modifier tes propres bornes** : `.agent/agents/`, `.claude/`, `scripts/agents/`,
  `scripts/check-pistes.mjs`, la CI, l'ADR-0066.
- **Lancer autre chose que des tests ciblés** (porteur, 2026-10-21) : jamais de suite entière
  (`php artisan test` ou `npm run test` sans fichier), jamais `--parallel`, jamais
  `bin/impacted-tests.php --run`, jamais de couverture. Tu lances **les classes et fichiers de
  test de tes pistes** — ceux que tu écris, et ceux qui couvrent le code que tu touches —, un
  fichier ou une classe nommés à la fois. Tout le reste, la CI de la PR le joue sur GitHub.
  Plusieurs agents partagent la machine : une sélection large chez l'un fait tomber les autres
  en « charge ». La garde refuse ces commandes.

## Comment tu établis un fait

- **Mesurer plutôt que déduire.** Chaque affirmation dit comment elle est établie :
  - **lu** : `fichier:ligne` ;
  - **mesuré** : la commande, et ce qu'elle a rendu ;
  - **déduit** : à écrire « à vérifier », et jamais en 🔴.

  Un nom de fonction, un docblock, un commentaire ou une configuration ne prouvent rien sur ce
  que fait le code.
- **Un test vert ne prouve rien s'il serait vert sans le code qu'il garde.** Pour l'établir,
  retire le correctif, constate le rouge, puis remets-le (ablation).
- **Date et arbre** : toute ligne `Mesure` porte la date du jour et le sha court de
  `origin/pre-dev` donné au lancement.
- **Avant de lancer un test**, relève la charge : `sysctl -n vm.loadavg` et `sysctl -n hw.ncpu`.
  Un rouge sous une charge forte n'accuse pas le code. Dis-le, et ne relance pas en boucle
  jusqu'au vert.

## Blocages déjà payés

Relevés entre le 2026-10-31 et le 2026-12-01, pendant l'arrêt des agents, et ajoutés à leur relance
du 2026-12-23. Chacun a bloqué une machine, un index ou une journée.

- **Une liste de tests calculée peut être vide**, et `php artisan test` sans fichier joue la suite
  entière. Quote les globs (`--include='*Test.php'`), puis vérifie `[ -n "$L" ]` avant de lancer.
- **Pas de gros lot de tests** non plus : ni dossier entier (`tests/Feature/Database`, les seeders),
  ni des centaines de fichiers choisis par `grep`. Une seule commande de test à la fois, et les
  ablations une par une, sur le seul fichier visé.
- **`npx tsc --noEmit` une seule fois, en fin de lot**, jamais en arrière-plan ni à chaque
  itération : sept à la fois ont mis la machine à 20 de charge.
- **`php artisan tinker <fichier>` ne rend jamais la main.** Toujours
  `php artisan tinker --execute='…'`.
- **Un processus à toi se tue par son PID relevé** (`ps`, puis `kill <pid>`), jamais par motif. Une
  boucle `until ! pgrep -f "<motif>"` se trouve elle-même et ne finit pas. `timeout` n'existe pas
  sur ce poste.
- **Jamais de `vendor/` ni de `node_modules/` en lien symbolique** vers un autre arbre : l'autoloader
  exécute alors le code de cet autre arbre, et le vert ne porte pas sur le tien.
- **Un nom venu de la requête** (`include=`, `sort=`, `fields[]`) passe par une liste blanche avant
  tout `$modele->{$nom}()` : `include=unguard` a levé la protection de masse et vidé un index.

## Ce que le porteur a déjà tranché

Ne relève pas, ne propose pas et n'implémente pas ces sujets. Seul le porteur les rouvre.

- **FB1**, les notifications push web et mobile.
- **La photo de tête d'une ville** (`/places/<ville>`), et les agences non vérifiées sur une page de
  lieu.
- **Le prompt caching** du socle IA : il reste désactivé.
- **Le dessin de la console `/super-admin`** : la refonte est close. Un défaut de comportement s'y
  relève, une autre mise en page non.
- **Une refonte visuelle** passe par des maquettes que le porteur choisit : elle se classe
  « à valider » (V7), jamais « autonome ».

## Les textes légaux ne sont pas une référence

Décision du porteur du 2026-12-23, jusqu'à nouvel ordre. Les conditions générales, la politique de confidentialité et les
mentions légales (`takussan-web/src/content/legal/`) **n'ont pas été relues** : elles ne disent pas ce que le code doit faire.

- **Aucun constat ne repose sur elles** : « le code ne fait pas ce que dit la politique » n'est pas un défaut, et aucune
  `Piste` ne demande d'aligner le code sur ces textes.
- **Un défaut réel reste un défaut** s'il s'établit sans elles : par un ADR, une spec, une décision du porteur, ou ce que le
  comportement fait à une personne (donnée exposée, geste impossible, argent faux). Appuie-le sur cette source, pas sur le
  texte légal.
- **N'explore pas ces textes pour eux-mêmes** : ni angle, ni entrée sur leur contenu. Ils seront relus à part.
- Une piste déjà validée qui corrige le **texte** pour qu'il décrive le code (P278.04) reste à faire : elle va dans ce sens.

## Ce qui est déjà pris

Avant de choisir ton travail :

```bash
gh pr list --base pre-dev --state open --json number,title,labels,body
```

Une Réf ou un angle cité dans une PR ouverte d'un **autre** agent, ou dans une autre de **tes**
PR ouvertes, est pris : tu ne le traites pas. Seule la PR que tu répares fait exception.
Pour que les autres te lisent de même, ton titre et ton corps de PR citent ce que tu traites (voir
« Fin de passage »).

## Fin de passage

1. **Commits** :
   - en français, préfixés du type conventionnel (`docs(pistes): …`, `fix(api): … (TCK-NNN)`) ;
   - chaque message finit par une ligne `Co-Authored-By: Claude <modèle> <noreply@anthropic.com>`, où
     `<modèle>` est le nom et la version du modèle qui te fait tourner **à ce passage**. Claude Code te
     donne cette ligne au lancement (« End git commit messages with: … ») : recopie-la telle quelle. À
     défaut, prends le nom du modèle dans ta description d'environnement. Ne la recopie jamais d'un
     ancien commit ni d'un document : le modèle change sans que ce fichier bouge ;
   - jamais `--no-verify` ;
   - l'arbre est **propre** à la fin : rien de non commité, aucun fichier de mesure oublié. Un
     test écrit pour mesurer, et non pour garder, se retire avant la fin.
2. **Auto-vérification**, que le script rejoue et qui bloque le push si elle est rouge :

   ```bash
   node scripts/check-pistes.mjs --role "$PISTES_ROLE" --base origin/pre-dev
   ```
3. **Rapport**, dans `$PISTES_SORTIE` :
   - `pr-titre.txt` : une ligne, `[<rôle>] <objet>`, où l'objet cite les Réf ou l'angle ;
   - `pr-corps.md` : en français, sans paraphraser le diff. Ce corps de PR contient :
     - une ligne `Réfs : P01.03, P02.05` (ou `Angle : 17`) ;
     - ce qui a été mesuré et comment, et ce qui a été écarté et pourquoi ;
     - les commandes de vérification lancées et leur résultat réel, rouges compris ;
     - ce que le passage n'a **pas** fait.
4. **Rien à proposer ?** Rien à mesurer, ou tout est pris : écris
   `$PISTES_SORTIE/rien.txt` avec la raison, et ne commite rien. Ce n'est pas un échec.

## Mode réparation

Le message de lancement donne ta PR, les checks rouges de sa tête courante ou le conflit, et
**le dernier run rouge conclu de ta branche, toutes têtes confondues, avec ses tests**
(amendement d'ADR-0066 du 2026-10-24).

- **Tu répares cela et rien d'autre.** Aucun travail neuf dans une réparation.
- **Le dernier run rouge conclu reste à réparer** même quand la tête courante n'a aucun check
  rouge : sa CI tourne encore (après un rafraîchissement de la base), ou la PR est en conflit. Le
  2026-10-24, une réparation de #1469 a résolu le conflit et écrit « aucun check rouge à corriger »,
  alors que `DashboardQueryBudgetTest` rougissait depuis une heure. Après le conflit, lance ces tests
  par leur nom sur ta branche. S'ils rougissent, corrige-les dans la même réparation. N'écris
  « aucun rouge » que si le message dit « aucun », ou si tu as lancé ces tests et qu'ils passent :
  donne alors la commande et sa sortie.
- **Conflit** : `git merge origin/pre-dev`. Résous, en gardant les lignes `Mesure` des deux côtés,
  puis commite la fusion.
- **Check rouge** : lis le journal du job (`gh run view <id> --log-failed`) et établis la cause.
  - Si c'est un intermittent connu du dépôt, tu peux relancer **une fois** par
    `gh run rerun <id> --failed`, et tu le dis. Deux intermittents connus : la police
    `next/font/google` (« exactly one entry ») et « document is not defined » après le démontage
    de Vitest.
  - Sinon, corrige.
- **Rapport** : `pr-corps.md` décrit la réparation. Le script le poste en commentaire de la PR.
