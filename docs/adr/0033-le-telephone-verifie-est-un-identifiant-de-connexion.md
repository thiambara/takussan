# ADR-0033 — Le numéro de téléphone vérifié est un identifiant de connexion, à côté de l'e-mail

- **Statut** : Accepté
- **Amendé aussi le 2026-12-23** : l'indemnité de départ anticipé exige aussi le second facteur (§ 8) (cf. l'amendement daté de ce jour)
- **Amendé aussi le 2026-12-25** : une adresse n'est vérifiée que si le fournisseur l'atteste, et les comptes Google et Facebook se détachent (cf. l'amendement daté de ce jour)
- **Amendé aussi le 2026-12-25** : un code n'est consommé qu'une fois son geste réussi (§ 5) (cf. l'amendement daté de ce jour)
- **Amendé aussi le 2026-12-25** : à qui et où le second facteur s'impose (cf. le dernier amendement)
- **Amendé le 2026-12-26** : un numéro que les codes ne servent pas s'invite avec une adresse e-mail (cf. le dernier amendement)
- **Amendé le 2026-12-26** : ce qui se dit avant l'envoi d'un code d'effacement (cf. le dernier amendement)
- **Amendé le 2026-12-27** : l'accueil d'un invité ne demande pas un code qui ne peut pas partir (cf. le dernier amendement)
- **Date** : 2026-10-07
- **Tickets** : [TCK-589](../backlog/tickets/done/TCK-589-entree-telephone-2fa-sessions-onboarding.md)
- **Amendé** : §6 par [TCK-622](../backlog/tickets/done/TCK-622-borne-sms-compte-les-envois.md) (2026-10-10) — la
  borne par numéro compte les codes **envoyés**, plus les requêtes. §3 par
  [TCK-2389](../backlog/tickets/done/TCK-2389-radar-publier-pour-l-annonceur.md) (2026-10-29) — le compte
  créé par le Radar pour un numéro s'ouvre par ce numéro ([ADR-0077](0077-le-radar.md) §6) ; et par
  [TCK-2404](../backlog/tickets/done/TCK-2404-radar-conditions-a-l-activation-par-la-connexion.md)
  (2026-10-30) — ce compte se voit présenter les conditions avant d'entrer (`requires_terms`).
- **Précise** : [ADR-0010](0010-auth-token-sanctum-en-cookie.md) (le jeton Sanctum porté par cookie
  reste le seul transport de session ; ce qui change est **comment on l'obtient** et **combien de
  temps il vit**).

## Contexte

Mesuré le 2026-10-07 sur `origin/dev` (`5f872f1f`) :

- **On n'entre que par l'e-mail.** `LoginRequest` exige `email` (`app/Http/Requests/Auth/LoginRequest.php:25`),
  `AuthController::login` cherche par e-mail (`AuthController.php:48`), `RegisterRequest` exige un
  e-mail unique (`RegisterRequest.php:27`). Or le visiteur sénégalais type a un numéro de téléphone
  et pas toujours une adresse qu'il consulte ; l'analyse par acteur du 2026-10-06 (V7, C10, P9) en
  fait la première friction d'entrée.
- **Le téléphone n'est rien de plus qu'une colonne libre.** `users.phone` n'a **aucune unicité**
  (`2026_04_15_210400_add_fields_to_users_table.php:23`), et cinq chemins posent `phone_verified_at`
  sans regarder si un autre compte a déjà vérifié le même numéro (`PhoneVerificationController.php:28`,
  et les quatre services d'onboarding). Le même numéro peut aujourd'hui être **vérifié sur deux comptes**.
- **Le code n'est envoyé à personne.** `PhoneVerificationService::sendSms()` est un pilote `log-stub`
  qui écrit le code dans le journal (`PhoneVerificationService.php:74-84`) ; hors `production` le code
  revient dans la réponse HTTP (`debug_code`) et quatre onboardings acceptent `123456`. Le relais réel
  (`SmsRouterDriver`, pilotes Orange / LAfricaMobile / Mtarget) existe et n'est pas branché.
- **`users.email` est `NOT NULL`** (`0001_01_01_000000_create_users_table.php:17`) alors que
  `docs/models-spec.md` §1 le déclare nullable depuis l'origine. Deux index d'unicité le couvrent :
  `users_email_unique` (exact) et `users_email_lower_unique` (`LOWER(email COLLATE "und-x-icu")`,
  ADR-0025). PostgreSQL n'y compte pas les `NULL` comme des doublons.
- **Rien ne verrouille un compte.** `metadata.locked_at` / `failed_login_attempts` ne sont écrits par
  personne ; seul `UserSupportService::unlock` les lit, et rend donc toujours 409. La connexion n'est
  bornée que par IP (`throttle:5,10`).

Le **2026-10-06**, le porteur a tranché : *« oui, mais implémente tout »* — la connexion par téléphone
est livrée **entière**, testée drapeau allumé, et reste derrière un drapeau faux par défaut.

## Décision

**Un compte s'ouvre et se rouvre par son numéro de téléphone vérifié OU par son e-mail ; aucun des
deux n'est obligatoire, mais un compte en a toujours au moins un. Un numéro vérifié n'appartient
qu'à un compte. La preuve est un code à usage unique envoyé par SMS ; un numéro non vérifié ne prouve
rien.**

### 1. Le drapeau, et ce qu'il couvre

- `config('auth.phone_login.enabled')` (`PHONE_LOGIN_ENABLED`), **faux par défaut**. Éteint, les
  routes `POST /api/auth/phone/request-code` et `POST /api/auth/phone/verify-code` rendent **404**, les
  `Invite*Request` exigent l'e-mail, et le front n'affiche pas l'entrée par téléphone (il le lit dans
  `GET /api/auth/oauth/providers` → `data.phone_login`).
- **Le drapeau ne couvre que l'entrée sans e-mail.** Tout ce qui corrige un défaut vaut drapeau
  éteint : le code part réellement, `123456` et `debug_code` disparaissent, le numéro vérifié est
  unique, le compte bloqué ne rentre plus, le verrou du mot de passe, l'inscription qui connecte, les
  sessions bornées, la 2FA exigée.
- **L'allumage est un geste d'exploitation**, environnement par environnement (onglet Dokploy,
  ADR-0028), par une personne, **après un envoi réel mesuré** dans cet environnement (un code demandé
  sur un numéro de test, reçu, avec la trace du fournisseur). Aucun code ne l'allume.

### 2. Identifiant

- **`users.email` devient nullable.** Les deux index d'unicité restent valides tels quels (un `NULL`
  n'entre pas en collision). La spec (`models-spec.md` §1) disait déjà nullable : c'est le schéma qui
  s'aligne, pas la spec qui bouge.
- **Index unique partiel `users_phone_verified_unique`** sur `phone`
  `WHERE phone_verified_at IS NOT NULL AND deleted_at IS NULL`. Seul le numéro **vérifié** est unique :
  un numéro saisi et jamais vérifié ne réserve rien, et un compte supprimé (soft delete) libère le sien.
- **Un seul écrivain de `phone_verified_at`** : `PhoneVerificationService::markVerified(User, string)`,
  qui **teste avant d'écrire** et lève **409 `phone_taken`** si le numéro est vérifié ailleurs. Jamais
  d'attrape de `UniqueConstraintViolationException` : sous PostgreSQL, l'erreur abandonne la transaction
  entière (piège n° 1 de `CLAUDE.md`). L'index est la garde de dernier recours, pas le mécanisme.
- Le numéro est stocké et comparé sous sa forme E.164 normalisée (`PhoneNumber::normalize`), que
  `TelephoneJoignable` a déjà validée (TCK-566, TCK-574).
- **Remplacer un numéro DÉJÀ vérifié exige une preuve sur le facteur en place** (vérification
  adverse passe 3, p3-1, 2026-10-08). Un identifiant de connexion ne se change pas sur la seule
  session : sans cette règle, un jeton volé remplaçait le numéro vérifié. Il gagnait ainsi une
  entrée durable par `request-code`, qui survit à l'expiration et à la révocation du jeton comme
  au changement de mot de passe. Il détournait aussi le step-up de suppression d'un compte sans
  e-mail, qui part à ce numéro.
  - **La preuve**, au choix (`PhoneChangeGuard`) :
    - (a) un code envoyé à l'**ancien** numéro vérifié (`POST /auth/phone/change-code`, portée
      `phone-change`, même porte que tout code) ; c'est la voie d'un compte sans mot de passe ;
    - (b) le mot de passe du compte, s'il en a un, avec 5 échecs par 15 min et par compte ;
    - (c) un step-up TOTP de moins de 10 min sur le jeton courant.
  - **Sans preuve** : 403 `phone.change_requires_proof`. Rien n'est écrit, et rien ne part vers
    le nouveau numéro.
  - **Où** : les trois écrivains du numéro (`PUT /auth/profile`, `PATCH /me`, `send-otp`/`resend`
    avec un numéro). Le juge reprend leur condition d'écriture exacte, `phone !== nouveau` :
    retirer le numéro est aussi un remplacement, et aucune variante de forme ne lève la
    vérification sans preuve.
  - **Avec preuve, un avis part** (code `account.phone_changed`, sans aucun numéro dans le
    texte) : à l'ancien numéro comme contact sans compte, et au compte (cloche et e-mail s'il
    existe).
  - **Le premier ajout reste libre** : un compte sans numéro vérifié n'a aucun facteur à prouver.

