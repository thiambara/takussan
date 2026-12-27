<?php

namespace App\Support\Security;

use App\Http\Controllers\Api\Admin\AdminAgencySpotlightController;
use App\Http\Controllers\Api\Admin\AdminBoostController;
use App\Http\Controllers\Api\Admin\AdminBoostProductController;
use App\Http\Controllers\Api\Admin\AdminCreditWalletController;
use App\Http\Controllers\Api\Admin\AgencySubscriptionController; // TCK-3070
use App\Http\Controllers\Api\Admin\AiEvaluationController;
use App\Http\Controllers\Api\Admin\AiModelController;
use App\Http\Controllers\Api\Admin\AiProviderController;
use App\Http\Controllers\Api\Admin\AiRoleController;
use App\Http\Controllers\Api\Admin\AiUsageController;
use App\Http\Controllers\Api\Admin\FailedJobController; // TCK-3070
use App\Http\Controllers\Api\Admin\FeatureFlagController;
use App\Http\Controllers\Api\Admin\IntegrationController as AdminIntegrationController;
use App\Http\Controllers\Api\Admin\LeaseEndController;
use App\Http\Controllers\Api\Admin\MaintenanceController; // TCK-3070
use App\Http\Controllers\Api\Admin\PlanController;
use App\Http\Controllers\Api\Admin\PlatformDuplicateRefundController;
use App\Http\Controllers\Api\Admin\PlatformPayoutController;
use App\Http\Controllers\Api\Admin\PlatformSettingController;
use App\Http\Controllers\Api\Admin\PropertyModerationController;
use App\Http\Controllers\Api\Admin\SuperAdminInvitationController;
use App\Http\Controllers\Api\Admin\UserImpersonationController;
use App\Http\Controllers\Api\Admin\UserLifecycleController;
use App\Http\Controllers\Api\Admin\UserSupportController;
use App\Http\Controllers\Api\Admin\WebhookLogController;
use App\Http\Controllers\Api\Agency\AgentAbsenceController;
use App\Http\Controllers\Api\Agency\AgentHandoverController;
use App\Http\Controllers\Api\Agency\AgentInvitationController;
use App\Http\Controllers\Api\Agency\OwnerInvitationController;
use App\Http\Controllers\Api\Agency\RoleController;
use App\Http\Controllers\Api\Agency\ServiceProviderInvitationController;
use App\Http\Controllers\Api\Agency\TeamController;
use App\Http\Controllers\Api\Agency\TeamMemberSuspensionController;
use App\Http\Controllers\Api\AgencyController;
use App\Http\Controllers\Api\AgencyMemberRoleController;
use App\Http\Controllers\Api\AgentProfileController;
use App\Http\Controllers\Api\Auth\SuperAdminTwoFactorController;
use App\Http\Controllers\Api\Auth\TwoFactorController;
use App\Http\Controllers\Api\BookingController;
use App\Http\Controllers\Api\BookingPaymentController;
use App\Http\Controllers\Api\BookingPaymentDuplicateRefundController;
use App\Http\Controllers\Api\CommissionEntryController;
use App\Http\Controllers\Api\CustomerController;
use App\Http\Controllers\Api\GuarantorController;
use App\Http\Controllers\Api\IntegrationController;
use App\Http\Controllers\Api\InvitationController;
use App\Http\Controllers\Api\InvoiceDuplicateRefundController;
use App\Http\Controllers\Api\LeaseController;
use App\Http\Controllers\Api\LeaseDepositRefundController;
use App\Http\Controllers\Api\LeaseEarlyTerminationController;
use App\Http\Controllers\Api\LeasePaymentDuplicateRefundController;
use App\Http\Controllers\Api\LeasePaymentWriteOffController;
use App\Http\Controllers\Api\LeaseRentController;
use App\Http\Controllers\Api\LeaseSignatureController;
use App\Http\Controllers\Api\Me\PayoutMethodController as MePayoutMethodController;
use App\Http\Controllers\Api\OwnerDepartureController;
use App\Http\Controllers\Api\OwnerProfileController;
use App\Http\Controllers\Api\PayoutClawbackController;
use App\Http\Controllers\Api\PayoutController;
use App\Http\Controllers\Api\PayoutMethodController;
use App\Http\Controllers\Api\Permissions\RoleDelegationController;
use App\Http\Controllers\Api\Profile\AgencyRoleController;
use App\Http\Controllers\Api\ReviewController;
use App\Http\Controllers\Api\ServiceProviderBillController;
use App\Http\Controllers\Api\SettingController;
use App\Http\Controllers\Api\UserRoleController;
use App\Http\Controllers\Public\InvitationAcceptController;
use App\Http\Controllers\Public\InvitationCodeController;
use App\Http\Controllers\Public\InvitationRenewalRequestController;
use App\Http\Middleware\RequireRecentTwoFactor;
use App\Http\Middleware\RequireTwoFactor;
use App\Models\Lease;
use App\Models\User;
use App\Services\Membership\MembershipCapabilityResolver;

