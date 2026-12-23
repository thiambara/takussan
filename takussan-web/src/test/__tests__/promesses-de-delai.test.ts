// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import en from '@/messages/en.json';
import fr from '@/messages/fr.json';
import wo from '@/messages/wo.json';

/**
 * TCK-575 — un délai CHIFFRÉ écrit dans un dictionnaire est une promesse faite à l'utilisateur,
 * et rien ne la relie au code qui la tient ou non.
 *
 * Mesuré le 2026-09-24 : « Le propriétaire ou l'agent vous recontactera sous 48h » (le délai est
 * par agence, 1 à 168 h ou désactivé), « Validation par notre équipe sous 48h » et « Réponse de
 * notre équipe sous 5 jours ouvrés » (aucun SLA côté API), « nous configurons votre espace en
 * moins de 24h » (un simple `mailto:`). Quatre chiffres sans mécanisme, tous passés par
 * `check-i18n` — la clé existait, la garde n'a rien à redire au sens.
 *
 * La règle : toute valeur qui a la FORME d'un délai promis (« sous 48h », « valable 5 minutes »,
 * « within 24h », « ci 48 waxtu »…) doit figurer ci-dessous, avec le mécanisme qui la tient
 * (fichier:ligne). Un chiffre neuf sans mécanisme rougit ici ; la sortie est de le rendre vrai
 * (un mécanisme) ou neutre (sans chiffre), pas de l'ajouter au registre sans preuve.
 *
 * ⚠ La forme est une liste fermée de tournures : elle attrape les promesses écrites comme les
 * quatre relevées, pas une paraphrase inédite (« répond en général le jour même »). Élargie le
 * 2026-09-24 au français « en », « dans un délai de », « après », « au bout de » et à l'anglais
 * « after » : la vérification adverse en faisait passer quatre, toutes courantes.
 *
 * ⚠ Le nombre UN écrit comme un article (« a day », « une heure ») n'est reconnu que derrière une
 * amorce FORTE (« sous », « within », « in under », « délai », « temps de réponse »…) : derrière
 * « en », « in » ou « for », il ferait de « en un mois de janvier » une promesse. Contrepartie
 * assumée : « Réponse en une heure » passe (« en 1 heure » rougit). Les nombres en lettres au-delà
 * de 72 et les nombres wolof en lettres passent aussi — écrit dans TCK-575.
 */