### 3. Un numéro non vérifié ne prouve rien (option retenue par défaut)

La connexion par téléphone ne se rattache **qu'à** un compte dont ce numéro est vérifié. Si aucun
compte ne l'a vérifié — même si un ou plusieurs comptes le portent sans l'avoir vérifié — elle **crée
un compte neuf** au premier code valide (`phone_verified_at` posé, `email` nul, mot de passe aléatoire,
`password_set_at` nul). **Aucune fusion automatique.** L'ancien compte qui tente ensuite de vérifier ce
numéro reçoit 409 `phone_taken`.

**Amendement du 2026-10-29 (TCK-2389, décision 1a du porteur) : une seule exception, le compte que
le Radar a créé pour ce numéro.** « Publier pour lui » ([ADR-0077](0077-le-radar.md) §6) crée un
compte sans mot de passe dont le numéro n'est **pas** vérifié, et promet que l'annonceur l'active par
un code SMS. Sans exception, la règle ci-dessus lui ouvrait un compte neuf et vide, et ses annonces
restaient dans un compte que personne ne pouvait plus ouvrir.

- **Quand aucun compte n'a vérifié le numéro**, la connexion par code ouvre le compte qui remplit
  **toutes** ces conditions, et lui seul :
  - un `radar_advertisers` le désigne (`user_id`) : c'est le Radar qui l'a créé ;
  - son `phone` est ce numéro (forme canonique, `CanonicalPhone`) — le numéro **du compte**, pas
    celui de l'annonceur, que la purge efface après un STOP (ADR-0077 §9) ;
  - `phone_verified_at` nul, `password_set_at` nul, `email` nul, compte non supprimé : il n'a
    jamais eu d'autre facteur que ce numéro.

  S'il y en a plus d'un, aucun n'est ouvert : la règle générale s'applique (compte neuf).