/**
 * TCK-589 — les actions où le second facteur est exigé (ADR-0033, contraintes 7 à 9).
 *
 * Les listes apparient par ACTION DE CONTRÔLEUR (`Classe@méthode`), jamais par nom
 * de route : `PATCH integrations/{id}`, `PATCH agencies/{agency}` et l'alias `PUT`
 * d'`agency-roles.php` n'ont pas de nom, et une liste de noms les aurait laissés
 * passer. `ProtectedActionsCoverageTest` garde les deux sens : une entrée qui ne
 * résout aucune route, et une route mutante d'une famille absente des deux listes,
 * cassent la suite.
 *
 * Lues par {@see RequireTwoFactor} et
 * {@see RequireRecentTwoFactor}.
 */
final class ProtectedActions
{
    /**
     * Familles protégées pour le personnel d'agence : reversements, intégrations,
     * rôles et délégations, équipe et invitations. Fichier de routes ⇒ `null` si
     * tout le fichier en est, sinon les seuls contrôleurs qui en sont.
     *
     * @var array<string, list<class-string>|null>
     */
    public const FAMILIES = [
        'payouts.php' => null,
        // TCK-595 (ADR-0049 §3) — solder ou annuler la commission d'un agent.
        'commissions.php' => null,
        'integrations.php' => null,
        'agency-roles.php' => null,
        'invitations.php' => null,
        'users.php' => null,
        // Suspendre ou retirer un agent de l'équipe (TCK-258).
        'profiles.php' => null,
        // TCK-591 — la passation retire un membre (`remove_after`) et transmet son portefeuille ;
        // l'absence est une délégation qui fait couvrir les tâches de l'absent par un suppléant.
        'agent-handover.php' => null,
        'agency-absences.php' => null,
        'agencies.php' => [
            AgencyController::class,
            AgencyMemberRoleController::class,
            RoleDelegationController::class,
            OwnerInvitationController::class,
            AgentInvitationController::class,
            ServiceProviderInvitationController::class,
            TeamController::class,
            // TCK-587 — la suspension DANS l'agence remplace le blocage du compte.
            TeamMemberSuspensionController::class,
        ],
    ];

    /**
     * Vérification adverse M4 — contrôleurs d'une famille, où que soient leurs routes. La
     * garde apparie par CONTRÔLEUR : toute route enregistrée dont le contrôleur est ici, ou
     * dans un fichier de {@see self::FAMILIES}, figure dans une liste. `profiles.php` portait
     * la gestion d'équipe hors de toute famille, et la garde, qui rejouait les seuls fichiers
     * déclarés, ne pouvait pas le voir.
     *
     * @var list<class-string>
     */
    public const FAMILY_CONTROLLERS = [
        // Décision du porteur : de l'argent qui SORT (remboursement, restitution de caution).
        BookingPaymentController::class,
        LeaseDepositRefundController::class,
        // TCK-608 — « Doublon remboursé » : l'agence constate avoir rendu un encaissement en double.
        LeasePaymentDuplicateRefundController::class,
        // P345.04 (TCK-3989) — abandonner une échéance de loyer : une créance qui s'efface.
        LeasePaymentWriteOffController::class,
        // TCK-3742 — et d'un acompte ou d'une facture.
        BookingPaymentDuplicateRefundController::class,
        InvoiceDuplicateRefundController::class,
        // TCK-591 — gestes d'équipe, rattachés par contrôleur aussi : leurs routes ont
        // chacune leur fichier, et un déplacement ne doit pas les faire sortir de la famille.
        AgentHandoverController::class,
        AgentAbsenceController::class,
        // TCK-2753 (ADR-0108 § 7) — le départ d'un bailleur : `owners.php` n'est pas une famille.
        OwnerDepartureController::class,
        // TCK-609 (ADR-0033 §8, amendement du 2026-11-16) — les gestes du bail qui engagent un loyer
        // ou une indemnité : résilier, forcer un loyer (`AGENCY_TWO_FACTOR_WHEN`).
        LeaseController::class,
        LeaseRentController::class,
        // TCK-3318 (P276.04) — le second chemin de la même résiliation, celui qui calcule l'indemnité.
        LeaseEarlyTerminationController::class,
    ];