const REGISTRE: Readonly<Record<string, string>> = {
  // TCK-3025 — pas une promesse : les seuils de Google que la console applique à chaque 75ᵉ centile (bon, à améliorer,
  // mauvais) ; « 2,5 s », « 200 ms », « 0,10 » sont tenus par la constante qui note les lignes.
  'superAdmin.webVitals.explication':
    'takussan-api/app/Models/WebVitalSample.php:38 — THRESHOLDS (LCP 2500, INP 200, CLS 0.1), appliqués par la console',
  // TCK-3025 — la conservation des mesures : la purge quotidienne `web-vitals:prune` (04:35, Dakar).
  'superAdmin.webVitals.vide_description':
    'takussan-api/app/Console/Commands/PruneWebVitalSamples.php:20 — config(\'web-vitals.retention_days\', 90)',
  // TCK-2968 — « Rappelez-le-moi · Dans 1 heure » : l'instant envoyé (`PUT …/snooze`, `until`) est maintenant
  // + 1 h, et l'API ramène le fil à cette heure (`snoozed_until`, `FileDuFil`, TCK-2967).
  'messaging.boite.rappel.choix.uneHeure':
    'takussan-web/src/components/messages/boite/pilotage.ts:83 — `maintenant + HEURE_MS` (:67), envoyé en `until`',
  // TCK-2668 — la validité du lien d'invitation d'équipe (`agents/invite` → AgentInvitationService.php:121
  // → InvitationService::send) et celle du lien qu'une relance renvoie (InvitationService::resend).
  'admin.team.equipe.invitations.formulaire.validite':
    'takussan-api/app/Services/Invitation/InvitationService.php:139 — DEFAULT_TTL_DAYS = 7, posé à :247 (send)',
  'crm.customerDetail.inviteAccount.relancee': 'idem — InvitationService.php:139, reposé à :571 (resend)',
  // TCK-2938 (trouvé rouge, posé par TCK-2928) — le message WhatsApp « Par WhatsApp » / « Repartager » de
  // l'équipe porte le lien d'une invitation envoyée ou relancée : même validité.
  'admin.team.equipe.invitations.messageWhatsApp': 'idem — InvitationService.php:139, posé à :247 (send) et :571 (resend)',
  // TCK-2611 — l'écran « Cette invitation a expiré » de /invitations/accept : toute invitation tient son
  // `expires_at` de send (:247) ou de resend (:571), aucun autre écrivain.
  'invitationAccept.ferme.expiree.texte': 'idem — InvitationService.php:139, posé à :247 (send) et :571 (resend)',
  'invitationAccept.ferme.expiree.texteSans': 'idem — InvitationService.php:139',
  // TCK-2941 — le même écran, avec le prénom de l'invitant (`EcranFerme.tsx`) : même promesse, même
  // mécanisme — `DEFAULT_TTL_DAYS` (InvitationService.php:140), posé par send (:259), renewShareLink
  // (:343) et resend (:650).
  'invitationAccept.ferme.expiree.texteInvitant': 'idem — InvitationService.php:140, posé à :259 (send), :343 (renewShareLink) et :650 (resend)',
  'invitationAccept.ferme.expiree.texteInvitantSans': 'idem — InvitationService.php:140',
  // TCK-2606 — « Lien envoyé » de l'oubli (remplace `auth.forgotPassword.sentBody`).
  'auth.oubli.envoye.sousTitre': "takussan-api/config/auth.php:99 — `passwords.users.expire` = 60 (minutes)",
  'account.deletion.dialog.codeSentHint':
    'takussan-api/app/Services/Account/DeletionStepUpService.php:38 — CODE_TTL_SECONDS = 300, usage unique',
  // TCK-596 §4B (ADR-0042 §2) — le code de signature d'un bail.
  'lease.signature.codeSentSms':
    'takussan-api/app/Services/Lease/LeaseSignatureOtpService.php:24 — CODE_TTL_SECONDS = 600, usage unique',
  'lease.signature.codeSentMail': 'idem — LeaseSignatureOtpService.php:24',
  // TCK-2635 — l'aide de la rangée « Supprimer le compte » du sommaire : le délai de grâce, annulable en
  // se reconnectant (AccountDeletionService::cancel).
  'profile.sommaire.aides.suppression':
    'takussan-api/app/Services/Account/AccountDeletionService.php:81 — graceDays() = config auth.account_deletion.grace_days, 30 par défaut',
  // Ces cinq textes promettaient « jusqu'à 60 secondes pour arriver » : un délai de LIVRAISON du
  // SMS, que rien ne tient (le transport est un journal en dev, un fournisseur tiers en prod). Le
  // 60 était le délai avant renvoi, une autre chose. Ils annoncent désormais ce que le serveur
  // applique : la durée de validité du code.
  'owners.onboarding.steps.phone.sent.body':
    'takussan-api/app/Services/Auth/PhoneVerificationService.php:22 — CODE_TTL_SECONDS = 300, posé à :49',
  'agents.onboarding.steps.phone.sent.body': 'idem — PhoneVerificationService.php:22',
  'serviceProviders.onboarding.steps.phone.sent.body': 'idem — PhoneVerificationService.php:22',
  'onboarding.host.steps.identity.otp.sentBody': 'idem — PhoneVerificationService.php:22',
  'profile.contact.otpSent': 'idem — PhoneVerificationService.php:22',
  // TCK-589, TCK-2604 — le code de connexion par téléphone (« Valable 5 minutes » de l'écran du code,
  // qui remplace `auth.phoneLogin.codeSentTo`) : même service, sujet « numéro » (`sendCodeTo`).
  'auth.porte.code.valable':
    'takussan-api/app/Services/Auth/PhoneVerificationService.php:39 — CODE_TTL_SECONDS = 300, via PhoneLoginService.php:85 (sendCodeTo)',
  // TCK-2510 — le code du tunnel de réservation : le même point d'entrée que la connexion par
  // téléphone (`demanderCodeTelephone` → `POST /api/auth/phone/request-code` →
  // `PhoneLoginService::requestCode` → `sendCodeTo('login', …)`), donc le même TTL.
  'bookings.tunnel.identity.codeSentTo':
    'takussan-api/app/Services/Auth/PhoneVerificationService.php:39 — CODE_TTL_SECONDS = 300, via PhoneLoginService.php:85 (sendCodeTo)',
  // TCK-589 (p3-1) — le code de preuve envoyé à l'ANCIEN numéro avant de le remplacer :
  // `PhoneChangeGuard::sendCode` → `sendCodeTo('phone-change', …)` → `issue()`, même TTL, consommé
  // par `PhoneChangeGuard::authorize`.
  'profile.contact.changeProofCodeSent':
    'takussan-api/app/Services/Auth/PhoneVerificationService.php:34 — CODE_TTL_SECONDS = 300, posé à :207 via PhoneChangeGuard::sendCode',
  // TCK-2644 — la règle de la file « À traiter » de la liste des baux, et l'onglet « En attente du
  // locataire » (qui remplace `agency.tenantOnboardingPending` et `dashboard.onboardingPending`).
  'lease.liste.regle':
    'takussan-api/app/Services/Lease/LeaseAttention.php:62 — SIGNATURE_AFTER_DAYS = 3, :64 ENDING_WITHIN_MONTHS = 4 ; takussan-api/app/Models/TenantOnboardingChecklist.php:58 — PENDING_AFTER_DAYS = 7 (scopePending)',
  'lease.liste.vide.en_attenteTexte':
    'takussan-api/app/Models/TenantOnboardingChecklist.php:58 — PENDING_AFTER_DAYS = 7, appliqué par scopePending (filter[onboarding_pending]=1)',
  // TCK-2584 (ADR-0103 § 7) — un seuil mesuré, pas une promesse : la boîte « Demandes » compte les
  // demandes à traiter créées avant l'instant moins 24 h (`filter[created_at_max]`), la borne que
  // l'API applique aussi à `open_over_24h_count` de `response-stats`.
  'contactLeads.inbox.lateCount':
    'takussan-web/src/lib/demandes/boite.ts:8 — DELAI_DE_RETARD_MS = 24 h, borne de `borneDuRetard` (:47) ; API : ContactLeadResponseStatsService.php:98, `open_over_24h_count`',
  // TCK-592 — la clôture contradictoire : `completed_at <= subDays(7)` (:38), passe quotidienne à
  // 04:00 (routes/console.php:79, sans `--days`) — close au premier passage après le septième jour.
  'maintenance.intervention.resolution.body':
    'takussan-api/app/Console/Commands/AutoCloseMaintenanceRequests.php:21 — `--days=7` par défaut',
  // TCK-602 (ADR-0051, décision 4) — la rétention par canal : 90 jours pour les paiements, 30 pour
  // la messagerie. La purge d'IntegrationService (subDays(30) pour tous) a disparu avec ce ticket.
  'superAdmin.integrations.webhooks.retention':
    'takussan-api/config/webhooks.php:12-14 — `retention_days` payment 90, sms et whatsapp 30, appliqués par PruneWebhookLogs.php:32 (`webhooks:prune`, routes/console.php:154, chaque jour)',
  // TCK-3039 — le seuil d'alerte des tâches en échec : 20 échecs sur la dernière heure.
  'superAdmin.alerts.phrases.ops_failed_jobs_spike':
    'takussan-api/app/Console/Commands/EvaluateOperationalAlerts.php:28 — FAILED_JOBS_SPIKE_THRESHOLD = 20, fenêtre `subHour()` (:34)',
  // TCK-3083 — le jeton « Essai qui finit sous 7 j » : la fenêtre de l'attention de la liste.
  'superAdmin.pages.agencies.jetons.trialEnding':
    'takussan-api/app/Services/Agency/AgencyAttention.php:20 — TRIAL_ENDING_DAYS = 7, appliqué par AgencyModerationController::essaiQuiFinit (:265)',
  'superAdmin.pages.agencies.vide.titreTrialEnding':
    'takussan-api/app/Services/Agency/AgencyAttention.php:20 — TRIAL_ENDING_DAYS = 7',
  // TCK-3072 — Santé : le compte des tâches en échec est celui de la fenêtre de 24 h de la sonde des files.
  'superAdmin.sante.etat.aRegarder.echecs.etat':
    'takussan-api/app/Services/Admin/HealthcheckService.php:445 — `failed_24h` compte `failed_jobs` où `failed_at >= now()->subDay()`',
  'superAdmin.sante.etat.files.echecs24h':
    'takussan-api/app/Services/Admin/HealthcheckService.php:445 — `failed_24h` compte `failed_jobs` où `failed_at >= now()->subDay()`',
  'superAdmin.sante.etat.verdict.aucuneTache':
    'takussan-api/app/Services/Admin/HealthcheckService.php:445 — `failed_24h` compte `failed_jobs` où `failed_at >= now()->subDay()`',
  'superAdmin.sante.etat.verdict.tachesEnEchec':
    'takussan-api/app/Services/Admin/HealthcheckService.php:445 — `failed_24h` compte `failed_jobs` où `failed_at >= now()->subDay()`',
  // TCK-3085 — la file KYC : des mesures (attente, échéance) et la fenêtre « Expirent sous 30 j ».
  'superAdmin.pages.kyc.attendDepuisHeures':
    'takussan-web/src/components/admin/super/kyc-queue.tsx:91 — `attente()` mesure `waiting_since` (une durée écoulée, pas une promesse)',
  'superAdmin.pages.kyc.expireDans':
    'takussan-web/src/components/admin/super/kyc-queue.tsx:100 — `joursAvant()` mesure `expires_at` (une durée restante, pas une promesse)',
  'superAdmin.pages.kyc.pieceExpireLe':
    'takussan-web/src/components/admin/super/kyc-queue.tsx:100 — `joursAvant()` mesure `expires_at`',
  'superAdmin.pages.kyc.expirentLien':
    'takussan-api/app/Services/Kyc/AgencyKycState.php:26 — EXPIRING_DAYS = 30 ; front : lib/queries/file-kyc.ts:19 JOURS_D_ECHEANCE, `filter[expiring_within]`',
  'superAdmin.pages.kyc.onglets.expirent':
    'takussan-api/app/Services/Kyc/AgencyKycState.php:26 — EXPIRING_DAYS = 30',
  'superAdmin.pages.kyc.rappelTropTot':
    'takussan-api/app/Services/Kyc/KycExpiryService.php:80 — MANUAL_REMINDER_COOLDOWN_HOURS = 24, refus `kyc.remind_too_soon` (:103)',
  // TCK-3086 — la relance d'une demande de passage, au plus une par 24 h.
  'superAdmin.pages.upgradeRequests.erreurs.remindTooSoon':
    'takussan-api/app/Http/Controllers/Api/Admin/AgencyUpgradeRequestController.php:278 — `subHours(24)`, refus `agency_upgrade.remind_too_soon`',
  // TCK-3042 — `superAdmin.payments.list.empty_description` retiré : la fenêtre des paiements s'écrit `{jours}`,
  // le nombre vient de l'URL (`filter[days]`), plus du dictionnaire.
  // TCK-2504 — la quittance d'une échéance réglée, lue par le lien porteur : `effectiveExpiry`
  // ramène l'échéance du lien à `paid_at` + `receipt_days`. ⚠ C'est un PLAFOND : si le lien
  // d'origine expire avant (`ttl_days_after_due` = 60 après l'échéance), il tombe plus tôt.
  'lienPublic.paiement.quittanceDelai':
    'takussan-api/config/payments.php:31 — `pay_link.receipt_days` = 30, appliqué par LeasePaymentLinkService::effectiveExpiry (:136)',
  // TCK-3087 — « Consulter en tant que … », sur la fiche : la session dure 15 minutes, sans prolongation.
  'superAdmin.personnes.consulter.effet':
    'takussan-api/app/Models/ImpersonationSession.php — TTL_MINUTES = 15, non prolongeable (ADR-0055, TCK-600)',
  // TCK-3087 — le jeton « Verrouillés » : le verrou de connexion court LOCK_MINUTES, puis se lève seul.
  'superAdmin.personnes.liste.compte.verrouillees':
    'takussan-api/app/Services/Auth/LoginLock.php:38 — LOCK_MINUTES = 15, appliqué par LoginLock::lockedUntil',
  // TCK-3088 — « Inviter un opérateur » : le lien de cooptation vaut 7 jours, à l'envoi comme à la relance.
  'superAdmin.operateurs.invitation.texte':
    'takussan-api/app/Services/Invitation/InvitationService.php:140 — DEFAULT_TTL_DAYS = 7, posé par send() (:259) et resend() (:650), que SuperAdminCooptationService appelle',
  'privacy.dataExports.throttled':
    'takussan-api/app/Http/Controllers/Api/Me/DataExportController.php:32 — une demande par subDay() ; la date affichée est `available_at` rendu par l\'API',
  // TCK-3061 — la phrase de la file « Accord reçu » : le lien de réclamation sert `link_ttl_days` jours depuis son émission.
  'superAdmin.pages.radar.advertisers.notes.consented':
    'takussan-api/config/radar.php:145 — claim.link_ttl_days = 30, appliqué par ClaimLinks::expiresAt (l\'échéance rendue à la console, `consent.claim_expires_at`)',
  // TCK-3052 — l'avertissement de la file : un compte, pas une promesse ; le seuil est celui de l'API (`meta.overdue`).
  'superAdmin.moderation.retard':
    'takussan-api/app/Services/Admin/UnifiedModerationService.php:40 — OVERDUE_DAYS = 7, appliqué par dossierMeta (`overdue`)',
  // TCK-599 — l'alerte sans compte : le lien de confirmation vaut 48 h (refusé au-delà par
  // `confirmByToken`, la demande effacée par la purge horaire), le code WhatsApp 5 minutes.
  'search.publicAlert.sentEmailBody':
    'takussan-api/config/search_alerts.php:20 — confirmation_ttl_hours = 48, appliqué par PublicSearchAlertController::confirmByToken et search-alerts:purge-unconfirmed',
  'search.publicAlert.codeBody':
    'takussan-api/app/Services/Auth/PhoneVerificationService.php:34 — CODE_TTL_SECONDS = 300, via sendCodeTo(\'search_alert:…\')',
  // TCK-2387 — les captures d'une fiche Radar : `RadarListingResource` les rend par
  // `PrivateMediaAccess::signedUrl()` sans échéance, donc signées pour la durée par défaut. Les
  // 5 minutes de `PRESIGNED_TTL_MINUTES` sont celles de l'URL de stockage, réémise à chaque appel.
  'superAdmin.pages.radar.listing.source.capturesExpire':
    'takussan-api/app/Services/Media/PrivateMediaAccess.php:45 — SIGNED_ROUTE_TTL_MINUTES = 30, appliqué par RadarListingResource.php:90',
  // Libellés de PÉRIODE (« ci 12 weer » = « sur 12 mois ») : la tournure wolof ressemble à un délai.
  'dashboard.tenant.upcoming30d': 'période affichée, pas une promesse',
  'dashboard.agent.chartTitle': 'période affichée, pas une promesse',
  'dashboard.owner.chartTitle': 'période affichée, pas une promesse',
  'superAdmin.metrics.gmvHint': 'période affichée (« sur 30 jours »), pas une promesse',
  // TCK-595 — les tranches de la balance âgée : une ANCIENNETÉ de retard mesurée (« 61 à 90 jours »,
  // « Plus de 90 jours »), bornes de `AgingBalanceService::BUCKETS`, pas un délai promis.
  'admin.finances.aging.buckets.1_30': 'tranche d\'ancienneté affichée, pas une promesse',
  'admin.finances.aging.buckets.31_60': 'tranche d\'ancienneté affichée, pas une promesse',
  'admin.finances.aging.buckets.61_90': 'tranche d\'ancienneté affichée, pas une promesse',
  'admin.finances.aging.buckets.90_plus': 'tranche d\'ancienneté affichée, pas une promesse',
  // TCK-2624 — « Impayés » de l'accueil de l'admin : la même tranche d'ancienneté (« {n} de moins de 30 jours »),
  // bornes de `AgingBalanceService::BUCKETS`, lues sur `finance/aging` (`buckets`). Une ANCIENNETÉ de retard, pas un délai promis.
  'accueil.admin.impayes.tranches.1_30': 'tranche d\'ancienneté affichée, pas une promesse',
  // TCK-2659 — la tuile « Impayés en cours » d'« Argent » : « # de plus de 30 jours » compte la tranche
  // `over_30` que l'API mesure (`by_age.over_30.count`). Une ANCIENNETÉ de retard, pas un délai promis.
  'admin.finances.argent.tuiles.bauxEtAnciens':
    'takussan-api/app/Services/Reporting/FinanceSummaryService.php:44-48 — AGE_BUCKETS, over_30 = [31, null] (plus de 30 jours de retard)',
  // TCK-2638 — la tuile « Vacants » du mode Gestion : « # depuis plus de 60 j » compte les biens que
  // l'API mesure vacants depuis au moins 60 jours (`vacant_over_60_days`). Une DURÉE de vacance, pas un
  // délai promis.
  'propertyDashboard.gestion.tuiles.vacantsLongs':
    'takussan-api/app/Http/Controllers/Api/PropertyPortfolioController.php:38 — LONG_VACANCY_DAYS = 60, compté à :59 (vacantForAtLeast)',
  // TCK-2660 — les pastilles des impayés : « Plus de 30 j » et « Moins de 8 j » filtrent l'historique par
  // ANCIENNETÉ de retard (`filter[days_late_min|max]`, mesurée par l'API). Une tranche affichée, pas un délai promis.
  'admin.finances.impayes.tranches.plus30':
    'takussan-web/src/components/admin/finances/impayes/tranches.ts:21 — plus30 = days_late_min 31 (plus de 30 jours de retard)',
  'admin.finances.impayes.tranches.moins8':
    'takussan-web/src/components/admin/finances/impayes/tranches.ts:23 — moins8 = days_late 1 à 7 (moins de 8 jours de retard)',
  // TCK-2664 — « À pousser » : les biens SANS CONTACT depuis 30 jours que l'API choisit (TCK-2663). Une
  // fenêtre de mesure, pas un délai promis.
  'credits.pousser.titreCompte':
    'takussan-api/app/Services/Credits/BoostSuggestions.php:19 — QUIET_DAYS = 30, appliqué à :45 (sans demande de contact depuis)',
  'credits.pousser.compte':
    'takussan-api/app/Services/Credits/BoostSuggestions.php:19 — QUIET_DAYS = 30, appliqué à :45 (sans demande de contact depuis)',
  'credits.pousser.vide':
    'takussan-api/app/Services/Credits/BoostSuggestions.php:19 — QUIET_DAYS = 30, appliqué à :45 (sans demande de contact depuis)',
  'credits.flux.ordre':
    'takussan-api/app/Services/Credits/BoostSuggestions.php:19 — QUIET_DAYS = 30, appliqué à :45 (sans demande de contact depuis)',
  'credits.flux.aucuneSuggestion':
    'takussan-api/app/Services/Credits/BoostSuggestions.php:19 — QUIET_DAYS = 30, appliqué à :45 (sans demande de contact depuis)',
  // TCK-2600 (ADR-0093 § 5) — le brouillon de `/publish` sans compte, purgé après 30 jours sans geste :
  // le constat d'une purge FAITE (relue à l'ouverture), pas une promesse.
  'publishRedirect.sansCompte.brouillon.purge':
    'takussan-web/src/lib/publication/brouillon-local.ts:65 — DUREE_DE_GARDE_MS = 30 jours, appliqué par ouvrirBrouillonLocal().ouvrir() (:269)',  // TCK-2812 (ADR-0099, amendement du 2026-11-14) — l'archive préparée d'un dossier du coffre, et son lien
  // signé, durent 24 h : `expires_at` est posé à la construction, le lien signé expire au même instant, et la
  // purge horaire efface l'archive et son fichier ensuite.
  'documents.coffre.archive.preparee.prete':
    'takussan-api/app/Models/DocumentVaultArchive.php:49 — DUREE_EN_HEURES = 24, posé à BatirLArchiveDuCoffreJob.php:127 (expires_at, borne du lien signé), purgé par PurgerLesArchivesDuCoffre.php:25',
  'notifications.codes.document.archive_ready.body':
    'idem — DocumentVaultArchive.php:49, posé à BatirLArchiveDuCoffreJob.php:127',
  // TCK-2916 — l'archive préparée des quittances du locataire : le même modèle, la même durée.
  'payments.locataire.historique.archive.notes.prete': 'idem — DocumentVaultArchive.php:49',
  // TCK-3152 — les deux mêmes phrases, datées de la demande : la durée et son mécanisme ne changent pas.
  'documents.coffre.archive.preparee.preteLe':
    'idem — DocumentVaultArchive.php:49, posé à BatirLArchiveDuCoffreJob.php:127',
  'payments.locataire.historique.archive.notes.preteLe':
    'idem — DocumentVaultArchive.php:49, posé à BatirLArchiveDuCoffreJob.php:127',
  // TCK-3219 — la transcription d'une note vocale, vidée à 30 jours par la purge quotidienne (04:25, Dakar) ; la ligne
  // vidée rend l'état `effacee` (`TranscriptionsDuFil`), et la note elle-même n'est pas touchée.
  'messaging.copilote.transcription.effaceeTexte':
    'takussan-api/app/Console/Commands/MessagingPurgeCopilotProposals.php:25 — subDays(retentionEnJours()), config/ai.php:169 `copilote.retention_en_jours` = 30, planifiée à routes/console.php:275',
  // TCK-2872 — une pièce du dossier ne se redemande pas avant 24 h.
  'bookings.fiche.dossier.erreurs.throttled':
    'takussan-api/app/Services/Booking/BookingDossierService.php:45 — REQUEST_COOLDOWN_HOURS = 24, appliqué à :174',
};

