<?php

/*
|--------------------------------------------------------------------------
| API business errors (TCK-588, ADR-0032)
|--------------------------------------------------------------------------
| Une erreur métier est un CODE (`abort_code(403, 'payout.landlord_not_in_agency')`) et ce
| message, rendu dans la langue négociée de la requête. `http.*` couvre toute autre
| HttpException (policy, modèle introuvable, `abort(403)` nu) : bootstrap/app.php.
| Mêmes clés et mêmes placeholders en fr, en et wo : tests/Unit/Lang/LangGroupParityTest.php.
*/

return [
    'account_deletion' => [
        'already_executed' => 'Deletion has already been executed.',
        'grace_expired' => 'The cancellation window has expired.',
        'has_obligations' => 'This account still has open commitments (leases, instalments, invoices, bookings or payouts): they must be settled before erasure.',
        'no_channel' => 'First add an email address or a phone number to your profile: we will send the code there.',
        'step_up_obligations' => 'Your account still has open commitments: settle them, then request a code again.',
    ],
    'activity_log' => [
        'export_too_large' => 'Too many rows to export: narrow the filters.',
        'export_needs_email' => 'This export exceeds 5,000 rows: it is prepared and then sent by e-mail. Add an e-mail address to your account, or narrow the filters.',
        'export_link_invalid' => 'Expired or invalid link.',
        'date_range_inverted' => 'date_from must be before or equal to date_to.',
        'date_range_too_long' => 'Date range must not exceed 1 year.',
    ],
    'agency' => [
        // TCK-2937 (ADR-0125) — l'agence ouverte depuis l'orientation.
        'already_admin' => 'You already manage an agency: use its space.',
        'ninea_taken' => 'This NINEA is already held by another agency.',
        'phone_unverified' => 'Verify your phone number first to open an agency.',
        'unverified_publication' => 'Your agency must be verified by our team before a property can go online.',
        'active_profile_missing' => 'No active agency profile.',
        'admin_email_taken' => 'An account already exists with this administrator email.',
        'admin_phone_taken' => 'An account already exists with this verified manager phone number.',
        'context_missing' => 'No active agency.',
        'currency_locked' => 'The agency\'s currency cannot be changed.',
        'id_required' => 'The agency must be specified.',
        'individual_no_custom_roles' => 'Individual agencies don\'t have custom roles.',
        'individual_no_owner_invites' => 'Individual agencies cannot invite owners.',
        'individual_no_team' => 'Individual agencies don\'t have a team to manage.',
        'kyc_not_verified' => 'The agency KYC must be verified before the agency can be verified.',
        // TCK-3738 (P318.06) — rouvrir une agence fermée, puis lui nommer un administrateur.
        'not_closed' => 'This agency is not closed.',
        'reopen_kyc_not_verified' => 'The agency\'s verification file is no longer valid: it reopens through a new decision on that file.',
        'not_active' => 'This agency is not active: reopen it first.',
        'has_administrator' => 'This agency already has an administrator, who can appoint the others.',
        'not_suspended' => 'This agency is not suspended.',
        'reinstate_first' => 'This agency is suspended: lift the suspension first, with a reason.',
        'staff_only' => 'This data is reserved for the agency\'s staff.',
        'standard_only' => 'This feature is reserved for standard agencies.',
        'suspended' => 'This agency is suspended: its data can still be read and exported, but nothing can be changed.',
        // TCK-3617 (P295.05) — le même refus, dit à qui n'est pas de l'agence.
        'suspended_tiers' => 'The agency handling this file is suspended: this action is unavailable while the suspension lasts. You can still view the file, pay online what is due, cancel your visit or booking, and give your notice.',
    ],
    'agency_member' => [
        'already_in_other_agency' => 'This user already belongs to another agency.',
        'cannot_remove_last_admin' => 'Cannot remove the last agency admin of the agency.',
        'cannot_remove_primary_admin' => 'Cannot remove the primary admin of the agency.',
        'not_in_agency' => 'This user is not a member of this agency.',
        'not_staff' => 'Only an agent or an administrator of the agency can be removed from the team; a landlord is not part of it.',
        'portfolio_not_empty' => 'This member still holds a portfolio: hand it over, or confirm the removal without a successor.',
        'handover_conflict' => 'This member\'s portfolio changed during the handover: nothing was transferred, run it again.',
        'user_not_found_by_email' => 'No active user was found for this email address.',
    ],
    'agency_role' => [
        'capability_not_held' => 'You can only grant permissions that you hold yourself.',
        'clone_type_mismatch' => 'The source role does not target the same profile type.',
        'in_use' => 'This role is still assigned: reassign the profiles before deleting it.',
        'last_administrator' => 'Last administrator of the agency: this role would remove their role management, and nobody could give it back.',
        'not_clonable' => 'This role cannot be cloned.',
        'other_agency' => 'This role belongs to another agency.',
        'own_assignment' => 'You cannot change your own role in the agency.',
        'own_role' => 'You cannot change the role you hold.',
        'platform_capability' => 'Capability reserved for the platform: :capabilities. No agency role can hold it.',
        'profile_type_mismatch' => 'This role does not target the same profile type.',
    ],
    'agency_upgrade' => [
        // TCK-1003 — l'approbation d'une demande de passage exige un dossier KYC vérifié.
        'kyc_not_verified' => 'The agency KYC dossier must be verified before its upgrade to a professional agency can be approved.',
        // TCK-2681 — the upgrade plan (billing.upgrade_plan_code) is missing or retired.
        'plan_unavailable' => 'The pro upgrade plan is missing or retired: reactivate it before approving.',
        // TCK-2730 — the open subscription carries a negotiated fee or quotas: the upgrade would close it without carrying them over.
        'subscription_has_overrides' => 'This agency\'s current subscription carries overrides (fee or quotas): remove them before approving its switch to a professional agency.',
        // TCK-3080 — « Relancer pour le KYC » d'une demande de passage.
        'kyc_already_verified' => 'This agency\'s KYC dossier is already verified: there is nothing to follow up.',
        'not_pending' => 'This upgrade request has already been decided.',
        'remind_too_soon' => 'A reminder was already sent less than 24 hours ago.',
    ],
    'agent_absence' => [
        'overlaps' => 'An absence of this member is already scheduled or ongoing over this period.',
        // TCK-2666 — modifier une absence terminée ou révoquée.
        'closed' => 'This absence has ended or been revoked: it can no longer be changed.',
    ],
    'agent_handover' => [
        'member_not_staff' => 'A handover only applies to an agent or an administrator of the agency; a landlord is not handed over.',
    ],
    'ai' => [
        'eval' => [
            'already_running' => 'An evaluation of this candidate is already running for this role.',
            'job_failed' => 'The evaluation failed: the worker interrupted it before it finished.',
            'job_lost' => 'The evaluation was lost: its worker stopped before writing a result.',
            'no_cases' => 'This role has no evaluation case set.',
            'no_provider' => 'No AI provider is selectable: set a key first.',
            'suite_already_running' => 'A full evaluation is already running.',
        ],
        'evaluation_below_baseline' => 'This model was evaluated below the baseline: give a reason to assign it anyway.',
        'evaluation_usage_disabled' => 'This usage is turned off: turn it back on to evaluate a model.',
        'model_in_use' => 'This model is still in use. Chains in the database: :roles. Forced models: :usages. Configuration fallback chains: :fallback_roles.',
        'model_kind_mismatch' => 'This model does not do what this role needs: pick another one, or correct its type in the catalogue.',
        'model_not_in_config' => 'This model has no configuration entry: it can be withdrawn, not deleted.',
        'model_unpriced' => 'This model has no price: it cannot be assigned.',
        'no_text_model' => 'Add a text model to test this connection.',
        'provider_host_not_allowed' => 'The address of this provider is not on an accepted host.',
        'provider_key_missing' => 'No key is configured for this provider.',
        'provider_redirected' => 'This provider answered with a redirect: the request was not sent again.',
        'provider_role_mismatch' => 'This provider does not serve this role: embeddings, transcription and text do not mix, and only a provider that transcribes serves transcription.',
        'provider_unreachable' => 'Nothing is sent to this provider: training opt-out not declared, or address not accepted.',
        'provider_unknown' => 'Unknown AI provider.',
        'role_unknown' => 'Unknown AI role.',
        'usage_unknown' => 'Unknown AI usage.',
    ],
    'alert_rule' => [
        'event_unknown' => 'Event removed: this rule will no longer fire, so it cannot be tested.',
    ],
    // TCK-3054 — la relance d'une annonce.
    'announcement' => [
        'not_stopped' => 'Only a stopped announcement can be resumed.',
    ],
    'auth' => [
        'account_blocked' => 'This account is blocked.',
        'insufficient_privileges' => 'Insufficient privileges.',
        'oauth_email_taken' => 'An account already exists with this email address. Sign in with your email, or reset your password.',
        'oauth_not_configured' => 'This sign-in provider is not configured.',
        'oauth_state_invalid' => 'The sign-in has expired or is invalid. Start again.',
        'super_admin_required' => 'Access reserved for super administrators.',
        'unauthenticated' => 'You must be signed in.',
    ],
    'booking' => [
        // TCK-2734 (décision 7 du porteur, 2026-11-12 : le bail libère le bien à son envoi en signature)
        'application_already_accepted' => 'Another application has already been accepted for this property: cancel it, or send its lease for signature, before accepting a second one.',
        'cannot_cancel' => 'This booking cannot be cancelled in its current state.',
        'cannot_expire' => 'This booking cannot be expired: it must be pending.',
        // TCK-2873 (ADR-0110 § 5)
        'counter_offer_expired' => 'This counter-offer has expired: it can no longer be accepted or declined.',
        'counter_offer_not_allowed' => 'Only a pending purchase offer can receive a counter-offer.',
        'counter_offer_customer_without_account' => 'This customer has no account and could not answer a counter-offer.',
        'counter_offer_not_open' => 'This counter-offer no longer awaits an answer: it was replaced, already answered, or the offer is no longer pending.',
        // TCK-2579
        'customer_required' => 'A booking recorded by the agency must name a customer.',
        'dates_overlap' => 'Another confirmed booking already covers these dates on this property.',
        'dates_unavailable' => 'These dates are not available for this property.',
        // TCK-2872 (ADR-0110 § 2)
        'dossier_closed' => 'This request is closed: its file can still be read, but no longer accepts documents or requests.',
        'dossier_not_found' => 'This booking has no file: only an application and an offer have one.',
        'dossier_piece_not_found' => 'This document is not part of the file of this request.',
        'dossier_piece_received' => 'This document has already been received: there is nothing to request.',
        'dossier_request_throttled' => 'This document was already requested less than 24 hours ago.',
        'expire_race' => 'The booking status changed in the meantime. Reload the page.',
        // TCK-2870 (ADR-0110 § 1)
        'field_not_for_kind' => 'This field does not belong to this kind of request: an application states its term, an offer its financing, deadline and conditions, a stay neither.',
        // TCK-2893 (ADR-0110 § 3)
        'guarantor_already_attached' => 'This guarantor is already attached to this request.',
        'guarantor_not_attached' => 'This guarantor is not attached to this request.',
        'guarantor_not_for_kind' => 'Only an application or an offer can have a guarantor.',
        // TCK-2579
        'kind_mismatch' => 'This kind of request does not match the property: an application is for a monthly rental, an offer for a property for sale.',
        // TCK-2893 (ADR-0110 § 3)
        'max_guarantors' => 'A request cannot have more than 3 guarantors.',
        'not_found' => 'Booking not found.',
        'not_in_active_agency' => 'This booking does not belong to your active agency.',
        'not_pending_confirm' => 'Only a pending booking can be confirmed.',
        'not_pending_reject' => 'Only a pending booking can be rejected.',
        // TCK-3697 (P309.04)
        'customer_unavailable' => 'This customer record does not belong to the property\'s agency, or you do not have access to it.',
        'own_property' => 'You cannot book your own property.',
        // TCK-2747 (décision 6 du porteur, 2026-11-12)
        'property_already_leased' => 'This property is let, or a lease is being prepared, for the requested move-in date: the application can only be accepted for a move-in after the lease ends.',
        // TCK-3245 (P267.06, décision du porteur)
        'property_deleted' => 'This property has been deleted: the request can no longer be accepted. Decline it to let the client know.',
        'property_unavailable' => 'This property is not available for booking.',
        // TCK-3761 (P325.04, décision du porteur)
        'stay_ended' => 'This stay is over: the request can no longer be accepted. Reject it to let the customer know.',
    ],
    'booking_payment' => [
        // TCK-3732 (P318.04)
        'agency_closed' => 'The agency for this stay has closed: it can no longer be paid. You can cancel your booking.',
        // P349.06 — « Saisi par erreur » : chaque refus dit quoi défaire.
        'annul_in_payout' => 'This payment is in payout :reference, not paid out yet: cancel that payout first.',
        'annul_not_paid' => 'Only a received payment can be cancelled.',
        'annul_reconciled' => 'This payment is matched to the bank: undo the match first.',
        'annul_refunded' => 'This payment has already been refunded, in full or in part: it can no longer be cancelled.',
        'annul_settled_online' => 'This payment was made online: it goes through the provider and cannot be cancelled here.',
        'booking_not_confirmed' => 'This request has not been accepted yet: the deposit is paid once the booking is confirmed.',
        'booking_not_payable' => 'This booking is no longer pending or confirmed: it can no longer be paid.',
        'exceeds_remaining' => 'This amount exceeds what is left to pay on the booking (:remaining).',
        'no_duplicate_to_refund' => 'No duplicate payment is left to refund on this payment.',
        'duplicate_refund_by_platform' => 'Takussan collected this amount: its refund goes through Takussan.',
        'not_a_stay' => 'Only a stay is paid on the booking: an application or an offer is not settled here.',
        'nothing_due' => 'This booking is fully paid: nothing is left to pay.',
        'receipt_unpaid' => 'The receipt is only available for a settled payment.',
        'refund_exceeds_paid' => 'The refund cannot exceed the amount paid.',
        'refund_fractional' => 'This amount has decimals the payment currency does not have.',
        'refund_settled_by_platform' => 'This deposit was collected online by the platform: it is refunded through the payment provider.',
        'refund_unpaid' => 'Only a settled payment can be refunded.',
    ],
    'boost' => [
        'bump_cooldown' => 'This listing was bumped less than 24 hours ago. Next bump available from :available_at.',
        'idempotency_key_reused' => 'This purchase request was already used for another offer or listing. Reopen the purchase window.',
        'no_space' => 'This listing belongs to no workspace: it cannot be promoted.',
        'not_live' => 'This promotion has already ended.',
        'offer_featured_only' => 'Only a Featured promotion can be offered.',
        'product_inactive' => 'This offer is no longer available.',
        'property_not_public' => 'Only a published, visible listing can be promoted.',
        'stats_window_too_wide' => 'The period cannot exceed 92 days.',
    ],
    'business_enum' => [
        'value_in_use' => 'This value is in use and cannot be deleted.',
        'value_not_found' => 'Value not found.',
    ],
    'calendar' => [
        'feed_agency_required' => 'Choose the agency for your calendar link: you work for several agencies.',
        'feed_not_staff' => 'The calendar link is reserved for agency staff and service providers.',
        'other_agency_forbidden' => 'Only administrators can view other agencies.',
    ],
    'calendar_feed' => [
        'limit_reached' => 'This property has reached the maximum number of imported calendars.',
        'property_closed' => 'This property is archived, sold or no longer rented by the night or week: its calendar no longer syncs.',
        'sync_throttled' => 'This calendar was just synchronised. Try again in a minute.',
        'unsafe_url' => 'This calendar link cannot be imported: it must use HTTPS and point to a public service.',
    ],
    'commission' => [
        // TCK-3710 (P314.08) — remettre à payer une ligne déjà due.
        'already_due' => 'This commission is already owed.',
        'not_due' => 'Only a commission that is due can be marked paid or cancelled.',
        // TCK-2661 — le solde groupé et la date du paiement.
        'settle_mismatch' => 'These commissions cannot be settled together: they must all belong to the same beneficiary, in your agency.',
        // P268.07 — un solde groupé est dans une seule devise.
        'mixed_currencies' => 'These commissions are in different currencies: pay them separately.',
        'paid_before_earned' => 'The payment date is earlier than the date a commission was earned.',
    ],
    'credits' => [
        'insufficient' => 'Insufficient balance: you are missing :missing credits (balance: :balance).',
        'no_space' => 'No active workspace: select a workspace to see its credits.',
        // TCK-2525 (amendement du 2026-11-16 d'ADR-0061) — l'achat de la mise en avant d'une agence.
        'spotlight_sale_closed' => 'Agency spotlights are not on sale at the moment.',
        'spotlight_directory_wide_closed' => 'The spotlight of the directory without a city is not on sale: choose a city.',
        'spotlight_agency_not_listed' => 'Your agency does not appear in this city’s directory: publish at least one property in this city before buying its spotlight.',
        'spotlight_taken' => 'This city’s spotlight is already taken for this period.',
        'spotlight_no_free_period' => 'No free period for this city in the next :days days.',
        'spotlight_too_far' => 'A spotlight can be booked at most :days days ahead.',
        'spotlight_key_reused' => 'This purchase request was already used for another city: reopen the form.',
    ],
    // TCK-3051 — une décision sur un fil signalé ne se prend qu'une fois.
    'common' => [
        'changed_since_read' => 'This content has changed since you read it. Read it again, then try again.',
    ],
    'conversation_report' => [
        'already_handled' => 'This conversation\'s reports have already been handled.',
    ],
    'conversation' => [
        // TCK-2859 (ADR-0114 § 2) — un seul signalement par auteur et par fil.
        'already_reported' => 'You have already reported this conversation.',
        'participant_not_found' => 'This participant is not part of the conversation.',
        'participant_required' => 'At least one other participant is required.',
    ],
    'customer' => [
        'attached_to_open_lease' => 'This customer is the tenant of a lease awaiting signature or in force: they cannot be deleted while that lease is open.',
        'duplicate' => 'A customer of your agency already has this phone number or email address.',
        // P15.01 (TCK-2351) — inviter le client de la fiche à créer son compte.
        'invite_already_linked' => 'This record is already linked to an account: there is no one to invite.',
        'invite_no_contact' => 'This record has no contact detail to send the invitation to: add an email address.',
        'pipeline_stage_invalid' => 'Invalid pipeline stage.',
        // TCK-2591 — l'écart d'une étape proposée qui a changé depuis l'affichage.
        'suggested_stage_stale' => 'This suggested stage is no longer current: reload the customer.',
        // TCK-2874 (ADR-0110 § 8) — défaire le passage en Négociation fait par l'acceptation.
        'stage_undo_unavailable' => 'This stage has changed since the acceptance: there is nothing left to undo.',
        'stage_undo_expired' => 'The move to Negotiating can only be undone within 24 hours of the acceptance.',
    ],
    'dashboard' => [
        'invalid_scope' => 'The requested scope must be “mine” or “agency”.',
        // TCK-2791 — `period` des tableaux de bord : une liste fermée.
        // TCK-2865 — `last_12_months` added to the list.
        'invalid_period' => 'The requested period must be “current_month”, “last_month” or “last_12_months”.',
    ],
    'data_export' => [
        'expired' => 'This data export has expired.',
    ],
    'deposit_refund' => [
        'already_refunded' => 'The deposit has already been fully refunded for this lease.',
        'amount_required' => 'A non-zero refund amount is required.',
        'exceeds_remaining' => 'Amount exceeds the remaining deposit balance.',
        'held_by_landlord' => 'The landlord received this deposit: only they can return it to the tenant.',
        'lease_not_ended' => 'The lease must be terminated or expired to refund the deposit.',
        'no_deposit' => 'No deposit amount to refund.',
        'not_collected' => 'No deposit has been collected for this lease: there is nothing to refund.',
        'reason_required' => 'A reason is required for a partial refund.',
    ],
    'document' => [
        // TCK-2770 — the archive of a vault folder
        'archive_empty' => 'This folder holds no document to archive.',
        'archive_no_readable_file' => 'None of the documents in this folder could be included. Please upload them again.',
        'archive_too_large' => 'This folder exceeds what an archive can hold (:max_files documents, :max_mb MB): download its documents one by one.',
        'archive_unavailable' => 'The documents of this folder cannot be downloaded as an archive.',
        'archive_render_busy' => 'The service that produces the documents is overloaded: try again in a minute.',
        'archive_render_failed' => 'A document of this folder could not be produced: the archive was not created. Try again, or download its documents one by one.',
        // TCK-2812 — le lien signé de l'archive préparée
        'archive_link_invalid' => 'This download link is not valid, or it has expired.',
        'archive_expired' => 'This archive is no longer available: prepare a new one.',
        'file_missing' => 'No file is attached to this document.',
        // TCK-2759 (ADR-0099, amendement du 2026-11-12)
        'internal_customer_only' => 'Only a document on a customer record can be kept for the agency.',
        'internal_own_upload' => 'A document uploaded by the customer stays visible to them.',
        // TCK-2655
        'invalid_target' => 'The expected target is “lease:{id}” or “property:{id}”.',
        'owner_not_found' => 'The item to attach the document to was not found.',
        'profile_piece_not_versioned' => 'A profile document cannot be versioned: upload it again from your profile.',
        // TCK-2909
        'profile_piece_by_kyc' => "An ID document, bank details or NINEA is uploaded through the profile's documents flow.",
        'pdf_template_missing' => 'The document template was not found.',
        'pdf_uploader_missing' => 'The document cannot be generated without an author.',
        'unsupported_type' => 'This kind of item cannot hold documents.',
        'verify_forbidden' => 'Only administrators can verify documents.',
        // TCK-3429 (P289.05)
        'version_file_missing' => 'This version\'s file cannot be found: it cannot be restored.',
        'version_mismatch' => 'This version does not belong to this document.',
        'version_not_found' => 'Version not found.',
    ],
    'email' => [
        'already_verified' => 'This email address is already verified.',
        'missing' => 'No email address is saved on this account.',
        'change_requires_proof' => 'A verified email address cannot be replaced from the profile yet.',
    ],
    'export' => [
        'forbidden' => 'You are not allowed to export this data.',
        'entity_unknown' => 'Unknown export.',
        // TCK-2866 (ADR-0115) — le fichier gardé d'un export, passé son échéance.
        'file_expired' => 'This export file has expired: run the export again.',
    ],
    'failed_job' => [
        'bulk_retry_limit' => 'Too many failed jobs to retry at once.',
        // TCK-3071 — le rejeu d'une tâche non sûre, refusé sans `force`.
        'replay_unsafe' => 'Replaying this job may apply a money movement or a send a second time: confirm with “Replay anyway”.',
    ],
    'feature_flag' => [
        'unknown' => 'Unknown feature flag.',
    ],
    'filter' => [
        'identifier_invalid' => 'The :filter filter expects a numeric identifier.',
    ],
    'geo' => [
        'link_unresolved' => 'This link does not lead to a readable location.',
        'merge_into_self' => 'A neighbourhood cannot be merged into itself.',
        'merge_other_city' => 'Both neighbourhoods must belong to the same city.',
        'merge_target_inactive' => 'The target neighbourhood is rejected or already merged.',
        'name_taken' => 'This name is already used in this city.',
        'neighborhood_not_pending' => 'This neighbourhood is no longer awaiting moderation.',
    ],
    'geo_cover' => [
        'attribution_required' => 'This file now requires crediting its author: it cannot be used as a neighbourhood photo.',
        'not_approved' => 'Only an approved, unmerged neighbourhood can have a photo.',
        'source_invalid' => 'The Wikimedia file is not a JPEG, PNG or WebP image of at most 10 MB served by upload.wikimedia.org.',
        'source_not_found' => 'This file does not exist on Wikimedia Commons.',
        'source_unavailable' => 'Wikimedia Commons is not responding. Try again later, or upload the photo yourself.',
    ],
    'guarantor' => [
        // TCK-2893
        'attached_to_open_booking' => 'This guarantor is declared on an application or offer still in progress: remove them from the request first.',
        'attached_to_open_lease' => 'This guarantor is attached to a lease awaiting signature or in force: detach them from the lease first.',
    ],
    // TCK-3071 — relancer les sondes : une fois toutes les 30 s par opérateur.
    'health' => [
        'refresh_throttled' => 'The probes were just refreshed. Try again in :seconds s.',
    ],
    'http' => [
        'bad_gateway' => 'A partner service did not respond correctly.',
        'bad_request' => 'The request is invalid.',
        'client_error' => 'The request could not be completed.',
        'conflict' => 'The operation conflicts with the current state.',
        'forbidden' => 'You are not allowed to perform this action.',
        'gateway_timeout' => 'A partner service took too long to respond.',
        'gone' => 'This resource is no longer available.',
        'locked' => 'This resource is locked.',
        'method_not_allowed' => 'This method is not allowed on this address.',
        'not_acceptable' => 'The requested format is not available.',
        'not_found' => 'The requested resource was not found.',
        'page_expired' => 'The session has expired. Reload the page.',
        'payload_too_large' => 'The content sent is too large.',
        'payment_required' => 'Payment is required.',
        'request_timeout' => 'The request took too long.',
        'server_error' => 'Something went wrong. Try again later.',
        'service_unavailable' => 'The service is temporarily unavailable.',
        'too_many_requests' => 'Too many attempts. Try again in a moment.',
        'unauthorized' => 'You must be signed in.',
        'unprocessable' => 'The request cannot be processed.',
        'unsupported_media_type' => 'This file type is not supported.',
    ],
    'idempotency' => [
        'in_progress' => 'This request is already being sent. Wait a few seconds, then try again.',
        'key_invalid' => 'This request key does not have the expected format.',
        'key_reused' => 'This request was already sent with different content. Reload the page, then send it again.',
    ],
    'impersonation' => [
        'no_session' => 'No impersonation session is open.',
        'query_refused' => 'Starting or ending an impersonation takes no parameter in the address.',
        'read_only' => 'Read-only during impersonation: no change is possible.',
        'target_inactive' => 'This account is not active: it cannot be viewed through impersonation.',
        'target_operator' => 'A platform operator cannot be viewed through impersonation.',
        'target_self' => 'You cannot impersonate yourself.',
    ],
    'integration' => [
        'not_payment' => 'Only a payment integration has a notification address.',
        'other_agency_forbidden' => 'You can only manage your own agency\'s integrations.',
        'provider_retired' => 'Provider removed: this integration can no longer be tested, and its credentials can no longer be replaced.',
    ],
    'inventory' => [
        'already_signed_landlord' => 'The landlord has already signed this inventory.',
        'already_signed_tenant' => 'The tenant has already signed this inventory.',
        'cannot_dispute' => 'This inventory cannot be disputed in its current state.',
        'cannot_sign' => 'This inventory cannot be signed in its current state.',
        'not_draft' => 'Only a draft inventory can be edited.',
        'not_draft_submit' => 'Only a draft inventory can be submitted for signature.',
        'pdf_unsigned' => 'The PDF is available once both parties have signed.',
        'signed_locked' => 'A signed inventory can no longer be changed.',
        'tenant_not_found' => 'The lease tenant was not found.',
        // TCK-2646 — the exit only takes over a signed entry of the lease or of a lease it renews.
        'entry_inventory_invalid' => 'Only a signed entry inventory of this lease, or of a lease it renews, can be taken over by the exit.',
        // TCK-2647 — un brouillon garde des éléments sans état ; la soumission les refuse.
        'unqualified_elements' => 'Every element needs a condition before the inventory is submitted for signature.',
        // TCK-3553 (ADR-0098) — le retour en brouillon, et les photos lues avant chaque signature.
        'cannot_return_to_draft' => 'This inventory can no longer go back to draft: both parties have signed it, or it is not awaiting signatures.',
        'photo_missing' => 'A photo is missing (room: :rooms). The agency must replace it before anyone signs.',
        'photo_missing_unnamed' => 'A photo of this inventory is missing. The agency must replace it before anyone signs.',
        'photos_unavailable' => 'The photos of this inventory cannot be read right now. Please try again in a few minutes.',
    ],
    // TCK-2646 (ADR-0098) — the tenant signs on the agent's phone, with an SMS code.
    'inventory_signature' => [
        'code_required' => 'Enter the code the tenant received.',
        'code_locked' => 'Too many wrong codes: on-site signing is locked for 15 minutes.',
        'invalid_code' => 'Invalid or expired code.',
        'resend_too_soon' => 'A code was just sent: wait a minute before asking for another one.',
        'sms_not_sent' => 'The code could not be sent by SMS: try again in a minute, or have the tenant sign from their account.',
        'sms_limit_reached' => 'Too many codes requested by SMS within an hour: request a new one in :minutes min, or have the person sign from their own account.',
        'tenant_without_phone' => 'The tenant has no account with a verified phone number: they sign from their account.',
        'tenant_without_account' => 'The tenant has no account yet: invite them from their page, then they can sign.',
        // TCK-2913 (ADR-0098, amendement A) — le code du bailleur part au numéro vérifié de son compte.
        'landlord_without_phone' => 'The landlord has no account with a verified phone number: they sign from their account, or you sign on their behalf.',
        'signatory_unavailable' => 'This person cannot sign at the moment.',
    ],
    'invitation' => [
        // TCK-3857 (ADR-0123, amendement du 2026-12-26) — un lien partagé que le code ne peut pas ouvrir.
        'share_country_not_allowed' => 'Codes are not sent by SMS to this country code, so this link could not be opened. Invite this person by email.',
        // TCK-3859 (ADR-0033, amendement du 2026-12-26) — un compte ne naît pas sans voie d'entrée.
        'email_required_for_country' => "SMS codes are not sent to this country code. Add this person's email address: the invitation will go out by email.",
        'email_required' => 'Sign-in codes are not sent to this number. Give an email address to create your account.',
        'email_taken' => 'This address already has an account. Ask the agency to invite you there, or give another address.',
        'already_member' => 'This account is already a member of the agency with this profile: the invitation has nothing to add.',
        'sms_daily_cap_reached' => 'The agency\'s daily limit of SMS invitations has been reached. Try again tomorrow, or invite by email.',
        // TCK-2927 (ADR-0123 § 4) — invitation partagée : le lien ne prouve pas le numéro.
        'code_required' => 'This invitation is accepted with the code sent by SMS to the invited number.',
        'phone_mismatch' => 'This number is not the one the invitation was sent to.',
        'profile_unavailable' => 'The profile this invitation targets is no longer available (suspended or inactive). Ask the agency for a new invitation.',
        'service_provider_profile_exists' => 'This account already has a service provider profile. Ask the agency to invite you at this account\'s email or number: the invitation will then join that profile.',
        'email_mismatch' => 'The logged-in account email does not match this invitation.',
        // TCK-3223 (P263.03) — le compte du destinataire est bloqué : le refus ne le nomme pas.
        'recipient_unreachable' => 'This person cannot be reached at the moment.',
        'requires_login' => 'This email maps to an existing account. Please log in to accept the invitation.',
        'token_accepted' => 'This invitation has already been accepted.',
        'token_expired' => 'This invitation has expired.',
        'token_not_found' => 'This invitation cannot be found.',
        'token_revoked' => 'This invitation has been revoked.',
        // TCK-3225 (P263.04) — l'émetteur est bloqué : `suspended` à qui la relance, `token_suspended` à l'invité.
        'suspended' => 'This invitation is suspended. Cancel it, then send a new one.',
        'token_suspended' => 'This invitation cannot be accepted at the moment. Ask the agency for a new one.',
        'token_sent' => 'This invitation is still pending acceptance.',
        // P15.01 (TCK-2351) — la fiche visée a reçu un autre compte depuis l'envoi.
        'tenant_already_linked' => 'This record has been linked to another account since the invitation was sent. Ask the agency for a new invitation.',
    ],
    'invoice' => [
        'amount_too_large' => 'The invoice total exceeds the largest amount that can be recorded.',
        'cannot_cancel' => 'This invoice cannot be cancelled in its current state.',
        'cannot_credit' => 'Only a paid invoice that was fully refunded, and has no credit note, can receive one.',
        'cannot_mark_paid' => 'This invoice cannot be marked paid in its current state.',
        'cannot_reopen' => 'Only an invoice marked as paid, with no credit note, can be set back to unpaid.',
        'due_date_passed' => 'The invoice due date has passed. Choose a new one to send it.',
        'foreign_target' => 'This lease or booking does not belong to the invoice\'s agency.',
        'no_duplicate_to_refund' => 'No duplicate payment is left to refund on this invoice.',
        'duplicate_refund_by_platform' => 'Takussan collected this amount: its refund goes through Takussan.',
        'not_draft_send' => 'Only a draft invoice can be sent.',
        'recipient_mismatch' => 'The invoice recipient must be the booking\'s customer or the lease\'s tenant.',
        'reopen_paid_out' => 'This amount is already in a payout to the landlord: cancel that payout first.',
        'exit_penalty_in_notice' => 'The penalty for this early exit is still due: waive it from the lease page with "Waive the penalty".',
        'reopen_reconciled' => 'This payment is matched to the bank: undo the match first.',
        'reopen_settled_online' => 'This invoice was paid online: its payment goes through the provider, so it cannot be set back to unpaid here.',
        'status_transition_invalid' => 'This invoice status change is not allowed.',
        'target_not_billable' => 'A cancelled, rejected or expired booking, or an unsigned lease, cannot be invoiced.',
        'target_not_found' => 'The item to invoice was not found.',
        'unsupported_target' => 'This kind of item cannot be invoiced.',
    ],
    'kyc' => [
        'document_file_missing' => 'This document\'s file cannot be found.',
        'documents_missing' => 'Missing KYC documents: :missing.',
        'locked' => 'A verified KYC file is locked.',
        'not_reopenable' => 'Only a verified KYC file can be reopened.',
        'not_transitionable' => 'Only a submitted KYC file can be reviewed.',
        'unknown_document_type' => 'Unknown KYC document type.',
        // TCK-3080 — « Prévenir l'agence » d'une échéance KYC, à la main.
        'remind_too_soon' => 'The agency was already notified less than 24 hours ago.',
        'remind_without_expiry' => 'This dossier has no expiry date: there is nothing to remind.',
    ],
    'lead' => [
        'already_converted' => 'This request has already been converted into a customer record.',
        'contact_unavailable' => 'This property has no reachable contact at the moment. Your request was not sent.',
        'not_convertible' => 'Only a request sent through the form can become a customer record.',
        // TCK-2884 — « Annuler » un traitement sur une demande non traitée.
        'not_handled' => 'This request is not marked as handled: there is nothing to undo.',
        'without_agency' => 'This request is not linked to any agency: it cannot become a customer record.',
    ],
    'lease' => [
        'exit_penalty_not_due' => 'No early-exit penalty is due on this lease.',
        'exit_penalty_paid' => 'The early-exit penalty has already been paid: it can no longer be waived.',
        'commission_forbidden' => 'Only agency staff allowed to open leases can set the commission and the negotiator.',
        'commission_locked' => 'The commission and the negotiator are set on a draft lease: once activated, its commission is already split.',
        'console_end_not_open' => 'The console can only end a running lease of a blocked individual host, when no one else can act on the landlord\'s side.', // P345.02
        'currency_mismatch' => 'The lease must be in the agency\'s currency.',
        'guarantor_already_attached' => 'This guarantor is already attached to the lease.',
        // TCK-607 (n3) — ADR-0042, amendement du 2026-11-16.
        'guarantors_frozen' => 'The guarantors of a signed lease are frozen: only a renewed lease with no guarantor yet can receive one.',
        'max_guarantors' => 'A lease cannot have more than 3 guarantors.',
        'not_activatable' => 'Only a draft lease or one awaiting signature can be activated.',
        'not_active_schedule' => 'Only an active lease can generate a payment schedule.',
        'not_draft_activate' => 'Only a draft lease can be activated.',
        // TCK-2764 — abandonner un brouillon jamais envoyé en signature.
        'not_draft_abandon' => 'Only a draft lease, never sent for signature, can be abandoned: a lease that was sent or is in force is terminated.',
        'abandon_has_payments' => 'A due of this draft has been recorded: money recorded does not disappear with a draft. Cancel it, then abandon the draft.',
        // TCK-2764 4a — seul un état des lieux engagé retient le brouillon ; un brouillon d'état des lieux part avec lui.
        'abandon_has_inventory' => 'An inventory on this draft has been committed — sent for signature, signed or disputed: it cannot disappear with the draft. This draft therefore cannot be abandoned.',
        'not_found' => 'Lease not found.',
        // ADR-0148 (TCK-3479)
        'own_tenant' => 'You are the tenant of this lease: another member of the agency must create it.',
        'property_already_leased' => 'Another lease is in force on this property for these dates: this one cannot take effect. Change its dates, or wait for the other lease to end.',
        // ADR-0148, amendement du 2026-12-25 (TCK-3610)
        'property_already_sold' => 'A sale of this property is already signed: this one cannot take effect. Cancel the other sale first if it falls through.',
        // TCK-3774 (P326.03) — annuler une rupture quand un autre contrat a pris la place.
        'notice_cancel_property_leased' => 'A new lease on this property has been signed since the notice was given: it can no longer be withdrawn.',
        'notice_cancel_property_sold' => 'Another sale of this property has been signed since: this cancellation can no longer be undone.',
        'rent_review_above_contract_cap' => 'The signed contract caps the rent review at :max %: this cap cannot be forced. Use a renewal or a signed amendment.',
        'renewal_overlaps_paid_schedule' => 'A due of the current lease, in the period the renewal takes over, is already paid or being paid: the renewal does not cancel it. Start the renewal after it; if it was marked as paid by mistake, cancel that payment first. A renewal already awaiting signature must be terminated, then a new one created.',
        'termination_overlaps_paid_schedule' => 'A rent due after the move-out date is already paid or being paid: the termination does not cancel it. Refund it, then terminate.',
        'renewal_parent_not_renewable' => 'The renewed lease is no longer in force (notice given or terminated): this renewal can no longer take effect. Terminate it, then create another one if needed.',
        // TCK-2753 (r0) — un bail échu ne se renouvelle ni sur un bien supprimé, ni au nom d'un bailleur parti.
        'renewal_property_deleted' => 'This lease\'s property has been deleted: the lease can no longer be renewed. Create a new lease on one of the agency\'s properties.',
        'renewal_owner_departed' => 'This lease\'s owner has left the agency, or their access is suspended: the lease can no longer be renewed in their name.',
        // TCK-3778 (P326.05, ADR-0151).
        'sale_not_renewable' => 'A sale cannot be renewed. To correct it, cancel it, then create a new contract.',
        // ADR-0152 § 5 (TCK-3758)
        'month_not_missing' => 'One of these months is not reported without rent, or its rent has just been issued: reload the lease.',
        'schedule_exists' => 'The payment schedule has already been generated.',
        // ADR-0152 (TCK-3756)
        'settled_month_out_of_range' => 'The last settled month must be between :from and :to, as YYYY-MM, or “none” if there is none.',
        'terms_locked' => 'These terms can no longer be changed once the lease has been sent for signature or signed: draw up an amendment or a new lease.',
        // TCK-3622 (P304.07)
        'rent_required' => 'Enter a monthly rent above 0.',
        'sale_price_required' => 'Enter a sale price above 0.',
        // TCK-3772 (P326.02, ADR-0151 § 2)
        // TCK-4092 (P392.01, P392.03)
        'seasonal_end_required' => 'Enter the end date: a seasonal rental always has one.',
        'tenant_is_landlord' => 'The tenant and the landlord of this lease are the same person.',
        'guarantor_is_tenant' => 'The tenant cannot be their own guarantor.',
        'sale_without_end_date' => 'A sale has no end date.',
        // P48.03 (TCK-2352) — le bail tiré d'une réservation.
        // TCK-3697 (P309.04)
        'tenant_unavailable' => 'This customer record does not belong to the property\'s agency, or you do not have access to it.',
        'tenant_not_booking_customer' => 'The tenant of a lease created from a booking is the customer of that booking.',
        'booking_closed' => 'This request is closed (cancelled, rejected or expired): the contract can be created without it.',
        // TCK-3783 (P327.09)
        'property_closed' => 'This property is archived or sold: this contract cannot be concluded. Put the property back online first.',
    ],
    'lease_signature' => [
        'already_signed' => 'You have already signed this contract.',
        'code_locked' => 'Too many wrong codes: signing is blocked for 15 minutes.',
        'contract_missing' => 'This lease\'s frozen contract cannot be found: signing is suspended. Contact support.',
        // TCK-3431 (P289.06)
        'contract_unavailable' => 'The contract cannot be read right now. Please try again in a few minutes.',
        'invalid_code' => 'Invalid or expired code.',
        'not_requestable' => 'Only a draft lease or one awaiting signature can be sent for signature.',
        'not_requested' => 'No contract is awaiting signature: the request must be sent first.',
        // TCK-3255 (P267.05, décision du porteur)
        'property_deleted' => 'This lease\'s property has been deleted: the lease can no longer be sent for signature. Create a new lease on one of the agency\'s properties.',
        'resend_too_soon' => 'A code was just sent: wait a minute before asking for another one.',
        'seasonal_without_end' => 'This seasonal lease has no end date: add it before sending it for signature.',
        'terms_changed' => 'The lease changed while the contract was being prepared: nothing was frozen. Request the signature again.',
        'term_over' => 'The end date of this lease has passed: it can no longer be signed here. Correct its dates, or record the contract already signed on paper.', // P359.03
        'sms_not_sent' => 'The code could not be sent by SMS: try again in a minute, or contact support.',
        'sms_limit_reached' => 'Too many codes requested by SMS within an hour: request a new one in :minutes min.',
        'no_destination' => 'There is no way to send you the code: verify your phone number from your profile, then try again.',
        'tenant_without_account' => 'The tenant of this lease has no account: sign on paper and attach the scanned contract.',
        'tenant_without_name' => 'The tenant of this lease has no name: complete their record (first and last name), then request the signature again.',
    ],
    'lease_payment' => [
        'not_a_sale' => 'Only a sale can receive part of its price.', // TCK-4062
        'exceeds_sale_price' => 'This amount is more than what remains to be received on the sale price.',
        'cancelled' => 'This instalment was cancelled: it is no longer due and cannot be collected.',
        'cannot_mark_paid' => 'Only a pending, late or partially paid instalment can be marked paid.',
        'cannot_write_off' => 'Only rent or charges still owed, with nothing collected, can be written off.', // P345.04
        // P349.01 — annuler un encaissement : chaque refus dit quoi défaire.
        'annul_not_paid' => 'Only a payment recorded on a paid instalment can be cancelled.',
        'annul_settled_online' => 'This instalment was paid online: its payment goes through the provider and cannot be cancelled here.',
        'annul_reconciled' => 'This payment is reconciled with the bank: undo the reconciliation first.',
        'annul_deposit_refunded' => 'This deposit has already been refunded, in full or in part: its payment can no longer be cancelled.',
        'annul_in_payout' => 'This payment is in payout :reference, not yet paid out: cancel that payout first.',
        'annul_late_fee_not_paid' => 'Only a late fee recorded as paid can be cancelled.',
        'annul_late_fee_settled_online' => 'This late fee was paid online: its payment goes through the provider and cannot be cancelled here.',
        'deposit_refund_paid_by_payout' => 'A refunded deposit is settled by its payout, never by hand.',
        'late_fee_not_due' => 'No late fee remains due on this instalment.',
        'lease_not_active' => 'Only an active lease, or one under notice, can take a payment line.',
        'no_duplicate_to_refund' => 'No duplicate payment remains to be refunded on this instalment.',
        'duplicate_refund_by_platform' => 'Takussan collected this amount: its refund goes through Takussan.',
        'not_overdue' => 'Only an instalment that is due, unsettled and past its due date can be chased.',
        'receipt_not_a_payment' => 'A refunded deposit is not a tenant payment: it has no receipt.',
        'receipt_unpaid' => 'A rent receipt is only issued for a paid rent.',
        'type_from_schedule' => 'Rent and deposit lines come from the lease schedule: this entry only takes charges, regularizations and penalties.',
    ],
    'mail' => [
        'invitation_not_sent' => 'The invitation email could not be sent.',
        'password_reset_not_sent' => 'The password reset email could not be sent.',
    ],
    'maintenance' => [
        // TCK-2652
        'accept_after_completion' => 'The work is done: the job can no longer be accepted.',
        'actual_cost_needs_owner' => 'This cost exceeds the landlord\'s works threshold and what they approved: only the landlord can record it.',
        'already_accepted' => 'The request is already accepted.',
        'amount_too_large' => 'This amount, rounded to the currency unit, exceeds the largest amount that can be recorded.',
        'before_photos_requires_acceptance' => '"Before" photos are reserved to the service provider who accepted the request.',
        'collaboration_ended_by_provider' => 'This provider ended the collaboration: send them an invitation, which they will have to accept.',
        'collaboration_transition' => 'This collaboration status change is not allowed.',
        'cost_ambiguous' => 'Provide either the cost or the actual cost, not both.',
        'decline_after_accept' => 'The request has already been accepted or started: it can no longer be declined.',
        'dedicated_endpoint' => 'This status change goes through its own action, not through the generic status.',
        'in_progress' => 'Maintenance in progress. Try again in a moment.',
        'no_longer_assigned' => 'This job has been handed to another provider: it can no longer be accepted on your behalf.',
        'photos_closed' => 'Photos cannot be added to a closed or cancelled request.',
        // TCK-2911 (ADR-0120 § 3).
        'quote_alternatives_full' => 'A maintenance request holds at most :max competing quotes.',
        'quote_amount_too_large' => 'The quote total exceeds the largest amount that can be recorded.',
        'quote_expired' => 'This quote is no longer valid: its validity date has passed.',
        'reassign_after_completion' => 'The work is done: the job can no longer be reassigned.',
        // TCK-4044
        'schedule_changed_since_read' => 'The visit date has changed. Read it again before accepting.',
        'slot_passed' => 'The planned visit date has passed. Propose a new slot to accept.', // P359.01
        'status_transition_invalid' => 'This maintenance status change is not allowed.',
        'terminal_request' => 'A closed or cancelled request can no longer be changed.',
        // TCK-2786
        'not_awaiting_owner' => 'This maintenance request is not awaiting the owner\'s decision: there is nothing to remind them of.',
        'owner_reminder_too_soon' => 'The owner was reminded less than 24 hours ago. You can remind them again from :available_at.',
        'owner_unavailable' => 'The owner of this property has left, is suspended or cannot be reached: they cannot be reminded.',
        'works_started' => 'The works have started: the quote decision can no longer be reopened.',
    ],
    'media' => [
        'file_rejected' => 'This file cannot be added: check its size and format.',
        'photo_storage_failed' => 'This photo could not be saved. Please try again in a moment.',
        'photo_unprocessable' => 'This image cannot be processed. Check the file and try again.',
        'unsupported_target' => 'This item cannot hold media.',
    ],
    'message' => [
        'no_recipient' => 'No recipient is available.',
        'self' => 'You cannot message yourself.',
    ],
    'messaging' => [
        'admin_only' => 'Only an admin can perform this action.',
        // TCK-2965 (ADR-0128 § 6) — la note d'équipe refusée en 422 (`ConversationWriter`).
        'team_note_not_staff' => 'Only the staff of this conversation\'s agency can write a team note.',
        'team_note_no_agency' => 'This conversation is not linked to any agency: it cannot hold a team note.',
        'team_note_type' => 'A team note can only be a text, a voice note or an attachment.',
        // TCK-2966 (ADR-0128 § 6) — une @mention refusée en 422.
        'mention_not_reader' => 'You can only mention people who will read this message.',
        'mention_type' => 'Only a text or a voice note can mention someone.',
        // TCK-2967 (ADR-0128 § 7) — confier un fil, refusé en 422 (`ConversationPilotageController::assign`).
        'assignee_thread_type' => "Only a room or a group can be assigned to someone at the agency. A prospect's thread follows the property's main contact.",
        'assignee_author_not_staff' => "Only staff of this conversation's agency can assign it.",
        'assignee_not_staff' => 'This conversation can only be assigned to a staff member of the agency who takes part in it.',
    ],
    'moderation' => [
        'item_id_invalid' => 'Invalid moderation item.',
        'already_decided' => 'This item has already been handled.',
        'claim_not_held' => 'You are not holding this item.',
        'concurrent_decision' => 'Another moderator is acting on the same listing: reload the queue, then try again.',
        'claimed_by_other' => 'Another moderator is handling this item.',
        'decision_invalid_for_type' => 'This decision is not available for this type of item.',
        'platform_hold' => 'This listing was taken down by the platform: only the platform can put it back online.',
        // TCK-3053 — « Retirer du site… » sur un bien déjà verrouillé.
        'platform_hold_exists' => 'This listing has already been taken down by the platform: its lock is lifted through the moderation queue.',
    ],
    'onboarding' => [
        'agent_not_owner' => 'You don\'t have access to this agent profile.',
        'auto_space_disabled' => 'Automatic space creation is turned off: use the setup wizard.',
        'checklist_item_unknown' => 'Unknown checklist step.',
        'checklist_not_found' => 'No checklist for this lease.',
        'owner_not_owner' => 'You do not have access to this owner profile.',
        'service_provider_not_owner' => 'You cannot edit this service provider profile.',
        'service_provider_suspended' => 'This service provider profile is suspended: completing onboarding does not reactivate it.',
    ],
    'owner' => [
        'already_departed' => 'This owner has already left the agency.',
        'departure_draft' => 'This owner has not joined the agency yet: revoke their invitation instead.',
        'departure_individual' => 'In an individual agency, the host is also the owner and cannot be removed from their own agency.',
        'departure_not_empty' => 'This owner cannot leave the agency while they still have properties, ongoing leases or money owed to them.',
        'departure_self' => 'You cannot remove your own owner profile: another administrator must do it.',
        'invite_departed' => 'This owner has left the agency and cannot be invited again.',
        // TCK-2753 (r2) — le dossier d'un bailleur parti ou suspendu est figé.
        'profile_read_only' => 'This owner profile is no longer active in the agency (departed or suspended): its file can no longer be changed.',
    ],
    'password_reset' => [
        'invalid_link' => 'This reset link is invalid or has expired. Request a new one.',
    ],
    'payment' => [
        'amount_not_positive' => 'The amount to pay must be positive.',
        'amount_short' => 'The amount received is less than the amount expected.',
        'amount_unresolved' => 'The amount to pay could not be determined.',
        'checkout_in_progress' => 'An online payment is in progress on this instalment: try again in a few minutes.',
        'currency_mismatch' => 'The currency of the payment received does not match the one requested.',
        'currency_unsupported' => 'The provider :provider does not accept the :currency currency.',
        'failed_checkout_still_open' => 'Your first payment did not go through, but it may still be in progress. Resume it with the same payment method, or try again in a few minutes.',
        'xof_requires_local_provider' => 'Lemon Squeezy does not accept XOF: use Wave or Orange Money for a payment in XOF.',
        'filter_days_late_invalid' => 'Invalid days-late filter: a non-negative integer is expected.',
        'filter_entity_invalid' => 'Invalid item type filter.',
        'agency_forbidden' => 'You cannot read this agency\'s payments.',
        'filter_id_invalid' => 'Invalid identifier filter.',
        'filter_payment_method_invalid' => 'Invalid payment method filter.',
        'filter_status_invalid' => 'Invalid status filter.',
        'integration_agency_missing' => 'The payment integration does not match any agency.',
        'integration_credential_missing' => 'The payment integration is incomplete: a credential is missing.',
        'integration_missing' => 'No active payment integration for this provider.',
        // TCK-2778 — le lien de la pénalité seule, pour une agence qui ne l'encaisse pas en ligne.
        'late_fee_not_collected_online' => 'Your agency does not collect late fees online: send the reminder without a link, the late fee is paid at the agency.',
        'not_payable' => 'This payment can no longer be paid online: it is already settled, refunded or has nothing due.',
        'paid_amount_invalid' => 'The paid amount cannot be negative.',
        'provider_failed' => 'The payment provider :provider could not process the request.',
        'provider_invalid_response' => 'The payment provider returned an invalid response.',
        'provider_unknown' => 'Unknown payment provider.',
        'provider_unsupported' => 'This payment provider is not supported.',
        'refund_amount_invalid' => 'The refund amount must be between 0 and the payment amount.',
        'status_transition_invalid' => 'This payment status change is not allowed.',
        'type_unknown' => 'Unknown payment type.',
        'webhook_endpoint_missing' => 'The payment integration has no notification address: regenerate it.',
        'provider_not_available' => 'Payment with :provider is not available for this payment.',
        'provider_unavailable' => 'The payment provider is not responding. Please try again in a few minutes.',
        'integration_misconfigured' => 'Online payment is misconfigured for this provider. Please contact your agency.',
    ],
    'payout' => [
        // TCK-2909
        'notice_unavailable' => 'Only a completed payout to a landlord has a payout notice.',
        // TCK-2863
        'bank_statement_bank_only' => 'A bank details statement can only be sent for a bank account.',
        'agency_required' => 'A payout is issued on behalf of an agency.',
        'already_paid_out' => 'One of the cited items has already been paid out.',
        'amount_changed_since_approval' => 'The amount changed since it was approved: have it approved again.',
        'destination_changed_since_approval' => 'The destination is no longer the one that was approved: have this payout approved again.',
        'verifier_cannot_pay_yet' => 'You verified this destination less than 24 hours ago: another member must make this payment.',
        'approver_verified_destination_recently' => 'You verified this destination less than 24 hours ago: another approver must set it, or approve without citing it.',
        'threshold_needs_second_approver' => 'The threshold can only be relaxed with a second approver: your agency has only one.',
        'no_pending_threshold_change' => 'No threshold change is awaiting confirmation.',
        'threshold_request_expired' => 'The request to relax the threshold has expired: it must be made again.',
        'threshold_request_changed' => 'The relax request changed since you read it: read it again before confirming.',
        'awaiting_approval' => 'This payout is awaiting approval.',
        // TCK-4012
        'clawback_held' => 'A payout not yet paid carries part of this clawback: wait until it is paid, or cancel it.',
        'clawback_not_due' => 'This clawback is no longer due.',
        'cannot_cancel' => 'This payout cannot be cancelled in its current state.',
        'cannot_fail' => 'This payout cannot be marked failed in its current state.',
        'cannot_process' => 'This payout cannot be marked processed in its current state.',
        'failure_reason_required' => 'Provide the reason for the failure.',
        'items_changed' => 'An item of this payout is no longer paid since it was prepared: cancel it, then prepare it again.',
        'issuer_forbidden' => 'Only agency members or administrators can issue payouts.',
        'landlord_not_in_agency' => 'This landlord does not belong to your agency.',
        'individual_third_party' => 'An individual agency only pays out to its host: a third party is paid by the platform.',
        'mixed_currencies' => 'A payout cannot mix two currencies.',
        // P283.03 (TCK-3481)
        'net_changed' => 'The amount has changed since you read it: check the calculation again before creating the payout.',
        'net_negative' => 'The net amount cannot be negative.',
        'not_awaiting_approval' => 'This payout is not awaiting approval.',
        'payment_method_required' => 'Specify the payment method.',
        'reference_required' => 'The transaction reference is required unless paid in cash.',
        'status_transition_invalid' => 'This payout status change is not allowed.',
        'threshold_needs_two_approvers' => 'The approval threshold requires at least two active members allowed to approve.',
        'unverified_destination' => 'This payout can only go to a verified destination of the payee, of the chosen method.',
    ],
    // TCK-3602 (P296.06) — « Comptes connectés ».
    'linked_accounts' => [
        'proof_invalid' => 'Wrong password or code. Nothing has changed.',
        'two_factor_invalid' => 'Enter the code from your authenticator app.',
        'password_expected' => 'Confirm with your password.',
        'no_channel' => 'First add an email address or a phone number to your profile: we will send the code there.',
        'taken' => 'This account is already linked to another Takussan account.',
        'already_linked' => 'An account from this provider is already linked. Remove it first.',
        'last_way_in' => 'This is your only way in. First verify a phone number, or choose a password.',
    ],
    'phone' => [
        'taken' => 'This number is already verified on another account.',
        'already_verified' => 'This phone number is already verified.',
        'code_invalid' => 'Invalid or expired verification code.',
        'missing' => 'No phone number is on file.',
        'resend_too_soon' => 'A code was just sent. You can ask for another one in :seconds s.',
        'send_limit' => 'Too many codes requested for this number. Try again in :minutes min.',
        // P15.05 (TCK-783) — aucun fournisseur n'a accepté le SMS du code.
        'sms_undelivered' => 'The text message with your code could not be sent. Please try again in a minute.',
        'send_limit_day' => 'Too many codes requested for this number today. Try again in :hours h.',
        'change_requires_proof' => 'To replace a verified number, first confirm you hold it: a code sent to that number, or your password.',
        'no_verified_number' => 'No verified number is on file for this account.',
    ],
    // TCK-3027 (ADR-0141 § 5) — place texts in the super-admin console.
    'place_text' => [
        'already_published' => 'This text is already published.',
        'changed' => 'This text changed after you opened it: reload it, review it again, then publish.',
        'draft_invalid' => 'The generated draft does not follow the place text format: nothing was saved. Ask for another one.',
        'draft_refused' => 'AI drafting is unavailable at the moment (switched off or daily cap reached).',
        'draft_unavailable' => 'No model could write the draft. Try again in a moment.',
        'markdown_code' => 'No code blocks or tables: a place text only allows headings, paragraphs, lists and internal links.',
        'markdown_external_link' => 'A link must lead to a page of the site (start with “/”).',
        'markdown_heading' => 'Only level 2 (##) and level 3 (###) headings are allowed.',
        'markdown_html' => 'The text cannot contain HTML.',
        'markdown_image' => 'The text cannot contain images.',
        'not_found' => 'This place has no text in this language yet.',
        'not_published' => 'This text is not published.',
        'place_not_eligible' => 'Only an approved, unmerged neighbourhood has a page and can have a text.',
    ],
    'plan' => [
        'in_use' => 'This plan is used by agency subscriptions.',
        'upgrade_offer_missing' => 'The pro upgrade offer is not available right now.',
    ],
    'platform' => [
        'ability_missing' => 'Your operator level does not allow this action.',
        'last_super_admin' => 'The last active super administrator cannot be removed.',
        // TCK-3081 — changer le niveau d'un opérateur (ADR-0047, amendement du 2026-12-03).
        'operator_level_unchanged' => 'This operator already has this level.',
        'operator_not_found' => 'This account is not an active operator.',
        // TCK-3081 — jamais son propre niveau.
        'operator_self_level' => 'You cannot change your own level.',
        'operator_self_revoke' => 'You cannot remove your own access.',
        'revoke_operator_first' => 'This account belongs to a platform operator: revoke the operator first.',
        'target_is_operator' => 'Only a super administrator can act on an operator\'s account.',
    ],
    'platform_payout' => [
        'agency_frozen' => 'This agency is not active: its payouts are frozen.',
        // TCK-3471 (P293.09) — le super-admin membre de l'agence payée, même suspendu.
        'agency_member' => 'You are a member of this agency: someone else must do it.',
        'agency_unverified' => 'An unverified agency cannot be paid.',
        'already_exists' => 'A payout already exists for this period.',
        'items_changed' => 'A line of this payout is no longer paid since the period was closed: cancel it, then close the period again.',
        'status_transition_invalid' => 'This platform payout status change is not allowed.',
        // TCK-3043 — la clôture confirmée sur un aperçu dont le plan a changé (409).
        'preview_stale' => 'The amounts or lines of this close have changed since the preview: review it again before closing.',
    ],
    'privacy' => [
        'request_closed' => 'This request is closed: record a new one.',
        'request_linked_pending' => 'This request is still being processed by the application, which will answer it: it cannot be closed by hand.',
        // TCK-3089 — « Rattacher un compte » : une demande ne change pas de compte une fois rattachée.
        'request_already_linked' => 'This request is already linked to an account.',
    ],
    // TCK-3081 — lier un export à une demande de droits.
    'privacy_request' => [
        'not_linkable' => 'This request cannot receive this export: it must be open, for the same account, and an access or portability request.',
    ],
    'profile' => [
        'no_longer_active' => 'Your access to this space has ended. Nothing was saved.',
        'not_accessible' => 'This profile is not accessible to you.',
    ],
    'property' => [
        'advertiser_opted_out' => 'This advertiser asked for their listings to be taken down.',
        'cannot_publish' => 'Sold or rented properties cannot be published.',
        'cannot_unpublish' => 'Only available properties can be unpublished.',
        'collaborator_exists' => 'This collaborator is already added to this property.',
        'commission_share_forbidden' => 'Only agency staff allowed to open leases can set a collaborator\'s commission share.',
        'collaborator_not_found' => 'This collaborator is not part of this property.',
        'has_open_lease' => 'This property has an active lease or one awaiting signature: it cannot be deleted, nor archived if it is a rental.',
        'has_confirmed_booking' => 'This property has a confirmed booking: cancel it before deleting the property.',
        'has_upcoming_visit' => 'This property has an upcoming visit: cancel it before deleting the property.',
        'mandate_not_duplicable' => 'This property is published under mandate: it cannot be duplicated.',
        'not_found' => 'Property not found.',
        'not_pending_moderation' => 'The property is not awaiting moderation.',
        'owner_designation_forbidden' => 'The landlord cannot be chosen here: only the staff of a standard agency saves a property in the name of one of its landlords.',
        'owner_not_in_agency' => 'The chosen landlord is not an active landlord of the property\'s agency.',
        'parent_owner_mismatch' => 'A unit belongs to the landlord of the property that contains it: this unit has another holder.',
        'owner_transfer_forbidden' => 'This property cannot change holder: it already belongs to a landlord of the agency, and a property is never taken from its landlord.',
        'pending_owner_not_invited' => 'This landlord is not a pending invitation of the property\'s agency: invite them first, or choose a registered landlord.',
        'primary_not_eligible' => 'Only an active agent of the property\'s agency can be its primary agent.',
        'primary_requires_agent' => 'Only a collaborator with the agent role can be the property\'s primary agent.',
        'publish_contact_incomplete' => 'To publish, the property contact needs a first name and a verified number, and the terms of use must be accepted.',
        'responsible_agent_co_owner' => 'A co-owner of the property cannot become its responsible agent.',
        'resubmit_not_rejected' => 'Only a rejected property can be resubmitted.',
    ],
    // TCK-3328 (P278.06) — remplacer l'ancien numéro d'un contact sur place.
    'property_contact' => [
        'phone_unverified' => 'Verify your new number first: it will then replace the old one.',
    ],
    'quota' => [
        'agents_exceeded' => 'Your plan\'s agent quota has been reached.',
        'listings_exceeded' => 'Your plan\'s active listing quota has been reached.',
    ],
    'reconciliation' => [
        // TCK-2674 — le lot de `confirm-batch`, tout ou rien.
        'batch_not_confirmable' => 'One of the lines in the batch is not a suggested line of an open statement of this agency: nothing was confirmed.',
        'cross_agency' => 'The target payment does not belong to this agency.',
        'duplicate_file' => 'This statement has already been imported for this agency.',
        // TCK-2932 — sortir un paiement du reste à rapprocher, et l'y remettre.
        'ignored_payment_not_found' => 'This ignored payment cannot be found in this agency.',
        'payment_already_ignored' => 'This payment has already been removed from the payments to reconcile.',
        'payment_not_found' => 'This payment cannot be found in this agency.',
        'payment_not_pending' => 'Only a paid, non-gateway, unreconciled payment can be removed from the payments to reconcile.',
        'preview_unreadable' => 'The statement could not be read: its header or content does not match the selected format.',
    ],
    'reporting' => [
        'invalid_group_by' => 'The requested grouping must be “tenant” or “landlord”.',
        // TCK-2866 — `filter[landlord_id]` de la balance âgée (JSON et PDF).
        'invalid_landlord' => 'The requested landlord must be an integer identifier.',
        'invalid_period' => 'The requested period must be a month in YYYY-MM format.',
        'range_too_wide' => 'The requested range exceeds the limit of :max “:granularity” intervals. Narrow the range or widen the granularity.',
        'report_unknown' => 'Unknown report.',
    ],
    // TCK-3655 — un corps annoncé en JSON qui ne se décode pas.
    'request' => [
        'body_unreadable' => 'The request could not be read: send it again.',
    ],
    'review' => [
        'agency_already_reviewed' => 'You have already reviewed this agency.',
        // TCK-2672 — a batch holding a review that is unknown, no longer pending, or outside the caller's perimeter.
        'batch_not_moderatable' => 'One of the reviews in the batch cannot be published by you: nothing was published.',
        'moderation_decision_invalid' => 'Invalid moderation decision.',
        'no_reply' => 'This review has no reply to delete.',
        'property_already_reviewed' => 'You have already reviewed this property.',
        'reason_required' => 'The reason is required.',
        'reply_rejected' => 'A rejected review cannot be answered.',
        'status_transition_invalid' => 'This review status change is not allowed.',
        'agent_already_reviewed' => 'You have already reviewed this agent.',
        'intervention_already_reviewed' => 'You have already rated this provider for this job.',
    ],
    'role' => [
        'super_admin_grant_forbidden' => 'Only a super admin can grant the super_admin role.',
    ],
    // TCK-2666 — une délégation liée à une absence ne se révoque que par elle.
    'role_delegation' => [
        'covers_absence' => 'This delegation covers an absence: change or revoke the absence, which carries it.',
    ],
    // TCK-2866 — les destinataires choisis d'une alerte de seuil : ceux de sa mesure seulement.
    'threshold_alert' => [
        'recipient_not_allowed' => 'These recipients cannot receive this alert: :ids.',
    ],
    // TCK-599 — l'alerte de recherche sans compte.
    'search_alert' => [
        'invalid_token' => 'This confirmation link is no longer valid.',
        'invalid_code' => 'Incorrect or expired code.',
    ],
    // TCK-633 (lot C) — le second numéro d'un compte.
    'secondary_phone' => [
        'capacity_reached' => 'Sending codes is temporarily paused. Please try again later.',
        'code_invalid' => 'Invalid or expired verification code.',
        'country_not_allowed' => 'Codes are not sent by SMS to this country code. Enter a number starting with :indicatifs where you can be reached.',
        'same_as_primary' => 'This number is already your main number.',
        'taken' => 'This number is already verified on another account.',
    ],
    'segregation' => [
        'approve' => 'You prepared this payout, or you are its payee: another member must approve it.',
        'pay' => 'You approved this payout, or you are its payee: another member must mark it paid.',
        'prepare' => 'The payee of a payout cannot prepare it.',
    ],
    'service_provider_bill' => [
        // TCK-3704 (P314.03).
        'already_imputed' => 'This invoice is already deducted from a landlord payout: its recharge can no longer change.',
        'already_in_payout' => 'This maintenance bill is already in an ongoing payout.',
        // TCK-3706 (P314.01) — renvoyer une facture rejetée.
        'already_settled' => 'This invoice is already paid or deducted from a landlord payout: it cannot be sent again.',
        // TCK-2911 (ADR-0120 § 1) — « Facturer » depuis le brouillon seulement.
        'not_draft' => 'This maintenance bill has already been sent.',
        'not_payable' => 'Only a validated maintenance bill can be paid.',
        'not_pending' => 'This maintenance bill is no longer awaiting validation.',
        'recharge_not_validated' => 'Recharging to the landlord is chosen at validation, then corrected on a validated or paid invoice.',
        'replaced' => 'Another invoice was created for this job: this one can no longer be sent again.',
        'request_not_completed' => 'The work on this maintenance request is not delivered (contested, resumed or cancelled): its bill cannot be validated, paid or recharged.',
    ],
    'session' => [
        'cannot_revoke_current' => 'The current session cannot be revoked: sign out instead.',
        'not_found' => 'Session not found.',
    ],
    'setting' => [
        'global_forbidden' => 'Only platform administrators manage global settings.',
        'global_not_writable' => 'The generic route no longer writes global settings: change them from the platform settings.',
        // TCK-3295 — à la saisie du réglage `radar.mandate_agency_id`.
        'mandate_space_unusable' => 'This space cannot be the mandate space: it does not exist, or it is not active, not verified yet, subject to approval, or has no primary admin able to sign in.',
        'other_agency_forbidden' => 'You can only manage your own agency\'s settings.',
    ],
    'share_link' => [
        'download_limit' => 'This share link has reached its download limit.',
        'expired' => 'This share link has expired.',
        'password_in_query' => 'A share link password is sent in the request body, never in the URL.',
        'password_invalid' => 'Invalid password.',
        'revoked' => 'This share link has been revoked.',
        'too_many_attempts' => 'Too many incorrect passwords for this link. Please try again in a few minutes.',
    ],
    'super_admin' => [
        'code_invalid' => 'Invalid TOTP code.',
        'enroll_first' => 'You must call /super-admin/2fa/enroll before confirming a code.',
        'not_pending' => 'No pending super-admin onboarding for this account.',
    ],
    'support' => [
        'account_not_locked' => 'This account is not locked.',
        'cannot_revoke_current' => 'Your own current session cannot be revoked.',
        'no_email' => 'This account has no email address: no reset link can be sent to it.',
        'no_revocable_session' => 'No session to revoke.',
        'target_super_admin' => 'Support actions cannot target another super administrator.',
        'two_factor_already_disabled' => 'Two-factor authentication is already disabled.',
    ],
    'tags' => [
        'catalog_merge_forbidden' => 'A catalogue amenity cannot be merged: only proposals can be merged.',
        'catalog_rename_forbidden' => 'A catalogue amenity cannot be renamed: only proposals can be renamed.',
        'merge_into_self' => 'An amenity cannot be merged into itself.',
        'merge_target_invalid' => 'The target must be an approved or pending amenity.',
        'merge_source_invalid' => 'Only an amenity can be merged into an amenity.',
        'name_taken' => 'This name is already used by another tag.',
        'not_pending' => 'This amenity is no longer awaiting moderation.',
    ],
    'task' => [
        'assignee_not_staff' => 'The assignee must be yourself or a staff member of the agency.',
        'assignee_other_agency' => 'The assignee must belong to your agency.',
        // TCK-3697 (P309.04)
        'parent_unavailable' => 'This property or customer record does not exist, or you do not have access to it.',
    ],
    'team' => [
        // TCK-2926 (ADR-0124 § 6) — le rappel de la double authentification.
        'two_factor_already_enabled' => 'This member has already turned on two-factor authentication: there is nothing to remind.',
        'two_factor_reminder_throttled' => 'A reminder was already sent to this member less than 24 hours ago.',
        'last_role_manager' => 'This member is the last one able to manage the agency\'s roles. Give that ability to another member first.',
        'member_not_found' => 'This person is not a member of this agency\'s team.',
        'admin_departure_reserved' => 'Only an active administrator of the agency can remove an administrator or change their role.',
        'admin_suspension_reserved' => 'Only an active administrator of the agency can suspend or reactivate an administrator.',
        'nothing_to_reactivate' => 'This member has no suspended profile to reactivate in this agency. A pending invitation is accepted, not reactivated.',
        'nothing_to_suspend' => 'This member has no active profile to suspend in this agency.',
        'suspension_primary_admin' => 'The agency\'s primary administrator cannot be suspended.',
        'suspension_self' => 'You cannot suspend yourself.',
    ],
    'two_factor' => [
        'already_enabled' => 'Two-factor authentication is already enabled.',
        'code_invalid' => 'Invalid code.',
        'enable_first' => 'Start by enabling two-factor authentication.',
        'not_enabled' => 'Two-factor authentication is not enabled.',
        'not_in_setup' => 'Two-factor authentication is not being set up.',
        'password_or_code_invalid' => 'Invalid password or code.',
    ],
    'unavailability' => [
        'imported_locked' => 'These dates come from an imported calendar: remove them on the original platform.',
        'overlaps_booking' => 'A confirmed booking already holds these dates.',
    ],
    'user' => [
        'already_blocked' => 'This account is already blocked.',
        'cannot_block_self' => 'You cannot block your own account.',
        'cannot_erase_self' => 'You cannot erase your own account from the console: use your personal space.',
        'not_blocked' => 'This account is not blocked.',
        'not_in_active_agency' => 'The target user does not belong to your active agency.',
        'role_change_self' => 'You cannot change your own role.',
        'role_last_admin' => 'Cannot remove the last admin of the agency.',
        'role_member_not_active' => 'This member is not active in the agency: reactivate them before changing their role.',
        'role_primary_admin' => 'The primary admin of the agency cannot lose their role.',
    ],
    'visit' => [
        'schedule_changed_since_read' => 'The viewing time has changed. Read it again before confirming.',
        'active_limit_reached' => 'You already have :max active visits on this property. Cancel one before requesting another.',
        'already_assigned' => 'This visit is already handled by another member of the agency.',
        // TCK-2585 — attribution en lot : l'agent désigné n'est pas du personnel de l'agence du bien.
        // TCK-2716 — « Créer sa fiche » depuis une visite.
        'agency_mismatch' => 'The customer would be created in another agency than the one of the visit\'s property: switch to that agency\'s workspace.',
        'agent_not_staff' => 'The chosen agent must be on the property\'s agency staff.',
        // TCK-2744 — l'agent a déjà une visite confirmée qui chevauche cette heure (sur un autre bien).
        'agent_overlap' => 'The agent is already booked at this time by another confirmed visit.',
        'cannot_cancel' => 'This visit cannot be cancelled in its current state.',
        'cannot_complete' => 'This visit cannot be completed in its current state.',
        'cannot_mark_no_show' => 'Only a scheduled or confirmed visit whose time has passed can be marked as a no-show.',
        'closed' => 'A completed or cancelled visit can no longer be changed.',
        // TCK-2716 — une visite rattachée n'est jamais rattachée à une autre fiche.
        'customer_already_linked' => 'This visit already has a customer record.',
        'feedback_agent_only' => 'Only the agent in charge can give the agent feedback.',
        'feedback_not_completed' => 'Feedback is only possible once the visit is completed.',
        'feedback_visitor_only' => 'Only the visitor can give the customer feedback.',
        'feedback_window_closed' => 'The time to give feedback on this visit has passed.',
        'not_scheduled_confirm' => 'Only a scheduled visit can be confirmed.',
        'own_property' => 'This is your own property: you do not need to request a visit.',
        'property_closed' => 'This property is no longer available: the visit can no longer change slot.',
        'property_unavailable' => 'This property is not open for visits.',
        'reassign_forbidden' => 'Changing the agent of an already assigned visit requires the assign right.',
        'report_exists' => 'This visit already has a report: edit it instead.',
        'report_missing' => 'This visit has no report to edit yet.',
        'report_not_closable' => 'Only a completed visit, or a confirmed visit whose time has passed, can be reported.',
        'reschedule_inactive' => 'Only a pending or confirmed visit can change slot.',
        'slot_overlap' => 'Another confirmed visit already covers this slot on this property.',
        'staff_only' => 'Only the staff of the property\'s agency can confirm, complete, cancel or move this visit.',
        // TCK-3763 (P325.05) — l'heure fixée est passée, la visite n'a pas été confirmée.
        'time_passed' => 'This visit was not confirmed and its time has passed: set a new time to confirm it.',
        // TCK-2502 — confirmer une visite demandée par tranche, c'est en fixer l'heure.
        'time_required' => 'This visit was requested for a time of day: set the time to confirm it.',
    ],
    'webhook' => [
        'body_unreadable' => 'The notification body cannot be read: send it again.',
        'endpoint_gone' => 'This notification address is no longer in service: each integration now has its own.',
        'endpoint_unknown' => 'Unknown notification address.',
        'ip_allowlist_not_configured' => 'The allowed address list is not configured.',
        'ip_not_allowed' => 'Source address not allowed.',
        'signature_invalid' => 'Invalid signature.',
        'signature_missing' => 'Missing signature.',
        'signature_not_configured' => 'Signature verification is not configured.',
        'transaction_id_missing' => 'Missing transaction identifier.',
        'verify_token_invalid' => 'Invalid subscription verify token.',
    ],
    'wizard_draft' => [
        'not_found' => 'No draft.',
    ],
    'webhook_log' => [
        'not_replayable' => 'This journal entry cannot be replayed: only an authenticated webhook that failed or matched nothing, with its body kept, can be.',
        'integration_unavailable' => 'The integration that validated this webhook is no longer active: it cannot be replayed.',
    ],
    'radar' => [
        'captures' => [
            'too_large' => 'A capture is too large: at most 20,000 pixels per side and 40 million pixels.',
            'unreadable' => 'A capture cannot be read as an image: send a JPEG, PNG or WebP screenshot.',
        ],
        'url' => [
            'invalid' => 'This URL cannot be read: its host name is unreadable.',
            'airbnb' => 'Airbnb is not a Radar source: its content is not collected.',
        ],
        'listing' => [
            'nothing_to_update' => 'Nothing to update: send at least one field of the listing.',
            'stage_conflict' => 'This listing is no longer at that stage: the action is not allowed.',
            'no_source_photos' => 'This listing has no photo to collect from its source: upload some by hand.',
            // TCK-3066 — `POST listings/{listing}/source` hors de `extraction_failed`.
            'not_failed' => 'This listing\'s extraction has not failed: a source is only added to a failed extraction.',
        ],
        'duplicate' => [
            'self' => 'A listing cannot be a duplicate of itself.',
            'chain' => 'This listing is already a duplicate, or already points to this one: pick the original listing.',
        ],
        'advertiser' => [
            'phone_invalid' => 'This number cannot be read as a Senegalese phone number.',
            'phone_unknown' => 'This number does not appear in the listing: only a number it has read can be attached.',
            'claim_required' => 'Take this advertiser in charge first: the action requires the claim.',
            'claimed_by_other' => 'This advertiser is claimed by another operator until :claimed_until.',
            'claim_not_held' => 'This claim is not yours: it cannot be released.',
            'do_not_contact' => 'This advertiser asked not to be contacted again: no message is prepared or sent to them.',
            'busy' => 'This advertiser is being changed right now: try again in a moment.',
            'phone_registered' => 'This number already belongs to an account: the Radar does not publish into an existing account; only the claim is offered to its holder.',
            'account_unavailable' => 'The account linked to this advertiser is deleted or blocked, or its space is suspended: nothing is published there.',
            'account_not_deleted' => 'The account linked to this advertiser is not deleted: only a deleted account can be unlinked.',
        ],
        'outreach' => [
            'locale_unsupported' => 'This language is not supported for the consent message.',
            'listing_foreign' => 'One of these listings does not belong to this advertiser.',
            'listing_not_ready' => 'One of these listings is not ready to be contacted: it must be reviewed (or already contacted, for a follow-up).',
            'listing_consented' => 'One of these listings is already covered by a valid consent: no need to contact it again.',
            'listing_pending' => 'A message about one of these listings has been sent and has no outcome yet: follow it up, or record its outcome.',
            'follow_up_invalid' => 'This message cannot be followed up: it must be sent, without an outcome, and be the last of its chain.',
            'follow_up_limit' => 'The follow-up limit is reached for this message.',
            'not_prepared' => 'This message is no longer in the prepared state: it can no longer be edited or sent.',
            'parts_missing' => 'The greeting and the summary must be written: neither can be empty.',
            'nothing_to_update' => 'Nothing to update: give the greeting or the summary.',
            'not_sent' => 'This message has not been sent: no reply or outcome can be recorded on it.',
            'outcome_final' => 'This message is closed: no reply or outcome can be added to it any more.',
            'superseded' => 'This message has been followed up: record the reply or outcome on the latest follow-up.',
            'reply_pending' => 'A reply to this message is still waiting for its verification or its outcome: wait for its verdict, or record its outcome, before going further.',
        ],
        'consent' => [
            'reply_required' => 'No reply has been added to this message: add the advertiser\'s captures before confirming the consent.',
            'reason_required' => 'The AI verdict does not point to a consent (:discordances): write the reason for confirming it.',
            // TCK-3191 (ADR-0143 amendé) — trancher une réponse reçue après l'issue.
            'already_settled' => 'This reply has already been settled.',
            'outcome_required' => 'This message has no final outcome yet: record its outcome to settle the reply.',
            'refusal_reason_required' => 'The AI read this reply as a refusal: settle it as STOP, or write why it needs no follow-up.',
        ],
        'message' => [
            'generation_incomplete' => 'The model did not write the greeting and the summary: write them yourself.',
        ],
        'review' => [
            'incomplete' => 'The listing is incomplete: a property type, a contract, a price and a neighborhood from the referential are required.',
        ],
        'photo' => [
            'not_found' => 'This photo is not in this listing\'s reserve.',
            'reserve_full' => 'The photo reserve is full: :max photos at most.',
            'too_large' => 'A photo is too large: its dimensions exceed the accepted limits.',
            'unreadable' => 'A photo cannot be read as an image: send a JPEG, PNG or WebP.',
        ],
        'publish' => [
            'listing_foreign' => 'One of these listings is not this advertiser\'s, or does not exist.',
            'not_covered' => 'One of these listings is not covered by a confirmed, unrevoked agreement: it cannot be published.',
            'photos_pending' => 'The photos of one of these listings are still being prepared: wait for them to finish, or restart the collection.',
            'no_photo' => 'One of these listings has no photo in its reserve: collect some from the source, or upload some.',
            'missing_field' => 'One of these listings is incomplete: the type, contract, price and a neighbourhood from the reference list are required.',
            'too_many_photos' => 'These listings have :count photos in all, and one publication accepts :max at most: publish them in several batches.',
            'activation_unavailable' => 'Phone login is off in this environment: the account created for the advertiser could not be opened with an SMS code. Nothing is published until it is on.',
            'otp_preview_active' => "The SMS code preview is active in this environment: the activation code would come back in the response, and anyone who knows the advertiser's number could open their account. Nothing is published while it is.",
            'nothing_published' => 'No property is published for this advertiser: there is no message to compose.',
            // TCK-2394 (ADR-0079)
            'under_mandate' => 'This advertiser\'s properties are published under mandate: they are no longer published for them in an account.',
        ],
        // TCK-2395 — outreach through the API, from the WhatsApp number dedicated to the Radar.
        'whatsapp' => [
            'not_configured' => 'The Radar WhatsApp number is not configured: send this message through WhatsApp by hand.',
            'same_number' => 'The number or token configured for the Radar is the notifications one: it is never used for outreach. Nothing was sent.',
            'template_missing' => 'No approved Meta template for this clauses version or this language: send this message through WhatsApp by hand.',
            'message_mismatch' => 'The Meta template would not render the exact saved text of this message: prepare a new one.',
            'send_failed' => 'Meta refused to send it (:reason): nothing was recorded, the message is still prepared.',
            'summary_too_long' => 'To send through the API, the summary must not exceed :max characters: shorten it, or send this message through WhatsApp by hand.',
        ],
        // TCK-2390 — the advertiser's claim, public page: no Radar wording.
        'claim' => [
            'invalid' => 'This link does not exist.',
            'expired' => 'This link has expired. Reply to the message you received to ask for a new one.',
            'revoked' => 'This link is no longer valid.',
            'purged' => 'This link is no longer valid: it can only be used to stop being contacted.',
            'unavailable' => 'This page is not available right now. Please try again later.',
            'account_unavailable' => 'The account linked to this number cannot be opened here. Write to us to recover it.',
            'terms_outdated' => 'The terms of use have changed since this page was opened: reload it to read the current version.',
            'listing_unavailable' => 'One of these listings is no longer offered: reload the page.',
            'nothing_selected' => 'Choose at least one listing to publish.',
            'login_required' => 'This number already has a Takussan account: sign in first.',
            'wrong_account' => 'You are signed in with another account: sign out, then open this link again.',
            'account_changed' => 'This account changed in the meantime: reload the page.',
            'support_required' => 'This number is linked to two Takussan accounts: write to us and we will merge them.',
            // TCK-2394 (ADR-0079) — un mandat posé après la reprise, sur un annonceur délié de son compte (TCK-2421).
            'under_mandate' => 'Your listings are published by Takussan on your behalf again: reload the page to take them back into your own space.',
            'name_contains_phone' => 'The first name and the space name cannot contain a phone number.',
            // TCK-2421 — un bien sous mandat porte de la gestion : la reprise passe par le support.
            'mandate_support_required' => 'Your listings published by Takussan cannot be taken back from this page: write to us and we will move them into your space.',
            // TCK-2421 — l'espace de l'annonceur n'est pas actif (suspendu ou inactif) : ses biens restent sous mandat, en ligne.
            'space_suspended' => 'Your Takussan space is not active: your listings stay published by Takussan on your behalf, and you can take them back once your space is restored.',
            // TCK-3193 — son agence attend sa première vérification : ses biens restent sous mandat, en ligne.
            'space_unverified' => 'Your agency is not verified yet: your listings stay published by Takussan on your behalf, and you can take them back once your agency is verified.',
            // TCK-3195 — hors mandat, son agence attend sa première vérification : rien ne s'y publie encore.
            'agency_unverified' => 'Your agency is not verified yet: your listings cannot be published there for now.',
            // TCK-2446 — hors mandat, l'espace du compte n'est pas actif : rien ne s'y publie, la réclamation est refusée.
            'space_unavailable' => 'Your Takussan space is not active: your listings cannot be published there for now. Write to us to reactivate it.',
        ],
        // TCK-2392 — automatic collection and cross-site duplicate merging.
        'merge' => [
            'not_automatic' => 'This listing was not merged automatically: only an automatic merge can be split here.',
        ],
        'crawl' => [
            'active' => 'A pass is already running on this site: wait for it to finish.',
            'unknown_site' => 'This site is not collected: no adapter reads it.',
            // TCK-2438 — start URLs set from the console.
            'start_urls_too_many' => 'Too many start URLs: :max at most per site.',
            'start_url_too_long' => 'This start URL is too long: :max characters at most.',
            'start_url_invalid' => 'This start URL is not accepted: an https address, without credentials, port or fragment (#).',
            'start_url_host' => 'This start URL is not on the site: it must start from :hosts.',
            'start_url_duplicate' => 'This start URL is already in the list.',
            'discovery_unavailable' => 'This site publishes no readable sitemap: sitemap discovery is not possible there.',
        ],
        // TCK-2468 / TCK-2469 (ADR-0087) — Radar targets and the demand that keeps them up to date.
        'targets' => [
            'retired' => 'This target is retired: it can no longer be changed. Create a new one.',
            'duplicate' => 'A target already has exactly these criteria.',
            'too_many' => 'Reverting this revision would exceed the cap on demand targets (:max at most).',
            'revision_reverted' => 'This revision has already been reverted.',
            'revision_superseded' => 'A target in this revision has changed since (pinned, paused or retired): the revision can no longer be reverted.',
        ],
        'demand' => [
            'too_many' => 'The cap on demand targets is reached (:max at most).',
            'invalid_operation' => 'This operation is not recognised.',
            'unknown_target' => 'This target does not exist or is retired.',
            'target_protected' => 'This target is held by the operator: the demand does not touch it.',
            'uncovered' => 'These criteria cover none of the cited searches.',
            'invalid_name' => 'The target name is empty.',
        ],
        // TCK-2394 (ADR-0077, lot 4) — activation reminder; (ADR-0079) publication under mandate.
        'activation' => [
            'already_active' => 'This advertiser\'s account is already activated: there is nothing left to remind them of.',
            'revoked' => 'One of this advertiser\'s agreements has been withdrawn, or their number erased: no reminder is prepared for them.',
            'nothing_published' => 'None of the properties published for this advertiser is online: the reminder would have nothing to say.',
            'too_soon' => 'The last reminder, or the publication, is less than a period old: the next reminder can go from :available_at.',
            'under_mandate' => 'This advertiser\'s properties are published under mandate: they have no account to activate.',
            'just_sent' => 'This reminder was just marked as sent: a second marking would not count as another reminder.',
        ],
        // TCK-3063 (ADR-0143) — "Remind to claim".
        'claim_reminder' => [
            'revoked' => 'A consent of this advertiser was withdrawn, or their number was erased: no reminder is sent to them.',
            'nothing_to_claim' => 'This advertiser has nothing to claim: no listing with a confirmed consent is awaiting publication, or they have already claimed them and publication is under way.',
            'expired' => 'The claim link has expired: a reminder does not extend it, a new consent is needed.',
            'reply_pending' => 'A reply from this advertiser is waiting to be decided: nothing is sent to them before that.',
            'limit_reached' => 'Claim reminders are used up: a super administrator can publish for them.',
            'too_soon' => 'The last claim reminder is too recent: the next one will be possible later.',
            'not_claimed_by_you' => 'Take charge of this advertiser first: the reminder is sent under your name.',
        ],
        'mandate' => [
            'disabled' => 'Publication under mandate is switched off (ADR-0079 proposed): nothing is published under mandate.',
            'space_missing' => 'No mandate space is designated, or it is not active, not verified yet, subject to approval, or has no primary admin able to sign in: designate one in the platform settings.',
            'account_exists' => 'An account is already linked to this advertiser: publish for them in their space, not under mandate.',
        ],
    ],
    'pay_link' => [
        'not_found' => 'This payment link does not exist.',
        'gone' => 'This payment link is no longer valid. Ask :agency for a new one.',
        'receipt_unavailable' => 'The receipt is only available once the payment has been received.',
    ],
    // TCK-2811 — un échec du pilote PDF, sur toute route qui rend un PDF
    'pdf' => [
        'render_busy' => 'The service that produces PDF documents is overloaded: try again in a minute.',
        'render_failed' => 'The PDF document could not be produced. Try again in a moment.',
    ],
    // TCK-2969 (ADR-0130) — commitments in a thread.
    'commitment' => [
        'no_agency' => 'This conversation is not linked to any agency: it cannot hold a commitment.',
        'team_note_source' => 'A commitment cannot be noted from a team note.',
        'source_elsewhere' => 'This message does not belong to this conversation.',
        'holder_not_participant' => 'The person making the commitment must take part in the conversation.',
        'beneficiary_not_participant' => 'The person the commitment is made to must take part in the conversation.',
        'not_yours' => 'You can only note your own commitment.',
        'due_in_past' => 'A commitment must be due in the future.',
        'invalid_state' => 'This action is not possible in the current state of the commitment.',
        // TCK-2970 (ADR-0130 §§ 3 et 4)
        'already_reopened' => 'This commitment has already been reopened once by one of the two parties: only the agency can reopen it again.',
        'reminded_recently' => 'A reminder was already sent less than 24 hours ago.',
    ],
    // TCK-2974 (ADR-0131) — le copilote du fil
    'copilote' => [
        'indisponible' => 'The assistant is not available to you in this conversation.',
        'resume_inutile' => 'There are not enough new messages to summarise.',
        'coupe' => 'The assistant is turned off for now.',
        'budget_epuise' => 'The assistant has reached its limit for today. Please try again tomorrow.',
        'echec' => 'The assistant could not answer. Please try again in a moment.',
        'question_en_cours' => 'A question is already in progress.', // TCK-3165
        // TCK-2975 — la décision sur une proposition.
        'suggestion_introuvable' => 'This suggestion could not be found.',
        'suggestion_purgee' => 'This suggestion has expired and can no longer be decided.',
        'deja_decidee' => 'You have already decided on this suggestion.',
    ],
    // TCK-2981 (ADR-0132) — « Joindre par WhatsApp ».
    'pont' => [
        'not_allowed' => 'You cannot reach someone by WhatsApp in this conversation.',
        'not_participant' => 'This person is not an active participant in this conversation.',
        'no_phone' => 'This person has no phone number.',
        'invalid_phone' => "This person's phone number is not valid.",
        'opted_out' => 'This person has refused messages on this number.',
        'already_joined' => 'This person is already reached in this conversation.',
        'customer_not_in_room' => "This record does not belong to this conversation's lease.",
        'numero_deja_a_un_compte' => 'This number already belongs to another account.',
        'invitation_refused' => 'The invitation could not be sent. Please try again.',
        'invitation_uncertain' => "We don't know whether the invitation was sent. Wait a few minutes before sending it again.",
        'invitation_unavailable' => 'WhatsApp invitations are not available yet.',
        'unreachable' => 'This person cannot be reached at the moment.',
        'link_not_resendable' => 'This link no longer needs to be sent again: it arrived, or the action is no longer expected.',
        'link_not_sent' => 'The link could not be sent. Please try again.',
        'link_uncertain' => "We don't know whether the link was sent. Wait a few minutes before sending it again.",
    ],
    // TCK-2982 (ADR-0132 § 5) — le lien d'action signé.
    'action_link' => [
        'expired' => 'This link has expired.',
        'used' => 'This link has already been used.',
        'revoked' => 'This link is no longer valid.',
        'code_required' => 'Enter the code you received by SMS.',
        'code_invalid' => 'This code is not correct.',
        'code_locked' => 'Too many attempts: try again later.',
        'resend_too_soon' => 'Please wait before requesting a new code.',
        'no_phone' => 'No number can receive the code.',
        'sms_not_sent' => 'The code could not be sent. Please try again.',
        'sms_limit_reached' => 'Too many codes requested by SMS within an hour: request a new one in :minutes min.',
        'nothing_to_sign' => 'There is nothing left for you to sign.',
    ],
];