- **Le code arrivé vérifie le numéro** par `PhoneVerificationService::markVerified()`, le seul
  écrivain ; `PhoneVerified` attribue alors les crédits de bienvenue, comme pour tout le monde
  (TCK-2389, AC3). La réponse dit `is_new_account: false`.
- **Les conditions avant l'entrée** (TCK-2404, article 6.3 des CGU) : tant qu'un compte qu'un
  `radar_advertisers` désigne n'a pas daté son acceptation (`terms_accepted_at` nul), activé ou non,
  le bon code rend `requires_terms` et `terms_version`, sur le modèle de `requires_2fa` : code non
  consommé, rien d'écrit, aucun jeton. Le même code reposé avec cette `terms_version` ouvre la
  session et date l'acceptation (`PublishReadiness::recordTerms`). Les conditions passent **avant**
  le second facteur : un TOTP ne survit pas à leur lecture. Une acceptation déjà datée (réclamation,
  publication), quelle que soit sa version, ne se redemande pas. La réponse `requires_terms` **ne coûte
  pas d'essai** au limiteur `auth-phone-verify` du §6 : elle suit un code juste, et l'essai compté
  avant la requête est rendu après (`AppServiceProvider::refundPhoneVerify`). Un mauvais code compte
  toujours ; la borne M1 (c) sur les échecs reste entière. L'acceptation laisse une trace d'audit
  (`radar_terms_accepted`, journal `Radar`).
- **Pourquoi ce n'est pas l'alternative écartée** (« rattacher au compte qui porte le numéro, même
  non vérifié ») : celle-ci livrait un compte **à qui le numéro a été saisi par un tiers**, avec ce
  qu'il contient. Ici, le compte a été créé **pour le titulaire du numéro**, sur la réponse venue de
  ce numéro (la capture vérifiée montre le numéro, ADR-0077 §3), et il ne contient que ce que ce
  titulaire a accepté de publier. Le livrer au porteur du numéro est son objet.
- **Le risque qui reste, accepté** : un numéro mal rattaché à l'annonceur, ou réattribué par
  l'opérateur entre la réponse et l'activation, livre ce compte et ses annonces au nouveau porteur.
  Il ne contient ni paiement, ni pièce, ni donnée d'un tiers ; le support le retire.
- **L'activation suit le drapeau du §1** : drapeau éteint, aucune connexion par téléphone n'existe,
  et le compte créé par le Radar reste fermé. Un environnement qui publie pour des annonceurs a donc
  besoin du drapeau allumé pour tenir la promesse du message « activez votre compte ».

### 4. L'e-mail facultatif, et ce qui en dépendait

| Ce qui supposait un e-mail | Sort pour un compte sans e-mail |
|---|---|
| Réinitialisation du mot de passe | Sans objet : le compte n'a pas de mot de passe choisi ; il rentre par téléphone. |
| Step-up de suppression de compte (TCK-272) | Le code part **par SMS** au numéro vérifié, même service d'envoi que la vérification. |
| Notifications `toMail()` (39 classes) | `User::routeNotificationForMail()` rend `null` sans e-mail ; le canal `mail` de Laravel n'envoie rien et ne lève pas. |
| Résumés quotidiens (`Mail::to($user->email)`) | Sautés quand l'e-mail manque. |
| Invitations (`Mail::to()`) | Parties par SMS au **numéro** quand l'invitation n'a pas d'e-mail (drapeau allumé). |