    /**
     * Actions mutantes des familles : 2FA exigée d'un admin d'agence, et du
     * personnel quand l'agence a coché `settings.require_team_two_factor`.
     *
     * @var list<string>
     */
    public const AGENCY_TWO_FACTOR = [
        PayoutController::class.'@store',
        // TCK-594 (ADR-0039 §4, §6) — le second geste des quatre yeux, et la vérification d'une
        // destination : qui la vérifie décide où l'argent part.
        PayoutController::class.'@approve',
        PayoutMethodController::class.'@verify',
        PayoutMethodController::class.'@unverify', // TCK-3583
        PayoutController::class.'@markProcessed',
        PayoutController::class.'@markFailed',
        PayoutController::class.'@cancel',
        PayoutClawbackController::class.'@settle', // TCK-4012 (ADR-0039, point 2.9) — sans step-up
        // TCK-595 (ADR-0049 §3) — les deux gestes du grand livre, par qui détient `payouts.approve`.
        CommissionEntryController::class.'@markPaid',
        CommissionEntryController::class.'@cancel',
        CommissionEntryController::class.'@reopen', // TCK-3710
        // TCK-2661 — le solde groupé des lignes d'un agent, même geste que `markPaid`.
        CommissionEntryController::class.'@settle',

        IntegrationController::class.'@store',
        IntegrationController::class.'@update',
        IntegrationController::class.'@test',
        IntegrationController::class.'@destroy',
        // TCK-293 (ADR-0046 §7) — régénérer l'URL de webhook coupe les notifications de paiement.
        IntegrationController::class.'@rotateWebhookEndpoint',

        RoleController::class.'@store',
        RoleController::class.'@update',
        RoleController::class.'@destroy',
        RoleController::class.'@syncCapabilities',
        AgencyRoleController::class.'@update',
        RoleDelegationController::class.'@store',
        RoleDelegationController::class.'@destroy',
        AgencyMemberRoleController::class.'@update',
        UserRoleController::class.'@update',

        // `PATCH agencies/{agency}` (sans nom) porte l'interrupteur
        // `settings.require_team_two_factor` lui-même.
        AgencyController::class.'@update',
        // TCK-594 (VERIF-594 M-2) — le second geste d'un relâchement du seuil des quatre yeux.
        AgencyController::class.'@confirmPayoutThreshold',
        AgencyController::class.'@removeAgent',
        TeamMemberSuspensionController::class.'@suspend',
        TeamMemberSuspensionController::class.'@reactivate',
        // TCK-2753 (ADR-0108 § 7) — le départ d'un bailleur, geste de l'administrateur seul.
        OwnerDepartureController::class.'@destroy',
        AgentProfileController::class.'@suspend',
        AgentProfileController::class.'@destroy',
        // TCK-2364 (P241.02) — le taux de l'agent est sa part de chaque commission qu'il négocie.
        AgentProfileController::class.'@updateCommissionRate',
        // TCK-591 — même retrait que `removeAgent` quand `remove_after` est coché, et la
        // transmission du portefeuille dans tous les cas.
        AgentHandoverController::class.'@store',
        // TCK-591 (ADR-0035) — une délégation : le suppléant couvre les tâches de l'absent.
        AgentAbsenceController::class.'@store',
        AgentAbsenceController::class.'@destroy',
        // TCK-2666 — modifier une absence modifie aussi la délégation liée.
        AgentAbsenceController::class.'@update',

        OwnerInvitationController::class.'@__invoke',
        AgentInvitationController::class.'@__invoke',
        ServiceProviderInvitationController::class.'@__invoke',
        InvitationController::class.'@revoke',
        InvitationController::class.'@resend',
        // TCK-2927 (ADR-0123 § 2) — renouveler le lien partagé d'une invitation, comme la relancer.
        InvitationController::class.'@shareLink',
        // TCK-2665 — supprimer les invitations expirées de l'agence, comme renvoyer et révoquer.
        InvitationController::class.'@purgeExpired',

        // Vérification adverse M4 — de l'argent qui sort.
        BookingPaymentController::class.'@refund',
        // Sauf le bailleur du bail : {@see self::engageCommePartieAuBail()}.
        LeaseDepositRefundController::class.'@store',
        // TCK-608 — constater le remboursement d'un doublon éteint « l'agence vous remboursera ».
        LeasePaymentDuplicateRefundController::class.'@store',
        BookingPaymentDuplicateRefundController::class.'@store',
        InvoiceDuplicateRefundController::class.'@store',
        LeasePaymentWriteOffController::class.'@store', // P345.04

        // TCK-609 (décision du porteur, 2026-11-16) — résilier un bail engage une indemnité. TCK-3318 (P276.04 ;
        // ADR-0033 § 8, amendement du 2026-12-23) — l'engager, qui crée la facture de l'indemnité, puis la confirmer. Le locataire et le bailleur agissent comme partie au bail :
        // {@see self::engageCommePartieAuBail()}.
        LeaseEarlyTerminationController::class.'@store',
        LeaseEarlyTerminationController::class.'@confirm',
        LeaseEarlyTerminationController::class.'@waivePenalty', // P355.02 — une créance qui s'efface, comme un loyer abandonné.
    ];

