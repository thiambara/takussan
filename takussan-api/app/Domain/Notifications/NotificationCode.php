<?php

namespace App\Domain\Notifications;

use App\Domain\Integrations\Providers\IntegrationProvider;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseType;
use App\Models\Enums\NotificationType;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;

/**
 * TCK-588 (ADR-0032) — le catalogue des notifications que l'API émet par code.
 *
 * Une notification n'est plus une phrase écrite par l'émetteur : c'est un code, des paramètres
 * bruts et une cible. Le texte se rend par surface (`title`, `body`, `mail_subject`,
 * `mail_body`, `sms`) dans la langue du DESTINATAIRE, depuis
 * `lang/{fr,en,wo}/notifications.php` → `codes.<code>.<surface>`
 * ({@see NotificationRenderer}), et la cloche le rend depuis le dictionnaire du front.
 *
 * Chaque cas déclare tout ce qu'un envoi doit savoir, pour qu'aucun appelant n'ait à le
 * redire — et à le redire faux, comme `TYPE_TO_EVENT` qui associait un TYPE à un interrupteur :
 *
 *   · {@see type()}            — le type métier de la ligne `app_notifications` ;
 *   · {@see preferenceEvent()} — l'interrupteur qui commande CE message (null : non désactivable) ;
 *   · {@see params()}          — le nom et la nature de chaque paramètre (formatage au rendu) ;
 *   · {@see mobile()}          — le code peut partir sur WhatsApp ou SMS ;
 *   · {@see reachesContacts()} — le code peut viser un contact sans compte (transactionnel) ;
 *   · {@see templateEvent()}   — l'événement de l'éditeur de gabarits du super-admin, s'il existe.
 *
 * Émission : {@see NotificationService::send()}.
 */
enum NotificationCode: string
{
    // ─── Loyers ─────────────────────────────────────────────────────────────────────────
    case LeasePaymentDueSoon = 'lease_payment.due_soon';
    case LeasePaymentOverdue = 'lease_payment.overdue';
    case LeasePaymentOverdueLandlord = 'lease_payment.overdue_landlord';
    case LeasePaymentOverdueDigest = 'lease_payment.overdue_digest';
    case LeasePaymentRecorded = 'lease_payment.recorded';
    case LeasePaymentReceivedLandlord = 'lease_payment.received_landlord';
    /** P324.07 (TCK-3762) — une caution encaissée : détenue, elle n'est ni un loyer ni à reverser (ADR-0057). */
    case LeaseDepositReceivedLandlord = 'lease_payment.deposit_received_landlord';
    /** P351.04 (ADR-0159, point 6) — à l'agence : le bailleur a noté reçue par lui une somme du bail. */
    case LeasePaymentReceivedByLandlord = 'lease_payment.received_by_landlord';

    /** TCK-4062 (ADR-0174) — l'acompte ou une part du prix d'une vente : rien n'en est « détenu jusqu'à la fin du bail ». */
    case LeaseSalePaymentReceivedLandlord = 'lease_payment.sale_received_landlord';
    // TCK-602 (ADR-0051 §2) — la quittance d'un paiement en ligne, au locataire même sans compte.
    case LeasePaymentSettledOnline = 'lease_payment.settled_online';
    // TCK-2320 (P39.07) — un remboursement du fournisseur sur un loyer encaissé en ligne : le
    // locataire, même sans compte (sa quittance ne couvre plus la somme rendue), et le bailleur.
    case LeasePaymentRefunded = 'lease_payment.refunded';
    case LeasePaymentRefundedLandlord = 'lease_payment.refunded_landlord';
    // TCK-2793 — la pénalité de retard payée SEULE (TCK-2778), remboursée : les textes du loyer
    // disent « loyer ».
    case LeasePaymentLateFeeRefunded = 'lease_payment.late_fee_refunded';
    case LeasePaymentLateFeeRefundedLandlord = 'lease_payment.late_fee_refunded_landlord';
    // TCK-3535 (P297.06) — l'échéancier émis APRÈS l'activation, au locataire qui a un compte.
    case LeasePaymentScheduleIssued = 'lease_payment.schedule_issued';
    // P345.04 (TCK-3989) — l'agence abandonne une échéance de loyer : le locataire, même sans compte, et le bailleur.
    case LeasePaymentWrittenOff = 'lease_payment.written_off';
    case LeasePaymentWrittenOffLandlord = 'lease_payment.written_off_landlord';
    // P349.01 (TCK-4021) — un encaissement saisi par erreur, annulé : l'avis rectificatif au locataire et au bailleur.
    case LeasePaymentAnnulled = 'lease_payment.annulled';
    case LeasePaymentAnnulledLandlord = 'lease_payment.annulled_landlord';
    // P355.07 (TCK-4053) — une ligne ajoutée à la main à l'échéancier : au locataire qui a un compte.
    case LeasePaymentChargesAdded = 'lease_payment.charges_added';
    case LeasePaymentRegularizationAdded = 'lease_payment.regularization_added';
    case LeasePaymentPenaltyAdded = 'lease_payment.penalty_added';
    // P355.08 — la pénalité de retard réglée seule : le locataire, même sans compte, et le bailleur.
    case LeasePaymentLateFeeRecorded = 'lease_payment.late_fee_recorded';
    case LeasePaymentLateFeeReceivedLandlord = 'lease_payment.late_fee_received_landlord';

    // ─── Encaissements en ligne (TCK-593) ───────────────────────────────────────────────
    case PaymentDuplicate = 'payment.duplicate';
    case PaymentDuplicateLateFee = 'payment.duplicate_late_fee';

    /** ADR-0159, point 7 — aux super-admins : un trop-payé encaissé par la plateforme, à rendre par elle. */
    case PaymentDuplicatePlatform = 'payment.duplicate_platform';

    /** Aux admins de l'agence, pour ce même trop-payé : le remboursement passe par Takussan, rien à faire. */
    case PaymentDuplicateViaPlatform = 'payment.duplicate_via_platform';

    /** P352.05 — aux super-admins : un trop-payé encaissé par une agence où plus aucun administrateur n'est joignable. */
    case PaymentDuplicateAgencyUnstaffed = 'payment.duplicate_agency_unstaffed';

    /** P352.02 — au payeur : son trop-payé est rendu par le fournisseur ; ce qu'il devait reste payé. */
    case PaymentDuplicateRefunded = 'payment.duplicate_refunded';

    // TCK-2320 (P39.07) — aux admins de l'agence : une ligne d'un reversement de la plateforme déjà
    // versé a été remboursée depuis. Aucun montant : la compensation n'est pas décidée.
    case PlatformPayoutRefundedSincePaid = 'platform_payout.refunded_since_paid';

    /**
     * TCK-3455 (P293.08) — une clôture a créé des reversements : aux autres super-admins qui peuvent
     * les approuver, un avis par clôture. `count` est ce que CE destinataire peut approuver.
     */
    case PlatformPayoutAwaitingApproval = 'platform_payout.awaiting_approval';

    /** TCK-3740 (P320.01) — au client : l'acompte ou le solde de sa réservation, payé en ligne, est encaissé. */
    case BookingPaymentReceived = 'booking_payment.received';

    /** TCK-3740 — aux personnes de `BookingStakeholders`, à défaut de personnel aux administrateurs de l'agence. */
    case BookingPaymentReceivedStaff = 'booking_payment.received_staff';

    /** TCK-3740 — au client : sa facture, payée en ligne, est encaissée. */
    case InvoicePaidOnline = 'invoice.paid_online';

    /** TCK-3740 — à l'émetteur de la facture, à défaut aux administrateurs de l'agence. */
    case InvoicePaidOnlineStaff = 'invoice.paid_online_staff';

    /** TCK-3742 (P320.02) — aux admins de l'agence : encaissement en ligne sur une réservation close, à rembourser. */
    case PaymentDuplicateBookingOverpaid = 'payment.duplicate_booking_overpaid';
    case PaymentDuplicateBookingClosed = 'payment.duplicate_booking_closed';

    /** TCK-3742 — aux admins de l'agence : encaissement en ligne sur une facture annulée, à rembourser. */
    case PaymentDuplicateInvoiceCancelled = 'payment.duplicate_invoice_cancelled';

    /** TCK-3744 (P320.03) — au client : une somme de son acompte ou de son solde lui est rendue. */
    case BookingPaymentRefunded = 'booking_payment.refunded';

    /** TCK-3744 — au bailleur du bien : une somme de l'acompte ou du solde a été rendue au client. */
    case BookingPaymentRefundedLandlord = 'booking_payment.refunded_landlord';

    /** P351.03, P351.04 (ADR-0159, points 5 et 6) — à l'agence : le bailleur a reçu, ou rendu, un paiement de réservation. */
    case BookingPaymentReceivedByLandlord = 'booking_payment.received_by_landlord';
    case BookingPaymentReturnedByLandlord = 'booking_payment.returned_by_landlord';

    /** P351.09 (ADR-0158, amendement du 2026-12-26) — au bailleur auteur de la saisie, qu'un autre a annulée. */
    case BookingPaymentAnnulledLandlord = 'booking_payment.annulled_landlord';

    /** TCK-3746 (P320.04) — à l'émetteur et aux administrateurs : le fournisseur a remboursé la facture. */
    case InvoiceRefunded = 'invoice.refunded';

    // ─── Réservations ───────────────────────────────────────────────────────────────────
    case BookingCreated = 'booking.created';

    /** TCK-596 — une demande sans dates (offre d'achat, demande privée non datée) : « du … au … » vide sinon. */
    case BookingRequestedUndated = 'booking.requested_undated';
    case BookingConfirmed = 'booking.confirmed';
    case BookingRejected = 'booking.rejected';
    /** P351.05 — aux parties prenantes hors client et auteur du geste : la demande est tranchée. */
    case BookingConfirmedStakeholder = 'booking.confirmed_stakeholder';
    case BookingRejectedStakeholder = 'booking.rejected_stakeholder';
    case BookingCancelled = 'booking.cancelled';
    // TCK-2579 (ADR-0102 §2) — au CLIENT : le personnel de l'agence a enregistré une candidature ou
    // une offre en son nom ; il peut l'annuler. Son compte, sinon le téléphone de sa fiche.
    case BookingRecordedOnBehalf = 'booking.recorded_on_behalf';
    // TCK-2734 (seconde porte, décision du porteur du 2026-11-12) — au CLIENT : un bail a été créé
    // sur le bien pour un autre locataire ; sa candidature, en attente ou acceptée, est close.
    case BookingApplicationNotSelected = 'booking.application_not_selected';
    /** TCK-2872 (ADR-0110 § 2) — au client : l'agence lui demande une pièce de son dossier (`BookingDossierService::request`). */
    case BookingDossierPieceRequested = 'booking.dossier_piece_requested';
    /** TCK-2873 (ADR-0110 § 5) — au client : l'agence contre-propose un prix sur son offre (`BookingCounterOfferService::propose`). */
    case BookingCounterOfferReceived = 'booking.counter_offer_received';
    /** TCK-2873 (ADR-0110 § 5) — à l'agence : le client a accepté ou décliné la contre-offre (`answer`). */
    case BookingCounterOfferAnswered = 'booking.counter_offer_answered';

    // ─── Visites, messages, leads ───────────────────────────────────────────────────────
    case VisitReminder = 'visit.reminder';
    case MessageReceived = 'message.received';
    /** TCK-861 (P38.07) — un membre ajouté à un groupe : la cloche ouvre le groupe. */
    case MessageGroupInvite = 'message.group_invite';
    /**
     * TCK-2966 (ADR-0128 § 6) — une @mention dans un fil : à la personne mentionnée qui lit le message, à
     * la place de son `MessageReceived`, même en sourdine (`NotifyNewMessageJob`). Mêmes paramètres.
     */
    case MessageMention = 'message.mention';

    /** TCK-3755 (P321.08, ADR-0130 § 4) — au bénéficiaire d'un engagement qu'une personne reporte ou annule. */
    case CommitmentRescheduled = 'commitment.rescheduled';
    case CommitmentCancelled = 'commitment.cancelled';
    case LeadReceived = 'lead.received';
    /** TCK-4085 (P385.02) — au personnel : le bailleur a fait naître une fiche que l'agence avait déjà. */
    case LeadConvertedTwice = 'lead.converted_twice';

    // ─── Visites et demandes de contact (TCK-590) ───────────────────────────────────────
    // Vers l'agence : une demande, un créneau proposé ou une annulation par le visiteur.
    case VisitRequested = 'visit.requested';
    /** TCK-2502 — une demande par jour et tranche (« mardi après-midi ») : l'heure est à fixer. */
    case VisitRequestedWindow = 'visit.requested_window';
    case VisitRescheduledByVisitor = 'visit.rescheduled_by_visitor';
    case VisitCancelledByVisitor = 'visit.cancelled_by_visitor';
    /** TCK-2502 — le visiteur annule une visite demandée par tranche, heure jamais fixée. */
    case VisitCancelledByVisitorWindow = 'visit.cancelled_by_visitor_window';
    /** TCK-2849 (ADR-0112 § 4) — le bailleur a confirmé la visite (ou posé un autre créneau) : à l'agent attribué. */
    case VisitConfirmedByOwner = 'visit.confirmed_by_owner';
    // Vers le visiteur, compte ou contact sans compte : un geste HUMAIN de l'agence.
    case VisitConfirmed = 'visit.confirmed';
    case VisitRescheduled = 'visit.rescheduled';
    case VisitCancelled = 'visit.cancelled';
    /** TCK-2502 — l'agence annule une visite demandée par tranche, heure jamais fixée. */
    case VisitCancelledWindow = 'visit.cancelled_window';
    /** TCK-2871 — l'agence a marqué le visiteur « Absent » : il est prévenu, avec le lien du bien pour en reprendre une. */
    case VisitNoShow = 'visit.no_show';
    /** TCK-3603 (P295.07) — au visiteur, à la place du rappel : l'agence est suspendue, la visite n'est pas assurée. */
    case VisitAgencySuspended = 'visit.agency_suspended';

