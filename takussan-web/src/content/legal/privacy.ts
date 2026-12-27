/**
 * Politique de confidentialité (TCK-531).
 *
 * Rédigée le 2026-09-17 à la demande du porteur du produit, au regard de la loi sénégalaise
 * n° 2008-12 du 25 janvier 2008 sur la protection des données à caractère personnel et de son
 * décret d'application n° 2008-721 du 30 juin 2008. Les traitements, destinataires, traceurs et
 * durées décrits ici sont ceux RELEVÉS dans le code le même jour — un nouveau prestataire, un
 * nouveau traceur ou une nouvelle purge doit être reporté ici dans le même changement.
 *
 * Les engagements du § 6 sont tenus par le code (TCK-537, 2026-11-16) : la preuve du consentement
 * (`consent_proofs`, `ConsentLedger`), l'effacement des colonnes identifiantes des profils à la
 * suppression du compte (`AccountDeletionService::IDENTIFYING_PROFILE_COLUMNS`), et les purges
 * planifiées — journal d'activité (TCK-2342), pièces KYC (`kyc:prune-ended-pieces`), demandes de
 * contact (`crm:prune-contact-leads`), preuves de consentement (`account:prune-consent-proofs`).
 * À faire relire par un avocat ; la déclaration à la CDP est un préalable à la mise en production.
 *
 * TCK-537 (décisions du porteur du 2026-11-16) : l'auteur d'un avis public est nommé par son
 * prénom et l'initiale de son nom (`NomPublic` côté API) ; ipapi.co n'est joint qu'au premier geste
 * du visiteur (`UserLocationProvider`, `GESTES`) ; les jobs échoués (TCK-803), le contenu de
 * l'archive pour les fiches clients (TCK-956, ADR-0070 § 7) et la dictée vocale (TCK-2903) sont dits.
 *
 * TCK-3024 (ADR-0141 § 6) : la mesure d'audience est Umami, auto-hébergé, sur la surface publique seulement
 * (`src/lib/mesure-audience/chemins.ts`), sans cookie ; sa durée de 13 mois est la purge de
 * `deploy/takussan/compose.umami.yml` (`__tests__/mesure-audience.test.ts` les tient égales).
 *
 * TCK-3221 (ADR-0131, amendement du 2026-12-23) : l'assistant d'une conversation envoie des messages d'office à
 * l'ouverture et l'audio d'une note vocale ; le § 4.3 le dit, comme ce qui est masqué.
 */
import { A_COMPLETER, EDITEUR, HEBERGEURS, VERSION_DOCUMENTS } from './editeur';