Un compte créé par téléphone **ne peut revenir que par téléphone** tant qu'il n'a pas d'e-mail : c'est
pourquoi les invitations sans e-mail suivent le même drapeau.

### 5. Le code

- 6 chiffres, `random_int`, TTL **5 min**, **usage unique**, comparé par `hash_equals`, stocké **haché**
  en cache (`hash_hmac('sha256', …, APP_KEY)`). Le code n'apparaît **dans aucune réponse, dans aucun
  environnement**, `testing` compris : les tests le lisent par un faux `SmsRouterDriver` lié dans le
  conteneur (`Tests\Support\FakeSmsRouter`).
- Envoi **direct** par `SmsRouterDriver`, contexte `is_critical = true`, `bypass_quiet_hours = true`,
  `event_type = phone_otp`. **Jamais par `SmsChannel`** : ce canal refuse à dessein tout destinataire
  dont `phone_verified_at` est nul, or le destinataire d'un code l'est par construction. Le texte est
  une clé `auth.phone.sms_code`.
- **5 échecs sur un même code l'invalident** ; il faut en redemander un. Vaut pour la vérification du
  profil comme pour la connexion.

### 6. Limiteurs et verrou

| Borne | Valeur | Où |
|---|---|---|
| Délai entre deux envois au même numéro | 60 s | service (cache) |
| Par numéro (TCK-622) | 3 / 15 min **et** 5 / 24 h, **par code envoyé** (une réponse neutre ou un numéro verrouillé comptent comme un envoi) ; 429 `phone.send_limit` / `phone.send_limit_day` avec `retry_after` ; hors production, code affiché (ADR-0060) : 20 / 15 min et 60 / 24 h | `PhoneSendQuota`, appelé par les contrôleurs |
| `auth-phone-send` — par IP | 20 / h, sur toutes les requêtes | limiteur nommé |
| Les deux posés aussi sur `phone/send-otp`, `phone/resend` et `change-code` (M3) | numéro destinataire = numéro du compte, une fois le corps écrit | idem |
| Indicatifs servis pour un code (M3) | liste blanche, défaut `221` (`sms.otp_allowed_country_codes`) ; hors liste 422 `phone_country_not_allowed`, rien n'est écrit ni envoyé | appelants + `issue()` |
| Plafond global des codes (M3) | 2000 / jour UTC (`sms.otp_daily_cap`) ; atteint : 503 `sms_capacity_reached` (202 muet à `request-code`), alerte au journal une fois | service (cache) |
| `auth-phone-verify` — par numéro | **4** / 15 min (sous la moitié du seuil, M1) | limiteur nommé |
| Échecs sur un même code | 5 → code invalidé | service |
| Preuve par mot de passe au remplacement d'un numéro vérifié (p3-1) | 5 échecs / 15 min par compte, au-delà même le bon mot de passe ne prouve plus | `PhoneChangeGuard` (cache) |
| Échecs avant verrou, **par canal** | **10** | mot de passe : `metadata.failed_login_attempts`, série de **24 h** depuis son premier échec (`failed_login_first_at`, passe 2 p2-3) ; téléphone : cache, par numéro, fenêtre fixe de 15 min |
| E-mail sans compte (m3) | **10**, même 423 | compteur **leurre** en cache, par adresse (empreinte sha256), échecs consécutifs comme un compte, même série de 24 h (l'échéance de la clé) |
| Durée du verrou | **15 min**, calculée depuis `metadata.locked_at` | lu avant toute vérification |

- **Le plafond Orange de 3 SMS / jour / MSISDN** (`SmsRouterDriver.php:127-138`) est compté : la borne
  journalière par numéro (5) le dépasse de deux envois, que le routeur fait passer par le fournisseur
  suivant de la chaîne. Une borne à 3 aurait laissé un utilisateur bloqué un jour entier après trois
  codes non reçus.
- **Un verrou par canal** (révisé après vérification adverse M1, 2026-10-07).
  - Le **mot de passe** verrouille le compte. Un second facteur faux saisi derrière lui, ou
    derrière un rappel OAuth, compte du même côté.
  - Le **téléphone** verrouille le **numéro**, en cache, qu'un compte l'ait vérifié ou non. Le 423
    tombe donc au même seuil dans les deux cas, et ne dit rien de l'existence d'un compte.
  - Chaque verrou pose `423 account_locked` tant qu'il court et est **lu avant** la vérification du
    secret : le bon secret n'y échappe pas.
  - Le verrou **expire seul** au bout de 15 min. Un succès sur un canal ne solde pas l'autre.
  - Le geste « Déverrouiller » de la console (`UserSupportService::unlock`) lève les deux.
  - **Une adresse inconnue a son leurre** (vérification adverse m3) : sans lui, `connu@` rendait
    423 au 11ᵉ essai et `inconnu@` 401 sans fin, ce qui énumérait les adresses inscrites.
- **Ce que M1 a corrigé.** Les deux canaux partageaient le verrou du compte. Un tiers qui
  connaissait le numéro vérifié saisissait dix codes faux sans qu'aucun code ait été demandé (le
  limiteur valait 10 / 15 min, exactement le seuil). Il fermait ainsi la porte du **mot de passe**
  à chaque échéance, depuis une IP et sans dépenser un SMS. Trois volets ferment ce passage :
  - **(a)** un code faux ne compte que si un code est **en cours** pour ce numéro. Sinon, la
    réponse est 422, sans aucune écriture.
  - **(b)** un canal ne ferme pas l'autre.
  - **(c)** le limiteur de vérification vaut **4** par 15 min et par numéro, strictement sous la
    **moitié** du seuil. Les échecs du numéro se comptent dans une fenêtre **fixe** de 15 min.
    Deux fenêtres de limiteur contiguës peuvent tomber dans une même fenêtre de verrou, et leur
    somme (8) reste sous le seuil. Un tiers ne peut donc plus poser le verrou du numéro.