    /** TCK-3732 (P318.04) — la même place, quand l'agence est fermée et n'a plus ni personnel ni bailleur. */
    case VisitAgencyClosed = 'visit.agency_closed';
    // Vers le visiteur qui a laissé un e-mail : l'accusé de réception de sa demande.
    case LeadAcknowledged = 'lead.acknowledged';

    // ─── KYC d'agence ───────────────────────────────────────────────────────────────────
    case KycSubmitted = 'kyc.submitted';
    case KycVerified = 'kyc.verified';
    case KycRejected = 'kyc.rejected';

    /** TCK-3714 — à l'agence : sa vérification est retirée, son dossier est à corriger. */
    case KycReopened = 'kyc.reopened';
    // TCK-601 — la pièce du dirigeant arrive à échéance (J-30, J-7).
    case KycExpiringSoon = 'kyc.expiring_soon';

    // ─── Documents ──────────────────────────────────────────────────────────────────────
    // TCK-2783 — une pièce datée arrive à échéance (J-60, J-7, au jour de Dakar) : à son porteur
    // `User` (« Mes pièces »), sinon à son téléverseur s'il la lit encore (`DocumentExpiryReminder`).
    case DocumentExpiringSoon = 'document.expiring_soon';
    // TCK-2812 — l'archive préparée d'un dossier du coffre est prête, ou a échoué : au seul demandeur.
    case DocumentArchiveReady = 'document.archive_ready';
    case DocumentArchiveFailed = 'document.archive_failed';

    // ─── Gouvernance d'agence (TCK-601) : aux admins actifs, sauf l'auteur ───────────────
    case GovernanceRoleCapabilitiesChanged = 'governance.role_capabilities_changed';
    case GovernanceAdminAdded = 'governance.admin_added';
    case GovernanceRoleAssigned = 'governance.role_assigned';
    case GovernanceDataExported = 'governance.data_exported';
    case GovernanceIntegrationChanged = 'governance.integration_changed';
    case GovernanceApprovalThresholdChanged = 'governance.approval_threshold_changed';

    // ─── Délégations de rôle ────────────────────────────────────────────────────────────
    case RoleDelegationActivated = 'role_delegation.activated';
    case RoleDelegationActivatedDelegator = 'role_delegation.activated_delegator';
    case RoleDelegationExpired = 'role_delegation.expired';
    case RoleDelegationExpiredDelegator = 'role_delegation.expired_delegator';
    case RoleDelegationRevoked = 'role_delegation.revoked';
    case RoleDelegationRevokedDelegator = 'role_delegation.revoked_delegator';

    // ─── Relevés bancaires ──────────────────────────────────────────────────────────────
    case BankStatementImported = 'bank_statement.imported';
    case BankStatementFinalized = 'bank_statement.finalized';

    // ─── Maintenance ────────────────────────────────────────────────────────────────────
    case MaintenanceCreated = 'maintenance.created';
    case MaintenanceQuoteRequested = 'maintenance_quote.requested';
    case MaintenanceQuoteSubmitted = 'maintenance_quote.submitted';
    case MaintenanceQuoteApproved = 'maintenance_quote.approved';
    case MaintenanceQuoteRejected = 'maintenance_quote.rejected';

    /** TCK-3751 (P321.06) — à l'équipe de l'agence : le bailleur a tranché le devis qu'elle lui avait soumis. */
    case MaintenanceQuoteApprovedByOwner = 'maintenance_quote.approved_by_owner';
    case MaintenanceQuoteRejectedByOwner = 'maintenance_quote.rejected_by_owner';

    /** TCK-3712 — au prestataire : la décision de son devis est reprise. */
    case MaintenanceQuoteReopened = 'maintenance_quote.reopened';

    // TCK-592 — le cycle de l'intervention, chacun à qui il regarde (NotifyMaintenanceParticipants).
    case MaintenanceAssigned = 'maintenance.assigned';
    /** P351.08 — à l'équipe de l'agence : le bailleur a confié, ou retiré, l'intervention lui-même. */
    case MaintenanceAssignedByOwner = 'maintenance.assigned_by_owner';
    case MaintenanceUnassignedByOwner = 'maintenance.unassigned_by_owner';

    /** TCK-4046 (P354.05) — au prestataire, l'intervention confiée avec un passage à venir. */
    case MaintenanceAssignedScheduled = 'maintenance.assigned_scheduled';
    case MaintenanceUnassigned = 'maintenance.unassigned';
    case MaintenanceAccepted = 'maintenance.accepted';
    case MaintenanceDeclined = 'maintenance.declined';
    case MaintenanceCompleted = 'maintenance.completed';
    case MaintenanceConfirmed = 'maintenance.confirmed';
    case MaintenanceContested = 'maintenance.contested';
    case MaintenanceAutoClosed = 'maintenance.auto_closed';
    case MaintenanceCancelled = 'maintenance.cancelled';
    case MaintenanceStepAcknowledged = 'maintenance.step_acknowledged';
    case MaintenanceStepAssigned = 'maintenance.step_assigned';
    case MaintenanceStepInProgress = 'maintenance.step_in_progress';
    case MaintenanceStepCompleted = 'maintenance.step_completed';
    case MaintenanceStepClosed = 'maintenance.step_closed';
    case MaintenanceStepCancelled = 'maintenance.step_cancelled';
    case MaintenanceStepAcknowledgedScheduled = 'maintenance.step_acknowledged_scheduled';
    case MaintenanceStepAssignedScheduled = 'maintenance.step_assigned_scheduled';
    case MaintenanceStepInProgressScheduled = 'maintenance.step_in_progress_scheduled';
    case MaintenanceQuoteAwaitingOwner = 'maintenance_quote.awaiting_owner';
    // TCK-2012 (P184.01) — le passage fixé ou déplacé par le `PATCH`, à toutes les parties sauf l'auteur.
    case MaintenanceScheduleChanged = 'maintenance.schedule_changed';

    /** TCK-3749 (P321.05) — au demandeur : sans prestataire, le passage annoncé n'est plus assuré. */
    case MaintenanceScheduleDropped = 'maintenance.schedule_dropped';
    // TCK-2786 — l'agence relance le bailleur d'une intervention qui attend sa décision (`awaiting_owner`).
    case MaintenanceOwnerReminder = 'maintenance.owner_reminder';

    // TCK-2917 (ADR-0118) — l'annulation avec le motif de qui annule ; la demande de créneau du locataire.
    case MaintenanceCancelledWithReason = 'maintenance.cancelled_with_reason';

    case MaintenanceStepCancelledWithReason = 'maintenance.step_cancelled_with_reason';

    case MaintenanceRescheduleRequested = 'maintenance.reschedule_requested';

    // ─── CRM ───────────────────────────────────────────────────────────────────────────
    /** TCK-591 — le récapitulatif quotidien des biens qui correspondent aux prospects d'un référent. */
    case ProspectMatchDigest = 'prospect_match.digest';

    // ─── Modération des biens (envoyés par leurs classes Notification) ──────────────────
    case PropertyApproved = 'property.approved';

    /** TCK-3357 (P279.01, P279.02) — approuvé, mais pas en ligne (`is_online` faux) : il reste à le publier. */
    case PropertyApprovedOffline = 'property.approved_offline';

    /** P357.01 (TCK-4057) — le même, à qui ne peut pas publier (le bailleur) : c'est l'agence qui le fera. */
    case PropertyApprovedOfflineOwner = 'property.approved_offline_owner';
    case PropertyRejected = 'property.rejected';

    /** TCK-782 (P15.10) — un bien passe en `pending_review` : les admins actifs de son agence. */
    case PropertySubmittedForReview = 'property.submitted_for_review';

    /**
     * TCK-997 (Q6, ADR-0036 amendé le 2026-10-19) — un bien vient d'être saisi au nom du bailleur
     * (désignation, lot sous son bien, copie de son bien). Repris par TCK-999 et TCK-1000.
     */
    case PropertyAssignedToOwner = 'property.assigned_to_owner';

    /** TCK-3986 (P342.04) — un bien saisi pour un bailleur invité n'a pas pu lui passer : qui l'a saisi, à défaut les admins. */
    case PropertyOwnerNotTransferred = 'property.owner_not_transferred';

    /** TCK-596 (ADR-0041 §6) — un événement importé chevauche une réservation confirmée. */
    case PropertyCalendarConflict = 'property.calendar_conflict';

    /** TCK-596 (ADR-0041 §5) — un flux iCal importé échoue pour la troisième fois d'affilée. */
    case PropertyCalendarFeedFailing = 'property.calendar_feed_failing';

    /** TCK-596 (ADR-0042 §9) — le contrat est figé : chaque partie a son bail à signer. */
    case LeaseSignatureRequested = 'lease.signature_requested';

    /** P355.06 (TCK-4053) — de même, à qui avait signé de sa main une version précédente du contrat. */
    case LeaseSignatureRequestedAgain = 'lease.signature_requested_again';

    /** TCK-596 (ADR-0042 §9) — une partie a signé ; l'autre en est prévenue. */
    case LeaseSignedByParty = 'lease.signed_by_party';

    /** TCK-596 (ADR-0042 §9) — la seconde signature a activé le bail. */
    case LeaseSignatureCompleted = 'lease.signature_completed';

    /** TCK-3606 (P300.03, ADR-0041) — le bail vient de s'activer sur des séjours confirmés : à l'agence de trancher. */
    case LeaseOverlapsConfirmedStays = 'lease.overlaps_confirmed_stays';

    /** TCK-2642 — le loyer d'un bail a été révisé : le bailleur en est prévenu, comme le locataire. */
    case LeaseRentReviewedLandlord = 'lease.rent_reviewed_landlord';

    /** TCK-3753 (P321.07) — l'agence a renouvelé le bail sans signature à recueillir : le bailleur en est prévenu. */
    case LeaseRenewedLandlord = 'lease.renewed_landlord';

    /** P351.06 — les deux mêmes gestes, à l'agence : l'agent du bail, à défaut ses administrateurs. */
    case LeaseRentReviewedAgency = 'lease.rent_reviewed_agency';
    case LeaseRenewedAgency = 'lease.renewed_agency';

    /** P351.07 (ADR-0049) — aux administrateurs : le bailleur a créé un bail, sans agent ni commission. */
    case LeaseCreatedByLandlord = 'lease.created_by_landlord';

    /** P355.05 (TCK-4053) — le bail activé par le contrat papier : le bailleur en est prévenu. */
    case LeaseActivatedLandlord = 'lease.activated_landlord';

    /** P355.08 — un autre a abandonné le brouillon de bail que le bailleur avait ouvert. */
    case LeaseDraftAbandoned = 'lease.draft_abandoned';

    /** P355.01 (ADR-0039) — l'indemnité de départ anticipé est réglée : au bailleur, à qui elle revient. */
    case LeaseExitPenaltyReceivedLandlord = 'lease.exit_penalty_received_landlord';

    /** P355.02 (ADR-0039) — l'agence renonce à l'indemnité de départ : au locataire, même sans compte, et au bailleur. */
    case LeaseExitPenaltyWaived = 'lease.exit_penalty_waived';

    /** P355.03 — la restitution de la caution est enregistrée : au bailleur. */
    case LeaseDepositRefundedLandlord = 'lease.deposit_refunded_landlord';

    /** P355.03 — l'avis rectificatif : le versement de cette restitution est annulé ou a échoué. Aux deux parties. */
    case LeaseDepositRefundReversed = 'lease.deposit_refund_reversed';

    /** TCK-3627 (P299.03) — des mois passés d'un bail sans fin n'ont aucun loyer : à l'agence, une fois. */
    case LeaseScheduleGap = 'lease.schedule_gap';

    /** P345.02 (TCK-3991) — la console met fin au bail d'un hôte bloqué : au locataire, même sans compte, avec la date. */
    case LeaseEndedByPlatform = 'lease.ended_by_platform';

    /**
     * TCK-2913 (ADR-0098, amendement B) — l'état des lieux est signé par les deux parties : son PDF
     * (empreinte figée) se télécharge depuis sa fiche. Au locataire, au bailleur du bail et à l'agence (TCK-3533).
     */
    case InventorySignedPdfAvailable = 'inventory.signed_pdf_available';

    /** TCK-3553 (ADR-0098) — à qui avait signé : l'état des lieux est revenu en brouillon, sa signature est effacée. */
    case InventorySignatureWithdrawn = 'inventory.signature_withdrawn';