/**
 * Le chiffre que le mécanisme tient, pour les entrées qui en dérivent d'une constante : un texte
 * qui dérive vers un autre chiffre — ou qui prête au mécanisme une promesse qu'il ne tient pas —
 * rougit ici, dans les trois langues. Les périodes affichées (« sur 12 mois ») n'y sont pas.
 *
 * Une LISTE quand le texte promet plusieurs délais (TCK-602 : « 90 jours pour les paiements, 30
 * jours pour la messagerie ») : le texte doit porter exactement ces chiffres, dans cet ordre.
 */
const CHIFFRE_TENU: Readonly<Record<string, number | readonly number[]>> = {
  'auth.oubli.envoye.sousTitre': 60,
  'superAdmin.webVitals.vide_description': 90,
  'publishRedirect.sansCompte.brouillon.purge': 30,
  'account.deletion.dialog.codeSentHint': 5,
  'profile.sommaire.aides.suppression': 30,
  'owners.onboarding.steps.phone.sent.body': 5,
  'agents.onboarding.steps.phone.sent.body': 5,
  'serviceProviders.onboarding.steps.phone.sent.body': 5,
  'onboarding.host.steps.identity.otp.sentBody': 5,
  'profile.contact.otpSent': 5,
  'profile.contact.changeProofCodeSent': 5,
  'lease.liste.regle': [3, 4, 7],
  'lease.liste.vide.en_attenteTexte': 7,
  'maintenance.intervention.resolution.body': 7,
  'superAdmin.integrations.webhooks.retention': [90, 30],
  'superAdmin.personnes.consulter.effet': 15, // TCK-3087
  'superAdmin.operateurs.invitation.texte': 7, // TCK-3088
  'superAdmin.personnes.liste.compte.verrouillees': 15, // TCK-3087
  'bookings.tunnel.identity.codeSentTo': 5,
  'auth.porte.code.valable': 5,
  'lienPublic.paiement.quittanceDelai': 30,
  'privacy.dataExports.throttled': 24,
  'superAdmin.moderation.retard': 7, // TCK-3052
  'superAdmin.pages.radar.advertisers.notes.consented': 30, // TCK-3061
  'search.publicAlert.sentEmailBody': 48,
  'search.publicAlert.codeBody': 5,
  'superAdmin.pages.radar.listing.source.capturesExpire': 30,
  'admin.finances.argent.tuiles.bauxEtAnciens': 30,
  'propertyDashboard.gestion.tuiles.vacantsLongs': 60,
  'admin.finances.impayes.tranches.plus30': 30,
  'admin.finances.impayes.tranches.moins8': 8,
  'documents.coffre.archive.preparee.prete': 24,
  'notifications.codes.document.archive_ready.body': 24,
  'payments.locataire.historique.archive.notes.prete': 24,
  'documents.coffre.archive.preparee.preteLe': 24, // TCK-3152
  'payments.locataire.historique.archive.notes.preteLe': 24, // TCK-3152
  'bookings.fiche.dossier.erreurs.throttled': 24,
  'messaging.copilote.transcription.effaceeTexte': 30, // TCK-3219
};