- **Ce qui reste, écrit pour ne pas être découvert.** Le canal mot de passe peut encore être
  verrouillé par qui connaît l'e-mail : `throttle:5,10` par IP, un compteur sans fenêtre, et donc
  dix essais en vingt minutes depuis une IP. Le titulaire garde alors le téléphone et OAuth, et le
  support peut lever le verrou. C'est ce que « un verrou par canal » achète, à défaut d'un verrou
  qu'aucun tiers ne pourrait poser.
- **Un code part par un VRAI SMS** (§5) : sans borne par destinataire ni liste d'indicatifs, un
  formulaire public devient un relais de « SMS pumping » vers des numéros surtaxés. C'est la
  vérification adverse M3, qui l'a reproduit : six comptes, une IP, six numéros étrangers, six SMS
  remis, drapeau éteint. D'où les trois lignes M3 du tableau.
  - La diaspora s'ajoute par configuration, indicatif par indicatif.
  - Le plafond global borne la perte d'un jour à un montant connu.
- **Aucune réponse ne laisse deviner si le numéro a un compte** : `request-code` rend 202
  `{retry_after}` identique dans les deux cas.
- **Le prix accepté de la borne par destinataire** (observation de verif-589, passe 3).
  - **Ce qui est possible.** `auth-phone-send` compte par **numéro destinataire**, quel que soit
    l'appelant. Un tiers qui connaît un numéro peut donc épuiser son budget de 5 codes par 24 h
    par `request-code`, sans compte et depuis quelques IP. Pendant le reste de la fenêtre, le
    titulaire ne reçoit plus aucun code sur ce numéro : ni connexion par téléphone, ni
    vérification, ni code de preuve `change-code`, qui compte dans le même seau.
  - **Pourquoi c'est accepté.** C'est l'objet même de la borne. Une clé par couple
    (IP, numéro) rendrait chaque numéro joignable autant de fois qu'un attaquant a d'IP : c'est
    le « SMS pumping » que M3 a fermé. La borne protège le budget et le numéro, au prix d'un
    déni de service de 24 h au plus sur ce canal.
  - **Ce qui reste au titulaire pendant ce temps :**
    - le mot de passe et OAuth pour entrer ;
    - le mot de passe ou un step-up TOTP pour prouver un remplacement de numéro ;
    - le support.
  - **Le pire cas** : un compte sans mot de passe, sans TOTP et sans e-mail. Il attend la fin de
    la fenêtre. C'est un délai, pas une perte : rien n'a été écrit, et aucun code n'a été remis
    à un autre que le titulaire.

### 7. Canal : SMS seul (option retenue par défaut)

WhatsApp est exclu pour le code : `features.md` §2.3 le met hors périmètre (modèle d'authentification
Meta à faire approuver, SMS de secours obligatoire). C'est une amélioration future, pas un défaut.

### 8. Interaction avec la 2FA TOTP

Le code SMS prouve la **possession du numéro** ; il remplace le mot de passe, **pas** le second facteur.
Un compte `two_factor_enabled` reçoit `{requires_2fa: true}` après un code valide et doit reposter avec
un TOTP ou un code de secours — le même défi que la connexion par mot de passe. Le code SMS n'est
**jamais** accepté comme second facteur d'une connexion par mot de passe : deux facteurs qui
reposeraient sur le même téléphone n'en feraient qu'un.

**Ajouté après vérification adverse (B2, 2026-10-07) : la 2FA exigée juge la SESSION, pas le
compte.** `two_factor_enabled` dit qu'un TOTP est configuré. Il ne dit pas que le jeton a été
obtenu avec ce TOTP.

Par OAuth, un compte à 2FA recevait un jeton sans saisir de TOTP, et ce jeton ouvrait la
console. Deux règles ferment ce passage :

- **Aucun chemin d'entrée n'émet le jeton d'un compte à 2FA sans son second facteur.**
  - Le mot de passe et le téléphone posaient déjà un défi.
  - Les rappels OAuth rendent désormais `{requires_2fa, challenge}`. Le défi est un secret haché
    en cache, lié au compte, valable 5 min, à usage unique, oublié après 5 échecs.
  - Ce défi se solde par `POST /auth/oauth/2fa`.