    /** TCK-3745 (P321.03) — soumis ou à moitié signé : à chaque partie dont la signature manque encore. */
    case InventorySignatureRequested = 'inventory.signature_requested';

    /** TCK-3741 (P321.01) — contesté par une partie : à l'autre et à l'agence, sans le motif. */
    case InventoryDisputed = 'inventory.disputed';

    // ─── Sorties d'argent (TCK-594, ADR-0039) ───────────────────────────────────────────
    case PayoutAwaitingApproval = 'payout.awaiting_approval';
    case PayoutDue = 'payout.due';
    case PayoutProcessed = 'payout.processed';
    /**
     * TCK-2661 (ADR-0049 §3) — au bénéficiaire : une ligne de commission, ou un solde groupé de ses
     * lignes, lui a été payé. Une notification par geste, pour le total (`count`, `amount`).
     */
    case CommissionPaid = 'commission.paid';

    /** TCK-3710 (P314.08) — au bénéficiaire : sa commission payée ou annulée est remise à payer, avec le motif. */
    case CommissionReopened = 'commission.reopened';
    case PayoutFailed = 'payout.failed';

    /**
     * TCK-4014 (ADR-0039, amendement du 2026-10-24, point 2.8) — une pièce déjà reversée a été remboursée : à l'agence,
     * le net à reprendre ; au bailleur, ce que son prochain reversement perdra.
     */
    case PayoutClawbackRecorded = 'payout.clawback_recorded';
    case PayoutClawbackRecordedLandlord = 'payout.clawback_recorded_landlord';
    case PayoutMethodAdded = 'payout_method.added';
    case PayoutMethodUpdated = 'payout_method.updated';
    case PayoutMethodRemoved = 'payout_method.removed';
    case PayoutThresholdRelaxRequested = 'payout_threshold.relax_requested';
    /**
     * TCK-2270 (P224.01, ADR-0039 § 8, amendement du 2026-10-25) — à qui gère les factures de
     * l'agence (`payouts.create`) : l'intervention est contestée ou annulée, et sa facture, déjà
     * payée, imputée ou en cours de paiement, n'est pas annulée.
     */
    case ServiceProviderBillKeptOnReopen = 'service_provider_bill.kept_on_reopen';

    /** TCK-3706 (P314.01) — au prestataire : sa facture est rejetée, avec le motif ; il la corrige et la renvoie. */
    case ServiceProviderBillRejected = 'service_provider_bill.rejected';
    case OwnerStatementAvailable = 'owner_statement.available';

    // ─── Avis et signalements (TCK-597, ADR-0043) ───────────────────────────────────────
    case ReviewToModerate = 'review.to_moderate';
    case ReviewReceived = 'review.received';
    case ModerationPropertyHidden = 'moderation.property_hidden';
    case ModerationPropertyRemoved = 'moderation.property_removed';
    case ModerationReportUpheld = 'moderation.report_upheld';
    case ModerationReportDismissed = 'moderation.report_dismissed';

    // ─── Invitations par SMS (TCK-589 : le destinataire n'a souvent pas de compte) ───────
    case InvitationReceived = 'invitation.received';
    case InvitationReminder = 'invitation.reminder';
    /** TCK-2609 — à l'invitant : l'invité dont le lien a expiré demande un nouveau lien (ADR-0094 §3). */
    case InvitationRenewalRequested = 'invitation.renewal_requested';

    // ─── Sécurité du compte (TCK-589 p3-1 : avis à l'ANCIEN numéro, qui n'a plus de compte) ─
    case AccountPhoneChanged = 'account.phone_changed';
    /** TCK-2926 (ADR-0124 § 6) — au membre de l'équipe : l'admin lui rappelle d'activer la double authentification. */
    case AccountTwoFactorReminder = 'account.two_factor_reminder';
    /** P296.06 (TCK-3602, ADR-0033) — Google et Facebook détachés par la réinitialisation du mot de passe : l'adresse n'était pas vérifiée. Cloche et e-mail. */
    case AccountSocialUnlinked = 'account.social_unlinked';
    /** TCK-3594 (P296.07, ADR-0033) — l'adresse jamais vérifiée du compte est passée à son titulaire, que Google atteste. */
    case AccountEmailReleased = 'account.email_released';

    // ─── Console plateforme (TCK-600) ───────────────────────────────────────────────────
    /** À la cible, à la fermeture d'une session d'impersonation, quelle qu'en soit la cause (ADR-0055). */
    case ImpersonationEnded = 'impersonation.ended';
    /** Aux admins de l'agence (ADR-0048). */
    case AgencySuspended = 'agency.suspended';
    case AgencyReinstated = 'agency.reinstated';
    /** TCK-3617 (P295.05) — au locataire, au demandeur ou au visiteur : l'agence qui gère son dossier est suspendue. Sans motif. */
    case AgencySuspendedForClient = 'agency.suspended_for_client';
    /** TCK-2164 (P204.01) — aux admins de l'agence : un membre du personnel a demandé l'effacement de son compte. */
    case AgencyMemberDeletionRequested = 'agency.member_deletion_requested';
    /** TCK-3906 (P334.03) — aux admins de l'agence : le prestataire a quitté leur carnet. */
    case ProviderCollaborationEndedByProvider = 'provider_collaboration.ended_by_provider';
    /** TCK-3906 — au prestataire : l'agence a mis fin à la collaboration. */
    case ProviderCollaborationEndedByAgency = 'provider_collaboration.ended_by_agency';
    /** TCK-3906 — au prestataire : l'agence reprend la collaboration. */
    case ProviderCollaborationResumed = 'provider_collaboration.resumed';
    /** Au compte bloqué ou réactivé depuis la console. */
    case AccountBlocked = 'account.blocked';
    case AccountReactivated = 'account.reactivated';
    /** TCK-3908 (P334.04) — à l'opérateur : la personne conteste l'effacement qu'il a décidé, et l'a annulé. */
    case AccountDeletionContested = 'account.deletion_contested';
    /** Aux admins de l'agence : un bien dépublié parce que son seul contact a été effacé. */
    case PropertyUnpublishedContactErased = 'property.unpublished_contact_erased';
    /** Aux autres `super_admin` : un opérateur a été retiré (ADR-0047). */
    case PlatformOperatorRevoked = 'platform_operator.revoked';
    /** TCK-3081 — aux autres `super_admin` : le niveau d'un opérateur a changé (ADR-0047, amendement du 2026-12-03). */
    case PlatformOperatorLevelChanged = 'platform_operator.level_changed';

    // ─── Radar (TCK-2432) ───────────────────────────────────────────────────────────────
    /** Au titulaire d'un bien publié par le Radar : sa dernière annonce source a disparu — le bien est-il toujours disponible ? */
    case PropertySourceListingGone = 'property.source_listing_gone';

    // ─── Avis qui n'avaient pas de code (TCK-2704) ──────────────────────────────────────
    /** Au titulaire du bien : une Vedette ou un Badge a pris fin (`Boost\BoostEndedNotification`). */
    case BoostEnded = 'boost.ended';
    /** Aux admins actifs de l'agence : un bailleur rattaché propose un bien (`PropertyProposedNotification`, ADR-0031). */
    case PropertyProposed = 'property.proposed';
    /** À l'agence : une intervention urgente créée, ou passée en urgent (`UrgentMaintenanceCreatedNotification`). */
    case MaintenanceUrgentCreated = 'maintenance.urgent_created';
    /** À l'agence : l'intervention urgente n'a pas été prise en charge à temps (`EscalateUrgentMaintenanceJob`). */
    case MaintenanceUrgentEscalated = 'maintenance.urgent_escalated';
    /** Aux super-admins : une agence individuelle demande à passer en agence professionnelle (TCK-267). */
    case AgencyUpgradeRequested = 'agency.upgrade_requested';
    /** TCK-2985 (ADR-0132 § 6) — au bailleur, lundi 09:00 heure de Dakar : sa semaine dans une agence (`ResumeDuLundi`). Jamais dans la cloche. */
    case OwnerWeeklyDigest = 'owner.weekly_digest';

    /** Les natures de paramètre, chacune formatée à sa façon au rendu. */
    public const PARAM_MONEY = 'money';

    public const PARAM_DATE = 'date';

    public const PARAM_DATETIME = 'datetime';

    public const PARAM_COUNT = 'count';

    public const PARAM_TEXT = 'text';

    /** Un lien : jamais tronqué, contrairement à un texte dans un SMS. */
    public const PARAM_URL = 'url';

    /**
     * TCK-597 (verif-597 m5) — un motif de modération CODÉ (`ModerationReasonCode`), traduit au
     * rendu sous `moderation.reasons.<code>`, suivi du texte libre `reason` s'il y en a un.
     */
    public const PARAM_REASON_CODE = 'reason_code';

    /**
     * TCK-1322 (P128.02) — un rôle délégable CODÉ (`agency_admin`, `agent`, `owner`), traduit au
     * rendu sous `invitations.roles.<code>` ; un code sans libellé est rendu tel quel.
     */
    public const PARAM_ROLE = 'role';

    /**
     * P164.01 (TCK-1468) — un fournisseur d'intégration CODÉ (`orange_money`, `wave`…), rendu par
     * son libellé ({@see IntegrationProvider::label()}) ; le code reste rangé tel quel.
     */
    public const PARAM_PROVIDER = 'provider';

    /**
     * P164.02 (TCK-1470) — un mois rangé `Y-m` (`2026-09`), rendu en mois écrit dans la langue du
     * destinataire (« septembre 2026 ») ; une valeur d'une autre forme est rendue telle quelle.
     */
    public const PARAM_MONTH = 'month';

    /**
     * P235.03 (TCK-2369) — le nom d'une PERSONNE (le locataire d'un avis au bailleur, le bénéficiaire
     * d'une délégation). Vide — compte ou fiche créés par téléphone —, il se rend par le libellé
     * traduit `notifications.unnamed_person`, jamais par « — » ni par un numéro, même masqué.
     */
    public const PARAM_PERSON = 'person';

    /**
     * TCK-2502 — une tranche de la journée CODÉE (`morning`, `afternoon`, `evening` :
     * `VisitWindow`), traduite au rendu sous `visits.windows.<code>`. La cloche du front ne connaît
     * pas cette nature : elle reçoit le code brut, que son texte ICU lit par un `select`.
     */
    public const PARAM_VISIT_WINDOW = 'visit_window';

    /**
     * TCK-2872 (ADR-0110 § 2) — une pièce de dossier CODÉE (`DossierPiece` : `identity`, `payslips`…),
     * traduite au rendu sous `bookings.dossier_pieces.<code>`. La cloche du front reçoit le code brut,
     * que son texte ICU lit par un `select` (comme `visit_window`).
     */
    public const PARAM_DOSSIER_PIECE = 'dossier_piece';

    /**
     * TCK-2873 (ADR-0110 § 5) — la réponse CODÉE du client à une contre-offre (`accepted`, `declined`),
     * traduite au rendu sous `bookings.counter_offer_answers.<code>`. La cloche du front reçoit le code
     * brut, que son texte ICU lit par un `select` (comme `dossier_piece`).
     */
    public const PARAM_COUNTER_OFFER_ANSWER = 'counter_offer_answer';

    /**
     * TCK-2874 (ADR-0110 § 7) — le motif CODÉ d'un refus de réservation (`BookingRejectionReason`),
     * traduit au rendu sous `bookings.rejection_reasons.<code>`, suivi de la précision `message` du
     * personnel, telle quelle. Sans code, la précision seule.
     */
    public const PARAM_BOOKING_REJECTION_REASON = 'booking_rejection_reason';

    /**
     * TCK-4074 — la PARTIE qui a fait le geste, CODÉE ({@see self::PARTIES}), traduite au rendu sous
     * `notifications.parties.<code>`. La cloche du front reçoit le code brut, que son texte ICU lit par un `select`.
     */
    public const PARAM_PARTY = 'party';

    /** TCK-4074 — le paramètre facultatif qui porte l'auteur d'un geste que plusieurs parties peuvent faire. */
    public const AUTEUR = 'by';

    /** @var list<string> */
    public const PARTIES = ['client', 'requester', 'provider', 'tenant', 'landlord', 'agency', 'holder'];

    /**
     * TCK-4058 — ce qu'est une échéance de bail qui n'est pas un loyer, CODÉ ({@see self::NATURES}), traduit au rendu sous
     * `notifications.payment_kinds.<code>` ; la cloche du front le lit par un `select`. Absent : le texte du loyer.
     */
    public const PARAM_PAYMENT_KIND = 'payment_kind';

    /** TCK-4058 — le paramètre facultatif qui porte la nature d'une échéance ({@see natureDe()}). */
    public const NATURE = 'kind';

    /** @var list<string> */
    public const NATURES = ['deposit', 'charges', 'regularization', 'penalty', 'sale_price'];

    /**
     * TCK-4058 — `['kind' => …]` pour une échéance qui n'est pas un loyer, `[]` pour un loyer.
     *
     * @return array{kind?: string}
     */
    public static function natureDe(?LeasePaymentType $type, ?LeaseType $contrat = null): array
    {
        // ADR-0174 — la caution d'une vente est un acompte sur le prix.
        $nature = $type === LeasePaymentType::Deposit && $contrat === LeaseType::Sale ? LeasePaymentType::SalePrice->value : $type?->value;

        return in_array($nature, self::NATURES, true) ? [self::NATURE => $nature] : [];
    }