    /**
     * TCK-609 (ADR-0033 §8, amendement du 2026-11-16) — actions de la famille d'agence gardées
     * SEULEMENT quand le champ nommé est vrai, lu comme le service le lit (booléen :
     * `$request->boolean()`, donc `"1"`, `"on"`, `"true"` comptent). Hors de ce cas, l'action
     * reste ouverte sans 2FA : une révision de loyer ordinaire n'est pas un geste de la famille.
     *
     * @var array<string, string>
     */
    public const AGENCY_TWO_FACTOR_WHEN = [
        // Forcer un loyer au-delà du plafond d'un bail antérieur (`RentReviewService`).
        LeaseRentController::class.'@update' => 'force',
    ];

    /**
     * Routes mutantes d'une famille, délibérément hors de la liste — avec la raison.
     *
     * @var array<string, string>
     */
    public const EXEMPT = [
        // L'invité n'a pas encore de compte : il accepte par le lien reçu.
        InvitationAcceptController::class.'@__invoke' => 'acceptation publique d\'une invitation',
        // TCK-2609 — l'invité au lien expiré, sans compte, demande un nouveau lien : il ne fait que prévenir l'invitant.
        InvitationRenewalRequestController::class.'@__invoke' => 'demande publique d\'un nouveau lien d\'invitation',
        // TCK-2610 — l'invité accepte par un code SMS, comme il se connecterait : le second facteur d'un compte existant est
        // exigé par la vérification elle-même (`requires_2fa`, ADR-0094 § 5).
        InvitationCodeController::class.'@send' => 'envoi public du code d\'acceptation d\'une invitation',
        InvitationCodeController::class.'@verify' => 'acceptation publique d\'une invitation par code SMS',
        // L'argent ENTRE : le client règle sa réservation, il n'est le personnel de personne.
        BookingPaymentController::class.'@store' => 'paiement d\'une réservation par le client',
        // TCK-609 — les autres gestes du bail : la décision du porteur n'a rangé que la résiliation
        // et `rent` (`force`) dans la famille.
        LeaseController::class.'@store' => 'rédiger un bail : rien n\'est engagé avant la signature',
        LeaseController::class.'@update' => 'modifier un brouillon de bail : le loyer passe par `rent`',
        LeaseController::class.'@destroy' => 'abandonner un brouillon jamais envoyé en signature',
        LeaseController::class.'@activate' => 'activer un bail signé sur papier par son bailleur',
        LeaseController::class.'@attachGuarantor' => 'rattacher une caution au bail',
        LeaseController::class.'@detachGuarantor' => 'détacher une caution du bail',
        LeaseController::class.'@generateSchedule' => 'générer les échéances que le bail fixe déjà',
        LeaseController::class.'@issueMissingRents' => 'émettre un loyer que le bail fixe déjà, pour un mois signalé sans loyer',
        LeaseEarlyTerminationController::class.'@destroy' => 'annuler une résiliation anticipée : le bail reprend, l\'indemnité tombe',
    ];