/**
 * Les nombres de 1 à 72 écrits en lettres, en français et en anglais (reprise du 2026-09-24 :
 * « sous quarante-huit heures » passait). Engendrés, pas recopiés : 72 couvre les « 48 h » et
 * « 72 h » qu'on promet le plus. Les tirets et les espaces sont interchangeables (« vingt et un »,
 * « vingt-et-un », « forty eight »). ⚠ Le wolof n'y est pas : ses nombres composés (« ñeent fukk
 * ak juróom ñett ») n'ont pas de forme figée que la garde puisse énumérer sans la deviner — un
 * délai wolof écrit en lettres passe, et c'est écrit dans TCK-575.
 */
function nombresEnLettres(): string[] {
  const frUnites = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
  const frDizaines: Record<number, string> = { 2: 'vingt', 3: 'trente', 4: 'quarante', 5: 'cinquante', 6: 'soixante' };
  const fr1a99 = (n: number): string => {
    if (n <= 16) return frUnites[n];
    if (n < 20) return `dix-${frUnites[n - 10]}`;
    if (n >= 60) return n === 60 ? 'soixante' : n === 71 ? 'soixante et onze' : `soixante-${fr1a99(n - 60)}`;
    const d = Math.floor(n / 10);
    const u = n % 10;
    return u === 0 ? frDizaines[d] : u === 1 ? `${frDizaines[d]} et un` : `${frDizaines[d]}-${frUnites[u]}`;
  };
  const enUnites = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const enDizaines: Record<number, string> = { 2: 'twenty', 3: 'thirty', 4: 'forty', 5: 'fifty', 6: 'sixty', 7: 'seventy' };
  const en1a99 = (n: number): string =>
    n < 20 ? enUnites[n] : n % 10 === 0 ? enDizaines[n / 10] : `${enDizaines[Math.floor(n / 10)]}-${enUnites[n % 10]}`;

  const formes = new Set<string>();
  // « un » et « one » n'y sont pas : ce sont aussi des articles (« en un mois de… », « for one
  // month ») — ils passent par `ARTICLE`, derrière une amorce forte seulement.
  for (let n = 2; n <= 72; n += 1) {
    formes.add(fr1a99(n));
    formes.add(en1a99(n));
  }
  // Le plus long d'abord : « vingt-quatre » avant « vingt ».
  return [...formes].sort((a, b) => b.length - a.length);
}