- **Le jeton porte la preuve.** `personal_access_tokens.two_factor_verified_at` est posé à
  l'émission quand un second facteur vient d'être saisi, puis renouvelé par le step-up et par
  l'enrôlement.
  - **Présent**, il vaut « session à deux facteurs ». C'est ce que jugent `RequireTwoFactor` et
    `EnsureSuperAdmin` (`TwoFactorSession`).
  - **Récent (10 min)**, il vaut step-up.
  - Un compte à 2FA dont le jeton n'en porte pas reçoit `two_factor_step_up_required`. Le front
    résout ce refus sur place, en demandant le TOTP.

**Ajouté par TCK-597 (verif-597 passe 3, M5, 2026-10-08) : une liste appliquée aux seuls profils
plateforme.** `RequireTwoFactor` exigeait la 2FA d'un profil plateforme sous `/api/admin/*` et sur
les actions d'`AGENCY_TWO_FACTOR` et de `STEP_UP_FOR_PLATFORM`. Or `Gate::before` ouvre aussi à la
plateforme des gestes de modération hors de la console. Le verrou plateforme se posait donc sous 2FA
(`/api/admin/moderation`) et se levait sans elle (`POST /api/properties/{id}/approve`).

`ProtectedActions::PLATFORM_TWO_FACTOR` liste ces gestes, et `RequireTwoFactor` l'applique quand
l'acteur porte un profil plateforme. Ce ne sont pas des entrées d'`AGENCY_TWO_FACTOR`, parce que
l'admin d'agence garde ses gestes d'agence sans 2FA. On n'exige pas non plus de step-up, puisque la
décision symétrique de la console n'en demande pas. `PLATFORM_TWO_FACTOR_EXEMPT` range, avec leur
raison, les autres actions mutantes de ces contrôleurs, et `ProtectedActionsCoverageTest` casse sur
toute action qui n'est rangée dans aucune des deux listes.

Une exemption ne dit pas que la plateforme n'y passe pas. `reply` et `deleteReply` sont exemptés comme
réponse du sujet de l'avis, mais `Gate::before` les ouvre encore au super-admin sans 2FA. Ce pouvoir
est antérieur à 597 et renvoyé au ticket de suite, et le motif de l'exemption le dit, pour que ce
ticket les trouve en partant de la liste.

**Amendement du 2026-11-16 (TCK-609) : la liste étendue, et un registre de tout ce qu'elle laisse
ouvert.** Décision du porteur, option (b) : pas de règle générale « toute route mutante » pour la
plateforme. La liste de ce que `RequireTwoFactor` garde s'étend aux pouvoirs plateforme exercés hors
de `/api/admin` que TCK-609 a mesurés.