    /**
     * Step-up (contrainte 9) : un TOTP saisi sur CE jeton il y a moins de 10 min.
     *
     * @var list<string>
     */
    public const STEP_UP = [
        PlatformPayoutController::class.'@closePeriod',
        PlatformPayoutController::class.'@approve',
        PlatformPayoutController::class.'@markPaid',
        PlatformPayoutController::class.'@cancel',
        PlatformDuplicateRefundController::class.'@store', // P352.01
        AdminIntegrationController::class.'@update',
        AdminIntegrationController::class.'@test',
        PlatformSettingController::class.'@bulkUpdate',
        FeatureFlagController::class.'@update',
        FeatureFlagController::class.'@override',
        // TCK-2385 (ADR-0076 §2) — changer le modèle d'un rôle ou d'un usage, couper un usage ou
        // en relever le plafond, tester une clé : un jeton volé ne le fait plus sans le TOTP.
        AiRoleController::class.'@update',
        AiRoleController::class.'@destroy',
        AiUsageController::class.'@update',
        AiProviderController::class.'@test',
        AiEvaluationController::class.'@store',
        // TCK-2459 — une évaluation complète appelle de vrais modèles, à la charge du compte.
        AiEvaluationController::class.'@storeSuite',
        // TCK-2448 (ADR-0085 §1) — un tarif décide du budget, et un modèle ajouté reçoit des données.
        AiModelController::class.'@store',
        AiModelController::class.'@update',
        AiModelController::class.'@destroy',
        SuperAdminInvitationController::class.'@store',
        SuperAdminInvitationController::class.'@resend',
        SuperAdminInvitationController::class.'@revoke',
        // TCK-600 (ADR-0047) — retirer un opérateur actif.
        SuperAdminInvitationController::class.'@revokeOperator',
        // TCK-3081 — changer le niveau d'un opérateur : donner ou reprendre les clés de la console.
        SuperAdminInvitationController::class.'@changeLevel',
        UserImpersonationController::class.'@start',
        // TCK-600 — cycle de vie d'un compte depuis la console.
        UserLifecycleController::class.'@block',
        UserLifecycleController::class.'@reactivate',
        UserLifecycleController::class.'@erase',
        // P345.02 — mettre fin au bail d'un hôte bloqué.
        LeaseEndController::class.'@store',
        // Vérification adverse B1 — lever le verrou d'un compte rouvre son accès.
        UserSupportController::class.'@unlock',
        UserSupportController::class.'@reset2fa',
        UserSupportController::class.'@revokeSessions',
        UserSupportController::class.'@destroySession',

        // TCK-594 (ADR-0039 §4, §6, §8) — ce qui décide qu'un argent sort, et vers où : le second
        // geste des quatre yeux, le marquage payé, le paiement d'une facture d'intervention, et les
        // destinations du titulaire. Un jeton volé ne les tient plus sans le TOTP. Les gestes
        // plateforme (`PlatformPayoutController`) sont plus haut.
        PayoutController::class.'@approve',
        PayoutController::class.'@markProcessed',
        // TCK-595 (ADR-0049 §3) — le marquage « versée » d'une commission, pendant de `markProcessed`.
        CommissionEntryController::class.'@markPaid',
        // TCK-3710 (P314.08) — la remettre à payer ouvre un second paiement : la même vérification.
        CommissionEntryController::class.'@reopen',
        // TCK-2661 — et le solde groupé, qui en paie plusieurs d'un coup.
        CommissionEntryController::class.'@settle',
        ServiceProviderBillController::class.'@pay',
        MePayoutMethodController::class.'@store',
        MePayoutMethodController::class.'@update',
        MePayoutMethodController::class.'@destroy',
        // TCK-2863 — envoyer le RIB d'un compte bancaire : une écriture de la destination comme les autres.
        MePayoutMethodController::class.'@bankStatement',
        // VERIF-594 passe 4, P4-6 (décision de session, réversible) — qui vérifie une destination
        // décide où l'argent part ; un membre sans second facteur, agent compris, ne vérifie plus.
        PayoutMethodController::class.'@verify',
        PayoutMethodController::class.'@unverify', // TCK-3583

        // TCK-602 (ADR-0051 §5) — rejouer un webhook peut solder une échéance : un jeton volé ne
        // le tient plus sans le TOTP.
        WebhookLogController::class.'@replay',

        // TCK-633 lot F (ADR-0061) — créer ou débiter des crédits, annuler ou offrir un boost, régler
        // le catalogue : de la valeur qui bouge. Un jeton volé ne les tient plus sans le TOTP.
        AdminCreditWalletController::class.'@adjust',
        AdminBoostController::class.'@cancel',
        AdminBoostController::class.'@offer',
        AdminBoostProductController::class.'@store',
        AdminBoostProductController::class.'@update',
        // TCK-2520 (ADR-0092) — offrir ou retirer la vitrine de l'annuaire d'une ville : de la valeur qui bouge.
        AdminAgencySpotlightController::class.'@store',
        AdminAgencySpotlightController::class.'@destroy',
        // TCK-3045 (audit 10, décision 2a) — le prix et la commission d'un plan : les deux leviers de revenu de la
        // plateforme. Créer, modifier ou retirer un plan ne se fait plus d'un jeton volé sans le TOTP.
        PlanController::class.'@store',
        PlanController::class.'@update',
        PlanController::class.'@destroy',
        // TCK-3070 — le geste qui touche toute la plateforme (audit 13, décision 6a) : la console le récapitule, l'API
        // exige le TOTP récent. Avant, ces routes partaient sur la seule 2FA de session.
        // Fermer ou rouvrir la plateforme à tous.
        MaintenanceController::class.'@store',
        MaintenanceController::class.'@destroy',
        // Rejouer une tâche peut appliquer deux fois un geste d'argent ; tout rejouer, jusqu'à 500 d'un coup.
        FailedJobController::class.'@retry',
        FailedJobController::class.'@retryAll',
        // Effacer la trace d'un échec.
        FailedJobController::class.'@destroy',
        // Relevé de TCK-3045 — changer le plan, la commission ou les quotas d'une agence, ou clore son abonnement.
        AgencySubscriptionController::class.'@store',
        AgencySubscriptionController::class.'@cancel',
        AgencySubscriptionController::class.'@updateOverrides',
        // TCK-3070 — fin.

        // Codes de secours : une session volée ne les lit plus sans le TOTP.
        TwoFactorController::class.'@recoveryCodes',
        TwoFactorController::class.'@regenerateRecoveryCodes',

        // TCK-601 (ADR-0044 §1) — la valeur COMPLÈTE du RIB, du NINEA et de la pièce d'un bailleur :
        // une lecture de secret, comme les codes de secours. Une session volée ne la révèle pas
        // sans le TOTP ; la consultation est en outre journalisée (`PersonalDataAccessLogger`).
        OwnerProfileController::class.'@sensitive',
        // TCK-955 (ADR-0070 § 5) — la pièce du client, et la pièce et le revenu de la caution, en
        // clair : même règle que celle du bailleur.
        CustomerController::class.'@sensitive',
        GuarantorController::class.'@sensitive',
        // TCK-2893 (ADR-0110 § 4) — le revenu déclaré du candidat, en clair : même règle.
        BookingController::class.'@sensitive',
    ];