    /** P324.07 (TCK-3762) — l'avis au bailleur d'une échéance encaissée, à la main ou en ligne : la caution a le sien. */
    public static function encaissementDuBailleur(?LeasePaymentType $type, ?LeaseType $contrat = null): self
    {
        if ($type === LeasePaymentType::SalePrice || ($type === LeasePaymentType::Deposit && $contrat === LeaseType::Sale)) {
            return self::LeaseSalePaymentReceivedLandlord;
        }

        return $type === LeasePaymentType::Deposit ? self::LeaseDepositReceivedLandlord : self::LeasePaymentReceivedLandlord;
    }

    public function type(): NotificationType
    {
        return match ($this) {
            self::LeasePaymentDueSoon, self::LeasePaymentOverdue, self::LeasePaymentOverdueLandlord,
            self::LeasePaymentOverdueDigest, self::LeasePaymentRecorded,
            self::LeasePaymentReceivedLandlord, self::LeaseDepositReceivedLandlord, self::LeaseSalePaymentReceivedLandlord, self::LeasePaymentSettledOnline, self::PaymentDuplicate,
            self::PaymentDuplicateLateFee, self::PaymentDuplicatePlatform, self::PaymentDuplicateViaPlatform,
            self::PaymentDuplicateAgencyUnstaffed, self::PaymentDuplicateRefunded, self::LeasePaymentRefunded, self::LeasePaymentRefundedLandlord,
            self::LeasePaymentLateFeeRefunded, self::LeasePaymentLateFeeRefundedLandlord, self::LeasePaymentScheduleIssued,
            self::LeasePaymentWrittenOff, self::LeasePaymentWrittenOffLandlord,
            self::LeasePaymentAnnulled, self::LeasePaymentAnnulledLandlord,
            self::LeasePaymentChargesAdded, self::LeasePaymentRegularizationAdded, self::LeasePaymentPenaltyAdded,
            self::LeasePaymentLateFeeRecorded, self::LeasePaymentLateFeeReceivedLandlord,
            self::LeaseExitPenaltyReceivedLandlord, self::LeaseExitPenaltyWaived,
            self::LeaseDepositRefundedLandlord, self::LeaseDepositRefundReversed,
            self::BookingPaymentReceived,
            self::BookingPaymentReceivedStaff,
            self::InvoicePaidOnline,
            self::InvoicePaidOnlineStaff,
            self::PaymentDuplicateBookingClosed,
            self::PaymentDuplicateBookingOverpaid,
            self::PaymentDuplicateInvoiceCancelled,
            self::BookingPaymentRefunded,
            self::BookingPaymentRefundedLandlord, self::LeasePaymentReceivedByLandlord,
            self::BookingPaymentReceivedByLandlord, self::BookingPaymentReturnedByLandlord, self::BookingPaymentAnnulledLandlord,
            self::InvoiceRefunded,
            self::PlatformPayoutRefundedSincePaid, self::PlatformPayoutAwaitingApproval => NotificationType::Payment,
            self::BookingCreated, self::BookingRequestedUndated, self::BookingConfirmed, self::BookingRejected,
            self::BookingConfirmedStakeholder, self::BookingRejectedStakeholder,
            self::BookingCancelled,
            self::BookingRecordedOnBehalf /* TCK-2579 */,
            self::BookingApplicationNotSelected /* TCK-2734 */,
            self::BookingDossierPieceRequested /* TCK-2872 */,
            self::BookingCounterOfferReceived, self::BookingCounterOfferAnswered /* TCK-2873 */ => NotificationType::Booking,
            self::VisitReminder, self::VisitRequested, self::VisitRequestedWindow, self::VisitRescheduledByVisitor,
            self::VisitCancelledByVisitor, self::VisitConfirmed, self::VisitRescheduled,
            self::VisitCancelled, self::VisitCancelledWindow, self::VisitCancelledByVisitorWindow,
            self::VisitConfirmedByOwner /* TCK-2849 */,
            self::VisitAgencySuspended /* TCK-3603 */, self::VisitAgencyClosed /* TCK-3732 */,
            self::VisitNoShow /* TCK-2871 */ => NotificationType::Visit,
            self::MessageReceived, self::MessageGroupInvite, self::LeadReceived, self::LeadConvertedTwice, self::LeadAcknowledged => NotificationType::Message,
            self::CommitmentRescheduled, self::CommitmentCancelled /* TCK-3755 */,
            self::MessageMention /* TCK-2966 */ => NotificationType::Message,
            self::RoleDelegationActivated, self::RoleDelegationActivatedDelegator => NotificationType::RoleDelegated,
            self::RoleDelegationExpired, self::RoleDelegationExpiredDelegator => NotificationType::RoleDelegationExpired,
            self::RoleDelegationRevoked, self::RoleDelegationRevokedDelegator => NotificationType::RoleDelegationRevoked,
            self::BankStatementImported => NotificationType::BankStatementImported,
            self::BankStatementFinalized => NotificationType::BankStatementFinalized,
            self::MaintenanceCreated, self::MaintenanceQuoteRequested, self::MaintenanceQuoteSubmitted,
            self::MaintenanceQuoteApproved, self::MaintenanceQuoteRejected, self::MaintenanceQuoteReopened,
            self::MaintenanceAssignedByOwner, self::MaintenanceUnassignedByOwner,
            self::MaintenanceQuoteApprovedByOwner, self::MaintenanceQuoteRejectedByOwner => NotificationType::Maintenance,
            self::MaintenanceAssigned, self::MaintenanceAssignedScheduled, self::MaintenanceUnassigned, self::MaintenanceAccepted, self::MaintenanceDeclined, self::MaintenanceCompleted, self::MaintenanceConfirmed, self::MaintenanceContested, self::MaintenanceAutoClosed, self::MaintenanceCancelled, self::MaintenanceStepAcknowledged, self::MaintenanceStepAssigned, self::MaintenanceStepInProgress, self::MaintenanceStepCompleted, self::MaintenanceStepClosed, self::MaintenanceStepCancelled, self::MaintenanceStepAcknowledgedScheduled, self::MaintenanceStepAssignedScheduled, self::MaintenanceStepInProgressScheduled, self::MaintenanceQuoteAwaitingOwner, self::MaintenanceScheduleChanged, self::MaintenanceScheduleDropped, self::MaintenanceOwnerReminder, self::MaintenanceCancelledWithReason, self::MaintenanceStepCancelledWithReason, self::MaintenanceRescheduleRequested => NotificationType::Maintenance,
            self::KycSubmitted, self::KycVerified, self::KycRejected, self::KycReopened, self::KycExpiringSoon,
            self::DocumentExpiringSoon /* TCK-2783 */,
            self::DocumentArchiveReady, self::DocumentArchiveFailed /* TCK-2812 */,
            self::GovernanceRoleCapabilitiesChanged, self::GovernanceRoleAssigned, self::GovernanceAdminAdded, self::GovernanceDataExported,
            self::GovernanceIntegrationChanged, self::GovernanceApprovalThresholdChanged,
            self::PropertyApproved, self::PropertyApprovedOffline, self::PropertyApprovedOfflineOwner, self::PropertyRejected, self::PropertySubmittedForReview,
            self::PropertyAssignedToOwner, self::PropertyOwnerNotTransferred,
            self::ReviewToModerate, self::ReviewReceived,
            self::ModerationPropertyHidden, self::ModerationPropertyRemoved,
            self::ModerationReportUpheld, self::ModerationReportDismissed,
            self::InvitationReceived, self::InvitationReminder,
            self::AccountPhoneChanged => NotificationType::System,
            self::AccountTwoFactorReminder /* TCK-2926 */ => NotificationType::System,
            self::AccountSocialUnlinked => NotificationType::System,
            self::AccountEmailReleased => NotificationType::System,
            // TCK-2609
            self::InvitationRenewalRequested => NotificationType::System,
            self::ImpersonationEnded, self::AgencySuspended, self::AgencyReinstated, self::AgencySuspendedForClient /* TCK-3617 */,
            self::AccountBlocked, self::AccountReactivated, self::PropertyUnpublishedContactErased,
            self::PlatformOperatorRevoked, self::PlatformOperatorLevelChanged, self::AgencyMemberDeletionRequested => NotificationType::System,
            self::ProspectMatchDigest => NotificationType::System,
            self::PropertyCalendarConflict, self::PropertyCalendarFeedFailing => NotificationType::System,
            self::LeaseSignatureRequested, self::LeaseSignatureRequestedAgain, self::LeaseSignedByParty,
            self::LeaseActivatedLandlord, self::LeaseDraftAbandoned,
            self::LeaseSignatureCompleted, self::LeaseOverlapsConfirmedStays => NotificationType::Lease,
            self::LeaseRenewedAgency, self::LeaseRentReviewedAgency, self::LeaseCreatedByLandlord,
            self::LeaseRenewedLandlord /* TCK-3753 */, self::LeaseRentReviewedLandlord /* TCK-2642 */, self::LeaseScheduleGap /* TCK-3627 */,
            self::LeaseEndedByPlatform /* P345.02 */ => NotificationType::Lease,
            self::InventorySignatureRequested, self::InventoryDisputed, self::InventorySignatureWithdrawn, self::InventorySignedPdfAvailable /* TCK-2913 */ => NotificationType::Lease,
            self::PayoutAwaitingApproval, self::PayoutDue, self::PayoutProcessed, self::PayoutFailed,
            self::PayoutClawbackRecorded, self::PayoutClawbackRecordedLandlord,
            self::PayoutMethodAdded, self::PayoutMethodUpdated, self::PayoutMethodRemoved,
            self::PayoutThresholdRelaxRequested, self::OwnerStatementAvailable,
            self::ServiceProviderBillKeptOnReopen, self::ServiceProviderBillRejected, self::CommissionPaid, self::CommissionReopened => NotificationType::Payment,
            self::PropertySourceListingGone => NotificationType::System,
            // TCK-2704 — le type que la classe écrivait déjà.
            self::BoostEnded, self::PropertyProposed, self::AgencyUpgradeRequested => NotificationType::System,
            self::MaintenanceUrgentCreated, self::MaintenanceUrgentEscalated => NotificationType::Maintenance,
            self::OwnerWeeklyDigest /* TCK-2985 */ => NotificationType::System,
            self::AccountDeletionContested => NotificationType::System,
            self::ProviderCollaborationEndedByProvider, self::ProviderCollaborationEndedByAgency, self::ProviderCollaborationResumed => NotificationType::System,
        };
    }