const EN_LETTRES = nombresEnLettres()
  .map((mot) => mot.replace(/[\s-]+/g, String.raw`[\s-]+`))
  .join('|');
/** Un nombre, en chiffres ou en lettres, seul ou en fourchette (« 1–2 », « 48-72 », « 1 à 2 »). */
const UN_NOMBRE = String.raw`(?:\d+(?:[.,]\d+)?|\b(?:${EN_LETTRES})\b)`;
/** Une fourchette : « 1–2 », « 48-72 », « 24/48 », « 1 à 2 », « 1 to 2 ». */
const FOURCHETTE = String.raw`(?:\s*(?:[–—/-]|à|a|to|ou|or)\s*${UN_NOMBRE})?`;
const NOMBRE = String.raw`${UN_NOMBRE}${FOURCHETTE}`;
/**
 * « un », « une », « one », « a », « an » : le nombre UN, qui est aussi un article. Il ne compte que
 * derrière une amorce FORTE (`AMORCE_FORTE`) : « within a day », « sous une heure », « in under an
 * hour » sont des promesses ; « for one month », « en un mois de janvier » n'en sont pas
 * (vérification adverse, reprise du 2026-09-24).
 */
const ARTICLE = String.raw`\b(?:une?|one|an?)\b`;

const UNITE = String.raw`(?:h\b|hrs?\b|heures?\b|jours?(?:\s+ouvrés)?|j\b|mins?\b|minutes?|secondes?|secs?\b|s\b|semaines?|mois|hours?|(?:business\s+)?days?|seconds?|weeks?|months?|waxtu|fan|simili|segond\w*|weer|ayubés)`;
/**
 * `délai …` et `response time …` sont des amorces à part entière : « Délai de réponse : 48h »
 * annonce le chiffre par deux-points, sans préposition (reprise du 2026-09-24). Elles admettent
 * jusqu'à 30 caractères sans chiffre ni fin de phrase entre le nom et le nombre.
 */