    /**
     * Step-up exigé seulement quand l'appelant agit depuis la console plateforme :
     * ces actions servent aussi l'admin d'agence sur sa propre équipe (TCK-147).
     *
     * @var list<string>
     */
    public const STEP_UP_FOR_PLATFORM = [
        // Vérification adverse B1 — `PUT users/{u}/role`, qui CRÉE un super-admin quand l'acteur en
        // est un : hors `/api/admin/*`, il échappait aux deux gardes. Un jeton volé sans step-up
        // promouvait le compte de l'attaquant. (Bloquer et débloquer un compte y figuraient aussi :
        // TCK-600 a retiré ces routes au profit de la console.)
        UserRoleController::class.'@update',
    ];

    /**
     * Vérification adverse B1 — les actions dont le contrôleur CONFÈRE un pouvoir plateforme
     * (écrit un `PlatformProfile`, rouvre un compte, coopte un super-admin) sans être dans
     * `STEP_UP` ni `STEP_UP_FOR_PLATFORM`, avec la raison. `ProtectedActionsCoverageTest`
     * repère ces contrôleurs dans le code et casse sur toute action mutante non rangée.
     *
     * @var array<string, string>
     */
    public const PLATFORM_POWER_EXEMPT = [
        // Le coopté enrôle SA 2FA : c'est le second facteur lui-même, il n'en a pas encore.
        SuperAdminTwoFactorController::class.'@enroll' => 'enrôlement de la 2FA du coopté',
        SuperAdminTwoFactorController::class.'@confirm' => 'confirmation de la 2FA du coopté',
    ];