    /**
     * L'interrupteur qui commande CE message — il suit le message, jamais son type : la
     * confirmation d'une réservation obéit à « statut de réservation », pas à « nouvelle
     * demande ». Null : non désactivable.
     */
    public function preferenceEvent(): ?string
    {
        return match ($this) {
            self::LeasePaymentDueSoon => 'lease_payment_due',
            self::LeasePaymentOverdue, self::LeasePaymentOverdueLandlord,
            self::LeasePaymentOverdueDigest => 'lease_payment_overdue',
            self::LeasePaymentRecorded, self::LeasePaymentReceivedLandlord, self::LeaseDepositReceivedLandlord, self::LeaseSalePaymentReceivedLandlord,
            self::LeasePaymentSettledOnline,
            self::LeasePaymentLateFeeRecorded, self::LeasePaymentLateFeeReceivedLandlord => 'lease_payment_received',
            // TCK-2642 — l'interrupteur de l'avis du locataire (`LeaseRentReviewedNotification`).
            self::LeaseRentReviewedLandlord, self::LeaseRentReviewedAgency => 'lease_rent_reviewed',
            // TCK-3753 — de même : l'interrupteur de `LeaseRenewedNotification`.
            self::LeaseRenewedLandlord, self::LeaseRenewedAgency => 'lease_renewed',
            self::BookingCreated, self::BookingRequestedUndated => 'booking_request',
            self::BookingConfirmed, self::BookingRejected, self::BookingCancelled,
            self::BookingConfirmedStakeholder, self::BookingRejectedStakeholder,
            self::BookingRecordedOnBehalf /* TCK-2579 : côté client, comme la suite de sa demande */,
            self::BookingApplicationNotSelected /* TCK-2734 : la suite de sa demande */,
            self::BookingDossierPieceRequested /* TCK-2872 : la suite de sa demande */,
            self::BookingCounterOfferReceived /* TCK-2873 : la suite de son offre */ => 'booking_status_changed',
            // TCK-2873 — à l'agence, la réponse du client : comme une demande reçue.
            self::BookingCounterOfferAnswered => 'booking_request',
            // TCK-590 — tous les événements d'une visite obéissent au même interrupteur (TCK-070).
            self::VisitReminder, self::VisitRequested, self::VisitRequestedWindow, self::VisitRescheduledByVisitor,
            self::VisitCancelledByVisitor, self::VisitConfirmed, self::VisitRescheduled,
            self::VisitCancelled, self::VisitCancelledWindow, self::VisitCancelledByVisitorWindow,
            self::VisitConfirmedByOwner /* TCK-2849 */,
            self::VisitAgencySuspended /* TCK-3603 */, self::VisitAgencyClosed /* TCK-3732 */,
            self::VisitNoShow /* TCK-2871 */ => 'visit_reminder',
            self::ReviewToModerate, self::ReviewReceived => 'review_received',
            self::MessageReceived, self::MessageGroupInvite, self::LeadReceived, self::LeadConvertedTwice => 'message_received',
            // TCK-2966 — l'interrupteur des messages : une mention est un message, et la sourdine (propre au
            // fil) n'est pas une préférence de canal.
            self::MessageMention => 'message_received',
            // TCK-3755 — la vie du fil, comme la carte qui a noté l'engagement (`message.received`).
            self::CommitmentRescheduled, self::CommitmentCancelled => 'message_received',
            // Un accusé de réception à un contact sans compte : ni compte, ni préférence.
            self::LeadAcknowledged => null,
            self::KycSubmitted, self::KycVerified, self::KycRejected, self::KycReopened, self::KycExpiringSoon => 'kyc_status_changed',
            // TCK-2783 — son propre interrupteur : le rappel d'une pièce n'est pas un verdict KYC.
            self::DocumentExpiringSoon => 'document_expiring',
            // TCK-2812 — la réponse au geste de la personne (« Tout télécharger ») : sans interrupteur.
            self::DocumentArchiveReady, self::DocumentArchiveFailed => null,
            // Une alerte de sécurité ne se désactive pas : c'est sa raison d'être.
            self::GovernanceRoleCapabilitiesChanged, self::GovernanceRoleAssigned, self::GovernanceAdminAdded, self::GovernanceDataExported,
            self::GovernanceIntegrationChanged, self::GovernanceApprovalThresholdChanged => null,
            self::MaintenanceCreated, self::MaintenanceQuoteRequested, self::MaintenanceQuoteSubmitted,
            self::MaintenanceQuoteApproved, self::MaintenanceQuoteRejected, self::MaintenanceQuoteReopened,
            self::MaintenanceAssignedByOwner, self::MaintenanceUnassignedByOwner,
            self::MaintenanceQuoteApprovedByOwner, self::MaintenanceQuoteRejectedByOwner => 'maintenance_status_changed',
            self::MaintenanceAssigned, self::MaintenanceAssignedScheduled, self::MaintenanceUnassigned, self::MaintenanceAccepted, self::MaintenanceDeclined, self::MaintenanceCompleted, self::MaintenanceConfirmed, self::MaintenanceContested, self::MaintenanceAutoClosed, self::MaintenanceCancelled, self::MaintenanceStepAcknowledged, self::MaintenanceStepAssigned, self::MaintenanceStepInProgress, self::MaintenanceStepCompleted, self::MaintenanceStepClosed, self::MaintenanceStepCancelled, self::MaintenanceStepAcknowledgedScheduled, self::MaintenanceStepAssignedScheduled, self::MaintenanceStepInProgressScheduled, self::MaintenanceQuoteAwaitingOwner, self::MaintenanceScheduleChanged, self::MaintenanceScheduleDropped, self::MaintenanceOwnerReminder, self::MaintenanceCancelledWithReason, self::MaintenanceStepCancelledWithReason, self::MaintenanceRescheduleRequested => 'maintenance_status_changed',
            self::RoleDelegationActivated, self::RoleDelegationActivatedDelegator,
            self::RoleDelegationExpired, self::RoleDelegationExpiredDelegator,
            self::RoleDelegationRevoked, self::RoleDelegationRevokedDelegator,
            self::BankStatementImported, self::BankStatementFinalized,
            self::PropertyApproved, self::PropertyApprovedOffline, self::PropertyApprovedOfflineOwner, self::PropertyRejected, self::ProspectMatchDigest,
            // TCK-782 — comme l'approbation et le refus : non désactivable.
            self::PropertySubmittedForReview,
            self::PropertyCalendarConflict, self::PropertyCalendarFeedFailing,
            self::LeaseSignatureRequested, self::LeaseSignatureRequestedAgain, self::LeaseSignedByParty, self::LeaseSignatureCompleted,
            // P355.05 — comme la fin de la signature en ligne, dont il tient lieu ; et la fin d'un brouillon.
            self::LeaseActivatedLandlord, self::LeaseDraftAbandoned,
            // TCK-3606 — comme le conflit d'un calendrier importé : un geste attendu, sans interrupteur.
            self::LeaseOverlapsConfirmedStays,
            // TCK-2913 — comme la signature du bail : un acte contractuel, sans interrupteur.
            self::InventorySignedPdfAvailable, self::InventorySignatureWithdrawn, self::InventoryDisputed, self::InventorySignatureRequested,
            // TCK-597 — le retrait d'une annonce et l'issue d'un signalement : non désactivables.
            self::ModerationPropertyHidden, self::ModerationPropertyRemoved,
            self::ModerationReportUpheld, self::ModerationReportDismissed,
            // TCK-593 — une somme à rembourser : l'admin ne peut pas s'en désabonner.
            self::PaymentDuplicate, self::PaymentDuplicateLateFee, self::PaymentDuplicatePlatform, self::PaymentDuplicateViaPlatform,
            self::PaymentDuplicateAgencyUnstaffed, self::PaymentDuplicateRefunded => null,
            // Angle 320 — de l'argent reçu ou rendu : aucun interrupteur ne porte ce mot.
            self::InvoiceRefunded => null,
            self::BookingPaymentRefundedLandlord => null,
            // P351.04, P351.09 — de même.
            self::LeasePaymentReceivedByLandlord, self::BookingPaymentReceivedByLandlord,
            self::BookingPaymentReturnedByLandlord, self::BookingPaymentAnnulledLandlord => null,
            // P351.07 — dit une fois : après l'activation, la commission ne se complète qu'une fois.
            self::LeaseCreatedByLandlord => null,
            self::BookingPaymentRefunded => null,
            self::PaymentDuplicateInvoiceCancelled => null,
            self::PaymentDuplicateBookingClosed => null,
            self::PaymentDuplicateBookingOverpaid => null,
            self::InvoicePaidOnlineStaff => null,
            self::InvoicePaidOnline => null,
            self::BookingPaymentReceivedStaff => null,
            self::BookingPaymentReceived => null,
            // TCK-2320 — de l'argent rendu après coup : on ne s'en désabonne pas.
            self::LeasePaymentRefunded, self::LeasePaymentRefundedLandlord, self::PlatformPayoutRefundedSincePaid => null,
            self::LeasePaymentLateFeeRefunded, self::LeasePaymentLateFeeRefundedLandlord => null,
            // TCK-3535 — l'écran de paiements promet cet avis : aucun interrupteur ne le démentirait.
            self::LeasePaymentScheduleIssued => null,
            // P345.04 — ce qui est dû a changé : on ne s'en désabonne pas.
            self::LeasePaymentAnnulled, self::LeasePaymentAnnulledLandlord,
            self::LeasePaymentWrittenOff, self::LeasePaymentWrittenOffLandlord => null,
            // P355.07 — une somme de plus à payer ; P355.01 à P355.03 — l'indemnité et la caution : sans interrupteur.
            self::LeasePaymentChargesAdded, self::LeasePaymentRegularizationAdded, self::LeasePaymentPenaltyAdded,
            self::LeaseExitPenaltyReceivedLandlord, self::LeaseExitPenaltyWaived,
            self::LeaseDepositRefundedLandlord, self::LeaseDepositRefundReversed => null,
            // TCK-3627 — dit une seule fois : un interrupteur coupé perdrait les loyers manquants.
            self::LeaseScheduleGap => null,
            // P345.02 — la fin d'un logement : aucun interrupteur ne la tait.
            self::LeaseEndedByPlatform => null,
            // TCK-594 — une sortie d'argent n'a pas d'interrupteur : l'approbateur, le payeur et le
            // bénéficiaire en sont toujours avisés, et un changement de destination est le signal
            // d'un détournement (ADR-0039 §6).
            self::PayoutAwaitingApproval, self::PayoutDue, self::PayoutProcessed, self::PayoutFailed,
            self::PayoutClawbackRecorded, self::PayoutClawbackRecordedLandlord,
            self::PayoutMethodAdded, self::PayoutMethodUpdated, self::PayoutMethodRemoved,
            self::PayoutThresholdRelaxRequested, self::OwnerStatementAvailable,
            self::ServiceProviderBillKeptOnReopen, self::ServiceProviderBillRejected, self::PlatformPayoutAwaitingApproval => null,
            // TCK-2661 — comme le reversement effectué : le bénéficiaire en est toujours avisé.
            self::CommissionPaid, self::CommissionReopened => null,
            // TCK-997 — comme le relevé de gérance : le bien décide à qui vont des loyers.
            self::PropertyAssignedToOwner, self::PropertyOwnerNotTransferred => null,
            self::InvitationReceived, self::InvitationReminder => null,
            // TCK-2609 — comme l'expiration de l'invitation (`InvitationExpiredNotification`) : une
            // demande d'un tiers qui attend un geste de l'invitant, non désactivable.
            self::InvitationRenewalRequested => null,
            // Un avis de sécurité : on ne s'en désabonne pas.
            self::AccountPhoneChanged => null,
            // TCK-2926 — un avis de sécurité, borné à un par 24 h et par membre : non désactivable.
            self::AccountTwoFactorReminder => null,
            // TCK-3602 — un avis de sécurité : on ne s'en désabonne pas.
            self::AccountSocialUnlinked => null,
            // TCK-3594 — un avis de sécurité : on ne s'en désabonne pas.
            self::AccountEmailReleased => null,
            // TCK-600 — avis de la plateforme sur le compte ou l'agence : non désactivables.
            self::ImpersonationEnded, self::AgencySuspended, self::AgencyReinstated, self::AgencySuspendedForClient /* TCK-3617 */,
            self::AccountBlocked, self::AccountReactivated, self::PropertyUnpublishedContactErased,
            self::PlatformOperatorRevoked => null,
            self::PlatformOperatorLevelChanged => null,
            // TCK-2164 — un portefeuille à passer avant l'effacement : non désactivable.
            self::AgencyMemberDeletionRequested => null,
            // TCK-2432 — une question de produit, pas un avis de sécurité : elle suit les préférences du titulaire.
            self::PropertySourceListingGone => 'property_availability_check',
            // TCK-2704 — la cloche de ces avis n'avait aucun interrupteur (canal `database` imposé,
            // celui de l'urgence « locked-on » dans `PreferenceResolver`) : elle n'en gagne pas.
            self::BoostEnded, self::PropertyProposed, self::AgencyUpgradeRequested,
            self::MaintenanceUrgentCreated, self::MaintenanceUrgentEscalated => null,
            // TCK-2985 — éteint par défaut (`PreferenceResolver::OPT_IN_EVENTS`).
            self::OwnerWeeklyDigest => 'owner_weekly_digest',
            self::AccountDeletionContested => null,
            self::ProviderCollaborationEndedByProvider, self::ProviderCollaborationEndedByAgency, self::ProviderCollaborationResumed => null,
        };
    }