const AMORCE_NOMMEE = String.raw`(?:délais?\b|temps\s+(?:de\s+|d['’])(?:réponse|traitement|validation|attente|livraison|intervention)\b|(?:response|reply|turnaround|processing|review|delivery)\s+times?\b)[^\d.!?\n]{0,30}?`;
/**
 * Les amorces FORTES : elles ne s'emploient guère que devant une durée promise, et admettent le
 * nombre UN écrit comme un article (`ARTICLE`). Reprise du 2026-09-24 : « Temps de réponse », le
 * jumeau français de « response time », et « in under » passaient.
 */
const AMORCE_FORTE = String.raw`(?:${AMORCE_NOMMEE}|sous|en moins d['’]|en moins de|moins d['’]|moins de|d['’]ici|dans un délai (?:maximum |maximal |max )?d(?:e|['’])|au bout d['’]|au bout de|au plus tard|valable|within|in under|under|in less than|less than|valid for|expires in|diirub|≤)`;
/** Les amorces faibles : « en », « in », « for »… précèdent aussi bien un article qu'une durée. */
const AMORCE = String.raw`(?:${AMORCE_FORTE}|plus de|dans les|dans|après|en|jusqu['’]à|pendant|more than|up to|after|for|in|ci|ba|ëpp|dina jëf|dina dox)`;
/**
 * Une amorce commence un MOT : « in » ne se lit pas dans « Demain 9 h – 11 h » (TCK-2653, un créneau
 * proposé pris pour une promesse), ni dans « Matin 9 h – 12 h ». La frontière est écrite en
 * lettres Unicode (`\p{L}`, drapeau `u`) et non par `\b`, qui ne connaît que l'ASCII : avec `\b`,
 * « é » n'est pas une lettre, et une amorce collée derrière lui passerait pour un début de mot.
 */