export const fr = `
**Version en vigueur au ${VERSION_DOCUMENTS.date}.**

La présente politique explique quelles données personnelles ${EDITEUR.marque} traite, pourquoi, avec qui elles sont partagées, combien de temps elles sont conservées et comment exercer vos droits. Elle s’applique à la plateforme ${EDITEUR.site} et complète les conditions générales d’utilisation.

La **loi n° 2008-12 du 25 janvier 2008 sur la protection des données à caractère personnel** et son décret d’application n° 2008-721 du 30 juin 2008 s’appliquent à ces traitements, sous le contrôle de la **Commission de protection des données personnelles (CDP)** du Sénégal. Le § 5 dit où en sont nos formalités auprès d’elle.

# 1. Qui est responsable de vos données

## 1.1 ${EDITEUR.marque}

Le responsable du traitement des données relatives à votre compte et à l’usage de la plateforme est ${EDITEUR.denomination}, ${EDITEUR.siege}. Pour toute question relative à vos données : **${EDITEUR.courriels.donnees}**.

Formalités auprès de la CDP : ${A_COMPLETER} à compléter : numéro du récépissé de déclaration ou de l’autorisation délivrée par la CDP].

## 1.2 Les agences et professionnels

Les agences, propriétaires et professionnels qui utilisent la plateforme traitent eux aussi des données personnelles pour leur propre activité : fiches clients, prospects, locataires, garants, visiteurs, baux, encaissements. **Pour ces traitements, chaque professionnel est responsable du traitement** et ${EDITEUR.marque} n’agit que pour son compte, en qualité de sous-traitant. Si vous êtes client ou locataire d’une agence, c’est à elle qu’il convient d’adresser en priorité vos demandes relatives à ces données ; nous l’aiderons à y répondre.

# 2. Les données que nous traitons

## 2.1 Les données que vous nous fournissez

- **Compte** : nom, prénom, adresse électronique, mot de passe (conservé sous forme hachée, jamais en clair), numéro de téléphone, photo de profil, présentation, langue et fuseau horaire préférés.
- **Connexion par un tiers** : si vous choisissez Google, Facebook ou Apple, l’identifiant que ce service nous communique, votre nom et votre adresse électronique.
- **Profils professionnels et vérification** : selon votre rôle, numéro et copie de pièce d’identité, relevé d’identité bancaire, identifiant fiscal ou NINEA, RCCM, numéro de carte professionnelle, attestation d’assurance, spécialités, zones d’intervention et tarifs indicatifs.
- **Dossier locatif** : informations nécessaires à la conclusion et à la gestion d’un bail, y compris, lorsqu’un professionnel les demande, la situation professionnelle, les revenus et les informations relatives aux garants.
- **Annonces** : description, adresse et position du bien, photos, vidéos, plans, prix et conditions.
- **Échanges** : demandes de contact, de visite et de réservation, messages et pièces jointes, signalements de maintenance, avis et réponses.
- **États des lieux** : constatations, photos et signatures électroniques des parties.
- **Paiements** : montant, date, moyen de paiement, référence de la transaction, statut. Nous ne recevons ni vos codes secrets de paiement mobile ni les données complètes de vos cartes.

## 2.2 Les données collectées lors de l’utilisation

- **Données techniques et de sécurité** : adresse IP, type de navigateur et d’appareil, date de dernière connexion, sessions actives, journaux d’accès des serveurs.
- **Journal d’activité** : les opérations effectuées sur les éléments importants (biens, baux, paiements, profils, droits d’accès), avec leur auteur et leur date.
- **Préférences** : favoris, recherches enregistrées, préférences de notification.
- **Localisation précise** : la position de votre appareil, **uniquement si vous l’autorisez**, pour la recherche « autour de moi » ou pour placer un bien sur la carte.
- **Localisation approximative** : la ville et le pays déduits de votre adresse IP, pour vous proposer des biens proches. Cette déduction n’est demandée qu’après votre premier geste dans la page (un appui, un clic ou une touche du clavier), jamais au simple chargement d’une page ; son résultat est gardé 24 heures sur votre appareil.
- **Dictée vocale** : certaines notes (compte rendu de visite, note de pièce d’un état des lieux) peuvent être dictées en appuyant sur le micro. La reconnaissance vocale est celle de votre navigateur : selon le navigateur, le son est transmis au service de son éditeur (Google pour Chrome, Apple pour Safari), qui le traite selon ses propres conditions et non sur nos instructions. Nous ne recevons que le texte produit, que vous relisez avant de l’enregistrer ; aucun son ne nous parvient ni n’est conservé par nous.
- **Mesure d’audience** : sur les pages publiques du site seulement, nous comptons les pages vues avec **Umami**, un logiciel libre que nous hébergeons nous-mêmes. **Il ne pose aucun cookie et n’écrit rien sur votre appareil.** Pour chaque page vue, il reçoit l’adresse de la page sans ses paramètres (seuls les paramètres de campagne utm_* sont gardés), le site d’où vous venez réduit à son nom de domaine, la taille de l’écran et la langue du navigateur ; il en déduit le type de navigateur, de système et d’appareil, ainsi que le pays, la région et la ville à partir de votre adresse IP, **qui n’est pas enregistrée**. Une visite est reconnue par une empreinte chiffrée de votre adresse IP et de votre navigateur, recalculée chaque jour : elle ne vous relie pas d’un jour à l’autre. Rien n’est mesuré dans votre espace connecté, sur les pages de votre compte (réservations, favoris, comparateur, alertes de recherche, désinscriptions), ni sur les pages ouvertes par un lien personnel (documents partagés, paiement, réclamation d’annonce, conversation). Si votre navigateur envoie le signal « Ne pas me suivre » (Do Not Track), rien n’est mesuré.
- **Recherches** : lorsque vous lancez une recherche sur la liste des biens, nous l’ajoutons à un journal anonyme tenu par jour : le texte saisi, mis en minuscules et sans accents, les critères choisis (type de contrat, type de bien, ville, quartier, budget, nombre de chambres, etc.), le nombre de fois où cette recherche a été faite, le nombre de visiteurs distincts, le nombre de recherches sans résultat et le dernier nombre de résultats. Ce journal ne contient ni votre compte, ni votre adresse IP, ni votre position, ni aucun identifiant qui vous suive d’un jour à l’autre. Pour compter les visiteurs distincts d’une recherche, nous gardons à part une empreinte chiffrée de votre adresse IP, recalculée chaque jour et propre à chaque recherche, si bien qu’elle ne relie pas vos recherches entre elles, effacée en moins de 48 heures. Une saisie de plus de 80 caractères, six chiffres ou plus, une arobase (@) ou ce qui ressemble à une adresse électronique écrite sans elle (un nom de domaine comme « gmail.com » ou « gmail point com », le nom d’un service de messagerie, le mot « arobase » ou « (at) ») n’est jamais enregistrée, ni elle ni la recherche qui la contient, pour ne pas garder un numéro de téléphone ou une adresse électronique tapés par erreur. Seule une recherche faite un même jour par au moins cinq visiteurs distincts venus d’au moins cinq réseaux distincts, et qui donne encore des résultats, peut être montrée à d’autres visiteurs, par exemple en suggestion. Par ailleurs, les recherches sans résultat comptées pour au moins deux visiteurs sur les 30 derniers jours (un même visiteur compte une fois par jour) sont transmises, agrégées, à un fournisseur d’intelligence artificielle (rubrique « Intelligence artificielle » du § 4.3) : chaque semaine, le texte saisi, normalisé, et le nombre de visiteurs, pour tenir les variantes d’écriture que la recherche reconnaît (par exemple « wakam » pour Ouakam) ; chaque nuit, leurs seuls critères et le nombre de visiteurs, pour orienter le relevé de nouvelles annonces vers ce que les visiteurs cherchent. Ni votre compte, ni votre adresse IP, ni l’empreinte du jour ne leur sont transmis. Enfin, quand nous proposons à un annonceur repéré ailleurs de publier ses annonces sur Takussan, nous pouvons lui indiquer le nombre total de recherches faites sur les 30 derniers jours pour le quartier de ses annonces, et seulement à partir de 50 recherches : ce total ne contient aucun texte saisi ni aucune recherche particulière. De même, au départ de la publication d’une annonce, nous pouvons montrer à tout visiteur le nombre total de recherches faites sur les 7 derniers jours pour une ville, arrondi à la dizaine inférieure et seulement à partir de 200 recherches : ce total ne contient aucun texte saisi, aucun quartier ni aucune recherche particulière.

## 2.3 Les données que d’autres nous transmettent

- Un professionnel peut enregistrer vos coordonnées lorsque vous êtes son client, son locataire, un garant ou un prestataire, ou vous inviter à rejoindre son espace.
- Un visiteur anonyme qui contacte un annonceur nous transmet son nom, son adresse électronique, son téléphone et son message ; nous enregistrons alors aussi son adresse IP et son navigateur pour prévenir les abus.
- Si vous avez publié une annonce immobilière sur un autre site, un réseau social ou un groupe de messagerie, nous pouvons en relever le contenu public — texte, prix, localisation, photos, nom affiché et numéro de téléphone — pour vous proposer de la publier sur la plateforme (article 6.3 des Conditions).

## 2.4 Données sensibles

Nous ne demandons **aucune donnée sensible** au sens de la loi (origine raciale ou ethnique, opinions politiques, convictions religieuses ou philosophiques, appartenance syndicale, santé, vie sexuelle, données génétiques, infractions et condamnations). N’en communiquez pas dans les messages, les annonces ou les documents.

# 3. Pourquoi nous les traitons, et sur quel fondement

- **Créer et gérer votre compte, vous authentifier, sécuriser l’accès** — exécution du contrat (conditions générales d’utilisation).
- **Publier les annonces, permettre la recherche, les contacts, les visites, les réservations et la messagerie** — exécution du contrat.
- **Proposer à un annonceur de publier sur la plateforme une annonce qu’il a publiée ailleurs**, et conserver la preuve de son accord. ⚠ Fondement : notre intérêt légitime à développer l’offre de la plateforme pour le relevé et le premier contact ; votre consentement pour la publication et la création du compte.
- **Fournir aux professionnels les outils de gestion** (baux, échéanciers, quittances, factures, états des lieux, maintenance, documents, tableaux de bord) — exécution du contrat conclu avec le professionnel.
- **Traiter les paiements, encaisser pour le compte des agences, calculer la commission et effectuer les reversements** — exécution du contrat et respect de nos obligations comptables et fiscales.
- **Vérifier l’identité et les justificatifs des professionnels et des propriétaires** — exécution du contrat, prévention de la fraude et respect de la réglementation relative à la lutte contre le blanchiment de capitaux.
- **Vous envoyer des notifications de service** (confirmation d’inscription, réinitialisation du mot de passe, visites, réservations, échéances, retards de paiement, alertes de recherche que vous avez demandées) — exécution du contrat.
- **Vous envoyer des notifications par SMS ou WhatsApp** — votre consentement, que vous activez et retirez dans vos préférences.
- **Utiliser votre position précise** — votre consentement, donné par l’autorisation de votre navigateur.
- **Modérer les contenus, traiter les signalements, prévenir la fraude et les abus, tenir le journal d’activité, assurer l’assistance** — la sécurité de la plateforme et de ses utilisateurs, nécessaire à l’exécution du contrat, et nos obligations légales.
- **Mesurer l’audience et améliorer la plateforme** — notre intérêt légitime à savoir quelles pages publiques sont consultées et d’où viennent leurs visiteurs, par des statistiques agrégées qui ne permettent pas de vous identifier et sans cookie (§ 2.2).
- **Améliorer la recherche et l’offre de biens** (proposer les recherches fréquentes, repérer celles qui ne trouvent rien pour orienter la recherche de nouvelles annonces) — à partir du journal anonyme des recherches décrit au § 2.2 ; seule l’empreinte du jour qui sert à compter les visiteurs distincts dérive de votre adresse IP, et elle est effacée en moins de 48 heures. Un fournisseur d’intelligence artificielle nous aide à tenir les variantes d’écriture de la recherche et orienter le relevé de nouvelles annonces, à partir des recherches sans résultat agrégées décrites au § 2.2.
- **Répondre aux réquisitions des autorités et faire valoir nos droits en justice** — obligation légale.

Nous n’envoyons **aucune prospection commerciale** par courriel, SMS ou WhatsApp. Si nous le faisions un jour, ce serait uniquement avec votre consentement préalable, et vous pourriez le retirer à tout moment.

Nous ne prenons **aucune décision produisant des effets juridiques à votre égard sur le seul fondement d’un traitement automatisé**. Les décisions de vérification, de modération et de suspension sont prises par une personne.

# 4. Qui a accès à vos données

## 4.1 Les autres utilisateurs

- Les informations d’une annonce publiée sont publiques.
- Vos demandes de contact, de visite et de réservation, vos messages et votre profil sont communiqués au professionnel ou à l’annonceur concerné, et aux collaborateurs de son agence dans la limite de leurs droits d’accès.
- Vos avis publiés sont publics, accompagnés de votre prénom, de l’initiale de votre nom et de votre photo de profil. Votre nom complet n’est montré qu’à vous et à qui répond à l’avis ou le modère : l’agence, le professionnel ou l’annonceur concerné, et notre équipe.

## 4.2 L’équipe ${EDITEUR.marque}

Seuls les membres habilités de notre équipe accèdent à vos données, dans la limite de ce que leur mission exige : vérification des dossiers, modération, assistance, sécurité. Leurs comptes sont protégés par une authentification à deux facteurs. Un accès d’assistance à votre espace est limité dans le temps et enregistré dans un journal.

## 4.3 Nos prestataires

Nous faisons appel à des prestataires. Ils traitent des données pour notre compte, sur nos instructions et sous obligation de confidentialité, sauf ce que la rubrique « Intelligence artificielle » dit des fournisseurs de modèles joints par OpenRouter :

- **Hébergement et infrastructure** : ${HEBERGEURS.serveurs.nom} (Allemagne) — serveurs de l’application, de la base de données et des fichiers ; ${HEBERGEURS.reseau.nom} (États-Unis) — réseau de diffusion, protection contre les attaques et stockage des sauvegardes chiffrées.
- **Courriel transactionnel** : Resend (États-Unis).
- **SMS** : Orange, LAfricaMobile et Mtarget, selon l’opérateur de votre numéro.
- **WhatsApp** : Meta Platforms (WhatsApp Business), uniquement si vous avez activé ce canal.
- **Paiement** : Wave, Orange Money et Lemon Squeezy, selon le moyen choisi.
- **Connexion par un tiers** : Google, Meta (Facebook) et Apple, uniquement si vous choisissez ce mode de connexion.
- **Cartographie** : OpenStreetMap, dont les serveurs reçoivent votre adresse IP lorsque la carte s’affiche.
- **Localisation approximative** : ipapi.co, qui reçoit votre adresse IP pour en déduire votre ville, seulement après votre premier geste dans une page qui s’en sert (§ 2.2).
- **Mesure d’audience** : aucun prestataire. Umami est installé sur nos propres serveurs, chez ${HEBERGEURS.serveurs.nom} ; ses statistiques ne sont transmises à personne.
- **Intelligence artificielle** : Anthropic (États-Unis), OpenAI (États-Unis) et OpenRouter (États-Unis) — analyse du texte et des images d’une annonce pour en extraire les caractéristiques, rédaction de messages, vérification d’une preuve d’accord, pour proposer une saisie, une rédaction ou un avis qu’une personne vérifie. Aucune demande que nous classons comme portant une donnée sensible (pièce d’identité, revenus) ne leur est transmise. En revanche, le nom ou le numéro de téléphone que contient une annonce ou une preuve d’accord leur parvient en clair : nous ne les masquons pas pour ces traitements. Quand un membre du personnel d’une agence ouvre une conversation à laquelle il participe, des messages récents leur sont transmis d’office, sans geste de sa part, pour repérer les engagements pris et, à partir de 10 messages non lus, pour les résumer ; à sa demande, le contenu de la conversation leur est transmis pour lui proposer une réponse ou un brouillon. Ces envois comprennent les notes vocales transcrites et ce qu’il peut lire des biens, baux ou demandes dont la conversation parle ; les numéros de téléphone, les adresses électroniques et les liens écrits dans ces messages ou dans sa question sont masqués avant l’envoi, et aucune image ni aucun document joint n’est transmis. L’enregistrement audio d’une note vocale leur est transmis tel quel pour être transcrit, quand un membre du personnel l’affiche pour la première fois ou demande une nouvelle transcription ; le personnel de l’agence qui lit la conversation partage cette transcription. Rien n’est envoyé dans la conversation sans un geste du membre du personnel ; les propositions ne sont montrées qu’à lui, et les propositions et les transcriptions sont effacées au bout de 30 jours. Leur sont aussi transmises, sans compte ni adresse IP, les recherches sans résultat agrégées décrites au § 2.2, pour tenir les variantes d’écriture de la recherche et orienter le relevé de nouvelles annonces. Nous demandons à OpenAI de ne pas conserver ses réponses pour un usage ultérieur ; ses journaux de surveillance des abus peuvent contenir les demandes et les réponses, et sont gardés jusqu’à 30 jours, ou plus longtemps si la loi l’exige ou si c’est raisonnablement nécessaire pour protéger ses services ou des tiers ; une image signalée comme pédopornographique peut être gardée pour une revue humaine. OpenRouter achemine chaque demande vers un fournisseur du modèle choisi : selon le modèle, elle peut être traitée par des fournisseurs de plusieurs pays, selon leurs propres conditions et non sur nos instructions. Nous demandons à OpenRouter de n’utiliser que des fournisseurs qui déclarent ne pas collecter ces données. OpenRouter indique ne pas stocker le contenu des demandes, sauf option activée sur le compte ou contenu signalé comme pédopornographique ; il conserve des métadonnées de chaque demande (nombre de jetons, durée), et sa politique de confidentialité prévoit qu’il peut collecter les données personnelles qui lui sont transmises et les garder aussi longtemps que raisonnablement nécessaire. ⚠ Anthropic, OpenAI et OpenRouter n’utilisent pas les données transmises pour entraîner leurs modèles : à vérifier sur leurs conditions en vigueur. Voyage AI Innovations, Inc. (États-Unis) — calcul d’une représentation numérique du texte d’une annonce relevée ailleurs, pour signaler à une personne les annonces qui décrivent peut-être le même bien. Nos filtres retirent les chiffres de ce texte et masquent les numéros de téléphone qu’ils reconnaissent ; ce que l’annonceur y a écrit en toutes lettres, comme un nom, une adresse électronique ou un numéro, peut lui parvenir. Aucun texte ne lui est envoyé avant que nous ayons refusé, sur notre compte, qu’il serve à entraîner ses modèles ; selon ses conditions, ce refus entraîne l’effacement du texte dès son traitement. À la réception de la demande d’un annonceur de ne plus être contacté, nous cessons les envois suivants de son texte ; un envoi déjà en cours n’est pas annulé.

## 4.4 Les autorités

Nous communiquons des données aux autorités judiciaires, administratives ou fiscales lorsque la loi l’exige ou sur réquisition régulière.

**Nous ne vendons ni ne louons vos données personnelles.**

# 5. Transferts hors du Sénégal

Certains de nos prestataires sont établis ou stockent des données hors du Sénégal, notamment dans l’Union européenne et aux États-Unis. Par OpenRouter, une demande d’intelligence artificielle peut aussi être traitée dans d’autres pays, selon le fournisseur du modèle : nous ne présentons pas ces pays comme assurant un niveau de protection suffisant. La loi n° 2008-12 n’admet le transfert vers un pays tiers que s’il assure un niveau de protection suffisant de la vie privée et des libertés (art. 49), dans les cas d’exception de son art. 50, ou avec l’autorisation de la CDP au vu de garanties suffisantes, notamment contractuelles (art. 51), et le soumet à des formalités auprès de la CDP. À la date de cette politique, ces formalités ne sont pas accomplies : leur référence figurera au § 1.1 lorsqu’elles le seront.

# 6. Combien de temps nous les conservons

- **Compte** : tant que le compte est actif. Après une demande de suppression, un délai de 30 jours permet de l’annuler ; les données d’identification du compte et des profils sont ensuite **effacées ou anonymisées**.
- **Pièces de vérification (KYC)** : pendant la relation, puis 5 ans après sa fin (la fin du profil qui les porte, ou la suppression de l’agence pour son dossier de vérification), sauf durée plus longue imposée par la réglementation relative à la lutte contre le blanchiment de capitaux.
- **Paiements, factures, reversements et pièces comptables** : **10 ans**, conformément à l’Acte uniforme OHADA relatif au droit comptable et à l’information financière. Ils sont alors détachés de votre identité autant que la loi le permet.
- **Baux, réservations et états des lieux** : pendant la durée de la relation contractuelle, puis pendant le délai de prescription applicable.
- **Demandes de contact d’un visiteur sans compte** : 3 ans à compter du dernier échange (le dépôt de la demande, la réponse ou le traitement le plus récent), puis suppression automatique.
- **Messages** : tant que la conversation reste active pour l’un de ses participants, et au plus tard jusqu’à la suppression de la plateforme de l’agence concernée, sauf obligation de conservation.
- **Journal d’activité** : 12 mois, sauf les deux familles qui suivent.
- **Journaux de sécurité et de preuve** (consultation de vos données, exercice de vos droits, sécurité et suppression du compte, accès du support, vérification d’identité, rôles et adhésions dans une agence, intégrations, exports) : 5 ans.
- **Journaux des paiements, factures, reversements, commissions et abonnements** : 10 ans, comme les pièces qu’ils concernent.
- **Notifications dans l’application** : 6 mois après leur lecture.
- **Journal des recherches** : 13 mois pour les compteurs par jour ; moins de 48 heures pour l’empreinte du jour qui sert à compter les visiteurs distincts.
- **Journaux d’accès des serveurs** : quelques jours, par rotation automatique.
- **Mesure d’audience** : 13 mois, puis suppression automatique ; l’empreinte qui reconnaît une visite change chaque jour.
- **Archive d’export de vos données** : 7 jours, puis suppression automatique.
- **Fichiers exportés par le personnel d’une agence** (listes de clients, baux, paiements) : 7 jours, retéléchargeables par leur seul auteur, puis suppression automatique.
- **Brouillons d’annonce non publiés** : 90 jours sans modification.
- **Annonces relevées ailleurs et jamais publiées** : 90 jours à compter du relevé, et effacées dès que vous demandez à ne plus être contacté. Ne subsiste alors qu’une empreinte chiffrée de votre numéro, qui sert seulement à ne jamais vous recontacter. La représentation numérique de leur texte s’efface avec elles.
- **Preuve de votre accord à la publication** : tant que les annonces concernées sont en ligne, puis ⚠ 3 ans.
- **Tâches techniques en échec** (un envoi de courriel ou de notification qui n’a pas abouti, par exemple), avec les données qu’elles portent : 30 jours, puis suppression automatique.
- **Sauvegardes** : conservées au plus 14 jours, puis écrasées.
- **Consentements** : le temps du consentement, puis 5 ans pour pouvoir en justifier. Quand vous cochez une case d’acceptation des conditions générales ou de la présente politique, la preuve (le document, sa version, la date et l’adresse IP) est conservée tant que votre compte existe, puis 5 ans après sa suppression.

# 7. Sécurité

Nous mettons en œuvre des mesures techniques et organisationnelles adaptées aux risques :

- chiffrement des échanges (HTTPS) ;
- mots de passe hachés, secrets de double authentification chiffrés ;
- authentification à deux facteurs proposée à tous et imposée aux administrateurs de la plateforme ;
- cloisonnement des données par agence et contrôle des droits d’accès à chaque requête ;
- liens de partage de documents temporaires, protégables par mot de passe ;
- journalisation des opérations sensibles et des accès d’assistance ;
- sauvegardes quotidiennes stockées hors du serveur principal.

Aucun système n’est infaillible. En cas de violation de données susceptible de présenter un risque pour vos droits, nous en informons la CDP et, lorsque la situation l’exige, les personnes concernées, dans les meilleurs délais.

# 8. Cookies et stockage local

Nous n’utilisons **aucun cookie publicitaire ni de traceur de réseau social**. Les éléments stockés sur votre appareil sont nécessaires au fonctionnement du site ou à votre confort :

- **auth_token** — vous garder connecté (7 jours) ;
- **takussan-session** — sécuriser votre session (2 heures) ;
- **active_profile_id** — mémoriser le profil sous lequel vous agissez (30 jours) ;
- **NEXT_LOCALE** — mémoriser votre langue (1 an) ;
- **menu_icones** — mémoriser, sur cet appareil, si le menu de votre espace s’affiche en entier ou réduit à ses icônes (1 an) ;
- **stockage local du navigateur** — biens consultés récemment, dernières recherches de biens (barre de recherche), pages et fiches de votre espace ouvertes récemment, avec leur nom (palette de commandes), favoris et comparateur hors connexion, dernier moyen de paiement choisi, localisation approximative (24 heures) ;
- **takussan.coordonnees** (stockage local) — vos nom et numéro de téléphone saisis dans le formulaire de contact sans compte ou dans une demande de visite faite sans être connecté, gardés sur cet appareil seulement, pour préremplir votre prochaine demande ; ils sont remplacés à chaque demande et restent jusqu’à ce que vous les effaciez ;
- **takussan.arrivee** (stockage de session) — la source du lien partagé par lequel vous êtes arrivé sur le site (ses paramètres utm_source et utm_medium), transmise avec une demande de contact ou de visite et avec un clic sur WhatsApp ou Appeler ; effacée à la fermeture de l’onglet.

La mesure d’audience (Umami, § 2.2) **n’ajoute aucun élément à cette liste** : elle ne pose aucun cookie et n’écrit rien dans le stockage de votre navigateur.

Vous pouvez effacer ces éléments à tout moment depuis les réglages de votre navigateur ; certaines fonctions, dont la connexion, ne fonctionneront alors plus.

# 9. Vos droits

La loi n° 2008-12 vous reconnaît les droits suivants :

- **droit d’information** sur les traitements vous concernant, auquel répond la présente politique ;
- **droit d’accès** à vos données et d’en obtenir une copie ;
- **droit de rectification** et, lorsque les données sont inexactes, incomplètes, équivoques, périmées ou dont la conservation est interdite, **droit d’effacement** ;
- **droit d’opposition**, pour des motifs légitimes, à ce que vos données fassent l’objet d’un traitement, et sans frais ni justification à leur utilisation à des fins de prospection ;
- **droit de retirer votre consentement** à tout moment, pour les traitements qui en dépendent, sans remettre en cause ceux déjà réalisés.

Le droit d’opposition s’exerce aussi en répondant « STOP » au message reçu.

Depuis votre compte, vous pouvez dès maintenant :

- modifier vos informations dans votre profil ;
- **télécharger une archive de vos données** depuis la rubrique Confidentialité. Elle contient l’identité qu’une agence a enregistrée sur vous dans sa fiche client ; les notes, les critères de recherche et les autres informations de travail que l’agence y ajoute n’y figurent pas : ils vous sont communiqués sur demande, adressée à l’agence concernée ou à nous (§ 1.2) ;
- gérer vos préférences de notification et désactiver SMS et WhatsApp ;
- **supprimer votre compte** depuis la rubrique Sécurité.

Pour toute autre demande, écrivez à **${EDITEUR.courriels.donnees}** en précisant votre demande. Nous pouvons vous demander de justifier de votre identité. Nous répondons dans un délai d’**un mois**. L’exercice de vos droits est gratuit, sauf demande manifestement abusive.

Si vous estimez que vos droits ne sont pas respectés, vous pouvez saisir la **Commission de protection des données personnelles (CDP)** — www.cdp.sn.

# 10. Mineurs

La plateforme est réservée aux personnes âgées d’au moins 18 ans. Nous ne collectons pas sciemment de données concernant des mineurs. Si vous constatez qu’un mineur nous a transmis des données, écrivez-nous : nous les supprimerons.

# 11. Modification de la politique

Nous pouvons modifier la présente politique, notamment lorsque nous ajoutons un prestataire ou une fonctionnalité. Toute modification substantielle vous est notifiée avant son entrée en vigueur. La date de version figure en tête du document.

# 12. Nous contacter

- Données personnelles : ${EDITEUR.courriels.donnees}
- Courrier : ${EDITEUR.denomination}, à l’attention du responsable des données personnelles, ${EDITEUR.siege}
`;