    /**
     * Les paramètres du code et leur nature. Une valeur `text` ne porte qu'une donnée saisie
     * par un utilisateur (titre, nom, extrait), jamais une phrase de l'API.
     *
     * @return array<string, self::PARAM_*>
     */
    public function params(): array
    {
        return match ($this) {
            self::LeasePaymentDueSoon,
            self::LeasePaymentScheduleIssued => ['amount' => self::PARAM_MONEY, 'due_date' => self::PARAM_DATE, 'property' => self::PARAM_TEXT],
            self::LeasePaymentWrittenOff => ['amount' => self::PARAM_MONEY, 'due_date' => self::PARAM_DATE, 'property' => self::PARAM_TEXT],
            self::LeasePaymentWrittenOffLandlord => ['amount' => self::PARAM_MONEY, 'due_date' => self::PARAM_DATE, 'property' => self::PARAM_TEXT, 'tenant' => self::PARAM_PERSON],
            self::LeasePaymentChargesAdded, self::LeasePaymentRegularizationAdded, self::LeasePaymentPenaltyAdded => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT, 'due_date' => self::PARAM_DATE],
            self::LeasePaymentLateFeeRecorded => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT],
            self::LeasePaymentLateFeeReceivedLandlord => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT, 'tenant' => self::PARAM_PERSON],
            self::LeasePaymentAnnulled => ['amount' => self::PARAM_MONEY, 'paid_at' => self::PARAM_DATE, 'due_date' => self::PARAM_DATE, 'property' => self::PARAM_TEXT],
            self::LeasePaymentAnnulledLandlord => ['amount' => self::PARAM_MONEY, 'paid_at' => self::PARAM_DATE, 'due_date' => self::PARAM_DATE, 'property' => self::PARAM_TEXT, 'tenant' => self::PARAM_PERSON],
            self::LeasePaymentOverdue => ['amount' => self::PARAM_MONEY, 'days' => self::PARAM_COUNT, 'due_date' => self::PARAM_DATE, 'property' => self::PARAM_TEXT],
            self::LeasePaymentOverdueLandlord => ['amount' => self::PARAM_MONEY, 'days' => self::PARAM_COUNT, 'property' => self::PARAM_TEXT, 'tenant' => self::PARAM_PERSON],
            self::LeasePaymentOverdueDigest => ['count' => self::PARAM_COUNT, 'total' => self::PARAM_MONEY],
            self::LeasePaymentRecorded => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT],
            self::LeasePaymentReceivedLandlord, self::LeaseDepositReceivedLandlord, self::LeaseSalePaymentReceivedLandlord => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT, 'tenant' => self::PARAM_PERSON],
            self::LeasePaymentReceivedByLandlord => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT],
            self::LeasePaymentSettledOnline => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT],
            self::PaymentDuplicate, self::PaymentDuplicateLateFee, self::PaymentDuplicatePlatform, self::PaymentDuplicateViaPlatform,
            self::PaymentDuplicateRefunded => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT],
            self::PaymentDuplicateAgencyUnstaffed => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT, 'agency' => self::PARAM_TEXT],
            self::LeasePaymentRefunded => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT],
            self::LeasePaymentRefundedLandlord => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT, 'tenant' => self::PARAM_PERSON],
            self::LeasePaymentLateFeeRefunded => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT],
            self::LeasePaymentLateFeeRefundedLandlord => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT, 'tenant' => self::PARAM_PERSON],
            self::PlatformPayoutRefundedSincePaid => ['period' => self::PARAM_MONTH, 'reference' => self::PARAM_TEXT],
            self::PlatformPayoutAwaitingApproval => ['count' => self::PARAM_COUNT],
            self::InvoiceRefunded => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT, 'customer' => self::PARAM_PERSON],
            self::BookingPaymentRefundedLandlord => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'customer' => self::PARAM_PERSON],
            self::BookingPaymentReceivedByLandlord,
            self::BookingPaymentReturnedByLandlord => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::BookingPaymentAnnulledLandlord => ['amount' => self::PARAM_MONEY, 'paid_at' => self::PARAM_DATE, 'reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::BookingPaymentRefunded => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::PaymentDuplicateInvoiceCancelled => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT],
            self::PaymentDuplicateBookingOverpaid => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::PaymentDuplicateBookingClosed => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::InvoicePaidOnlineStaff => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT, 'customer' => self::PARAM_PERSON],
            self::InvoicePaidOnline => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT],
            self::BookingPaymentReceivedStaff => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'customer' => self::PARAM_PERSON],
            self::BookingPaymentReceived => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::BookingCreated, self::BookingConfirmed, self::BookingRejected,
            self::BookingCancelled => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'start_date' => self::PARAM_DATE, 'end_date' => self::PARAM_DATE],
            self::BookingConfirmedStakeholder => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::BookingRejectedStakeholder => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'reason_code' => self::PARAM_BOOKING_REJECTION_REASON],
            self::BookingRequestedUndated => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::BookingRecordedOnBehalf /* TCK-2579 */,
            self::BookingApplicationNotSelected /* TCK-2734 */ => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::BookingDossierPieceRequested /* TCK-2872 */ => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'piece' => self::PARAM_DOSSIER_PIECE, 'deadline' => self::PARAM_DATETIME /* TCK-3853 */],
            // TCK-2873 — le prix proposé et le dernier jour pour l'accepter ; la réponse du client.
            self::BookingCounterOfferReceived => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'amount' => self::PARAM_MONEY, 'valid_until' => self::PARAM_DATE],
            self::BookingCounterOfferAnswered => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'amount' => self::PARAM_MONEY, 'answer' => self::PARAM_COUNTER_OFFER_ANSWER],
            self::VisitReminder => ['property' => self::PARAM_TEXT, 'scheduled_at' => self::PARAM_DATETIME, 'window' => self::PARAM_TEXT],
            self::MessageReceived => ['sender' => self::PARAM_TEXT, 'excerpt' => self::PARAM_TEXT],
            // TCK-2966 — ceux de `MessageReceived`, rien de plus : l'extrait borné et le nom sans contact.
            self::MessageMention => ['sender' => self::PARAM_TEXT, 'excerpt' => self::PARAM_TEXT],
            self::CommitmentRescheduled => ['title' => self::PARAM_TEXT, 'due_at' => self::PARAM_DATETIME],
            self::CommitmentCancelled => ['title' => self::PARAM_TEXT],
            self::MessageGroupInvite => ['inviter' => self::PARAM_TEXT, 'subject' => self::PARAM_TEXT],
            // TCK-590 — de quoi RÉPONDRE : le message entier et le moyen de joindre (téléphone ·
            // e-mail). L'extrait de 80 caractères sans téléphone disait qu'on avait été contacté.
            self::LeadConvertedTwice => ['customer' => self::PARAM_TEXT, 'owner' => self::PARAM_PERSON],
            self::LeadReceived => ['name' => self::PARAM_TEXT, 'contact' => self::PARAM_TEXT, 'message' => self::PARAM_TEXT],
            // L'accusé ne recopie rien de ce que le visiteur a saisi : le bien, ou le nom de l'agent.
            self::LeadAcknowledged => ['about' => self::PARAM_TEXT],
            // `timezone` : le fuseau du destinataire, dans lequel `scheduled_at` est rendu — l'heure
            // d'une visite est toujours suivie de son fuseau (TCK-590, §6). Aucun texte libre du
            // visiteur, ni son message ni le nom qu'il a saisi (contrainte 4).
            self::VisitRequested => ['property' => self::PARAM_TEXT, 'scheduled_at' => self::PARAM_DATETIME, 'timezone' => self::PARAM_TEXT, 'contact' => self::PARAM_TEXT],
            // TCK-2502 — le JOUR (date seule, à Dakar) et la tranche ; aucune heure, elle est à fixer.
            self::VisitRequestedWindow => ['property' => self::PARAM_TEXT, 'date' => self::PARAM_DATE, 'window' => self::PARAM_VISIT_WINDOW, 'contact' => self::PARAM_TEXT],
            self::VisitCancelledWindow, self::VisitCancelledByVisitorWindow => ['property' => self::PARAM_TEXT, 'date' => self::PARAM_DATE, 'window' => self::PARAM_VISIT_WINDOW],
            self::VisitRescheduledByVisitor, self::VisitCancelledByVisitor,
            self::VisitConfirmed, self::VisitRescheduled, self::VisitCancelled => ['property' => self::PARAM_TEXT, 'scheduled_at' => self::PARAM_DATETIME, 'timezone' => self::PARAM_TEXT],
            // TCK-2849 — et le bailleur qui a confirmé.
            self::VisitConfirmedByOwner => ['property' => self::PARAM_TEXT, 'scheduled_at' => self::PARAM_DATETIME, 'timezone' => self::PARAM_TEXT, 'owner' => self::PARAM_PERSON],
            // TCK-2871 — le JOUR de la visite manquée, à Dakar (une visite à tranche n'a pas d'heure) ;
            // le lien public du bien en paramètre facultatif ({@see optionalParams()}).
            self::VisitAgencySuspended, self::VisitAgencyClosed => ['property' => self::PARAM_TEXT, 'scheduled_at' => self::PARAM_DATETIME],
            self::VisitNoShow => ['property' => self::PARAM_TEXT, 'date' => self::PARAM_DATE],
            self::KycSubmitted => ['agency' => self::PARAM_TEXT],
            self::KycVerified => [],
            self::KycRejected, self::KycReopened => ['reason' => self::PARAM_TEXT],
            self::KycExpiringSoon => ['expires_at' => self::PARAM_DATE],
            // TCK-2783 — `days_left` : les jours qui restent au jour de Dakar (60, 7, ou moins au rattrapage).
            self::DocumentExpiringSoon => ['document_name' => self::PARAM_TEXT, 'expires_at' => self::PARAM_DATE, 'days_left' => self::PARAM_COUNT],
            // TCK-2812 — sans paramètre : la cible ouvre le coffre, où l'archive se montre sous son dossier.
            // TCK-2916 — sauf l'archive des quittances (`receipts:all`, `receipts:lease:{id}`) : cible `receipts_archive`, la page des paiements.
            self::DocumentArchiveReady, self::DocumentArchiveFailed => [],
            // P164.04 (TCK-1808) — le code du rôle système (`agency_admin`), ou le nom d'un rôle créé,
            // que le repli de `role()` rend tel quel.
            self::GovernanceRoleCapabilitiesChanged => ['role' => self::PARAM_ROLE, 'actor' => self::PARAM_TEXT],
            // TCK-3507 — un rôle affecté à un membre ; `member` vide pour un profil sans compte.
            self::GovernanceRoleAssigned => ['role' => self::PARAM_ROLE, 'member' => self::PARAM_TEXT, 'actor' => self::PARAM_TEXT],
            self::GovernanceAdminAdded => ['member' => self::PARAM_TEXT, 'actor' => self::PARAM_TEXT],
            self::GovernanceDataExported, self::GovernanceApprovalThresholdChanged => ['actor' => self::PARAM_TEXT],
            self::GovernanceIntegrationChanged => ['provider' => self::PARAM_PROVIDER, 'actor' => self::PARAM_TEXT],
            self::RoleDelegationActivated => ['role' => self::PARAM_ROLE, 'ends_at' => self::PARAM_DATE],
            self::RoleDelegationExpired, self::RoleDelegationRevoked => ['role' => self::PARAM_ROLE],
            self::RoleDelegationActivatedDelegator, self::RoleDelegationExpiredDelegator,
            self::RoleDelegationRevokedDelegator => ['role' => self::PARAM_ROLE, 'beneficiary' => self::PARAM_PERSON],
            self::BankStatementImported => ['bank' => self::PARAM_TEXT, 'lines' => self::PARAM_COUNT],
            self::BankStatementFinalized => ['period_start' => self::PARAM_DATE, 'period_end' => self::PARAM_DATE, 'confirmed' => self::PARAM_COUNT, 'total' => self::PARAM_COUNT],
            self::MaintenanceCreated => ['property' => self::PARAM_TEXT, 'reference' => self::PARAM_TEXT],
            self::MaintenanceQuoteRequested, self::MaintenanceQuoteApproved,
            self::MaintenanceUnassigned, self::MaintenanceCompleted, self::MaintenanceConfirmed,
            self::MaintenanceCancelled, self::MaintenanceStepAcknowledged, self::MaintenanceStepAssigned,
            self::MaintenanceStepInProgress, self::MaintenanceStepCompleted, self::MaintenanceStepClosed,
            self::MaintenanceStepCancelled => ['request' => self::PARAM_TEXT],
            self::MaintenanceQuoteReopened, self::MaintenanceQuoteApprovedByOwner => ['request' => self::PARAM_TEXT],
            self::MaintenanceQuoteRejected, self::MaintenanceQuoteRejectedByOwner => ['request' => self::PARAM_TEXT, 'reason' => self::PARAM_TEXT],
            // TCK-2917 — le motif est la saisie de qui annule ; `slots`, le nombre de créneaux proposés.
            self::MaintenanceCancelledWithReason, self::MaintenanceStepCancelledWithReason => ['request' => self::PARAM_TEXT, 'reason' => self::PARAM_TEXT],
            self::MaintenanceRescheduleRequested => ['request' => self::PARAM_TEXT, 'slots' => self::PARAM_COUNT],
            self::MaintenanceQuoteSubmitted, self::MaintenanceQuoteAwaitingOwner, self::MaintenanceOwnerReminder => ['request' => self::PARAM_TEXT, 'amount' => self::PARAM_MONEY],
            self::MaintenanceAssignedByOwner => ['request' => self::PARAM_TEXT, 'provider' => self::PARAM_PERSON],
            self::MaintenanceUnassignedByOwner => ['request' => self::PARAM_TEXT],
            self::MaintenanceAssigned => ['request' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::MaintenanceAssignedScheduled => ['request' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'scheduled_at' => self::PARAM_DATETIME],
            self::MaintenanceAccepted => ['request' => self::PARAM_TEXT, 'provider' => self::PARAM_TEXT],
            self::MaintenanceDeclined => ['request' => self::PARAM_TEXT, 'provider' => self::PARAM_TEXT, 'reason' => self::PARAM_TEXT],
            self::MaintenanceContested => ['request' => self::PARAM_TEXT, 'comment' => self::PARAM_TEXT],
            self::MaintenanceAutoClosed => ['request' => self::PARAM_TEXT, 'days' => self::PARAM_COUNT],
            self::MaintenanceStepAcknowledgedScheduled, self::MaintenanceStepAssignedScheduled,
            self::MaintenanceStepInProgressScheduled,
            self::MaintenanceScheduleChanged, self::MaintenanceScheduleDropped => ['request' => self::PARAM_TEXT, 'scheduled_at' => self::PARAM_DATETIME],
            self::PropertyApproved, self::PropertyApprovedOffline, self::PropertyApprovedOfflineOwner => ['property' => self::PARAM_TEXT],
            self::PropertySubmittedForReview => ['property' => self::PARAM_TEXT],
            self::PropertyAssignedToOwner => ['property' => self::PARAM_TEXT],
            self::PropertyOwnerNotTransferred => ['property' => self::PARAM_TEXT, 'owner' => self::PARAM_TEXT],
            self::PropertyRejected => ['property' => self::PARAM_TEXT, 'reason' => self::PARAM_TEXT],
            self::PropertyCalendarConflict => ['property' => self::PARAM_TEXT, 'feed' => self::PARAM_TEXT, 'start_date' => self::PARAM_DATE, 'end_date' => self::PARAM_DATE],
            self::PropertyCalendarFeedFailing => ['property' => self::PARAM_TEXT, 'feed' => self::PARAM_TEXT],
            self::LeaseExitPenaltyReceivedLandlord, self::LeaseExitPenaltyWaived,
            self::LeaseDepositRefundReversed => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::LeaseDepositRefundedLandlord => ['amount' => self::PARAM_MONEY, 'reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'retained' => self::PARAM_MONEY, 'reason' => self::PARAM_TEXT],
            // P355.05 — `end_date` nul : un bail sans fin ; `rent` nul : une vente ({@see self::variant()}).
            self::LeaseActivatedLandlord => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'start_date' => self::PARAM_DATE, 'end_date' => self::PARAM_DATE, 'rent' => self::PARAM_MONEY],
            self::LeaseSignatureRequestedAgain, self::LeaseDraftAbandoned,
            self::LeaseSignatureRequested, self::LeaseSignatureCompleted => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::LeaseOverlapsConfirmedStays => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'count' => self::PARAM_COUNT, 'start_date' => self::PARAM_DATE, 'end_date' => self::PARAM_DATE],
            self::LeaseSignedByParty => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'signer' => self::PARAM_TEXT],
            // TCK-2913
            self::InventorySignatureRequested, self::InventoryDisputed, self::InventorySignatureWithdrawn, self::InventorySignedPdfAvailable => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            // TCK-2642
            self::LeaseRentReviewedLandlord, self::LeaseRentReviewedAgency => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'old' => self::PARAM_MONEY, 'new' => self::PARAM_MONEY, 'effective_date' => self::PARAM_DATE],
            // TCK-3753 — `end_date` nul : un bail sans fin ({@see self::unnamedParams()}).
            self::LeaseCreatedByLandlord => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT],
            self::LeaseRenewedAgency => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'start_date' => self::PARAM_DATE, 'end_date' => self::PARAM_DATE, 'old' => self::PARAM_MONEY, 'new' => self::PARAM_MONEY],
            self::LeaseRenewedLandlord => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'start_date' => self::PARAM_DATE, 'end_date' => self::PARAM_DATE, 'rent' => self::PARAM_MONEY],
            // TCK-3627 — `from` et `to` : le premier et le dernier mois sans loyer.
            self::LeaseEndedByPlatform => ['reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'effective_date' => self::PARAM_DATE],
            self::LeaseScheduleGap => ['count' => self::PARAM_COUNT, 'reference' => self::PARAM_TEXT, 'property' => self::PARAM_TEXT, 'from' => self::PARAM_MONTH, 'to' => self::PARAM_MONTH],
            self::PayoutAwaitingApproval, self::PayoutDue => ['reference' => self::PARAM_TEXT, 'amount' => self::PARAM_MONEY],
            // `transaction` et `destination` (forme masquée) valent « — » pour un paiement en espèces.
            self::PayoutProcessed => ['reference' => self::PARAM_TEXT, 'amount' => self::PARAM_MONEY, 'transaction' => self::PARAM_TEXT, 'destination' => self::PARAM_TEXT],
            self::CommissionReopened => ['amount' => self::PARAM_MONEY, 'reason' => self::PARAM_TEXT],
            self::CommissionPaid => ['count' => self::PARAM_COUNT, 'amount' => self::PARAM_MONEY],
            self::PayoutClawbackRecorded => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT, 'landlord' => self::PARAM_PERSON],
            self::PayoutClawbackRecordedLandlord => ['amount' => self::PARAM_MONEY, 'property' => self::PARAM_TEXT],
            self::PayoutFailed => ['reference' => self::PARAM_TEXT, 'amount' => self::PARAM_MONEY, 'reason' => self::PARAM_TEXT],
            self::PayoutMethodAdded, self::PayoutMethodUpdated, self::PayoutMethodRemoved => ['destination' => self::PARAM_TEXT],
            self::PayoutThresholdRelaxRequested => ['agency' => self::PARAM_TEXT],
            self::OwnerStatementAvailable => ['period' => self::PARAM_MONTH],
            self::ServiceProviderBillKeptOnReopen => ['reference' => self::PARAM_TEXT, 'amount' => self::PARAM_MONEY, 'request' => self::PARAM_TEXT],
            self::ServiceProviderBillRejected => ['reference' => self::PARAM_TEXT, 'amount' => self::PARAM_MONEY, 'request' => self::PARAM_TEXT, 'reason' => self::PARAM_TEXT],
            self::ReviewToModerate, self::ReviewReceived => ['subject' => self::PARAM_TEXT, 'rating' => self::PARAM_COUNT],
            self::ModerationPropertyHidden, self::ModerationPropertyRemoved => ['property' => self::PARAM_TEXT, 'reason_code' => self::PARAM_REASON_CODE, 'reason' => self::PARAM_TEXT],
            self::ModerationReportUpheld, self::ModerationReportDismissed => ['property' => self::PARAM_TEXT],
            // Le nom de l'agence seul, jamais un texte de l'invitant (vérification adverse m1).
            self::InvitationReceived, self::InvitationReminder => ['agency' => self::PARAM_TEXT, 'url' => self::PARAM_URL],
            // TCK-2609 — le contact invité est celui que l'invitant a saisi : il le lit en clair.
            self::InvitationRenewalRequested => ['invitee' => self::PARAM_TEXT, 'role' => self::PARAM_ROLE, 'url' => self::PARAM_URL],
            // Aucun paramètre : ni l'ancien ni le nouveau numéro dans un SMS adressé à l'ancien.
            self::AccountPhoneChanged => [],
            // TCK-2926 — l'agence qui le demande.
            self::AccountTwoFactorReminder => ['agency' => self::PARAM_TEXT],
            self::AccountSocialUnlinked => [],
            self::AccountEmailReleased => [],
            self::ProspectMatchDigest => ['properties' => self::PARAM_COUNT, 'prospects' => self::PARAM_COUNT],
            // TCK-600 — le motif est la saisie d'un opérateur, jamais une phrase de l'API.
            self::ImpersonationEnded => ['operator' => self::PARAM_TEXT, 'reason' => self::PARAM_TEXT, 'started_at' => self::PARAM_DATETIME, 'ended_at' => self::PARAM_DATETIME],
            self::AgencySuspended, self::AgencyReinstated => ['agency' => self::PARAM_TEXT, 'reason' => self::PARAM_TEXT],
            self::AgencySuspendedForClient => ['agency' => self::PARAM_TEXT],
            self::AccountBlocked, self::AccountReactivated => ['reason' => self::PARAM_TEXT],
            self::PropertyUnpublishedContactErased => ['property' => self::PARAM_TEXT, 'reference' => self::PARAM_TEXT, 'url' => self::PARAM_URL],
            self::AgencyMemberDeletionRequested => [
                'member' => self::PARAM_TEXT, 'scheduled_for' => self::PARAM_DATE,
                'tasks' => self::PARAM_COUNT, 'visits' => self::PARAM_COUNT, 'maintenance' => self::PARAM_COUNT,
                'responsible_properties' => self::PARAM_COUNT, 'held_properties' => self::PARAM_COUNT,
                'collaborations' => self::PARAM_COUNT, 'customers' => self::PARAM_COUNT,
                // TCK-2170 (P204.04)
                'contact_leads' => self::PARAM_COUNT,
                // TCK-3301 (P275.08)
                'owner_referents' => self::PARAM_COUNT, 'url' => self::PARAM_URL,
            ],
            self::PlatformOperatorRevoked => ['operator' => self::PARAM_TEXT, 'reason' => self::PARAM_TEXT],
            // TCK-3081 — `from` et `to` sont des codes de niveau (`support`, `super_admin`), rendus comme un rôle.
            self::PlatformOperatorLevelChanged => ['operator' => self::PARAM_TEXT, 'from' => self::PARAM_ROLE, 'to' => self::PARAM_ROLE, 'reason' => self::PARAM_TEXT],
            self::PropertySourceListingGone => ['property' => self::PARAM_TEXT],
            // TCK-2704
            self::BoostEnded, self::PropertyProposed => ['property' => self::PARAM_TEXT],
            self::MaintenanceUrgentCreated, self::MaintenanceUrgentEscalated => ['title' => self::PARAM_TEXT],
            self::AgencyUpgradeRequested => ['agency' => self::PARAM_TEXT],
            self::ProviderCollaborationEndedByProvider => ['provider' => self::PARAM_PERSON, 'agency' => self::PARAM_TEXT],
            self::ProviderCollaborationEndedByAgency => ['agency' => self::PARAM_TEXT],
            self::ProviderCollaborationResumed => ['agency' => self::PARAM_TEXT],
            self::AccountDeletionContested => ['member' => self::PARAM_PERSON, 'scheduled_for' => self::PARAM_DATE],
            // TCK-2985 — des nombres et des totaux, rien de nominatif d'un locataire.
            self::OwnerWeeklyDigest => [
                'agency' => self::PARAM_TEXT,
                'paid_count' => self::PARAM_COUNT, 'paid_total' => self::PARAM_MONEY,
                'late_count' => self::PARAM_COUNT, 'late_total' => self::PARAM_MONEY,
                'maintenance_opened' => self::PARAM_COUNT, 'maintenance_closed' => self::PARAM_COUNT,
                'visits' => self::PARAM_COUNT,
            ],
        };
    }

    /**
     * Les paramètres FACULTATIFS : absents, la variante de clé sans eux s'applique. Le lien de
     * paiement d'une échéance (rempli par TCK-602) a sa variante `<surface>_link`.
     *
     * @return array<string, self::PARAM_*>
     */
    public function optionalParams(): array
    {
        return match ($this) {
            // TCK-2706 — `rent` et `charges` : le détail d'une relance qui fusionne loyer et charges du
            // même jour (TCK-2679), et `charges_url` le lien des charges ({@see variant()}).
            self::LeasePaymentDueSoon, self::LeasePaymentOverdue => [
                'payment_url' => self::PARAM_URL,
                'rent' => self::PARAM_MONEY,
                'charges' => self::PARAM_MONEY,
                'charges_url' => self::PARAM_URL,
                self::NATURE => self::PARAM_PAYMENT_KIND,
            ],
            self::LeasePaymentOverdueLandlord => ['rent' => self::PARAM_MONEY, 'charges' => self::PARAM_MONEY, self::NATURE => self::PARAM_PAYMENT_KIND],
            // TCK-4058 — charges, régularisation, pénalité, caution : le texte du loyer les nommait « loyer ».
            self::LeasePaymentReceivedLandlord, self::LeasePaymentRefunded, self::LeasePaymentRefundedLandlord => [self::NATURE => self::PARAM_PAYMENT_KIND],
            // P355.08 — la pénalité de retard abandonnée avec l'échéance ({@see variant()}).
            self::LeasePaymentWrittenOff, self::LeasePaymentWrittenOffLandlord => ['late_fee' => self::PARAM_MONEY],
            // Le lien `/pay/{jeton}` sert la quittance : jamais tronqué.
            self::LeasePaymentSettledOnline => ['receipt_url' => self::PARAM_URL],
            // TCK-1002 — la quittance d'un paiement enregistré par l'agence, même lien.
            self::LeasePaymentRecorded => ['receipt_url' => self::PARAM_URL],
            // TCK-2871 — la page publique du bien, où « Demander une visite » existe : absente quand le
            // bien n'est plus public (le texte sans lien, variante de base).
            self::VisitNoShow => ['url' => self::PARAM_URL],
            // TCK-2874 (ADR-0110 § 7) — le motif codé et la précision du personnel : absents d'un
            // refus d'avant ou sans motif (le texte de base, sans « Motif : »).
            // TCK-3619 — `contact_reason` : le motif codé seul, vers un client sans compte (variante `contact`).
            // TCK-4026 — le motif partagé d'une annulation, à un client avec compte.
            self::BookingCancelled => ['reason' => self::PARAM_TEXT, self::AUTEUR => self::PARAM_PARTY],
            // TCK-4074 — qui a fait le geste ; absent d'un avis d'avant, ou d'un geste du système.
            self::MaintenanceCancelled, self::MaintenanceCancelledWithReason, self::MaintenanceStepCancelled,
            self::MaintenanceStepCancelledWithReason, self::MaintenanceCompleted, self::MaintenanceConfirmed,
            self::MaintenanceContested, self::InventoryDisputed,
            self::CommitmentRescheduled, self::CommitmentCancelled => [self::AUTEUR => self::PARAM_PARTY],
            self::BookingRejected => ['reason_code' => self::PARAM_BOOKING_REJECTION_REASON, 'message' => self::PARAM_TEXT, 'contact_reason' => self::PARAM_BOOKING_REJECTION_REASON],
            default => [],
        };
    }

    /**
     * P164.06 (TCK-1472) — les paramètres dont l'absence (nul ou vide) fait choisir la variante
     * `<surface>_unnamed` : la phrase existante privée du nom, au lieu de « — ».
     *
     * @return list<string>
     */
    public function unnamedParams(): array
    {
        return match ($this) {
            self::BankStatementImported => ['bank'],
            self::GovernanceRoleCapabilitiesChanged => ['role'],
            self::GovernanceRoleAssigned => ['member'],
            // TCK-2717 — le contact du visiteur, retiré de l'avis au bailleur d'un bien d'agence quand la
            // visite est née avec une fiche (`VisitNotifier::params`) : la phrase sans lui, pas « — ».
            self::VisitRequested, self::VisitRequestedWindow => ['contact'],
            // TCK-3753 — un bail renouvelé sans date de fin.
            self::LeaseRenewedLandlord, self::LeaseRenewedAgency, self::LeaseActivatedLandlord => ['end_date'],
            // P351.05 — un refus sans motif codé.
            self::BookingRejectedStakeholder => ['reason_code'],
            // P355.07 — une ligne sans date d'échéance.
            self::LeasePaymentChargesAdded, self::LeasePaymentRegularizationAdded, self::LeasePaymentPenaltyAdded => ['due_date'],
            // P355.03 — une caution rendue sans retenue.
            self::LeaseDepositRefundedLandlord => ['reason'],
            // TCK-3853 — une demande que rien ne fait expirer.
            self::BookingDossierPieceRequested => ['deadline'],
            // TCK-4020 — un retrait sans motif de la liste.
            self::ModerationPropertyHidden, self::ModerationPropertyRemoved => ['reason_code'],
            default => [],
        };
    }

    /**
     * TCK-602 (VERIF-602 M2, ADR-0051 §1) — les paramètres qui portent un LIEN PORTEUR (`/pay/{jeton}`) :
     * qui le détient paie l'échéance et lit sa quittance. Il ne part que par un canal sortant vers
     * un contact SANS compte, et n'est jamais persisté : `NotificationService` le retire de tout
     * envoi à un compte (cloche, `app_notifications`), et chiffre la notification mise en file qui le
     * porte.
     *
     * @return list<string>
     */
    public function bearerParams(): array
    {
        return match ($this) {
            // TCK-2706 — le lien des charges d'une relance fusionnée est un lien porteur comme l'autre.
            self::LeasePaymentDueSoon, self::LeasePaymentOverdue => ['payment_url', 'charges_url'],
            self::LeasePaymentSettledOnline, self::LeasePaymentRecorded => ['receipt_url'],
            default => [],
        };
    }

    /**
     * TCK-2706 (voie 2 du porteur, 2026-11-11) — la VARIANTE de texte que les paramètres désignent :
     * `rent_charges` quand une relance porte le loyer ET les charges d'un même jour (`rent`, `charges`),
     * `charges` quand elle ne porte que les charges ; `null` sinon (le texte de loyer d'aujourd'hui,
     * inchangé). Le rendu cherche `<surface>_<variante>[_link]` avant `<surface>[_link]`, et un envoi
     * WhatsApp hors fenêtre cherche le gabarit de `<code>.<variante>`, qui n'existe pas : il retombe
     * sur le SMS plutôt que d'envoyer le gabarit du loyer seul.
     *
     * TCK-3619 — `contact` : le refus d'une demande annoncé à un client sans compte, dont le SMS dit le motif
     * codé ; celui d'un compte ne le dit pas, l'e-mail et la cloche le portent.
     *
     * TCK-4074 — `by` : l'avis dit quelle partie a fait le geste.
     *
     * TCK-4058 — `kind` : l'échéance n'est ni un loyer ni ses charges, le texte la nomme.
     *
     * @param  array<string, mixed>  $params
     */
    public function variant(array $params): ?string
    {
        if (array_key_exists(self::AUTEUR, $this->optionalParams())) {
            return in_array($params[self::AUTEUR] ?? null, self::PARTIES, true) ? self::AUTEUR : null;
        }
        if (array_key_exists(self::NATURE, $this->optionalParams()) && in_array($params[self::NATURE] ?? null, self::NATURES, true)) {
            return self::NATURE;
        }
        if ($this === self::BookingRejected) {
            return is_string($params['contact_reason'] ?? null) ? 'contact' : null;
        }
        // P355.08 — la pénalité abandonnée avec l'échéance ; P355.05 — une vente, sans fin ni loyer.
        if (in_array($this, [self::LeasePaymentWrittenOff, self::LeasePaymentWrittenOffLandlord], true)) {
            return is_array($params['late_fee'] ?? null) ? 'late_fee' : null;
        }
        if ($this === self::LeaseActivatedLandlord) {
            return is_array($params['rent'] ?? null) ? null : 'sale';
        }
        if (! in_array($this, [self::LeasePaymentDueSoon, self::LeasePaymentOverdue, self::LeasePaymentOverdueLandlord], true)
            || ! is_array($params['charges'] ?? null)) {
            return null;
        }

        return is_array($params['rent'] ?? null) ? 'rent_charges' : 'charges';
    }

    /**
     * TCK-2706 — les paramètres facultatifs qui n'existent que dans une variante ({@see variant()}) :
     * aucun gabarit WhatsApp du code ne les porte, puisque la variante n'a pas de gabarit.
     *
     * @return list<string>
     */
    public function variantParams(): array
    {
        return match ($this) {
            self::LeasePaymentDueSoon, self::LeasePaymentOverdue => ['rent', 'charges', 'charges_url', self::NATURE],
            self::LeasePaymentOverdueLandlord => ['rent', 'charges', self::NATURE],
            self::LeasePaymentReceivedLandlord, self::LeasePaymentRefunded, self::LeasePaymentRefundedLandlord => [self::NATURE],
            self::BookingRejected => ['contact_reason'],
            self::LeasePaymentWrittenOff, self::LeasePaymentWrittenOffLandlord => ['late_fee'],
            default => array_key_exists(self::AUTEUR, $this->optionalParams()) ? [self::AUTEUR] : [],
        };
    }

    /**
     * Le paramètre qui accorde le texte (`trans_choice`), s'il y en a un.
     */
    public function pluralParam(): ?string
    {
        return match ($this) {
            self::LeasePaymentOverdue, self::LeasePaymentOverdueLandlord => 'days',
            self::LeasePaymentOverdueDigest, self::LeaseScheduleGap => 'count',
            self::CommissionPaid => 'count',
            self::BankStatementImported => 'lines',
            default => null,
        };
    }

    /** Le code peut partir sur WhatsApp ou SMS. */
    public function mobile(): bool
    {
        return match ($this) {
            self::LeasePaymentDueSoon, self::LeasePaymentOverdue, self::LeasePaymentOverdueLandlord,
            self::LeasePaymentSettledOnline,
            // TCK-1002 — vers un contact sans compte seulement : l'envoi à un compte retient le
            // canal mobile (`LeasePaymentService::markPaid`, `$mobileBorne = false`).
            self::LeasePaymentRecorded,
            // TCK-2320 (P39.07) — le remboursement de ce qu'une quittance couvrait : vers un contact
            // sans compte, ou le numéro de la fiche (TCK-1493). Sans préférence, aucun canal mobile
            // vers un compte.
            self::LeasePaymentRefunded,
            // P345.02 — il doit quitter le logement : joint par tous les moyens.
            self::LeaseEndedByPlatform,
            // P345.04 — un geste humain de l'agence, joint comme le remboursement.
            self::LeasePaymentWrittenOff,
            self::LeaseExitPenaltyWaived, // P355.02
            self::LeasePaymentAnnulled,
            // P355.08 — vers un contact sans compte seulement, comme le loyer enregistré.
            self::LeasePaymentLateFeeRecorded,
            // TCK-2793 — de même pour la pénalité payée seule.
            self::LeasePaymentLateFeeRefunded,
            self::VisitReminder,
            // TCK-590 (contrainte 4) — un SMS ne suit qu'un geste humain de l'agence, jamais le
            // dépôt d'une demande par un tiers ; il est borné au point d'envoi (`VisitNotifier`).
            self::VisitConfirmed, self::VisitRescheduled, self::VisitCancelled, self::VisitCancelledWindow,
            // TCK-2871 — « Absent » est un geste humain de l'agence, borné au point d'envoi comme les autres.
            self::VisitNoShow,
            // TCK-3603 — il prend la place du rappel, par les mêmes canaux.
            self::VisitAgencySuspended, self::VisitAgencyClosed,
            // TCK-589 — le lien d'une invitation adressée à un NUMÉRO (geste humain de l'agence,
            // borné par numéro au point d'envoi) et l'avis à l'ancien numéro remplacé : leur
            // destinataire est un contact sans compte qu'on ne joint que par là. Sans préférence
            // (`preferenceEvent()` null), ils n'ouvrent aucun canal mobile vers un compte.
            self::InvitationReceived, self::InvitationReminder, self::AccountPhoneChanged, self::AccountEmailReleased,
            self::BookingConfirmed, self::BookingRejected, self::BookingCancelled => true,
            // TCK-2734 — comme le refus : la fin de sa demande, conséquence d'un geste de l'agence.
            self::BookingApplicationNotSelected => true,
            // TCK-2872 — un geste humain de l'agence (« Demander »), borné à une fois par pièce et par 24 h.
            self::BookingDossierPieceRequested => true,
            // TCK-2873 — un geste humain de l'agence, vers le client qui doit y répondre avant sa validité.
            self::BookingCounterOfferReceived => true,
            // TCK-2579 — un geste humain de l'agence, vers un client qui peut n'avoir que le
            // téléphone de sa fiche ; la limite horaire par numéro du canal le borne.
            self::BookingRecordedOnBehalf => true,
            default => false,
        };
    }

    /**
     * TCK-1350 (P88.04) — les codes qui atteignent encore un compte bloqué ou supprimé : ceux qui
     * lui annoncent l'état du compte lui-même. Tout autre code se tait pour lui (un compte qui ne
     * peut ouvrir aucune session ne peut agir sur rien de ce qu'on lui annonce). La fin d'une
     * consultation de son compte par la plateforme en est : le blocage la clôt, et le titulaire en
     * est prévenu (`ImpersonationLifecycleTest`).
     */
    public function reachesUnreachableAccount(): bool
    {
        return in_array($this, [self::AccountBlocked, self::AccountReactivated, self::ImpersonationEnded], true);
    }

    /**
     * Le code peut viser un contact sans compte : transactionnel seulement (exécution du bail,
     * demande de visite, lien d'une invitation adressée à un numéro — TCK-589). Jamais un
     * message non transactionnel (ADR-0032 §3).
     */
    public function reachesContacts(): bool
    {
        return match ($this) {
            self::LeasePaymentDueSoon, self::LeasePaymentOverdue, self::VisitReminder,
            // TCK-602 — la quittance d'une échéance payée en ligne : transactionnel.
            self::LeasePaymentSettledOnline,
            // TCK-1002 — et celle d'une échéance enregistrée payée par l'agence.
            self::LeasePaymentRecorded,
            // TCK-2320 — et le remboursement de cette échéance par le fournisseur.
            self::LeasePaymentRefunded,
            // P345.02 — transactionnel : la fin de son bail.
            self::LeaseEndedByPlatform,
            // P345.04 — et l'abandon de cette échéance.
            self::LeasePaymentWrittenOff,
            self::LeaseExitPenaltyWaived, // P355.02 — et de l'indemnité de départ.
            self::LeasePaymentLateFeeRecorded, // P355.08
            self::LeasePaymentAnnulled,
            // TCK-2793 — et celui de sa pénalité payée seule.
            self::LeasePaymentLateFeeRefunded,
            // P352.02 — et le trop-payé rendu par le fournisseur.
            self::PaymentDuplicateRefunded,
            self::InvitationReceived, self::InvitationReminder,
            self::AccountPhoneChanged, self::AccountEmailReleased,
            self::VisitConfirmed, self::VisitRescheduled, self::VisitCancelled, self::VisitCancelledWindow,
            self::VisitAgencySuspended /* TCK-3603 : transactionnel, sa visite n'est pas assurée */,
            self::VisitAgencyClosed /* TCK-3732 : de même */,
            self::AgencySuspendedForClient /* TCK-3617 : transactionnel, son dossier est figé */,
            self::VisitNoShow /* TCK-2871 : transactionnel, la suite de sa visite */,
            self::LeadAcknowledged => true,
            // TCK-2579 — transactionnel : une demande enregistrée en son nom, qu'il peut annuler.
            self::BookingRecordedOnBehalf,
            // TCK-3619 — et ce que cette demande devient.
            self::BookingConfirmed, self::BookingRejected, self::BookingCancelled => true,
            default => false,
        };
    }

    /** L'événement de {@see EditableNotificationEvents} dont un gabarit actif l'emporte. */
    public function templateEvent(): ?string
    {
        return match ($this) {
            self::BookingConfirmed => 'booking_confirmed',
            // P98.04 (TCK-1168) — « Paiement reçu » couvre la quittance en ligne : mêmes paramètres,
            // même préférence, et son titre est déjà « Paiement reçu ».
            self::LeasePaymentRecorded, self::LeasePaymentSettledOnline => 'payment_received',
            self::MaintenanceCreated => 'maintenance_created',
            default => null,
        };
    }

    /**
     * Les événements de préférence qu'au moins un code mobile commande.
     *
     * @return list<string>
     */
    public static function mobileEvents(): array
    {
        $events = [];
        foreach (self::cases() as $code) {
            if ($code->mobile() && $code->preferenceEvent() !== null) {
                $events[$code->preferenceEvent()] = true;
            }
        }

        return array_keys($events);
    }
}