const DEBUT_DE_MOT = String.raw`(?<![\p{L}\p{N}])`;
const FORME_DE_DELAI = new RegExp(
  String.raw`(?:${DEBUT_DE_MOT}${AMORCE}\s*(?:(?:dernières?|derniers?|prochaine?s?|last|next)\s+)?\(?\s*${NOMBRE}|${DEBUT_DE_MOT}${AMORCE_FORTE}\s*${ARTICLE}${FOURCHETTE})\s?${UNITE}`,
  'iu',
);

type Dictionnaire = { readonly [cle: string]: string | Dictionnaire };

function aplatir(dico: Dictionnaire, prefixe = ''): [string, string][] {
  return Object.entries(dico).flatMap(([cle, valeur]) => {
    const chemin = prefixe ? `${prefixe}.${cle}` : cle;
    return typeof valeur === 'string' ? [[chemin, valeur] as [string, string]] : aplatir(valeur, chemin);
  });
}

const LANGUES = { fr, en, wo } as unknown as Record<'fr' | 'en' | 'wo', Dictionnaire>;

describe('promesses de délai des dictionnaires (TCK-575)', () => {
  it.each(Object.keys(LANGUES) as ('fr' | 'en' | 'wo')[])(
    '%s : chaque délai chiffré promis est adossé à un mécanisme du registre',
    (langue) => {
      const orphelines = aplatir(LANGUES[langue])
        .filter(([cle, valeur]) => FORME_DE_DELAI.test(valeur) && !(cle in REGISTRE))
        .map(([cle, valeur]) => `${cle} = ${valeur}`);

      expect(orphelines).toEqual([]);
    },
  );

  it.each(Object.keys(LANGUES) as ('fr' | 'en' | 'wo')[])(
    '%s : chaque promesse porte le chiffre que son mécanisme tient',
    (langue) => {
      const valeurs = new Map(aplatir(LANGUES[langue]));
      const ecarts = Object.entries(CHIFFRE_TENU).flatMap(([cle, attendu]) => {
        const chiffres = [...(valeurs.get(cle) ?? '').matchAll(new RegExp(String.raw`(\d+)\s?${UNITE}`, 'gi'))].map((m) =>
          Number(m[1]),
        );
        const tenu =
          typeof attendu === 'number'
            ? chiffres.length > 0 && chiffres.every((n) => n === attendu)
            : chiffres.join(',') === attendu.join(',');
        return tenu ? [] : [`${cle} : ${chiffres.join(',') || 'aucun'} ≠ ${String(attendu)}`];
      });

      expect(ecarts).toEqual([]);
    },
  );

  it('le registre ne garde pas d’entrée morte', () => {
    const cles = new Set(aplatir(LANGUES.fr).map(([cle]) => cle));
    expect(Object.keys(REGISTRE).filter((cle) => !cles.has(cle))).toEqual([]);
  });

  // La garde doit reconnaître les promesses retirées, dans chacune de leurs langues —
  // sinon elle serait verte pour de mauvaises raisons.
  it.each([
    "Le propriétaire ou l'agent vous recontactera sous 48h.",
    'The owner or the agent will get back to you within 48h.',
    'Boroom kër bi walla ajaŋ bi dina la jokkoo ci 48 waxtu.',
    'Validation par notre équipe sous 48h.',
    'Réponse de notre équipe sous 5 jours ouvrés.',
    'Our team replies within 5 business days.',
    'nous configurons votre espace en moins de 24h.',
    'we set up your space within 24h.',
    'danuy défar la espas bi diirub 24h.',
    'Un export a déjà été demandé dans les dernières 24h.',
    "Le code peut mettre jusqu'à 60 secondes pour arriver.",
    'Kod bi mën na jot ba 60 segond.',
    // Seconde vérification adverse (2026-09-24) : quatre tournures françaises courantes passaient
    // — l'amorce connaissait l'anglais « in », pas le français « en », ni « dans un délai de »,
    // ni « après ».
    'Réponse garantie en 24 heures.',
    'Nous répondons dans un délai de 48 heures.',
    'Le lien expire après 7 jours.',
    'Réponse en 48h max.',
    'Nous revenons vers vous au bout de 3 jours.',
    'The link expires after 7 days.',
    // Troisième vérification adverse (reprise du 2026-09-24) : cinq formes passaient — un délai
    // annoncé par deux-points, une fourchette, l'abréviation anglaise « hrs », et un nombre écrit
    // en lettres.
    'Délai de réponse : 48h.',
    'Réponse sous 1–2 jours.',
    'We reply within 48 hrs.',
    'Réponse sous 48 hrs.',
    'Réponse garantie sous quarante-huit heures.',
    // …et leurs voisines, pour que l'extension ne tienne pas à la seule sonde.
    'Response time: 48 hours.',
    'We reply within forty-eight hours.',
    'We reply within forty eight hours.',
    'Réponse sous vingt et un jours.',
    'Réponse sous soixante-douze heures.',
    'Réponse sous 1 à 2 jours.',
    'Réponse sous 48-72h.',
    'Code valable 5 mins.',
    'Nous répondons en deux jours.',
    // Quatrième vérification adverse (reprise du 2026-09-24) : six formes voisines passaient —
    // la fourchette en barre oblique, « Temps de … » (jumeau de « response time »), « in under »,
    // et le nombre UN écrit comme un article derrière une amorce forte.
    'Réponse sous 24/48h.',
    'Temps de réponse : 48h.',
    'Temps de traitement : 72 heures.',
    'We reply in under 24 hours.',
    'We reply within a day.',
    'We reply within an hour.',
    'Réponse sous une heure.',
    'Réponse dans un délai d’une semaine.',
    // TCK-2653 — la frontière de mot ne doit pas coûter l'amorce anglaise « in » elle-même.
    'We reply in 2 days.',
    'Réponse en 2 jours.',
  ])('reconnaît la forme d’une promesse : « %s »', (texte) => {
    expect(FORME_DE_DELAI.test(texte)).toBe(true);
  });

  // L'extension ne doit pas faire de toute phrase chiffrée une promesse.
  it.each([
    'Un délai de réponse peut être configuré par agence.',
    'Ajoutez jusqu’à 10 photos.',
    'Trois chambres, deux salles de bain.',
    'Délai de réponse : non renseigné.',
    'Sous-total : 48 biens.',
    // Le nombre UN est aussi un article : derrière une amorce faible, ce n'est pas un délai.
    'Free for one month.',
    'Offert en un mois de janvier.',
    'Publiez en une heure de travail.',
    // TCK-2653 — une amorce dans un mot n'en est pas une : le « in » de « Demain » (un créneau
    // proposé, pas un délai promis), celui de « Matin ».
    'Demain 9 h – 11 h',
    'Demain 14 h – 16 h',
    'Matin 9 h – 12 h',
  ])('ne prend pas pour une promesse : « %s »', (texte) => {
    expect(FORME_DE_DELAI.test(texte)).toBe(false);
  });
});