    /**
     * TCK-597 (verif-597 passe 3, M5 ; ADR-0043 §4) — la modération que la PLATEFORME tranche hors
     * de `/api/admin/*` : retirer ou trancher un avis de n'importe quelle agence, approuver un bien
     * (ce qui lève le verrou plateforme) ou le refuser. 2FA exigée des seuls profils plateforme,
     * comme pour la décision symétrique de `/api/admin/moderation` ; jamais de l'admin d'agence,
     * qui garde ses gestes d'agence (avis en attente, bien sans verrou) : d'où une liste à part
     * d'`AGENCY_TWO_FACTOR`. Pas de step-up : la console n'en exige pas non plus.
     *
     * Toute action mutante d'un contrôleur de cette liste y figure, ou dans
     * `PLATFORM_TWO_FACTOR_EXEMPT` avec sa raison (`ProtectedActionsCoverageTest`).
     *
     * @var list<string>
     */
    public const PLATFORM_TWO_FACTOR = [
        PropertyModerationController::class.'@approve',
        PropertyModerationController::class.'@reject',
        ReviewController::class.'@moderate',
        // TCK-2672 — la publication par lot : la même décision, sous la même garde.
        ReviewController::class.'@moderateBatch',
        // TCK-609 (verif-597 passe 4, n5) — `Gate::before` ouvrait au super-admin la réponse d'une
        // agence : la réécrire ou l'effacer exige désormais son second facteur. L'admin d'agence,
        // sujet de l'avis, y répond toujours sans 2FA.
        ReviewController::class.'@reply',
        ReviewController::class.'@deleteReply',
        // TCK-609 (verif-596 passe 4, Q4a) — figer et envoyer en signature le contrat d'un bail de
        // n'importe quelle agence. Hors de la famille d'agence (décision du porteur).
        LeaseSignatureController::class.'@request',
        // TCK-600 (verif-600 R1) — les réglages génériques. TCK-651 (ADR-0065) : la portée `global`
        // n'y est plus écrite (422 `setting.global_not_writable`) — les réglages métier qu'elle
        // portait sont au catalogue, sous la même garde. Reste la portée `agency` écrite par un
        // profil plateforme (n'importe quelle agence) ; celle de l'admin d'agence reste hors de
        // cette liste : elle ne s'applique qu'aux profils plateforme.
        SettingController::class.'@store',
        SettingController::class.'@update',
        SettingController::class.'@destroy',
    ];