export const en = `
**Version in force as of ${VERSION_DOCUMENTS.dateEn}.**

This policy explains what personal data ${EDITEUR.marque} processes, why, with whom it is shared, how long it is kept and how to exercise your rights. It applies to the ${EDITEUR.site} platform and supplements the terms of use.

Senegal’s **Law No. 2008-12 of 25 January 2008 on the protection of personal data** and its implementing Decree No. 2008-721 of 30 June 2008 apply to this processing, under the supervision of Senegal’s **Personal Data Protection Commission (CDP)**. Section 5 states where our formalities with it stand.

# 1. Who is responsible for your data

## 1.1 ${EDITEUR.marque}

The controller of the data relating to your account and your use of the platform is ${EDITEUR.denomination}, ${EDITEUR.siege}. For any question about your data: **${EDITEUR.courriels.donnees}**.

CDP formalities: ${A_COMPLETER} à compléter : numéro du récépissé de déclaration ou de l’autorisation délivrée par la CDP].

## 1.2 Agencies and professionals

Agencies, owners and professionals using the platform also process personal data for their own business: client and prospect records, tenants, guarantors, visitors, leases, collections. **For that processing, each professional is the controller** and ${EDITEUR.marque} acts only on its behalf as a processor. If you are a client or tenant of an agency, address requests about that data to the agency first; we will help it respond.

# 2. The data we process

## 2.1 Data you provide

- **Account**: first and last name, email address, password (stored hashed, never in clear text), phone number, profile photo, bio, preferred language and time zone.
- **Third-party sign-in**: if you choose Google, Facebook or Apple, the identifier that service gives us, your name and email address.
- **Professional profiles and verification**: depending on your role, identity document number and copy, bank details, tax ID or NINEA, RCCM, professional licence number, insurance certificate, specialities, service areas and indicative rates.
- **Rental file**: information needed to conclude and manage a lease, including, where a professional asks for it, employment, income and guarantor information.
- **Listings**: description, address and location of the property, photos, videos, plans, price and conditions.
- **Communications**: contact, visit and booking requests, messages and attachments, maintenance reports, reviews and replies.
- **Inventories**: findings, photos and the parties’ electronic signatures.
- **Payments**: amount, date, method, transaction reference and status. We never receive your mobile-money PINs or full card details.

## 2.2 Data collected through use

- **Technical and security data**: IP address, browser and device type, last sign-in date, active sessions, server access logs.
- **Activity log**: operations on key items (properties, leases, payments, profiles, access rights), with author and date.
- **Preferences**: favourites, saved searches, notification preferences.
- **Location**: your device’s precise position **only if you allow it**, for “near me” search or to place a property on the map; and an approximate location (city, country) inferred from your IP address to suggest nearby properties. That inference is only requested after your first gesture on the page (a tap, a click or a key press), never on a mere page load; its result is kept on your device for 24 hours.
- **Voice dictation**: some notes (visit report, room note of an inventory) can be dictated by pressing the microphone. Speech recognition is your browser’s own: depending on the browser, the audio is sent to its publisher’s service (Google for Chrome, Apple for Safari), which processes it under its own terms and not on our instructions. We only receive the resulting text, which you review before saving it; no audio reaches us or is kept by us.
- **Audience measurement**: on the public pages of the site only, we count page views with **Umami**, open-source software that we host ourselves. **It sets no cookie and writes nothing on your device.** For each page view it receives the page address without its parameters (only utm_* campaign parameters are kept), the site you came from reduced to its domain name, the screen size and the browser language; it infers the browser, operating system and device type, and the country, region and city from your IP address, **which is not recorded**. A visit is recognised by an encrypted fingerprint of your IP address and browser, recalculated every day: it does not link you from one day to the next. Nothing is measured in your signed-in space, on your account pages (bookings, favourites, comparison, search alerts, unsubscribes), or on pages opened through a personal link (document sharing, payment, listing claim, conversation). If your browser sends the “Do Not Track” signal, nothing is measured.
- **Searches**: when you run a search on the property list, we add it to an anonymous log kept per day: the text entered, lower-cased and without accents, the criteria chosen (type of contract, type of property, city, neighbourhood, budget, number of bedrooms, etc.), the number of times this search was run, the number of distinct visitors, the number of searches without results and the latest number of results. This log contains neither your account, nor your IP address, nor your location, nor any identifier that follows you from one day to the next. To count the distinct visitors of a search, we keep separately an encrypted fingerprint of your IP address, recomputed every day and specific to each search, so that it does not link your searches together, deleted within 48 hours. An entry of more than 80 characters, six or more digits, an at sign (@) or what looks like an email address written without it (a domain name such as “gmail.com” or “gmail dot com”, the name of an email service, the word “arobase” or “(at)”) is never recorded, neither the entry nor the search that contains it, so that a phone number or email address typed by mistake is not kept. Only a search run on the same day by at least five distinct visitors from at least five distinct networks, and that still returns results, may be shown to other visitors, for instance as a suggestion. In addition, searches without results counted for at least two visitors over the last 30 days (the same visitor counts once a day) are sent, aggregated, to an artificial intelligence provider (“Artificial intelligence” item of § 4.3): every week, the text entered, normalised, and the number of visitors, to maintain the alternative spellings that search recognises (for instance “wakam” for Ouakam); every night, their criteria alone and the number of visitors, to steer the collection of new listings towards what visitors are looking for. Neither your account, nor your IP address, nor the daily fingerprint is sent to it. Finally, when we invite an advertiser spotted elsewhere to publish their listings on Takussan, we may show them the total number of searches run over the last 30 days for the neighbourhood of their listings, and only from 50 searches upwards: this total contains no text entered and no individual search. Likewise, when a listing is about to be published, we may show any visitor the total number of searches run over the last 7 days for a city, rounded down to the nearest ten and only from 200 searches upwards: this total contains no text entered, no neighbourhood and no individual search.

## 2.3 Data others give us

- A professional may record your details when you are their client, tenant, guarantor or service provider, or invite you to join their space.
- An anonymous visitor contacting an advertiser gives us their name, email, phone and message; we then also record their IP address and browser to prevent abuse.
- If you have published a property listing on another site, a social network or a messaging group, we may collect its public content — text, price, location, photos, displayed name and phone number — to offer to publish it on the platform (article 6.3 of the Terms).

## 2.4 Sensitive data

We ask for **no sensitive data** within the meaning of the law (racial or ethnic origin, political opinions, religious or philosophical beliefs, trade-union membership, health, sex life, genetic data, offences and convictions). Please do not share any in messages, listings or documents.

# 3. Why we process it, and on what basis

- **Creating and managing your account, authenticating you, securing access** — performance of the contract (terms of use).
- **Publishing listings; enabling search, contacts, visits, bookings and messaging** — performance of the contract.
- **Offering an advertiser to publish on the platform a listing they have published elsewhere**, and keeping evidence of their agreement. ⚠ Basis: our legitimate interest in developing the platform’s offer for the collection and the first contact; your consent for the publication and the creation of the account.
- **Providing management tools to professionals** — performance of the contract with the professional.
- **Processing payments, collecting on behalf of agencies, calculating commission and paying out** — performance of the contract and our accounting and tax obligations.
- **Verifying the identity and documents of professionals and owners** — performance of the contract, fraud prevention and anti-money-laundering rules.
- **Sending service notifications** (sign-up confirmation, password reset, visits, bookings, due dates, late payments, search alerts you requested) — performance of the contract.
- **Sending SMS or WhatsApp notifications** — your consent, which you turn on and off in your preferences.
- **Using your precise location** — your consent, given through your browser’s permission.
- **Moderating content, handling reports, preventing fraud and abuse, keeping the activity log, providing support** — the security of the platform and its users, necessary to perform the contract, and our legal obligations.
- **Measuring audience and improving the platform** — our legitimate interest in knowing which public pages are viewed and where their visitors come from, through aggregated statistics that do not identify you and without cookies (§ 2.2).
- **Improving search and the range of properties** (suggesting frequent searches, spotting those that find nothing to guide the search for new listings) — using the anonymous search log described in § 2.2; only the daily fingerprint used to count distinct visitors derives from your IP address, and it is deleted within 48 hours. An artificial intelligence provider helps us with maintaining the alternative spellings recognised by search and steering the collection of new listings, from the aggregated searches without results described in § 2.2.
- **Responding to lawful requests from authorities and defending our rights** — legal obligation.

We send **no marketing** by email, SMS or WhatsApp. Should we ever do so, it would only be with your prior consent, which you could withdraw at any time. We make **no decision with legal effects on you based solely on automated processing**; verification, moderation and suspension decisions are made by a person.

# 4. Who can access your data

## 4.1 Other users

Published listing information is public. Your contact, visit and booking requests, messages and profile are shared with the professional or advertiser concerned and with their agency’s team members within their access rights. Published reviews are public, together with your first name, the initial of your last name and your profile photo. Your full name is shown only to you and to those who reply to or moderate the review: the agency, professional or advertiser concerned, and our team.

## 4.2 The ${EDITEUR.marque} team

Only authorised team members access your data, as far as their tasks require (verification, moderation, support, security). Their accounts are protected by two-factor authentication. Support access to your space is time-limited and logged.

## 4.3 Our service providers

We use providers. They process data on our behalf, on our instructions and under confidentiality obligations, except for what the “Artificial intelligence” item says about the model providers reached through OpenRouter:

- **Hosting and infrastructure**: ${HEBERGEURS.serveurs.nom} (Germany) — application, database and file servers; ${HEBERGEURS.reseau.nom} (United States) — content delivery, attack protection and storage of encrypted backups.
- **Transactional email**: Resend (United States).
- **SMS**: Orange, LAfricaMobile and Mtarget, depending on your number’s operator.
- **WhatsApp**: Meta Platforms (WhatsApp Business), only if you enabled this channel.
- **Payments**: Wave, Orange Money and Lemon Squeezy, depending on the method chosen.
- **Third-party sign-in**: Google, Meta (Facebook) and Apple, only if you choose that sign-in method.
- **Maps**: OpenStreetMap, whose servers receive your IP address when a map is displayed.
- **Approximate location**: ipapi.co, which receives your IP address to infer your city, only after your first gesture on a page that uses it (§ 2.2).
- **Audience measurement**: no provider. Umami runs on our own servers, at ${HEBERGEURS.serveurs.nom}; its statistics are shared with no one.
- **Artificial intelligence**: Anthropic (United States), OpenAI (United States) and OpenRouter (United States) — analysis of the text and images of a listing to extract its characteristics, drafting of messages, checking of a proof of agreement, to suggest an entry, a draft or an assessment that a person reviews. No request that we classify as carrying sensitive data (identity documents, income) is sent to them. However, a name or phone number contained in a listing or a proof of agreement reaches them in clear: we do not mask them for these processing operations. When a member of an agency’s staff opens a conversation they take part in, recent messages are sent to them automatically, without any action on their part, to spot the commitments made and, from 10 unread messages upwards, to summarise them; at their request, the content of the conversation is sent to suggest an answer or a draft. This includes transcribed voice notes and what the staff member can read of the properties, leases or requests the conversation is about; phone numbers, email addresses and links written in these messages or in their question are masked before sending, and no attached image or document is sent. The audio recording of a voice note is sent to them as it is to be transcribed, when a staff member displays it for the first time or asks for a new transcription; the agency’s staff who read the conversation share this transcription. Nothing is sent in the conversation without an action by the staff member; the suggestions are shown to them alone, and the suggestions and transcriptions are deleted after 30 days. The aggregated searches without results described in § 2.2 are also sent to them, without any account or IP address, to maintain the alternative spellings recognised by search and to steer the collection of new listings. We ask OpenAI not to store its responses for later use; its abuse-monitoring logs may contain requests and responses, and are kept for up to 30 days, or longer where the law requires it or where reasonably necessary to protect its services or third parties; an image flagged as child sexual abuse material may be kept for human review. OpenRouter routes each request to a provider of the chosen model: depending on the model, it may be processed by providers in several countries, under their own terms and not on our instructions. We ask OpenRouter to use only providers that declare they do not collect this data. OpenRouter states that it does not store the content of requests, unless an option is enabled on the account or the content is flagged as child sexual abuse material; it keeps metadata for each request (token counts, latency), and its privacy policy provides that it may collect personal data sent to it and keep it for as long as is reasonably necessary. ⚠ Anthropic, OpenAI and OpenRouter do not use the data sent to train their models: to be verified against their current terms. Voyage AI Innovations, Inc. (United States) — computing a numerical representation of the text of a listing collected elsewhere, to point out to a person the listings that may describe the same property. Our filters remove digits from this text and mask the phone numbers they recognise; what the advertiser wrote out in words, such as a name, an email address or a number, may reach it. No text is sent to it before we have refused, on our account, that it be used to train its models; under its terms, this refusal means the text is deleted as soon as it is processed. When we receive an advertiser’s request not to be contacted, we stop any further sending of their text; a sending already under way is not cancelled.

## 4.4 Authorities

We disclose data to judicial, administrative or tax authorities where the law requires it or upon a lawful request.

**We do not sell or rent your personal data.**

# 5. Transfers outside Senegal

Some providers are established or store data outside Senegal, notably in the European Union and the United States. Through OpenRouter, an artificial intelligence request may also be processed in other countries, depending on the model provider: we do not present those countries as ensuring an adequate level of protection. Law No. 2008-12 only allows a transfer to a third country that ensures an adequate level of protection of privacy and freedoms (Art. 49), in the exceptional cases of its Art. 50, or with the authorisation of the CDP in view of sufficient safeguards, including contractual ones (Art. 51), and makes it subject to formalities with the CDP. As of the date of this policy, these formalities have not been completed: their reference will appear in § 1.1 once they have been.

# 6. How long we keep it

- **Account**: while it is active. After a deletion request, a 30-day period allows you to cancel; the account’s and profiles’ identification data are then **erased or anonymised**.
- **Verification documents (KYC)**: for the relationship, then 5 years after it ends (the end of the profile they belong to, or the agency’s deletion for its verification file), unless anti-money-laundering rules require longer.
- **Payments, invoices, payouts and accounting records**: **10 years**, under the OHADA Uniform Act on Accounting and Financial Reporting, detached from your identity as far as the law allows.
- **Leases, bookings and inventories**: for the contractual relationship, then for the applicable limitation period.
- **Contact requests from visitors without an account**: 3 years from the last exchange (the request itself, or its latest reply or handling), then automatically deleted.
- **Messages**: while the conversation remains active for one of its participants, and at the latest until the agency concerned is removed from the platform, unless retention is required.
- **Activity log**: 12 months, except for the two families below.
- **Security and evidence logs** (access to your data, exercise of your rights, account security and deletion, support access, identity verification, roles and memberships within an agency, integrations, exports): 5 years.
- **Logs of payments, invoices, payouts, commissions and subscriptions**: 10 years, like the records they relate to.
- **In-app notifications**: 6 months after they are read.
- **Search log**: 13 months for the daily counters; less than 48 hours for the daily fingerprint used to count distinct visitors.
- **Server access logs**: a few days, by automatic rotation.
- **Audience measurement**: 13 months, then automatic deletion; the fingerprint that recognises a visit changes every day.
- **Data export archive**: 7 days, then automatically deleted.
- **Files exported by an agency’s staff** (lists of clients, leases, payments): 7 days, downloadable again by their author only, then automatically deleted.
- **Unpublished listing drafts**: 90 days without changes.
- **Listings collected elsewhere and never published**: 90 days from collection, and erased as soon as you ask not to be contacted. All that remains is an encrypted fingerprint of your number, used only to never contact you again. The numerical representation of their text is deleted with them.
- **Proof of your agreement to publication**: for as long as the listings concerned are online, then ⚠ 3 years.
- **Failed technical tasks** (an email or notification that could not be sent, for example), with the data they carry: 30 days, then automatically deleted.
- **Backups**: kept for at most 14 days, then overwritten.
- **Consents**: for as long as the consent applies, then 5 years so that it can be evidenced. When you tick a box accepting the terms or this policy, the proof (the document, its version, the date and the IP address) is kept for as long as your account exists, then 5 years after its deletion.

# 7. Security

We apply technical and organisational measures appropriate to the risks: encrypted connections (HTTPS); hashed passwords and encrypted two-factor secrets; two-factor authentication available to all and mandatory for platform administrators; data segregation by agency and access-rights checks on every request; temporary, optionally password-protected document-sharing links; logging of sensitive operations and support access; daily backups stored off the main server. No system is infallible. If a data breach is likely to put your rights at risk, we notify the CDP and, where required, the individuals concerned as soon as possible.

# 8. Cookies and local storage

We use **no advertising cookies or social-network trackers**. Items stored on your device are needed for the site to work or for your convenience:

- **auth_token** — keeps you signed in (7 days);
- **takussan-session** — secures your session (2 hours);
- **active_profile_id** — remembers the profile you act under (30 days);
- **NEXT_LOCALE** — remembers your language (1 year);
- **menu_icones** — remembers, on this device, whether the menu of your space is shown in full or reduced to its icons (1 year);
- **browser local storage** — recently viewed properties, latest property searches (search bar), recently opened pages and records of your space, with their name (command palette), offline favourites and comparison list, last payment method chosen, approximate location (24 hours);
- **takussan.coordonnees** (local storage) — your name and phone number entered in the no-account contact form or in a visit request made while signed out, kept on this device only, to prefill your next request; they are replaced with each request and remain until you clear them;
- **takussan.arrivee** (session storage) — the source of the shared link through which you arrived on the site (its utm_source and utm_medium parameters), sent with a contact or visit request and with a click on WhatsApp or Call; cleared when you close the tab.

Audience measurement (Umami, § 2.2) **adds nothing to this list**: it sets no cookie and writes nothing to your browser’s storage.

You can clear these items at any time in your browser settings; some features, including staying signed in, will then stop working.

# 9. Your rights

Law No. 2008-12 gives you the right to be **informed** (this policy); to **access** your data and obtain a copy; to have it **corrected** and, where it is inaccurate, incomplete, ambiguous, outdated or unlawfully kept, **erased**; to **object**, on legitimate grounds, to its processing, and at no cost and without reason to its use for marketing; and to **withdraw your consent** at any time for processing based on it, without affecting processing already carried out. The right to object can also be exercised by replying “STOP” to the message received.

From your account you can already edit your profile, **download an archive of your data** from the Privacy section (it contains the identity an agency has recorded about you in its client record; the notes, search criteria and other working information the agency adds there are not included, and are provided on request to the agency concerned or to us, § 1.2), manage notification preferences and turn off SMS and WhatsApp, and **delete your account** from the Security section.

For any other request, write to **${EDITEUR.courriels.donnees}**. We may ask you to prove your identity and will reply within **one month**. Exercising your rights is free unless a request is manifestly abusive. If you believe your rights have not been respected, you may complain to the **Personal Data Protection Commission (CDP)** — www.cdp.sn.

# 10. Minors

The platform is for people aged 18 and over. We do not knowingly collect data about minors; if you find that a minor has sent us data, write to us and we will delete it.

# 11. Changes to this policy

We may update this policy, in particular when we add a provider or a feature. Material changes are notified before they take effect. The version date appears at the top of the document.

# 12. Contact us

- Personal data: ${EDITEUR.courriels.donnees}
- Post: ${EDITEUR.denomination}, for the attention of the data protection officer, ${EDITEUR.siege}
`;

/**
 * Wolof : vide À DESSEIN — cf. `terms.ts`. La page affiche le français avec une mention.
 */
export const wo = ``;