- **`PLATFORM_TWO_FACTOR`** reçoit `ReviewController@reply` et `@deleteReply` (le super-admin
  réécrivait ou effaçait la réponse d'une agence sans 2FA), et `LeaseSignatureController@request`
  (figer et envoyer le contrat d'un bail de n'importe quelle agence). L'exemption de `reply` /
  `deleteReply` disparaît ; l'admin d'agence y répond toujours sans 2FA.
- **La famille d'agence reçoit deux gestes du bail** : `LeaseController@terminate` (résilier), et
  `LeaseRentController@update` **seulement quand `force` est vrai** (forcer un loyer au-delà du
  plafond d'un bail antérieur). Tous deux engagent un loyer ou une indemnité. La condition se lit
  comme le service la lit (booléen), dans `ProtectedActions::AGENCY_TWO_FACTOR_WHEN`. Une révision
  de loyer sans `force` reste ouverte sans 2FA. `signature-request` **n'entre pas** dans la famille
  d'agence : il ne fait que figer et envoyer. Il n'est gardé que pour la plateforme (ci-dessus).
- **`ProtectedActions::PLATFORM_ANY_ROUTE_EXEMPT`** (nom neuf : `PLATFORM_POWER_EXEMPT` désigne
  déjà les actions qui *confèrent* un pouvoir plateforme) range, avec un motif, chaque autre route
  mutante sous `/api` qu'un profil plateforme atteint. Elle ne change aucun comportement. C'est le
  registre explicite de ce que l'option (b) laisse ouvert. Le motif « pouvoir plateforme non gardé »
  dit ce qu'il est : `Gate::before` y ouvre encore au super-admin sans second facteur un geste
  d'agence ordinaire (une annonce, un bail, une visite…).
- **La garde** : `ProtectedActionsCoverageTest` parcourt `Route::getRoutes()`. Toute route mutante
  sous `/api` servie par un contrôleur doit être couverte par la console (`/api/admin/*`) ou par
  l'exemption structurelle de `/api/auth/*` (s'enrôler, se vérifier). Sinon, elle doit figurer dans
  une liste qui la garde ou dans une exemption motivée. Une route ajoutée demain sans décision fait
  rougir la garde, qui donne son nom. Une liste qu'on oublie de compléter rougit au lieu de passer.

## Alternatives écartées

- **Rattacher la connexion par téléphone au compte qui porte le numéro, même non vérifié.** Le numéro
  a pu être saisi par erreur, ou par un tiers (une agence qui crée une fiche client) : se connecter
  dessus livrerait le compte de quelqu'un d'autre. Écarté au profit de la contrainte 2 du ticket.
- **Fusion automatique de deux comptes qui partagent un numéro.** Irréversible, et elle décide à la
  place des deux humains. Hors périmètre (support).
- **Unicité de `users.phone` tout court.** Des doublons non vérifiés existent sans doute en base
  (fiches saisies) ; l'unicité totale aurait exigé de les purger, et aurait laissé un numéro saisi
  par erreur bloquer son vrai titulaire.
- **Attraper la violation d'unicité** au lieu de tester avant d'écrire : abandonne la transaction sous
  PostgreSQL, et le message accuse la requête suivante.
- **Faire passer le code par `SmsChannel`** : le message serait abandonné sans erreur (`return null`)
  pour tout numéro non vérifié — c'est-à-dire pour tous.
- **Livrer par morceaux, ou allumer le drapeau par défaut** : refusé par le porteur le 2026-10-06 ;
  le drapeau existe pour que l'allumage suive un envoi réel mesuré, pas pour retarder du code.
- **Un verrou permanent jusqu'au geste du support** : un tiers pourrait bloquer n'importe quel compte
  en dix essais.

## Conséquences

- **Un compte sans e-mail existe.** Tout code qui lit `$user->email` comme une chaîne doit supporter
  `null` ; l'inventaire (`grep -rn "Mail::to(" app`, les `toMail()`) est traité par TCK-589, et un test
  prouve qu'une notification à un compte sans e-mail ne lève pas.
- **Le même humain peut avoir deux comptes** (un par e-mail, un par téléphone) s'il a vérifié son
  numéro sur l'un et pas sur l'autre. C'est le prix de la contrainte 2 ; la fusion est un geste du
  support, hors de ce ticket.
- **Un coût par connexion** : chaque entrée par téléphone dépense un SMS, borné par les limiteurs
  ci-dessus. L'envoi est imputé à la plateforme (pas d'`agency_id` dans le contexte).
- **La migration d'index échoue si des doublons vérifiés existent déjà** : la commande de relevé est
  jointe à la PR et doit être passée sur chaque base avant le déploiement :

  ```sql
  SELECT phone, count(*), array_agg(id) FROM users
  WHERE phone_verified_at IS NOT NULL AND deleted_at IS NULL
  GROUP BY phone HAVING count(*) > 1;
  ```

## Application