    /** @var array<string, string> */
    public const PLATFORM_TWO_FACTOR_EXEMPT = [
        PropertyModerationController::class.'@resubmit' => "le publieur renvoie son bien en file : rien n'est tranché",
        ReviewController::class.'@storeForProperty' => "dépôt d'un avis par son auteur",
        ReviewController::class.'@storeForAgency' => "dépôt d'un avis par son auteur",
        ReviewController::class.'@storeForAgent' => "dépôt d'un avis par son auteur",
        ReviewController::class.'@storeForServiceProvider' => "dépôt d'un avis par son auteur",
        ReviewController::class.'@report' => 'un signalement range, il ne tranche rien (ADR-0043 §6)',
        LeaseSignatureController::class.'@sendCode' => 'le signataire reçoit SON code : rien ne se signe sans lui',
        LeaseSignatureController::class.'@sign' => 'le signataire signe par le code qu\'il a reçu : le geste ne se délègue pas',
    ];

    /**
     * TCK-609 (ADR-0033 §8, amendement du 2026-11-16 ; option (b) du porteur) — le REGISTRE de
     * chaque autre route mutante sous `/api` qu'un profil plateforme atteint, avec son motif.
     * Ne change aucun comportement : c'est la décision écrite route par route, et
     * `ProtectedActionsCoverageTest` rougit sur toute route mutante rangée nulle part.
     *
     * @var array<string, string>
     */
    public const PLATFORM_ANY_ROUTE_EXEMPT = PlatformAnyRouteExempt::ACTIONS;

    /** TCK-609 — l'action est-elle gardée pour cette requête par `AGENCY_TWO_FACTOR_WHEN` ? */
    public static function requiresAgencyTwoFactorWhen(?string $action, callable $flag): bool
    {
        $champ = self::AGENCY_TWO_FACTOR_WHEN[self::normalize($action)] ?? null;

        return $champ !== null && (bool) $flag($champ);
    }

    public static function requiresPlatformTwoFactor(?string $action): bool
    {
        return in_array(self::normalize($action), self::PLATFORM_TWO_FACTOR, true);
    }

    public static function requiresAgencyTwoFactor(?string $action): bool
    {
        return in_array(self::normalize($action), self::AGENCY_TWO_FACTOR, true);
    }

    /**
     * TCK-3318 (P276.04) — ce geste de la famille est-il celui d'une PARTIE au bail, et non du personnel de son
     * agence ? Le locataire qui donne congé ; le bailleur du bail, quand il n'est pas du personnel de l'agence.
     * Le second facteur est celui de l'équipe : être admin d'une AUTRE agence ne change pas ce qu'on fait ici.
     */
    public static function engageCommePartieAuBail(?string $action, User $user, mixed $lease): bool
    {
        $action = self::normalize($action);
        $engager = LeaseEarlyTerminationController::class.'@store';
        // TCK-3731 (P317.02) — la restitution du dépôt, par le bailleur, comme la confirmation.
        $duBailleur = [LeaseEarlyTerminationController::class.'@confirm', LeaseDepositRefundController::class.'@store'];
        if (! in_array($action, [$engager, ...$duBailleur], true)) {
            return false;
        }
        if (! $lease instanceof Lease) {
            return false;
        }
        if ($action === $engager && $lease->tenant !== null && (int) $lease->tenant->user_id === (int) $user->id) {
            return true;
        }

        return (int) $lease->landlord_id === (int) $user->id
            && ($lease->agency_id === null || ! app(MembershipCapabilityResolver::class)->isStaffAt($user, (int) $lease->agency_id));
    }

    public static function requiresStepUp(?string $action): bool
    {
        return in_array(self::normalize($action), self::STEP_UP, true);
    }

    public static function requiresStepUpForPlatform(?string $action): bool
    {
        return in_array(self::normalize($action), self::STEP_UP_FOR_PLATFORM, true);
    }

    /** `Classe` (contrôleur invocable) ⇒ `Classe@__invoke`. */
    public static function normalize(?string $action): string
    {
        $action = ltrim((string) $action, '\\');

        return str_contains($action, '@') ? $action : $action.'@__invoke';
    }
}