- Schéma : migration `make_email_nullable_and_phone_unique_on_users_table`.
- Code : `App\Services\Auth\PhoneVerificationService` (envoi, code haché, compteur, `markVerified`),
  `App\Services\Auth\PhoneChangeGuard` (preuve et avis du remplacement d'un numéro vérifié, p3-1),
  `App\Services\Auth\PhoneLoginService`, `App\Http\Controllers\Api\Auth\PhoneLoginController`,
  `App\Services\Auth\LoginLock` (verrou partagé), limiteurs nommés dans `AppServiceProvider`.
- Gardes (TCK-589) : `PhoneOtpDeliveryTest`, `PhoneOtpAttemptLimitTest`,
  `OnboardingFixedCodeRemovedTest`, `PhoneLoginTest`, `PhoneLoginFlagTest`,
  `PhoneLoginEnumerationTest`, `PhoneLoginRateLimitTest`, `PhoneNumberUniquenessTest`,
  `PasswordLoginLockTest`, `AccountWithoutEmailTest`, `PhoneChangeProofTest`,
  `PhoneChangeNoticeTest` ; et `PhoneLoginRadarAccountTest` (amendement du §3, TCK-2389).

## Amendement du 2026-12-23 — la résiliation anticipée exige aussi le second facteur (§ 8)

*Décisions du porteur du 2026-12-23 (« 1: ok »), piste P276.04.*

Le § 8 range `terminate` sous second facteur parce que résilier engage une indemnité. C'est la résiliation anticipée qui
la facture : le personnel de l'agence l'**engage** et la **confirme** donc sous la même règle. L'annuler, et le préavis du
locataire ou du bailleur, restent sans second facteur.

## Amendement du 2026-12-25 — l'adresse et les comptes sociaux

*Décisions du porteur du 2026-12-25 (« Ok, je valide tout »), pistes P296.01, P296.05, P296.06 et P296.07.*

Le § 3 dit qu'un numéro non vérifié ne prouve rien. La même règle vaut pour l'adresse et pour les comptes Google et Facebook.

1. **Une adresse n'est vérifiée que si le fournisseur l'atteste.** Sinon, le courriel de vérification part, comme pour Facebook.
2. **Une adresse jamais vérifiée ne ferme pas la porte à son titulaire.** Quand le fournisseur l'atteste, elle est retirée au
   compte qui la portait sans l'avoir vérifiée, à condition que ce compte ait un numéro vérifié. La personne est avertie et le
   geste journalisé. Sans numéro vérifié, l'entrée est refusée (409). On ne rattache jamais au compte d'un autre.
3. **La réinitialisation du mot de passe détache Google et Facebook** quand l'adresse n'était pas vérifiée avant elle.
4. **Un écran « Comptes connectés »** permet ensuite de voir, lier et détacher, sous preuve. La dernière voie d'entrée ne se
   détache pas. Hors de cet écran, aucun compte social ne se rattache par l'adresse.

## Amendement du 2026-12-25 — un code n'est consommé qu'une fois son geste réussi

*Décisions du porteur du 2026-12-25 (« je valide tout »), pistes P308.01, P308.03, P308.04, P308.06 et P308.07.*

1. **Vérifier et consommer sont deux temps.** Un code juste n'est consommé qu'une fois le geste réussi : second facteur accepté,
   réclamation d'annonces validée, assistant d'accueil terminé. L'usage unique tient toujours : de deux requêtes simultanées avec le
   même code, une seule réussit.
2. **Un second facteur faux compte un essai sur le code SMS.** Cinq essais faux l'invalident ; les bornes du § 6 ne changent pas.
3. **Un code de secours se retire en dernier.** À la suppression du compte, les obligations se jugent après le second facteur et
   avant ce retrait : elles ne se montrent pas à qui n'a prouvé que le mot de passe.
4. **Un numéro vérifié remplacé prévient son ancien titulaire dès l'écriture**, une fois, même si le SMS au nouveau numéro échoue. Le
   délai, le quota et l'adresse se jugent avant de consommer la preuve.
5. **Le plafond global du § 6 compte les tentatives**, pas les SMS partis. C'est voulu : il protège des abus.
6. **Le plafond de SMS d'une agence** ne compte une relance d'invitation qu'une fois celle-ci acceptée.

## Amendement du 2026-12-25 — à qui et où le second facteur s'impose

*Décisions du porteur du 2026-12-25 (« Je valide les pistes »), pistes P317.02, P317.03 et P317.04.*

Précise le § 8.

1. **Le bailleur du bail, hors personnel de l'agence de ce bail, résilie et restitue le dépôt sans second facteur**, même s'il est
   administrateur d'une autre agence.
2. **Seuls les profils actifs imposent le second facteur.** L'obligation revient à la réactivation.
3. **Un second facteur à refaire ne ferme pas ce qu'un anonyme lit** : les lectures (GET) de `api/public/*` et l'état de la
   maintenance passent. Toute écriture reste refusée.

## Amendement du 2026-12-26 — aucun compte ne naît sans voie d'entrée

*Décision du porteur du 2026-12-26 (« ok pour tout »), piste P329.02.*

Un invité dont l'indicatif n'est pas servi pouvait créer un compte par mot de passe, sans adresse, et ne plus jamais y entrer.

1. Inviter un tel numéro exige une adresse e-mail, sur toutes les surfaces d'invitation.
2. L'API refuse, à l'acceptation, qu'un compte naisse avec ce numéro et sans adresse. L'invitation reste ouverte, et la page demande une
   adresse, qui se vérifie comme toute adresse saisie.
3. Les comptes déjà nés ainsi sont comptés, pas modifiés.

## Amendement du 2026-12-26 — une obligation se dit avant l'envoi du code d'effacement

*Décisions du porteur du 2026-12-26 (« ok pour tout »), pistes P339.01 et P339.07.*

Exception au § 3 de l'amendement du 2026-12-25, pour le seul compte qui se prouve par code.

1. Quand une obligation retient l'effacement, la demande de code est refusée avant tout envoi. La réponse ne donne que les natures en
   cause : bail, paiement, réservation, reversement. Ni référence, ni nom, ni montant.
2. La liste complète reste derrière la preuve, et le contrôle s'y rejoue.
3. Le code d'effacement dit son canal réel et sa destination masquée.

## Amendement du 2026-12-27 — un accueil n'exige pas un code qui ne peut pas partir

*Piste P366.01, TCK-4066.*

L'invité à l'étranger, invité par e-mail comme le veut l'amendement du 2026-12-26, butait sur la première étape de son accueil : elle exigeait un
code que l'API refuse d'envoyer à son indicatif. Son profil restait en brouillon.

1. Dans l'accueil du bailleur, de l'agent et du prestataire invités, un compte qui a une adresse électronique et un numéro hors des
   indicatifs servis termine sans code. Son numéro est gardé, **non vérifié** : il n'ouvre pas de session et n'est pas servi au public.
2. Publier une annonce, ouvrir son agence et devenir hôte exigent toujours un numéro vérifié. Le refus nomme les indicatifs servis.
