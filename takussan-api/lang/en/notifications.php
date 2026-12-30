<?php

return [

    'salutation' => 'The Takussan team',
    // P235.03 (TCK-2369) — une personne sans nom dans un avis (`NotificationCode::PARAM_PERSON`).
    // TCK-3240 — deux montants de devises différentes dans la même variable.
    'amounts_and' => ':first and :second',
    'unnamed_person' => '(unnamed)',

    // TCK-249 — Invitation lifecycle emails.
    'invitation' => [
        'subject' => 'You have a Takussan invitation',
        'reminder_subject' => 'Reminder — your Takussan invitation',
        'greeting' => 'Hello,',
        'intro' => 'You have been invited to join Takussan as a :role.',
        'reminder_intro' => 'Friendly reminder: your Takussan invitation as :role is still pending.',
        'action' => 'Accept the invitation',
        'expires_at' => 'This link expires on :date.',
        'ignore' => 'If this invitation does not concern you, you may ignore this email.',
    ],

    'invitation_accepted' => [
        'subject' => ':email accepted your invitation',
        'greeting' => 'Hello,',
        'intro' => ':email has just accepted your invitation and joined the platform as :role.',
        'intervention' => 'You had invited them for the maintenance request “:title” (:reference). Follow their answer on its page.',
    ],

    'invitation_expired' => [
        'subject' => 'Your invitation to :email has expired',
        'greeting' => 'Hello,',
        'intro' => 'The invitation you sent to :email expired before it was accepted.',
        'advice' => 'You can resend it from your dashboard to nudge the recipient.',
    ],

    'registration' => [
        'subject' => 'Confirm your email address',
        'greeting' => 'Welcome to Takussan!',
        'intro' => 'Please confirm your email address by clicking the button below.',
        'action' => 'Verify email',
        'expire' => 'This verification link will expire in :count minutes.',
        'ignore' => 'If you did not create an account, no further action is required.',
    ],

    'password_reset' => [
        'subject' => 'Reset your password',
        'greeting' => 'Hello!',
        'intro' => 'You are receiving this email because we received a password reset request for your account.',
        'action' => 'Reset password',
        'expire' => 'This password reset link will expire in :count minutes.',
        'ignore' => 'If you did not request a password reset, no further action is required.',
    ],

    'agency_admin_activation' => [
        'subject' => 'Activate your Takussan account',
        'greeting' => 'Hello!',
        'intro' => 'An agency manager account has been created for you on Takussan. Choose your password to activate it, then set up your agency.',
        'action' => 'Activate my account',
        'expire' => 'This activation link will expire in :count days.',
    ],

    'new_booking' => [
        'subject' => 'New booking #:reference',
        'greeting' => 'Hello,',
        'intro' => 'Your booking #:reference has been created and is now pending confirmation.',
        'details' => 'Stay: from :start to :end.',
        'sms' => 'Takussan: your booking #:reference is pending confirmation. Stay from :start to :end.',
    ],

    'digest' => [
        'subject' => 'Your Takussan digest (:count new)',
        'greeting' => 'Hello,',
        'intro' => 'Here is a summary of the notifications you received since yesterday.',
        'footer' => 'Visit the notification center to see all your alerts.',
        'see_all' => 'See all notifications',
        'unsubscribe' => 'Unsubscribe from digest emails',
    ],

    // TCK-2633 — le nom des filtres de `GET /api/notifications` dans un 422.
    'attributes' => [
        'filters' => 'filters',
        'unread_filter' => 'unread',
        'action_filter' => 'to do',
        'family_filter' => 'family',
    ],
    'types' => [
        'booking' => 'Bookings',
        'payment' => 'Payments',
        'lease' => 'Leases',
        'maintenance' => 'Maintenance',
        'visit' => 'Visits',
        'message' => 'Messages',
        'system' => 'System',
        'bank_statement_imported' => 'Bank statement imported',
        'bank_statement_finalized' => 'Bank statement finalized',
        'role_delegated' => 'Role delegation',
        'role_delegation_expired' => 'Delegation expired',
        'role_delegation_revoked' => 'Delegation revoked',
    ],

    'task_due_reminder' => [
        'subject' => 'Reminder: task due soon — :title',
        'greeting' => 'Hello,',
        'intro' => 'Your task ":title" is due tomorrow at :datetime.',
        'intro_soon' => 'Your task ":title" is due on :datetime.',
    ],

    'lease_late_fee_applied' => [
        'subject' => 'Late fee applied on payment :reference',
        'greeting' => 'Hello,',
        'intro' => 'A late fee of :amount has been applied to payment :reference.',
        'details' => 'Computed at :percent% of the remaining balance (:base).',
        // TCK-593 — ce que dit la notification est ce que dit l'écran (`late_fee_payable_online`).
        'pay_online' => 'It will be added to the amount of your online payment.',
        'pay_at_agency' => 'It is to be settled with your agency; it will not be requested with the online payment.',
    ],

    // TCK-3908 (P334.04) — l'effacement décidé par la plateforme.
    'account_deletion_decided' => [
        'subject' => 'Takussan has decided to delete your account',
        'greeting' => 'Hello,',
        'intro' => 'Takussan has decided to delete your account. The deletion will be carried out on :date.',
        'consequences' => 'Your personal data will be irreversibly anonymized. Accounting and legal records (payments, leases, invoices) will be retained anonymously in accordance with applicable law.',
        'action' => 'Contest the deletion',
        'ignore' => 'To contest this decision, sign in before that date and cancel the deletion from your profile: the person who decided it will be told. If your account is blocked, contact support.',
        'sms' => 'Takussan has decided to delete your account on :date. To contest this, sign in before that date and cancel the deletion.',
    ],

    'account_deletion_requested' => [
        'subject' => 'Account deletion request received',
        'greeting' => 'Hello,',
        'intro' => 'We have registered your account deletion request. It will be executed on :date.',
        'consequences' => 'Your personal data will be irreversibly anonymized. Accounting and legal records (payments, leases, invoices) will be retained anonymously in accordance with applicable law.',
        'action' => 'Cancel deletion',
        'ignore' => 'If you did not initiate this request, cancel it immediately and change your password.',
        // P193.04 (TCK-2051) — un compte sans e-mail : SMS au numéro vérifié.
        'sms' => 'Takussan: your account deletion request is recorded. It will be carried out on :date. To cancel it, sign in before that date.',
    ],

    // TCK-272 — step-up code for accounts without a usable password
    // (OAuth, invitation, provisioning). No clickable link on purpose: this
    // confirms a destructive act, it does not invite one.
    // TCK-596 (ADR-0042 §2) — le code à usage unique qui vaut signature d'un bail.
    'lease_signature_code' => [
        'subject' => 'Your signing code for lease :reference',
        'greeting' => 'Hello,',
        'intro' => 'Here is the code to enter to sign lease :reference:',
        'expires' => 'This code is valid for :minutes minutes and can only be used once.',
        'ignore' => 'If you did not ask for anything, ignore this message: without this code, nothing is signed.',
        'sms' => 'Takussan: your signing code for lease :reference is :code (valid :minutes min). Do not share it.',
    ],
    // TCK-2646 (ADR-0098) — the code authenticating the tenant who signs the inventory on the
    // agent's phone. SMS only: no e-mail version.
    // TCK-2982 (ADR-0132 § 5) — le code de signature par lien d'action, au numéro du lien.
    'action_link_signature_code' => [
        'sms' => 'Takussan: code to sign the inventory (lease :reference): :code, valid for :minutes min. Do not share it with anyone.',
    ],
    'inventory_signature_code' => [
        'sms' => 'Takussan: inventory signing code (lease :reference): :code, valid :minutes min. Type it yourself, in front of the agent.',
    ],
    'account_deletion_step_up' => [
        'subject' => 'Your account deletion confirmation code',
        'greeting' => 'Hello,',
        'intro' => 'Here is the code to enter to confirm the deletion of your account:',
        'expires' => 'This code is valid for :minutes minutes and can only be used once.',
        'ignore' => 'If you did not initiate this request, ignore this e-mail: without this code, nothing will be deleted.',
    ],

    // TCK-3602 (P296.06)
    'linked_account_step_up' => [
        'subject' => 'Your code to change your connected accounts',
        'greeting' => 'Hello,',
        'intro' => 'Here is the code to enter to link or remove a Google or Facebook account:',
        'expires' => 'This code is valid for :minutes minutes and can only be used once.',
        'ignore' => 'If you did not make this request, ignore this e-mail: without this code, nothing changes.',
    ],

    'account_deletion_reminder' => [
        'subject' => 'Reminder: account deletion in :days days',
        'greeting' => 'Hello,',
        'intro' => 'Your account will be deleted in :days days, on :date. If you change your mind, you can still cancel the deletion.',
        // TCK-3908 — décidée par la plateforme.
        'intro_decided' => 'Takussan has decided to delete your account: it will be deleted in :days days, on :date. To contest this decision, cancel the deletion before that date.',
        'ignore_decided' => 'If you do not contest this decision, no further action is required.',
        'action' => 'Cancel deletion',
        'ignore' => 'If you confirm the deletion, no further action is required.',
        // P193.04 (TCK-2051) — un compte sans e-mail : SMS au numéro vérifié.
        'sms' => 'Takussan: your account will be deleted in :days days, on :date. To cancel, sign in before that date.',
    ],

    'account_deletion_executed' => [
        'subject' => 'Your account has been deleted',
        'greeting' => 'Hello,',
        'intro' => 'Your Takussan account has been deleted and your personal data has been irreversibly anonymized.',
        'retention' => 'In accordance with legal obligations, certain accounting records (payments, invoices) are kept anonymously for 10 years.',
        'contact' => 'For any questions, please contact our support team.',
        // P193.04 (TCK-2051) — un compte sans e-mail : SMS au numéro vérifié.
        'sms' => 'Takussan: your account has been deleted and your personal data anonymised.',
    ],

    'lease_deposit_refunded' => [
        'subject' => 'Deposit refund recorded — lease :reference',
        'greeting' => 'Hello,',
        'intro' => 'The refund of your deposit for lease :reference has been recorded: :amount to be returned to you.',
        'retention' => 'A retention of :amount has been applied. Reason: :reason.',
    ],

    'lease_renewed' => [
        'subject' => 'Your lease has been renewed — :reference',
        'greeting' => 'Hello,',
        'intro' => 'An amendment has been created for your lease (:reference). The new terms now apply.',
        'period' => 'Period: from :start to :end.',
        'period_open' => 'Period: from :start, with no end date.',
    ],

    // TCK-265 — one-shot welcome notification fired on Lease.activated.
    'tenant_welcome' => [
        'subject' => 'Welcome home — lease :reference',
        'subject_deja_en_place' => 'Your lease :reference is active',
        'greeting' => 'Hello,',
        'intro' => 'Your lease :reference is now active.',
        'body' => 'Track your upcoming payments, request maintenance and access your documents from your tenant space.',
        'action' => 'Open my tenant space',
    ],

    // TCK-266 — J+7 reminder when the move-in inventory is still unsigned.
    'tenant_inventory_reminder' => [
        'subject' => 'Reminder — move-in inventory still unsigned (lease :reference)',
        'greeting' => 'Hello,',
        'intro' => 'Your move-in inventory for lease :reference has not been signed yet.',
        'body' => 'Without a signed inventory, your file remains incomplete. Sign in to your tenant space to finalize the signature.',
        'action' => 'Sign the inventory',
    ],

    'agent_tenant_inventory_reminder' => [
        'subject' => 'Tenant late on move-in inventory — lease :reference',
        'greeting' => 'Hello,',
        'intro' => ':tenant has not signed the move-in inventory for lease :reference yet (more than 7 days).',
        'body' => 'Check with your tenant whether a follow-up or assistance is needed to complete the signature.',
        'action' => 'View pending onboardings',
        'unknown_tenant' => 'The tenant',
    ],

    'lease_early_termination' => [
        'greeting' => 'Hello,',
        'penalty_line' => 'Early termination penalty: :amount. Due before the effective date.',
        'requested' => [
            'subject' => 'Early termination requested — lease :reference',
            'intro' => 'An early termination has been requested on lease :reference. Effective date: :date.',
            'intro_by' => 'An early termination was requested by :author on lease :reference. Effective date: :date.',
            'author' => ['tenant' => 'the tenant', 'landlord' => 'the landlord', 'agency' => 'the agency', 'platform' => 'Takussan'],
        ],
        'cancelled' => [
            'subject' => 'Early termination cancelled — lease :reference',
            'intro' => 'The early termination request on lease :reference has been cancelled. The lease remains active.',
            'intro_by' => 'The early termination request on lease :reference has been cancelled by :author. The lease remains active.',
            'author' => ['tenant' => 'the tenant', 'landlord' => 'the landlord', 'agency' => 'the agency', 'platform' => 'Takussan'],
        ],
        'confirmed' => [
            'subject' => 'Lease terminated — :reference',
            'intro' => 'Lease :reference has been closed as of :date.',
        ],
    ],

    // TCK-3780 (P326.06, ADR-0151 § 5) — la rupture d'une vente signée.
    'sale_cancellation' => [
        'requested' => [
            'subject' => 'Sale cancellation requested — contract :reference',
            'intro' => 'The cancellation of the sale has been requested on contract :reference. Effective date: :date.',
            'intro_by' => 'The cancellation of the sale was requested by :author on contract :reference. Effective date: :date.',
            'author' => ['tenant' => 'the buyer', 'landlord' => 'the seller', 'agency' => 'the agency', 'platform' => 'Takussan'],
        ],
        'cancelled' => [
            'subject' => 'Sale cancellation withdrawn — contract :reference',
            'intro' => 'The cancellation request on contract :reference has been withdrawn. The sale remains active.',
            'intro_by' => 'The cancellation request on contract :reference has been withdrawn by :author. The sale remains active.',
            'author' => ['tenant' => 'the buyer', 'landlord' => 'the seller', 'agency' => 'the agency', 'platform' => 'Takussan'],
        ],
        'confirmed' => [
            'subject' => 'Sale cancelled — contract :reference',
            'intro' => 'The sale under contract :reference is cancelled as of :date.',
        ],
    ],

    'lease_rent_reviewed' => [
        'subject' => 'Rent review — lease :reference',
        'greeting' => 'Hello,',
        'intro' => 'The monthly rent of lease :reference has been reviewed: :old → :new.',
        'effective' => 'Effective date: :date.',
        'reason' => 'Reason: :reason',
    ],

    'invoice_reminder_sent' => [
        'subject' => 'Reminder — invoice :reference overdue',
        'greeting' => 'Hello,',
        'intro' => 'Invoice :reference is :days days overdue (due date: :due_date).',
        'amount' => 'Amount due: :amount.',
        'cta' => 'Please settle the invoice as soon as possible to avoid further reminders.',
    ],

    'booking_expired' => [
        'subject' => 'Booking request #:reference expired',
        'greeting' => 'Hello,',
        'intro' => 'Your booking request #:reference for :property has expired.',
        'expired_reason' => 'The reservation request was not responded to within the agency\'s specified timeframe.',
        // TCK-3605 — a suspended agency was not late: it could not answer.
        'agency_suspended_reason' => 'The agency managing this property is suspended: it could not answer your request.',
        'next_steps' => 'You may submit a new booking request if the property is still available.',
        'unknown_property' => 'Unknown property',
    ],

    'threshold_alert' => [
        'title' => 'KPI alert — :metric',
    ],

    // TCK-575 — GDPR export ready e-mail (see the fr file).
    'data_export_ready' => [
        'subject' => 'Your data export is ready',
        'greeting' => 'Hello,',
        'intro' => 'Your Takussan portability archive is ready.',
        'action' => 'Open “My data”',
        'expires' => '{1} You can download it from that page for :count day.|[2,*] You can download it from that page for :count days.',
    ],

    // TCK-588 — alertes administrateur (canaux Slack, Discord, e-mail de l'exploitant).
    'admin_alert' => [
        'test_message' => '[TEST] :event triggered by a synthetic test.',
        'activity_message' => ':event — actor :actor, subject :subject',
        'failing_suffix' => ' — failing probes: :probes',
    ],

    // TCK-588 — salutation et bouton des e-mails rendus par code (CodedNotification).
    'greeting' => 'Hello,',
    'open' => 'Open',

    // TCK-4074 — la partie qui a fait le geste, après « par » (`NotificationCode::PARAM_PARTY`).
    'parties' => [
        'client' => 'the client',
        'requester' => 'the requester',
        'provider' => 'the service provider',
        'tenant' => 'the tenant',
        'landlord' => 'the landlord',
        'agency' => 'the agency',
        'holder' => 'the person who made it',
    ],

    // TCK-4058 — ce qu'est une échéance de bail qui n'est pas un loyer (`NotificationCode::PARAM_PAYMENT_KIND`).
    'payment_kinds' => [
        'deposit' => 'security deposit',
        'charges' => 'charges',
        'regularization' => 'charges adjustment',
        'penalty' => 'penalty',
        'sale_price' => 'sale price',
    ],
    'payment_kinds_sms' => [
        'regularization' => 'adjustment',
    ],

    // TCK-588 (ADR-0032) — une notification est un CODE rendu par surface dans la langue du destinataire : `codes.<code>.<surface>` (title, body, sms ; mail_subject/mail_body retombent sur title/body ; `_link` quand le lien de paiement est fourni). LangGroupParityTest garde les trois langues.
    'codes' => [
        // TCK-2704 — une Vedette ou un Badge a pris fin (`BoostEndedNotification`, texte venu de `credits.boost.ended`).
        'boost' => [
            // Au titulaire du bien.
            'ended' => [
                'title' => 'Promotion ended',
                'body' => 'The promotion of “:property” has ended.',
                'sms' => 'Takussan: the promotion of “:property” has ended.',
            ],
        ],
        'impersonation' => [
            'ended' => [
                'title' => 'Your account was viewed by the Takussan team',
                'body' => 'A member of the Takussan team, :operator, viewed your account read-only from :started_at to :ended_at. Reason: :reason. No change was made on your behalf.',
                'sms' => 'Takussan: our team viewed your account read-only (:operator). Details in your notifications.',
            ],
        ],
        'agency' => [
            // TCK-2704 — aux super-admins : demande de passage en agence professionnelle (`AgencyUpgradeRequestSubmittedNotification`).
            'upgrade_requested' => [
                'title' => 'New agency upgrade request: :agency',
                'body' => 'The agency :agency is asking to upgrade to professional. Review the request.',
                'sms' => 'Takussan: upgrade request from agency :agency.',
            ],
            'suspended' => [
                'title' => 'Agency suspended: :agency',
                'body' => 'The agency :agency has been suspended by the platform. Reason: :reason. Its listings are no longer published and its workspace is read-only.',
                'sms' => 'Takussan: the agency :agency is suspended. Its listings are removed from the site.',
            ],
            // TCK-3617 (P295.05) — au tiers : ce qui lui reste possible, jamais le motif.
            'suspended_for_client' => [
                'title' => 'Agency suspended: :agency',
                'body' => 'The agency :agency, which handles your file, is suspended on Takussan. You can still view it, pay online what is due, cancel your visit or booking, and give your notice.',
                'sms' => 'Takussan: the agency :agency is suspended. Your file can still be viewed.',
            ],
            'reinstated' => [
                'title' => 'Suspension lifted: :agency',
                'body' => 'The suspension of the agency :agency has been lifted. Reason: :reason. Its public listings are visible again.',
                'sms' => 'Takussan: the suspension of :agency is lifted.',
            ],
            'member_deletion_requested' => [
                'title' => 'Account deletion requested: :member',
                'body' => ':member has requested the deletion of their account, effective :scheduled_for. Their portfolio in the agency: :tasks task(s), :visits visit(s), :maintenance maintenance request(s), :responsible_properties propert(y/ies) as lead agent, :held_properties propert(y/ies) entered, :collaborations collaboration(s), :customers client(s) followed, :contact_leads unhandled contact request(s), :owner_referents landlord(s) they are the lead contact for. Hand it over to a colleague before that date from the team page: :url',
                'sms' => 'Takussan: :member deletes their account on :scheduled_for. Hand over their portfolio from the team page.',
            ],
        ],
        'provider_collaboration' => [
            'ended_by_provider' => [
                'title' => 'Collaboration ended: :provider',
                'body' => ':provider has ended their collaboration with :agency. Their unfinished jobs are no longer assigned to them. To work together again, send them an invitation.',
                'sms' => 'Takussan: :provider has ended their collaboration with :agency.',
            ],
            'ended_by_agency' => [
                'title' => 'Collaboration ended: :agency',
                'body' => ':agency has ended its collaboration with you. Its unfinished jobs are no longer assigned to you.',
                'sms' => 'Takussan: :agency has ended its collaboration with you.',
            ],
            'resumed' => [
                'title' => 'Collaboration resumed: :agency',
                'body' => ':agency has resumed its collaboration with you and can assign you jobs again.',
                'sms' => 'Takussan: :agency has resumed its collaboration with you.',
            ],
        ],
        'platform_operator' => [
            'revoked' => [
                'title' => 'Operator removed: :operator',
                'body' => 'The platform console access of :operator has been removed. Reason: :reason.',
                'sms' => 'Takussan: console access of :operator removed.',
            ],
            // TCK-3081 — le niveau d'un opérateur a changé (ADR-0047, amendement du 2026-12-03).
            'level_changed' => [
                'title' => 'Operator level changed: :operator',
                'body' => 'The platform console level of :operator changes from :from to :to. Reason: :reason.',
                'sms' => 'Takussan: :operator is now :to on the console.',
            ],
        ],
        'lease_payment' => [
            // P351 (TCK-4051) — ce que le bailleur fait lui-même, dit à l'agence.
            'received_by_landlord' => [
                'title' => 'Sum received by the landlord: :property',
                'body' => 'The landlord recorded that they received :amount themselves for :property. The agency does not hold this sum: it is not to be paid out to them.',
                'sms' => 'Takussan: the landlord received :amount themselves (:property).',
            ],
            'due_soon' => [
                'title' => 'Rent due on :due_date',
                'body' => 'Your rent of :amount for :property is due on :due_date.',
                'body_link' => 'Your rent of :amount for :property is due on :due_date. Pay online: :payment_url',
                'sms' => 'Takussan: rent of :amount due on :due_date (:property).',
                'sms_link' => 'Takussan: rent of :amount due on :due_date. Pay: :payment_url',
                // TCK-2706 — a reminder merging rent and charges due the same day names both and details the
                // two amounts (`_rent_charges`, one link per due) ; charges alone say “charges”.
                'title_rent_charges' => 'Rent and charges due on :due_date',
                'body_rent_charges' => 'Your rent and charges for :property are due on :due_date: rent :rent, charges :charges, total :amount.',
                'body_rent_charges_link' => 'Your rent and charges for :property are due on :due_date: rent :rent, charges :charges, total :amount. Pay the rent: :payment_url — pay the charges: :charges_url',
                'sms_rent_charges' => 'Takussan: rent :rent + charges :charges = :amount, due on :due_date (:property).',
                'sms_rent_charges_link' => 'Takussan: rent :rent + charges :charges = :amount, due on :due_date. Rent: :payment_url Charges: :charges_url',
                'title_charges' => 'Charges due on :due_date',
                'body_charges' => 'Your charges of :amount for :property are due on :due_date.',
                'body_charges_link' => 'Your charges of :amount for :property are due on :due_date. Pay online: :payment_url',
                'sms_charges' => 'Takussan: charges of :amount due on :due_date (:property).',
                'sms_charges_link' => 'Takussan: charges of :amount due on :due_date. Pay: :payment_url',
                // TCK-4058 — l'échéance n'est pas un loyer : le texte la nomme.
                'title_kind' => 'Due on :due_date: :kind',
                'body_kind' => 'You have :amount left to pay for :property (:kind), by :due_date.',
                'body_kind_link' => 'You have :amount left to pay for :property (:kind), by :due_date. Pay online: :payment_url',
                'sms_kind' => 'Takussan: :kind, :amount due on :due_date (:property).',
                'sms_kind_link' => 'Takussan: :kind, :amount due on :due_date. Pay: :payment_url',
            ],
            'overdue' => [
                'title' => 'Rent overdue',
                'body' => '{1} Your rent of :amount for :property, due on :due_date, is :days day overdue.|[0,*] Your rent of :amount for :property, due on :due_date, is :days days overdue.',
                'body_link' => '{1} Your rent of :amount for :property, due on :due_date, is :days day overdue. Pay online: :payment_url|[0,*] Your rent of :amount for :property, due on :due_date, is :days days overdue. Pay online: :payment_url',
                'sms' => '{1} Takussan: rent of :amount is :days day overdue (:property).|[0,*] Takussan: rent of :amount is :days days overdue (:property).',
                'sms_link' => '{1} Takussan: rent of :amount is :days day overdue. Pay: :payment_url|[0,*] Takussan: rent of :amount is :days days overdue. Pay: :payment_url',
                // TCK-2706 — a reminder merging rent and charges due the same day names both and details the
                // two amounts (`_rent_charges`, one link per due) ; charges alone say “charges”.
                'title_rent_charges' => 'Rent and charges overdue',
                'body_rent_charges' => '{1} Your rent and charges for :property, due on :due_date, are :days day overdue: rent :rent, charges :charges, total :amount.|[0,*] Your rent and charges for :property, due on :due_date, are :days days overdue: rent :rent, charges :charges, total :amount.',
                'body_rent_charges_link' => '{1} Your rent and charges for :property, due on :due_date, are :days day overdue: rent :rent, charges :charges, total :amount. Pay the rent: :payment_url — pay the charges: :charges_url|[0,*] Your rent and charges for :property, due on :due_date, are :days days overdue: rent :rent, charges :charges, total :amount. Pay the rent: :payment_url — pay the charges: :charges_url',
                'sms_rent_charges' => '{1} Takussan: rent :rent + charges :charges = :amount, :days day overdue (:property).|[0,*] Takussan: rent :rent + charges :charges = :amount, :days days overdue (:property).',
                'sms_rent_charges_link' => '{1} Takussan: rent :rent + charges :charges = :amount, :days day overdue. Rent: :payment_url Charges: :charges_url|[0,*] Takussan: rent :rent + charges :charges = :amount, :days days overdue. Rent: :payment_url Charges: :charges_url',
                'title_charges' => 'Charges overdue',
                'body_charges' => '{1} Your charges of :amount for :property, due on :due_date, are :days day overdue.|[0,*] Your charges of :amount for :property, due on :due_date, are :days days overdue.',
                'body_charges_link' => '{1} Your charges of :amount for :property, due on :due_date, are :days day overdue. Pay online: :payment_url|[0,*] Your charges of :amount for :property, due on :due_date, are :days days overdue. Pay online: :payment_url',
                'sms_charges' => '{1} Takussan: charges of :amount are :days day overdue (:property).|[0,*] Takussan: charges of :amount are :days days overdue (:property).',
                'sms_charges_link' => '{1} Takussan: charges of :amount are :days day overdue. Pay: :payment_url|[0,*] Takussan: charges of :amount are :days days overdue. Pay: :payment_url',
                // TCK-4058 — l'échéance n'est pas un loyer : le texte la nomme.
                'title_kind' => 'Overdue: :kind',
                'body_kind' => '{1} You still owe :amount for :property (:kind). It was due on :due_date, :days day ago.|[0,*] You still owe :amount for :property (:kind). It was due on :due_date, :days days ago.',
                'body_kind_link' => '{1} You still owe :amount for :property (:kind). It was due on :due_date, :days day ago. Pay online: :payment_url|[0,*] You still owe :amount for :property (:kind). It was due on :due_date, :days days ago. Pay online: :payment_url',
                'sms_kind' => '{1} Takussan: :kind, :amount :days day overdue (:property).|[0,*] Takussan: :kind, :amount :days days overdue (:property).',
                'sms_kind_link' => '{1} Takussan: :kind, :amount :days day overdue. Pay: :payment_url|[0,*] Takussan: :kind, :amount :days days overdue. Pay: :payment_url',
            ],
            'overdue_landlord' => [
                'title' => 'Unpaid rent: :property',
                'body' => '{1} The rent of :amount from :tenant for :property is :days day overdue.|[0,*] The rent of :amount from :tenant for :property is :days days overdue.',
                'sms' => '{1} Takussan: rent of :amount from :tenant (:property) is :days day overdue.|[0,*] Takussan: rent of :amount from :tenant (:property) is :days days overdue.',
                // TCK-2706 — a reminder merging rent and charges due the same day names both and details the
                // two amounts (`_rent_charges`, one link per due) ; charges alone say “charges”.
                'title_rent_charges' => 'Unpaid rent and charges: :property',
                'body_rent_charges' => '{1} The rent and charges from :tenant for :property are :days day overdue: rent :rent, charges :charges, total :amount.|[0,*] The rent and charges from :tenant for :property are :days days overdue: rent :rent, charges :charges, total :amount.',
                'sms_rent_charges' => '{1} Takussan: rent :rent + charges :charges = :amount from :tenant (:property), :days day overdue.|[0,*] Takussan: rent :rent + charges :charges = :amount from :tenant (:property), :days days overdue.',
                'title_charges' => 'Unpaid charges: :property',
                'body_charges' => '{1} The charges of :amount from :tenant for :property are :days day overdue.|[0,*] The charges of :amount from :tenant for :property are :days days overdue.',
                'sms_charges' => '{1} Takussan: charges of :amount from :tenant (:property) are :days day overdue.|[0,*] Takussan: charges of :amount from :tenant (:property) are :days days overdue.',
                // TCK-4058 — l'échéance n'est pas un loyer : le texte la nomme.
                'title_kind' => 'Unpaid (:kind): :property',
                'body_kind' => '{1} :tenant still owes :amount for :property (:kind), :days day overdue.|[0,*] :tenant still owes :amount for :property (:kind), :days days overdue.',
                'sms_kind' => '{1} Takussan: :kind, :amount from :tenant (:property) :days day overdue.|[0,*] Takussan: :kind, :amount from :tenant (:property) :days days overdue.',
            ],
            'overdue_digest' => [
                'title' => '{1} :count overdue payment|[0,*] :count overdue payments',
                'body' => '{1} :count payment on your leases is overdue, totalling :total.|[0,*] :count payments on your leases are overdue, totalling :total.',
                'sms' => '{1} Takussan: :count overdue payment (:total).|[0,*] Takussan: :count overdue payments (:total).',
            ],
            'recorded' => [
                'title' => 'Payment recorded',
                'body' => 'Your payment of :amount for :property has been recorded.',
                'sms' => 'Takussan: payment of :amount recorded (:property).',
                'body_link' => 'Your payment of :amount for :property has been recorded. Your receipt: :receipt_url',
                'sms_link' => 'Takussan: payment of :amount recorded (:property). Receipt: :receipt_url',
            ],
            'received_landlord' => [
                'title' => 'Rent received: :property',
                'body' => ':tenant paid :amount for :property.',
                'sms' => 'Takussan: :tenant paid :amount (:property).',
                // TCK-4058 — l'échéance n'est pas un loyer : le texte la nomme.
                'title_kind' => 'Payment received: :property',
                'body_kind' => ':tenant paid :amount for :property (:kind).',
            ],
            'deposit_received_landlord' => [
                'title' => 'Deposit received: :property',
                'body' => ':tenant paid the :amount deposit for :property. It is held until the end of the lease: it is not rent and is not paid out to you.',
                'sms' => 'Takussan: :amount deposit received from :tenant (:property), held until the end of the lease.',
            ],
            'sale_received_landlord' => [
                'title' => 'Sale payment received: :property',
                'body' => ':tenant paid :amount towards the purchase of :property. This is not rent: if the sale is cancelled, it is returned to the buyer.',
                'sms' => 'Takussan: :amount received from :tenant towards the purchase of :property.',
            ],
            'settled_online' => [
                'title' => 'Payment received: :property',
                'body' => 'Your payment of :amount for :property has been received. Your receipt is available in your account.',
                'body_link' => 'Your payment of :amount for :property has been received. Your receipt: :receipt_url',
                'sms' => 'Takussan: payment of :amount received (:property).',
                'sms_link' => 'Takussan: payment of :amount received (:property). Receipt: :receipt_url',
            ],
            'refunded' => [
                'title' => 'Refund: :property',
                'body' => 'A refund of :amount was made on your rent payment for :property. Your receipt no longer covers the refunded amount.',
                'sms' => 'Takussan: refund of :amount on your rent (:property).',
                // TCK-4058 — l'échéance n'est pas un loyer : le texte la nomme.
                'body_kind' => 'A refund of :amount was made on your payment for :property (:kind). Your receipt no longer covers the refunded amount.',
                'sms_kind' => 'Takussan: refund of :amount on your payment, :kind (:property).',
            ],
            'refunded_landlord' => [
                'title' => 'Rent refunded: :property',
                'body' => ':amount of the rent paid by :tenant for :property was refunded through the online payment method.',
                'sms' => 'Takussan: :amount of the rent from :tenant (:property) refunded.',
                // TCK-4058 — l'échéance n'est pas un loyer : le texte la nomme.
                'title_kind' => 'Payment refunded: :property',
                'body_kind' => ':amount paid by :tenant for :property (:kind) was refunded through the online payment method.',
                'sms_kind' => 'Takussan: :amount paid by :tenant (:property, :kind) refunded.',
            ],
            // TCK-2793 — the late fee paid on its own, refunded through the online payment method.
            'late_fee_refunded' => [
                'title' => 'Refund: :property',
                'body' => 'A refund of :amount was made on the late fee you paid for :property.',
                'sms' => 'Takussan: refund of :amount on your late fee (:property).',
            ],
            'late_fee_refunded_landlord' => [
                'title' => 'Late fee refunded: :property',
                'body' => ':amount of the late fee paid by :tenant for :property was refunded through the online payment method.',
                'sms' => 'Takussan: :amount of the late fee from :tenant (:property) refunded.',
            ],
            // TCK-3535 (P297.06) — la première échéance peut être la caution : le texte ne dit pas « loyer ».
            'schedule_issued' => [
                'title' => 'Your payment schedule is available',
                'body' => 'The payment schedule for your lease of :property has been issued. First payment: :amount, due on :due_date.',
                'sms' => 'Takussan: payment schedule issued (:property). First payment: :amount, due on :due_date.',
            ],
            // P345.04 — the instalment may be the rent or its charges: the text does not say “rent”.
            'written_off' => [
                'title' => 'Payment written off: :property',
                'body' => 'The agency has written off the payment due on :due_date (:amount) for :property. You no longer have to pay it.',
                'sms' => 'Takussan: the payment due on :due_date (:amount) for :property is no longer owed.',
                // P355.08 — avec la pénalité de retard abandonnée.
                'body_late_fee' => 'The agency has written off the payment due on :due_date (:amount) for :property, and its late fee of :late_fee. You no longer have to pay them.',
                'sms_late_fee' => 'Takussan: the payment due on :due_date (:amount) and its late fee of :late_fee are no longer owed.',
            ],
            'written_off_landlord' => [
                'title' => 'Payment written off: :property',
                'body' => 'The agency has written off the payment due on :due_date (:amount) owed by :tenant for :property. Nothing was collected: it will not be part of any payout.',
                'sms' => 'Takussan: payment due on :due_date (:amount) from :tenant written off (:property).',
                // P355.08 — avec la pénalité de retard abandonnée.
                'body_late_fee' => 'The agency has written off the payment due on :due_date (:amount) owed by :tenant for :property, and its late fee of :late_fee. Nothing was collected: they will not be part of any payout.',
                'sms_late_fee' => 'Takussan: payment due on :due_date (:amount) and late fee of :late_fee from :tenant written off (:property).',
            ],
            // P349.01 — l'avis rectificatif d'un encaissement saisi par erreur.
            'annulled' => [
                'title' => 'Payment cancelled: :property',
                'body' => 'The :amount payment recorded on :paid_at for :property was entered by mistake: it has been cancelled. The payment due on :due_date is owed again.',
                'sms' => 'Takussan: :amount payment cancelled, entered by mistake (:property). It is still owed.',
            ],
            'annulled_landlord' => [
                'title' => 'Payment cancelled: :property',
                'body' => 'The :amount payment from :tenant recorded on :paid_at for :property was entered by mistake: it has been cancelled and no longer counts in your income.',
                'sms' => 'Takussan: :amount payment from :tenant cancelled, entered by mistake (:property).',
            ],
            // P355.07, P355.08 (TCK-4053) — la ligne ajoutée à la main, et la pénalité de retard réglée seule.
            'charges_added' => [
                'title' => 'Charges to pay: :property',
                'body' => 'Charges of :amount have been added to the payment schedule of your lease for :property, due on :due_date.',
                'body_unnamed' => 'Charges of :amount have been added to the payment schedule of your lease for :property.',
                'sms' => 'Takussan: charges of :amount added to pay (:property).',
            ],
            'regularization_added' => [
                'title' => 'Adjustment to pay: :property',
                'body' => 'An adjustment of :amount has been added to the payment schedule of your lease for :property, due on :due_date.',
                'body_unnamed' => 'An adjustment of :amount has been added to the payment schedule of your lease for :property.',
                'sms' => 'Takussan: adjustment of :amount added to pay (:property).',
            ],
            'penalty_added' => [
                'title' => 'Penalty to pay: :property',
                'body' => 'A penalty of :amount has been added to the payment schedule of your lease for :property, due on :due_date.',
                'body_unnamed' => 'A penalty of :amount has been added to the payment schedule of your lease for :property.',
                'sms' => 'Takussan: penalty of :amount added to pay (:property).',
            ],
            'late_fee_recorded' => [
                'title' => 'Late fee paid: :property',
                'body' => 'Your :amount payment for the late fee on :property has been recorded.',
                'sms' => 'Takussan: late fee of :amount paid (:property).',
            ],
            'late_fee_received_landlord' => [
                'title' => 'Late fee received: :property',
                'body' => ':tenant has paid the :amount late fee for :property.',
                'sms' => 'Takussan: :tenant paid the :amount late fee (:property).',
            ],
        ],
        // TCK-593 — un double encaissement à rembourser, signalé aux admins de l'agence.
        'payment' => [
            'duplicate' => [
                'title' => 'Payment collected twice',
                'body' => 'An online payment of :amount was received for :reference, which was already settled. Refund the payer or allocate the amount.',
                'sms' => 'Takussan: payment of :amount received twice for :reference. Refund or allocate it.',
            ],
            'duplicate_platform' => [
                'title' => 'To refund: :reference',
                'body' => 'An online payment of :amount arrived in excess for :reference. Takussan collected this amount: refund the payer, then mark “Duplicate refunded” in Payments.',
                'sms' => 'Takussan: :amount received in excess for :reference. To be refunded by the platform.',
            ],
            'duplicate_via_platform' => [
                'title' => 'Excess payment received: :reference',
                'body' => 'An online payment of :amount arrived in excess for :reference. Takussan collected this amount: the refund goes through Takussan, you have nothing to do.',
                'sms' => 'Takussan: :amount received in excess for :reference. The refund goes through Takussan.',
            ],
            'duplicate_agency_unstaffed' => [
                'title' => 'Overpayment with no one to refund it: :agency',
                'body' => 'An online payment of :amount arrived in excess for :reference. The agency :agency collected it, but it no longer has a reachable administrator to refund the payer.',
                'sms' => 'Takussan: :amount to be refunded by :agency (:reference), no reachable administrator.',
            ],
            'duplicate_refunded' => [
                'title' => 'Overpayment refunded',
                'body' => 'The :amount you paid in excess for :reference has been returned to you. Your other payments do not change.',
                'sms' => 'Takussan: the :amount you overpaid for :reference has been returned to you.',
            ],
            'duplicate_late_fee' => [
                'title' => 'Late fee collected twice',
                'body' => 'The late fee of :amount for :reference, already settled at the agency, was also collected online. Refund the payer or allocate the amount.',
                'sms' => 'Takussan: late fee of :amount collected twice for :reference. Refund or allocate it.',
            ],
            'duplicate_booking_overpaid' => [
                'title' => 'To refund: booking :reference',
                'body' => 'An online payment of :amount arrived in excess for booking :reference (:property), which was already paid. Refund this amount to the customer, then mark “Duplicate refunded” on the booking.',
                'sms' => 'Takussan: :amount received in excess for booking :reference. To refund.',
            ],
            'duplicate_booking_closed' => [
                'title' => 'To refund: booking :reference',
                'body' => 'An online payment of :amount arrived for booking :reference (:property), which was already closed. Refund the customer, then mark “Duplicate refunded” on the booking.',
                'sms' => 'Takussan: :amount received for booking :reference, already closed. To refund.',
            ],
            'duplicate_invoice_cancelled' => [
                'title' => 'To refund: invoice :reference',
                'body' => 'An online payment of :amount arrived for invoice :reference, which was already cancelled. Refund the customer, then mark “Duplicate refunded” on the invoice.',
                'sms' => 'Takussan: :amount received for invoice :reference, already cancelled. To refund.',
            ],
        ],
        'booking_payment' => [
            // P351 (TCK-4051) — ce que le bailleur fait lui-même, dit à l'agence.
            'received_by_landlord' => [
                'title' => 'Sum received by the landlord: :property',
                'body' => 'The landlord recorded that they received :amount themselves for booking :reference (:property). The agency does not hold this sum: it is not to be paid out to them.',
                'sms' => 'Takussan: the landlord received :amount themselves for booking :reference.',
            ],
            'returned_by_landlord' => [
                'title' => 'Sum returned by the landlord: :property',
                'body' => 'The landlord returned :amount themselves to the client of booking :reference (:property). The agency has nothing to return to the client.',
                'sms' => 'Takussan: the landlord returned :amount themselves for booking :reference.',
            ],
            'annulled_landlord' => [
                'title' => 'Payment cancelled: :property',
                'body' => 'The payment of :amount you recorded on :paid_at for booking :reference (:property) was an entry error: it is cancelled.',
                'sms' => 'Takussan: payment of :amount cancelled on booking :reference.',
            ],
            'received' => [
                'title' => 'Payment received: :property',
                'body' => 'Your payment of :amount for booking :reference (:property) has been received. Your receipt is available on the booking.',
                'sms' => 'Takussan: payment of :amount received for booking :reference.',
            ],
            'received_staff' => [
                'title' => 'Booking paid online: :property',
                'body' => ':customer paid :amount online for booking :reference (:property).',
                'sms' => 'Takussan: :amount paid online for booking :reference.',
            ],
            'refunded' => [
                'title' => 'Refund: :property',
                'body' => 'A refund of :amount was made on your payment for booking :reference (:property). Your receipt shows the refunded amount.',
                'sms' => 'Takussan: refund of :amount on booking :reference.',
            ],
            'refunded_landlord' => [
                'title' => 'Booking refunded: :property',
                'body' => ':amount of :customer\'s payment for booking :reference (:property) have been refunded.',
                'sms' => 'Takussan: :amount refunded on booking :reference.',
            ],
        ],
        'invoice' => [
            'paid_online' => [
                'title' => 'Invoice :reference paid',
                'body' => 'Your payment of :amount for invoice :reference has been received.',
                'sms' => 'Takussan: payment of :amount received for invoice :reference.',
            ],
            'paid_online_staff' => [
                'title' => 'Invoice :reference paid online',
                'body' => ':customer paid :amount online for invoice :reference.',
                'sms' => 'Takussan: invoice :reference paid online (:amount).',
            ],
            'refunded' => [
                'title' => 'Invoice :reference refunded',
                'body' => 'The online payment of invoice :reference (:customer) was refunded: :amount. The invoice stays paid; its page shows the refunded amount.',
                'sms' => 'Takussan: :amount refunded on invoice :reference.',
            ],
        ],
        // TCK-2320 (P39.07) — aux admins de l'agence : une ligne d'un reversement de la plateforme déjà
        // versé a été remboursée depuis. Aucun montant n'est écrit.
        'platform_payout' => [
            // TCK-3455
            'awaiting_approval' => [
                'title' => '{1} One platform payout to approve|[0,*] :count platform payouts to approve',
                'body' => '{1} A period has just been closed: one agency payout is waiting for your approval.|[0,*] A period has just been closed: :count agency payouts are waiting for your approval.',
                'sms' => '{1} Takussan: one platform payout to approve.|[0,*] Takussan: :count platform payouts to approve.',
            ],
            'refunded_since_paid' => [
                'title' => 'Payment refunded after payout',
                'body' => 'Payment :reference, included in the platform payout for :period already paid to your agency, has since been refunded through the online payment method. No deduction is applied automatically.',
                'sms' => 'Takussan: payment :reference of the :period payout has since been refunded.',
            ],
        ],
        'booking' => [
            // P351 (TCK-4051) — ce que le bailleur fait lui-même, dit à l'agence.
            'confirmed_stakeholder' => [
                'title' => 'Booking confirmed: :reference',
                'body' => 'Booking :reference for :property has been confirmed.',
                'sms' => 'Takussan: booking :reference confirmed (:property).',
            ],
            'rejected_stakeholder' => [
                'title' => 'Booking declined: :reference',
                'body' => 'Booking :reference for :property has been declined. Reason: :reason_code',
                'body_unnamed' => 'Booking :reference for :property has been declined.',
                'sms' => 'Takussan: booking :reference declined (:property).',
            ],
            'created' => [
                'title' => 'New booking',
                'body' => 'Booking :reference was requested for :property, from :start_date to :end_date.',
                'sms' => 'Takussan: new booking :reference (:property).',
            ],
            'requested_undated' => [
                'title' => 'New request',
                'body' => 'Request :reference was made for :property.',
                'sms' => 'Takussan: new request :reference (:property).',
            ],
            'confirmed' => [
                'title' => 'Booking confirmed',
                'body' => 'Your booking :reference for :property, from :start_date to :end_date, is confirmed.',
                'sms' => 'Takussan: booking :reference confirmed (:property, :start_date).',
            ],
            'rejected' => [
                'title' => 'Booking declined',
                'body' => 'Your booking :reference for :property was declined.',
                // TCK-2874 (ADR-0110 § 7) — the reason and the staff's note, when there are any.
                'body_link' => 'Your booking :reference for :property was declined. Reason: :reason_code',
                'sms' => 'Takussan: booking :reference declined (:property).',
                // TCK-3619 — à un client sans compte : le motif codé, jamais le message du personnel.
                'sms_contact' => 'Takussan: booking :reference declined (:property). Reason: :contact_reason.',
            ],
            'cancelled' => [
                'title' => 'Booking cancelled',
                'body' => 'Booking :reference for :property was cancelled.',
                // TCK-4026 — au client, le motif que l'agence ou le bailleur a écrit.
                'body_link' => 'Booking :reference for :property was cancelled. Reason: :reason',
                'body_by' => 'Booking :reference for :property was cancelled by :by.',
                'body_by_link' => 'Booking :reference for :property was cancelled by :by. Reason: :reason',
                'sms' => 'Takussan: booking :reference cancelled (:property).',
            ],
            // TCK-2579 — au client : une candidature ou une offre saisie par l'agence en son nom.
            'recorded_on_behalf' => [
                'title' => 'Request recorded on your behalf',
                'body' => 'The agency recorded request :reference on your behalf for :property. You can cancel it from your bookings.',
                'sms' => 'Takussan: request :reference recorded on your behalf (:property). To cancel it, contact the agency.',
            ],
            // TCK-2734 — au client : un bail a été créé sur le bien pour un autre locataire.
            'application_not_selected' => [
                'title' => 'Application not selected',
                'body' => 'Your application :reference for :property was not selected: the property has been allocated to another tenant.',
                'sms' => 'Takussan: application :reference not selected (:property).',
            ],
            // TCK-2872 — to the customer: the agency asks for a document of their file.
            'dossier_piece_requested' => [
                'title' => 'Document requested for your file',
                'body' => 'For your request :reference (:property), the agency asks you for: :piece. Upload it from your booking before :deadline.',
                'body_unnamed' => 'For your request :reference (:property), the agency asks you for: :piece. Upload it from your booking.',
                'sms' => 'Takussan: request :reference, the agency asks you for: :piece. Upload it before :deadline.',
                'sms_unnamed' => 'Takussan: for your request :reference (:property), the agency asks you for: :piece.',
            ],
            // TCK-2873 — to the customer: the agency counters their offer with another price.
            'counter_offer_received' => [
                'title' => 'Counter-offer on your offer',
                'body' => 'For your offer :reference (:property), the agency proposes :amount, until :valid_until. Accept or decline it from your booking.',
                'sms' => 'Takussan: offer :reference, the agency proposes :amount until :valid_until.',
            ],
            // TCK-2873 — to the agency: the customer's answer to the counter-offer.
            'counter_offer_answered' => [
                'title' => 'Answer to your counter-offer',
                'body' => 'Offer :reference (:property): the customer :answer your counter-offer of :amount.',
                'sms' => 'Takussan: offer :reference (:property), the customer :answer your counter-offer of :amount.',
            ],
        ],
        // TCK-589 — invitation adressée à un numéro : le nom de l'agence seul, jamais un texte de l'invitant.
        'invitation' => [
            'received' => [
                'title' => 'Invitation from :agency',
                'body' => ':agency invites you to join its team.',
                'sms' => 'Takussan: :agency invites you to join its team. Accept here: :url',
            ],
            'reminder' => [
                'title' => 'Reminder: invitation from :agency',
                'body' => 'Your invitation to join :agency is waiting.',
                'sms' => 'Takussan: reminder — your invitation to join :agency is waiting: :url',
            ],
            // TCK-2609 — to the inviter: the invitee whose link expired asks for a new one.
            'renewal_requested' => [
                'title' => 'New link requested: :invitee',
                'body' => ':invitee is asking for a new link: their invitation as :role has expired. Resend it: :url',
                'sms' => 'Takussan: :invitee is asking for a new invitation link.',
            ],
        ],
        // TCK-589 p3-1 — avis à l'ANCIEN numéro remplacé, et au compte. Aucun numéro dans le texte.
        'account' => [
            'deletion_contested' => [
                'title' => 'Account deletion contested: :member',
                'body' => ':member is contesting the account deletion you had decided, scheduled for :scheduled_for. The deletion is cancelled and the account stays open.',
                'sms' => 'Takussan: :member is contesting the account deletion you had decided. It is cancelled.',
            ],
            'phone_changed' => [
                'title' => 'Phone number replaced',
                'body' => 'The verified phone number on your account was replaced. If this was not you, contact support.',
                'sms' => 'Takussan: this number is no longer the one on your account. If you did not make this change, contact support.',
            ],
            // TCK-3594 — par SMS et dans la cloche. L'adresse n'est pas dans le texte : elle appartient à un autre.
            'email_released' => [
                'title' => 'Email address removed from your account',
                'body' => 'The email address on your account, never verified, was confirmed by its owner: it was removed from your account. You can still sign in with your number, and you can add another address from your profile.',
                'sms' => 'Takussan: the unverified email address on your account was removed: its owner confirmed it. You can still sign in with this number.',
            ],
            // TCK-3602 — dans la cloche et par e-mail, à la réinitialisation du mot de passe.
            'social_unlinked' => [
                'title' => 'Google or Facebook sign-in removed',
                'body' => 'Your password was reset, and your account\'s email address had never been verified: Google or Facebook sign-in was removed. Sign in with your email and your new password.',
                'sms' => 'Takussan: your password was reset, and Google or Facebook sign-in was removed from your account.',
            ],
            // TCK-2926 (ADR-0124 § 6) — l'admin rappelle au membre d'activer la double authentification.
            'two_factor_reminder' => [
                'title' => 'Turn on two-factor authentication',
                'body' => ':agency asks you to turn on two-factor authentication for your account. Turn it on from your profile security settings.',
                'mail_body' => ":agency asks you to turn on two-factor authentication for your Takussan account.\nIt protects access to the agency's data: turn it on from the Security page of your profile.",
                'sms' => 'Takussan: :agency asks you to turn on two-factor authentication for your account (Profile > Security).',
            ],
            'blocked' => [
                'title' => 'Your account is blocked',
                'body' => 'Your Takussan account has been blocked by the platform. Reason: :reason. Contact support with any question.',
                'sms' => 'Takussan: your account is blocked. Contact support.',
            ],
            'reactivated' => [
                'title' => 'Your account is reactivated',
                'body' => 'Your Takussan account has been reactivated. Reason: :reason. You can sign in again.',
                'sms' => 'Takussan: your account is reactivated.',
            ],
        ],
        'visit' => [
            'reminder' => [
                'title' => 'Visit reminder: :property',
                'body' => 'Reminder: the visit of :property is scheduled for :scheduled_at.',
                'sms' => 'Takussan: visit of :property on :scheduled_at.',
            ],
            'requested' => [
                'title' => 'Visit request: :property',
                'body' => 'Requested slot: :scheduled_at. To reach the visitor: :contact.',
                'mail_body' => "A visit has been requested for :property.\nRequested slot: :scheduled_at (time zone :timezone).\nTo reach the visitor: :contact.",
                // TCK-2717 — without `contact` (the landlord of an agency property, on a visit with a customer file): the sentence without it.
                'body_unnamed' => 'Requested slot: :scheduled_at.',
                'mail_body_unnamed' => "A visit has been requested for :property.\nRequested slot: :scheduled_at (time zone :timezone).",
                'sms' => 'Takussan: visit request for :property on :scheduled_at (:timezone).',
            ],
            // TCK-2502 — a request by day and time of day: the time of day is stated, the time is to be set.
            'requested_window' => [
                'title' => 'Visit request: :property',
                'body' => 'Requested day: :date, :window — time to be set. To reach the visitor: :contact.',
                'mail_body' => "A visit has been requested for :property.\nRequested day: :date, :window — set the time when confirming the visit.\nTo reach the visitor: :contact.",
                // TCK-2717 — without `contact` (the landlord of an agency property, on a visit with a customer file): the sentence without it.
                'body_unnamed' => 'Requested day: :date, :window — time to be set.',
                'mail_body_unnamed' => "A visit has been requested for :property.\nRequested day: :date, :window — set the time when confirming the visit.",
                'sms' => 'Takussan: visit request for :property on :date, :window (time to be set).',
            ],
            'rescheduled_by_visitor' => [
                'title' => 'Another slot suggested: :property',
                'body' => 'The visitor suggests :scheduled_at. The visit awaits your confirmation.',
                'mail_body' => "The visitor has suggested another slot for :property. The visit awaits your confirmation.\nSuggested slot: :scheduled_at (time zone :timezone).",
                'sms' => 'Takussan: the visitor suggests :scheduled_at (:timezone) for :property.',
            ],
            // TCK-2849 (ADR-0112 § 4) — le bailleur a confirmé la visite : à l'agent attribué, avec son nom.
            'confirmed_by_owner' => [
                'title' => 'Visit confirmed by the landlord: :property',
                'body' => ':owner confirmed the visit on :scheduled_at.',
                'mail_body' => ":owner, the property's landlord, confirmed the visit of :property.\nTime: :scheduled_at (time zone :timezone).",
                'sms' => 'Takussan: :owner confirmed the visit of :property on :scheduled_at (:timezone).',
            ],
            // TCK-2502 — cancellations of a visit requested by time of day, time never set.
            'cancelled_by_visitor_window' => [
                'title' => 'Visit cancelled by the visitor: :property',
                'body' => 'The visitor has cancelled the visit requested for :date, :window (time not set).',
                'mail_body' => "The visitor has cancelled their visit request for :property.\nIt was requested for :date, :window; the time had not been set.",
                'sms' => 'Takussan: the visitor cancelled the visit of :property requested for :date, :window.',
            ],
            // TCK-3603 (P295.07) — in place of the reminder: the property's agency is suspended.
            'agency_suspended' => [
                'title' => 'Visit not guaranteed: :property',
                'body' => 'The agency managing this property is suspended: the visit on :scheduled_at is not guaranteed. You can cancel it from your visits.',
                'mail_body' => "The agency managing :property is suspended on Takussan.\nThe visit planned on :scheduled_at is not guaranteed: check with the agency before you travel.",
                'sms' => 'Takussan: the agency is suspended, your visit on :scheduled_at is not guaranteed.',
            ],
            // TCK-3732 (P318.04) — in place of the reminder: the agency has closed, with no staff or landlord left.
            'agency_closed' => [
                'title' => 'Visit not guaranteed: :property',
                'body' => 'The agency managing this property has closed: the visit on :scheduled_at is not guaranteed. You can cancel it from your visits.',
                'mail_body' => "The agency managing :property has closed on Takussan.\nThe visit planned on :scheduled_at is not guaranteed: please do not travel.",
                'sms' => 'Takussan: the agency has closed, your visit on :scheduled_at is not guaranteed.',
            ],
            // TCK-2871 — the agency marked the visitor "No-show": the day (no time), and the property's
            // public link while it is still public (`_link` variants).
            'no_show' => [
                'title' => 'Missed visit: :property',
                'body' => 'The visit planned on :date did not take place. You can request another one.',
                'mail_body' => "The visit of :property planned on :date did not take place.\nContact the agency to arrange another one.",
                'mail_body_link' => "The visit of :property planned on :date did not take place.\nTo request another one: :url",
                'sms' => 'Takussan: visit of :date missed. Contact the agency to arrange another one.',
                'sms_link' => 'Takussan: visit of :date missed. To request another one: :url',
            ],
            'cancelled_window' => [
                'title' => 'Your visit of :property is cancelled',
                'body' => 'The visit requested for :date, :window is cancelled.',
                'mail_body' => "The agency has cancelled your visit request for :property.\nIt was requested for :date, :window.",
                'sms' => 'Takussan: your visit of ":property" requested for :date, :window is cancelled.',
            ],
            'cancelled_by_visitor' => [
                'title' => 'Visit cancelled by the visitor: :property',
                'body' => 'The visitor has cancelled the visit planned for :scheduled_at.',
                'mail_body' => "The visitor has cancelled their visit of :property.\nIt was planned for :scheduled_at (time zone :timezone).",
                'sms' => 'Takussan: the visitor cancelled the visit of :property on :scheduled_at (:timezone).',
            ],
            'confirmed' => [
                'title' => 'Visit confirmed: :property',
                'body' => 'Your visit of :property is confirmed for :scheduled_at.',
                'mail_body' => "Your visit request for :property has been confirmed.\nScheduled for :scheduled_at (time zone :timezone).",
                'sms' => 'Takussan: your visit of “:property” is confirmed for :scheduled_at (:timezone).',
            ],
            'rescheduled' => [
                'title' => 'Your visit of :property has a new time',
                'body' => 'New time: :scheduled_at.',
                'mail_body' => "The agency has moved your visit of :property.\nNew time: :scheduled_at (time zone :timezone).",
                'sms' => 'Takussan: your visit of “:property” has been moved to :scheduled_at (:timezone).',
            ],
            'cancelled' => [
                'title' => 'Your visit of :property is cancelled',
                'body' => 'The visit planned for :scheduled_at is cancelled.',
                'mail_body' => "The agency has cancelled your visit of :property.\nIt was planned for :scheduled_at (time zone :timezone).",
                'sms' => 'Takussan: your visit of “:property” planned for :scheduled_at (:timezone) is cancelled.',
            ],
        ],
        'message' => [
            'received' => [
                'title' => 'New message from :sender',
                'body' => ':sender: :excerpt',
                'sms' => 'Takussan: new message from :sender.',
            ],
            // TCK-2966 (ADR-0128 § 6) — une @mention, à la personne mentionnée : l'extrait borné, le nom sans contact.
            'mention' => [
                'title' => ':sender mentioned you',
                'body' => ':sender: :excerpt',
                'sms' => 'Takussan: :sender mentioned you in a message.',
            ],
            // TCK-861 (P38.07) — l'invitation à un groupe, ouverte depuis la cloche.
            'group_invite' => [
                'title' => 'Group invite: :subject',
                'body' => ':inviter has added you to the group ":subject".',
                'sms' => 'Takussan: :inviter has added you to the group ":subject".',
            ],
        ],
        'lead' => [
            'converted_twice' => [
                'title' => 'Duplicate customer: :customer',
                'body' => ':owner created a record for :customer from a request. The agency already has one with the same number or e-mail.',
                'sms' => 'Takussan: :customer has a duplicate record.',
            ],
            'received' => [
                'title' => 'New request from :name — :contact',
                'body' => ':name (:contact): :message',
                'sms' => 'Takussan: new request from :name.',
            ],
            'acknowledged' => [
                'title' => 'Your request has been sent',
                'body' => 'Your request about “:about” has been sent. You will hear back shortly, by phone or by email.',
                'sms' => 'Takussan: your request about :about has been sent.',
            ],
        ],
        'governance' => [
            'role_capabilities_changed' => [
                'title' => 'Role permissions changed',
                'body' => 'The permissions of the role :role were changed by :actor.',
                'sms' => 'Takussan: role :role permissions changed by :actor.',
                'body_unnamed' => 'The permissions of a role were changed by :actor.',
                'sms_unnamed' => 'Takussan: role permissions changed by :actor.',
            ],
            'role_assigned' => [
                'title' => 'Role assigned',
                'body' => 'The role :role was assigned to :member by :actor.',
                'sms' => 'Takussan: role :role assigned to :member by :actor.',
                'body_unnamed' => 'The role :role was assigned to a member by :actor.',
                'sms_unnamed' => 'Takussan: role :role assigned to a member by :actor.',
            ],
            'admin_added' => [
                'title' => 'New administrator',
                'body' => 'Administrator access was given to :member by :actor.',
                'sms' => 'Takussan: :member is now an administrator (by :actor).',
            ],
            'data_exported' => [
                'title' => 'Data export',
                'body' => 'A customer data export was made by :actor.',
                'sms' => 'Takussan: customer data exported by :actor.',
            ],
            'integration_changed' => [
                'title' => 'Integration changed',
                'body' => 'The :provider integration was changed by :actor.',
                'sms' => 'Takussan: :provider integration changed by :actor.',
            ],
            'approval_threshold_changed' => [
                'title' => 'Approval threshold changed',
                'body' => 'The payout approval threshold was changed by :actor.',
                'sms' => 'Takussan: approval threshold changed by :actor.',
            ],
        ],
        // TCK-2783 — `documents:remind-expiring` : une pièce du coffre expire dans 60 puis 7 jours.
        'document' => [
            'expiring_soon' => [
                'title' => 'Document expiring soon: :document_name',
                'body' => '":document_name" expires on :expires_at. Add a new version from its page to keep your file up to date.',
                'sms' => 'Takussan: your document ":document_name" expires on :expires_at.',
            ],
            // TCK-2812 — l'archive préparée d'un dossier du coffre, au seul demandeur.
            // TCK-2916 — l'avis ouvre le coffre, ou la page des paiements pour l'archive des quittances : le texte ne nomme aucun des deux.
            'archive_ready' => [
                'title' => 'Your archive is ready',
                'body' => 'The archive you requested is ready. Open this notification to download it within 24 hours.',
                'sms' => 'Takussan: your archive is ready in your account, for 24 hours.',
            ],
            'archive_failed' => [
                'title' => 'Your archive could not be prepared',
                'body' => 'The archive you requested could not be prepared. Open this notification to try again.',
                'sms' => 'Takussan: your archive could not be prepared. Try again from your account.',
            ],
        ],
        'kyc' => [
            'expiring_soon' => [
                'title' => 'KYC document expiring soon',
                'body' => 'The director\'s ID document expires on :expires_at. Upload a new one to keep the agency verified.',
                'sms' => 'Takussan: the director\'s KYC document expires on :expires_at.',
            ],
            'submitted' => [
                'title' => 'Agency KYC to review',
                'body' => 'The KYC file of :agency has been submitted.',
                'sms' => 'Takussan: KYC of :agency to review.',
            ],
            'verified' => [
                'title' => 'Agency KYC verified',
                'body' => 'Your KYC file has been verified.',
                'sms' => 'Takussan: your KYC file is verified.',
            ],
            'rejected' => [
                'title' => 'Agency KYC rejected',
                'body' => 'Your KYC file was rejected: :reason',
                'sms' => 'Takussan: your KYC file was rejected.',
            ],
            // TCK-3714
            'reopened' => [
                'title' => 'Agency KYC to correct',
                'body' => 'Your agency\'s verification has been withdrawn. Correct your KYC file, then submit it again. Reason: :reason',
                'sms' => 'Takussan: your agency\'s verification has been withdrawn.',
            ],
        ],
        'role_delegation' => [
            'activated' => [
                'title' => 'Role delegated — :role',
                'body' => 'You have been granted the :role role until :ends_at.',
                'sms' => 'Takussan: :role role granted until :ends_at.',
            ],
            'activated_delegator' => [
                'title' => 'Role delegated — :role',
                'body' => 'The delegation to :beneficiary for the :role role is now active.',
                'sms' => 'Takussan: :role delegation to :beneficiary is active.',
            ],
            'expired' => [
                'title' => 'Delegation expired — :role',
                'body' => 'Your delegation for the :role role has ended.',
                'sms' => 'Takussan: :role delegation ended.',
            ],
            'expired_delegator' => [
                'title' => 'Delegation expired — :role',
                'body' => 'The delegation to :beneficiary for the :role role has expired.',
                'sms' => 'Takussan: :role delegation to :beneficiary expired.',
            ],
            'revoked' => [
                'title' => 'Delegation revoked — :role',
                'body' => 'Your delegation for the :role role has been revoked.',
                'sms' => 'Takussan: :role delegation revoked.',
            ],
            'revoked_delegator' => [
                'title' => 'Delegation revoked — :role',
                'body' => 'You have revoked the delegation from :beneficiary for the :role role.',
                'sms' => 'Takussan: :role delegation of :beneficiary revoked.',
            ],
        ],
        'bank_statement' => [
            'imported' => [
                'title' => 'Statement imported',
                'body' => '{1} Your statement :bank (:lines line) is ready for reconciliation.|[0,*] Your statement :bank (:lines lines) is ready for reconciliation.',
                'sms' => 'Takussan: statement :bank imported.',
                'body_unnamed' => '{1} Your statement (:lines line) is ready for reconciliation.|[0,*] Your statement (:lines lines) is ready for reconciliation.',
                'sms_unnamed' => 'Takussan: statement imported.',
            ],
            'finalized' => [
                'title' => 'Statement finalized',
                'body' => 'The statement from :period_start to :period_end has been finalized (:confirmed/:total lines reconciled).',
                'sms' => 'Takussan: statement from :period_start to :period_end finalized.',
            ],
        ],
        'maintenance' => [
            // P351 (TCK-4051) — ce que le bailleur fait lui-même, dit à l'agence.
            'assigned_by_owner' => [
                'title' => 'Job assigned by the landlord: :request',
                'body' => 'The landlord has assigned the job ":request" to :provider.',
                'sms' => 'Takussan: the landlord has assigned ":request" to :provider.',
            ],
            'unassigned_by_owner' => [
                'title' => 'Job withdrawn by the landlord: :request',
                'body' => 'The landlord has withdrawn the job ":request" from the provider.',
                'sms' => 'Takussan: the landlord has withdrawn ":request" from the provider.',
            ],
            // TCK-4046 (P354.05) — `assigned`, quand un passage à venir est déjà fixé.
            'assigned_scheduled' => [
                'title' => 'New job: :request',
                'body' => 'A job is assigned to you at :property. Visit planned on :scheduled_at. Accept or decline it from its page.',
                'sms' => 'Takussan: New job: :request',
            ],
            // TCK-3749 (P321.05) — au demandeur, quand le passage tombe avec le prestataire ; ni motif, ni nom.
            'schedule_dropped' => [
                'title' => 'Visit called off: ":request"',
                'body' => 'The visit planned on :scheduled_at for the maintenance request ":request" is no longer going ahead. A new date will be given to you.',
                'sms' => 'Takussan: the visit planned on :scheduled_at for ":request" is no longer going ahead.',
            ],
            // TCK-2704 — à l'agence : intervention urgente créée ou passée en urgent (`UrgentMaintenanceCreatedNotification`).
            'urgent_created' => [
                'title' => 'Urgent: :title',
                'body' => 'The urgent maintenance request “:title” is waiting for you to handle it.',
                'sms' => 'Takussan: urgent maintenance request “:title”.',
            ],
            // TCK-2704 — à l'agence : l'intervention urgente n'a pas été prise en charge à temps.
            'urgent_escalated' => [
                'title' => 'Urgent escalation: :title',
                'body' => 'The urgent maintenance request “:title” still hasn\'t been handled.',
                'sms' => 'Takussan: urgent escalation, “:title”.',
            ],
            'created' => [
                'title' => 'New maintenance request',
                'body' => 'A maintenance request (:reference) was submitted for :property.',
                'sms' => 'Takussan: maintenance request :reference (:property).',
            ],
            'assigned' => [
                'title' => 'New job: :request',
                'body' => 'A job is assigned to you at :property. Accept or decline it from its page.',
                'sms' => 'Takussan: New job: :request',
            ],
            'unassigned' => [
                'title' => 'Job withdrawn: :request',
                'body' => 'The job ":request" is no longer assigned to you.',
                'sms' => 'Takussan: Job withdrawn: :request',
            ],
            'accepted' => [
                'title' => 'Job accepted: :request',
                'body' => ':provider accepted the job ":request".',
                'sms' => 'Takussan: Job accepted: :request',
            ],
            'declined' => [
                'title' => 'Job declined: :request',
                'body' => ':provider declined the job ":request". Reason: :reason',
                'sms' => 'Takussan: Job declined: :request',
            ],
            'completed' => [
                'title' => 'Job completed: :request',
                'body' => 'The service provider completed the job ":request". The requester must confirm the repair.',
                'body_by' => 'The job ":request" was marked as completed by :by. The requester must confirm the repair.',
                'sms' => 'Takussan: Job completed: :request',
            ],
            'confirmed' => [
                'title' => 'Repair confirmed: :request',
                'body' => 'The requester confirmed the repair: the job ":request" is closed.',
                'body_by' => 'The repair was confirmed by :by: the job ":request" is closed.',
                'sms' => 'Takussan: Repair confirmed: :request',
            ],
            'contested' => [
                'title' => 'Repair contested: :request',
                'body' => 'The problem persists on ":request". Comment: :comment',
                'body_by' => 'The repair of ":request" is contested by :by: the problem persists. Comment: :comment',
                'sms' => 'Takussan: Repair contested: :request',
            ],
            'auto_closed' => [
                'title' => 'Job closed: :request',
                'body' => 'With no answer within :days days, the job ":request" was closed automatically.',
                'sms' => 'Takussan: Job closed: :request',
            ],
            'cancelled' => [
                'title' => 'Job cancelled: :request',
                'body' => 'The job ":request" was cancelled.',
                'body_by' => 'The job ":request" was cancelled by :by.',
                'sms' => 'Takussan: Job cancelled: :request',
            ],
            'step_acknowledged' => [
                'title' => 'Your request ":request": acknowledged',
                'body' => 'Your maintenance request is now: acknowledged.',
                'sms' => 'Takussan: Your request ":request": acknowledged',
            ],
            'step_assigned' => [
                'title' => 'Your request ":request": assigned',
                'body' => 'Your maintenance request is now: assigned.',
                'sms' => 'Takussan: Your request ":request": assigned',
            ],
            'step_in_progress' => [
                'title' => 'Your request ":request": in progress',
                'body' => 'Your maintenance request is now: in progress.',
                'sms' => 'Takussan: Your request ":request": in progress',
            ],
            'step_completed' => [
                'title' => 'Your request ":request": completed',
                'body' => 'Your maintenance request is now: completed.',
                'sms' => 'Takussan: Your request ":request": completed',
            ],
            'step_closed' => [
                'title' => 'Your request ":request": closed',
                'body' => 'Your maintenance request is now: closed.',
                'sms' => 'Takussan: Your request ":request": closed',
            ],
            'step_cancelled' => [
                'title' => 'Your request ":request": cancelled',
                'body' => 'Your maintenance request is now: cancelled.',
                'body_by' => 'Your maintenance request was cancelled by :by.',
                'sms' => 'Takussan: Your request ":request": cancelled',
            ],
            'step_acknowledged_scheduled' => [
                'title' => 'Your request ":request": acknowledged',
                'body' => 'Your maintenance request is now: acknowledged. Visit planned on :scheduled_at.',
                'sms' => 'Takussan: Your request ":request": acknowledged',
            ],
            'step_assigned_scheduled' => [
                'title' => 'Your request ":request": assigned',
                'body' => 'Your maintenance request is now: assigned. Visit planned on :scheduled_at.',
                'sms' => 'Takussan: Your request ":request": assigned',
            ],
            'step_in_progress_scheduled' => [
                'title' => 'Your request ":request": in progress',
                'body' => 'Your maintenance request is now: in progress. Visit planned on :scheduled_at.',
                'sms' => 'Takussan: Your request ":request": in progress',
            ],
            // TCK-2012 (P184.01) — le passage fixé ou déplacé, à toutes les parties sauf l'auteur.
            'schedule_changed' => [
                'title' => 'Visit planned: ":request"',
                'body' => 'The visit for the maintenance request ":request" is planned on :scheduled_at.',
                'sms' => 'Takussan: visit planned on :scheduled_at for ":request".',
            ],
            // TCK-2786 — l'agence relance le bailleur : le devis attend toujours sa décision.
            'owner_reminder' => [
                'title' => 'Reminder: your approval is required for ":request"',
                'body' => 'Your agency reminds you that a quote of :amount for ":request" is awaiting your decision. Approve or reject it.',
                'sms' => 'Takussan: reminder, your approval is required for ":request".',
            ],
            // TCK-2917 (ADR-0118) — cancellation with the canceller's reason (not in the SMS).
            'cancelled_with_reason' => [
                'title' => 'Maintenance cancelled: :request',
                'body' => 'The maintenance ":request" has been cancelled. Reason: :reason',
                'body_by' => 'The maintenance ":request" has been cancelled by :by. Reason: :reason',
                'sms' => 'Takussan: Maintenance cancelled: :request',
            ],
            'step_cancelled_with_reason' => [
                'title' => 'Your request ":request": cancelled',
                'body' => 'Your maintenance request has been cancelled. Reason: :reason',
                'body_by' => 'Your maintenance request was cancelled by :by. Reason: :reason',
                'sms' => 'Takussan: Your request ":request": cancelled',
            ],
            // TCK-2917 — to the agency and the provider: the tenant asks for another time slot.
            'reschedule_requested' => [
                'title' => 'Another time slot requested: ":request"',
                'body' => 'The tenant asks for another time slot for ":request". Proposed slots: :slots. The current slot stays until you set a new one.',
                'sms' => 'Takussan: the tenant asks for another time slot for ":request".',
            ],
        ],
        'maintenance_quote' => [
            // TCK-3751 (P321.06) — de même, avec le motif du refus.
            'rejected_by_owner' => [
                'title' => 'Quote rejected by the landlord: :request',
                'body' => 'The landlord has rejected the quote for the maintenance request ":request". Reason: :reason',
                'sms' => 'Takussan: the landlord has rejected the quote for ":request".',
            ],
            // TCK-3751 (P321.06) — à l'agence, qui avait soumis le devis au bailleur ; sans montant.
            'approved_by_owner' => [
                'title' => 'Quote approved by the landlord: :request',
                'body' => 'The landlord has approved the quote for the maintenance request ":request".',
                'sms' => 'Takussan: the landlord has approved the quote for ":request".',
            ],
            'requested' => [
                'title' => 'Quote requested: :request',
                'body' => 'A quote is requested from you for the job ":request".',
                'sms' => 'Takussan: quote requested for ":request".',
            ],
            'submitted' => [
                'title' => 'Quote submitted: :request',
                'body' => 'A quote of :amount was submitted for the job ":request".',
                'sms' => 'Takussan: quote of :amount submitted for ":request".',
            ],
            'approved' => [
                'title' => 'Quote approved: :request',
                'body' => 'Your quote for the job ":request" was approved.',
                'sms' => 'Takussan: quote approved for ":request".',
            ],
            'rejected' => [
                'title' => 'Quote rejected: :request',
                'body' => 'Your quote for the job ":request" was rejected. Reason: :reason',
                'sms' => 'Takussan: quote rejected for ":request".',
            ],
            // TCK-3712 — au prestataire : la décision est reprise.
            'reopened' => [
                'title' => 'Decision reopened: :request',
                'body' => 'The decision on your quote for the job ":request" has been reopened: it awaits a new decision. Do not start the works.',
                'sms' => 'Takussan: quote decision reopened for ":request".',
            ],
            'awaiting_owner' => [
                'title' => 'Your approval is required: :request',
                'body' => 'A quote of :amount for ":request" exceeds the works ceiling agreed with your agency. Approve or reject it.',
                'sms' => 'Takussan: Your approval is required: :request',
            ],
        ],
        // TCK-596 (ADR-0042 §9) — signature du bail.
        'lease' => [
            // P351 (TCK-4051) — ce que le bailleur fait lui-même, dit à l'agence.
            'rent_reviewed_agency' => [
                'title' => 'Rent reviewed: :reference',
                'body' => 'The rent of lease :reference for :property changes from :old to :new from :effective_date.',
                'sms' => 'Takussan: rent of lease :reference reviewed (:old -> :new) from :effective_date.',
            ],
            'renewed_agency' => [
                'title' => 'Lease renewed: :reference',
                'body' => 'The lease for :property has been renewed under reference :reference, from :start_date to :end_date. Rent: :old before, :new now.',
                'body_unnamed' => 'The lease for :property has been renewed under reference :reference from :start_date, with no end date. Rent: :old before, :new now.',
                'sms' => 'Takussan: lease :reference renewed from :start_date, rent :new.',
            ],
            'created_by_landlord' => [
                'title' => 'Lease created by the landlord: :reference',
                'body' => 'The landlord has created lease :reference for :property. The agent and the commission are still to be entered.',
                'sms' => 'Takussan: the landlord has created lease :reference (:property).',
            ],
            // TCK-3753 (P321.07) — au bailleur, quand l'agence renouvelle sans signature à recueillir.
            'renewed_landlord' => [
                'title' => 'Lease renewed: :reference',
                'body' => 'Your lease for :property has been renewed under reference :reference, from :start_date to :end_date, at a rent of :rent.',
                'body_unnamed' => 'Your lease for :property has been renewed under reference :reference from :start_date, with no end date, at a rent of :rent.',
                'sms' => 'Takussan: lease :reference renewed from :start_date, rent :rent.',
            ],
            'signature_requested' => [
                'title' => 'Lease to sign: :reference',
                'body' => 'Lease :reference for :property is ready. Read the contract, then sign it with the code you will receive.',
                'sms' => 'Takussan: lease :reference is ready to sign.',
            ],
            // P355.01 à P355.03, P355.05, P355.06, P355.08 (TCK-4053).
            'signature_requested_again' => [
                'title' => 'Lease to sign again: :reference',
                'body' => 'A new contract replaces the one you had signed for lease :reference, :property. Your signature no longer counts: read the contract again, then sign it again.',
                'sms' => 'Takussan: the contract of lease :reference has been replaced and must be signed again.',
            ],
            'activated_landlord' => [
                'title' => 'Lease active: :reference',
                'body' => 'Lease :reference for :property, signed on paper, has been recorded and is active from :start_date to :end_date, for a rent of :rent.',
                'body_unnamed' => 'Lease :reference for :property, signed on paper, has been recorded and is active from :start_date, with no end date, for a rent of :rent.',
                'title_sale' => 'Sale contract active: :reference',
                'body_sale' => 'Sale contract :reference for :property, signed on paper, has been recorded and is active from :start_date.',
                'sms' => 'Takussan: lease :reference, signed on paper, is active.',
            ],
            'draft_abandoned' => [
                'title' => 'Draft lease abandoned: :reference',
                'body' => 'The draft of lease :reference that you had opened for :property has been abandoned. It binds no one.',
                'sms' => 'Takussan: the draft of lease :reference has been abandoned.',
            ],
            'exit_penalty_received_landlord' => [
                'title' => 'Early-exit penalty received: :property',
                'body' => 'The early-exit penalty of :amount for lease :reference (:property) has been paid. It is yours: it has its own line in your statement.',
                'sms' => 'Takussan: early-exit penalty of :amount paid (lease :reference).',
            ],
            'exit_penalty_waived' => [
                'title' => 'Early-exit penalty waived: :reference',
                'body' => 'The agency has waived the early-exit penalty of :amount for lease :reference (:property). It no longer has to be paid.',
                'sms' => 'Takussan: the early-exit penalty of :amount for lease :reference is no longer owed.',
            ],
            'deposit_refunded_landlord' => [
                'title' => 'Deposit refund recorded: :reference',
                'body' => 'The deposit refund for lease :reference (:property) has been recorded: :amount to return to the tenant, :retained withheld. Reason: :reason',
                'body_unnamed' => 'The deposit refund for lease :reference (:property) has been recorded: :amount to return to the tenant, nothing withheld.',
                'sms' => 'Takussan: deposit refund of :amount recorded (lease :reference).',
            ],
            'deposit_refund_reversed' => [
                'title' => 'Deposit refund cancelled: :reference',
                'body' => 'The recorded refund of :amount on the deposit of lease :reference (:property) did not go through: it is cancelled. The amount was not paid and is still held.',
                'sms' => 'Takussan: deposit refund of :amount cancelled (lease :reference).',
            ],
            'signed_by_party' => [
                'title' => 'Lease :reference signed by :signer',
                'body' => ':signer signed lease :reference for :property. It is awaiting your signature.',
                'sms' => 'Takussan: :signer signed lease :reference.',
            ],
            'signature_completed' => [
                'title' => 'Lease :reference signed',
                'body' => 'Both parties signed lease :reference for :property. It is now active.',
                'sms' => 'Takussan: lease :reference is signed and active.',
            ],
            // TCK-3606 — à l'agence : le bail activé recouvre des séjours confirmés.
            'overlaps_confirmed_stays' => [
                'title' => 'Lease over confirmed stays: :property',
                'body' => '{1} Lease :reference for :property is active, and :count confirmed stay falls on its dates, from :start_date to :end_date. Nothing was cancelled: please contact the guest.|[0,*] Lease :reference for :property is active, and :count confirmed stays fall on its dates, the first from :start_date to :end_date. Nothing was cancelled: please contact the guests.',
                'sms' => 'Takussan: lease :reference overlaps confirmed stays at :property (:start_date).',
            ],
            // TCK-2642 — au bailleur, quand le loyer de son bail est révisé.
            'rent_reviewed_landlord' => [
                'title' => 'Rent reviewed: :reference',
                'body' => 'The rent of lease :reference for :property changes from :old to :new from :effective_date.',
                'sms' => 'Takussan: rent of lease :reference reviewed (:old -> :new) from :effective_date.',
            ],
            // TCK-3627 (P299.03) — à l'agence, une fois par mois manquant.
            'schedule_gap' => [
                'title' => '{1} One month without rent: lease :reference|[0,*] :count months without rent: lease :reference',
                'body' => '{1} No rent was issued in :from for lease :reference (:property). It is not created automatically: issue it from the lease page if it is due.|[0,*] No rent was issued for :count months of lease :reference (:property), between :from and :to. They are not created automatically: issue those that are due from the lease page.',
                'sms' => '{1} Takussan: no rent issued in :from for lease :reference.|[0,*] Takussan: :count months without rent issued for lease :reference, between :from and :to.',
            ],
            // P345.02 — the platform ends the lease of a landlord whose account is closed.
            'ended_by_platform' => [
                'title' => 'Your lease ends on :effective_date',
                'body' => 'The landlord can no longer manage your lease :reference for :property. Takussan is ending it: it stops on :effective_date, at the end of the notice period. You have no penalty to pay. Rent is still due until that date.',
                'sms' => 'Takussan: your lease :reference (:property) ends on :effective_date. No penalty to pay.',
            ],
        ],
        // TCK-2913 (ADR-0098, amendement B) — l'état des lieux signé par les deux parties : son PDF.
        'inventory' => [
            // TCK-3745 — à chaque partie dont la signature manque, à la soumission et après la première signature.
            'signature_requested' => [
                'title' => 'Inventory to sign: lease :reference',
                'body' => 'The inventory of lease :reference for :property is waiting for your signature. Open its page to read it, then sign it.',
                'sms' => 'Takussan: the inventory of lease :reference is waiting for your signature.',
            ],
            // TCK-3741 — à l'autre partie et à l'agence, quand une partie conteste ; sans le motif.
            'disputed' => [
                'title' => 'Inventory disputed: lease :reference',
                'body' => 'The inventory of lease :reference for :property has been disputed. Open its page to read the dispute.',
                'body_by' => 'The inventory of lease :reference for :property was disputed by :by. Open its page to read the dispute.',
                'sms' => 'Takussan: the inventory of lease :reference has been disputed.',
            ],
            'signed_pdf_available' => [
                'title' => 'Inventory signed: lease :reference',
                'body' => 'The tenant and the landlord have signed the inventory of lease :reference for :property. Download its PDF from the inventory page.',
                'sms' => 'Takussan: the inventory of lease :reference is signed. Its PDF is in your account.',
            ],
            // TCK-3553 — à qui avait signé, quand l'état des lieux revient en brouillon.
            'signature_withdrawn' => [
                'title' => 'Signature removed: inventory of lease :reference',
                'body' => 'The inventory of lease :reference for :property is a draft again: your signature has been removed. You will be asked to sign it again.',
                'sms' => 'Takussan: the inventory of lease :reference is a draft again, your signature has been removed.',
            ],
        ],
        'commitment' => [
            // TCK-3755 (P321.08) — au bénéficiaire, quand une personne reporte ou annule l'engagement.
            'cancelled' => [
                'title' => 'Commitment cancelled: ":title"',
                'body' => 'The commitment ":title" has been cancelled. It is no longer expected.',
                'body_by' => 'The commitment ":title" was cancelled by :by. It is no longer expected.',
                'sms' => 'Takussan: the commitment ":title" has been cancelled.',
            ],
            // TCK-3755 (P321.08) — au bénéficiaire, quand une personne reporte ou annule l'engagement.
            'rescheduled' => [
                'title' => 'Commitment postponed: ":title"',
                'body' => 'The commitment ":title" has been postponed to :due_at.',
                'body_by' => 'The commitment ":title" was postponed by :by to :due_at.',
                'sms' => 'Takussan: the commitment ":title" has been postponed to :due_at.',
            ],
        ],
        'prospect_match' => [
            'digest' => [
                'title' => 'Properties match your prospects',
                'body' => ':properties new, newly available or repriced property(ies) match :prospects of your prospects.',
                'sms' => 'Takussan: :properties property(ies) match :prospects of your prospects.',
            ],
        ],
        'property' => [
            // TCK-2704 — aux admins de l'agence : un bailleur propose un bien (`PropertyProposedNotification`).
            'proposed' => [
                'title' => 'Property proposed by a landlord: :property',
                'body' => 'A landlord is proposing “:property” to your agency. Open it to review it.',
                'sms' => 'Takussan: a landlord is proposing “:property” to your agency.',
            ],
            'approved' => [
                'title' => 'Property approved: :property',
                'body' => 'Your property ":property" was approved and is now visible on the platform.',
                'sms' => 'Takussan: listing ":property" approved.',
            ],
            'approved_offline' => [
                'title' => 'Property approved: :property',
                'body' => 'Your property ":property" was approved. It is not online yet: it still has to be published from its page.',
                'sms' => 'Takussan: listing ":property" approved, to be published.',
            ],
            'approved_offline_owner' => [
                'title' => 'Property approved: :property',
                'body' => 'Your property ":property" was approved. It is not online yet: your agency is the one that publishes it.',
                'sms' => 'Takussan: listing ":property" approved. Your agency will publish it.',
            ],
            'assigned_to_owner' => [
                'title' => 'A property saved in your name: :property',
                'body' => 'Your agency has saved the property “:property” in your name. You will find it among your properties, with its leases and your owner statement.',
                'sms' => 'Takussan: the property “:property” is saved in your name.',
            ],
            'owner_not_transferred' => [
                'title' => 'Property still with the agency: :property',
                'body' => ':owner accepted your invitation, but the property “:property” could not be transferred to them. Open the property page to check its landlord.',
                'sms' => 'Takussan: “:property” could not be transferred to :owner.',
            ],
            'submitted_for_review' => [
                'title' => 'Property to review: :property',
                'body' => 'The property “:property” is awaiting your approval before it goes live.',
                'sms' => 'Takussan: property to review, “:property”.',
            ],
            'rejected' => [
                'title' => 'Property rejected: :property',
                'body' => 'Your property ":property" was rejected. Reason: :reason. You can fix the listing and resubmit it from your workspace.',
                'sms' => 'Takussan: listing ":property" rejected.',
            ],
            'unpublished_contact_erased' => [
                'title' => 'Listing removed: :property',
                'body' => 'The listing :property (:reference) has been removed from the site: its only contact erased their account. Assign an agent, then publish it again: :url',
                'sms' => 'Takussan: listing :reference removed, no contact left.',
            ],
            'calendar_conflict' => [
                'title' => 'Calendar conflict: :property',
                'body' => 'Calendar ":feed" blocks :property from :start_date to :end_date, while a confirmed booking holds these dates. Nothing was cancelled: check both platforms.',
                'sms' => 'Takussan: calendar conflict on :property (:start_date).',
            ],
            'calendar_feed_failing' => [
                'title' => 'Imported calendar failing: :property',
                'body' => 'Calendar ":feed" for :property has failed to sync three times in a row. Check its link.',
                'sms' => 'Takussan: calendar ":feed" no longer syncs.',
            ],
            // TCK-2432 — to the holder of a property the Radar published, when its last source listing is gone.
            'source_listing_gone' => [
                'title' => 'Is your property still available? :property',
                'body' => 'The original listing for “:property” is no longer online. Open the property to tell us whether it is rented, sold or still available.',
                'sms' => 'Takussan: is “:property” still available?',
            ],
        ],
        // TCK-2661 — une commission payée au bénéficiaire.
        'commission' => [
            'paid' => [
                'title' => '{1} Commission paid|[0,*] :count commissions paid',
                'body' => '{1} Your commission of :amount has been paid.|[0,*] :count of your commissions have been paid, totalling :amount.',
                'sms' => '{1} Takussan: your commission of :amount has been paid.|[0,*] Takussan: :count commissions paid (:amount).',
            ],
            // TCK-3710 (P314.08)
            'reopened' => [
                'title' => 'Commission to be paid again',
                'body' => 'The agency has marked your commission of :amount as owed again. Reason: :reason.',
                'sms' => 'Takussan: your commission of :amount is owed again.',
            ],
        ],
        // TCK-594 (ADR-0039) — les sorties d'argent.
        'payout' => [
            'awaiting_approval' => [
                'title' => 'Payout :reference to approve',
                'body' => 'Payout :reference of :amount is awaiting your approval.',
                'sms' => 'Takussan: payout :reference of :amount to approve.',
            ],
            'due' => [
                'title' => 'Payout :reference is due',
                'body' => 'Payout :reference of :amount is due: send it, then enter its reference.',
                'sms' => 'Takussan: payout :reference is due.',
            ],
            'processed' => [
                'title' => 'Payout :reference sent',
                'body' => 'A payout of :amount has been sent to you. Transaction reference: :transaction. Destination: :destination.',
                'sms' => 'Takussan: payout of :amount sent.',
            ],
            'failed' => [
                'title' => 'Payout :reference failed',
                'body' => 'Payout :reference of :amount did not go through. Reason: :reason.',
                'sms' => 'Takussan: payout :reference failed.',
            ],
            // TCK-4014 (ADR-0039, point 2.8) — la reprise d'une pièce déjà reversée, puis remboursée.
            'clawback_recorded' => [
                'title' => 'Clawback to expect: :landlord',
                'body' => 'An amount already paid out to :landlord for :property was refunded to the payer. :amount will be withheld from their next payout.',
                'sms' => 'Takussan: :amount to claw back from :landlord (:property).',
            ],
            'clawback_recorded_landlord' => [
                'title' => 'Your next payout will be lower',
                'body' => 'An amount already paid out for :property was refunded to the payer. Your next payout will be reduced by :amount.',
                'sms' => 'Takussan: your next payout will be reduced by :amount (:property).',
            ],
        ],
        'payout_method' => [
            'added' => [
                'title' => 'Payment destination added',
                'body' => 'Payment destination :destination was added to your account. If you did not make this change, contact your agency immediately.',
                'sms' => 'Takussan: destination :destination added to your account.',
            ],
            'updated' => [
                'title' => 'Payment destination updated',
                'body' => 'Payment destination :destination was updated on your account. If you did not make this change, contact your agency immediately.',
                'sms' => 'Takussan: destination :destination updated on your account.',
            ],
            'removed' => [
                'title' => 'Payment destination removed',
                'body' => 'Payment destination :destination was removed from your account. If you did not make this change, contact your agency immediately.',
                'sms' => 'Takussan: destination :destination removed from your account.',
            ],
        ],
        'payout_threshold' => [
            'relax_requested' => [
                'title' => 'Payout threshold relaxation to confirm',
                'body' => 'A member of :agency asks to relax the payout approval threshold. Nothing changes until a second approver confirms it from the agency settings.',
                'sms' => 'Takussan: payout threshold relaxation at :agency to confirm.',
            ],
        ],
        'service_provider_bill' => [
            'kept_on_reopen' => [
                'title' => 'Maintenance bill kept: :reference',
                'body' => 'The maintenance request “:request” was contested or cancelled, but its bill :reference for :amount is already paid, recharged to the landlord or being paid: it is not cancelled. Check it and settle it manually.',
                'sms' => 'Takussan: bill :reference kept, maintenance contested or cancelled. To be settled.',
            ],
            // TCK-3706 (P314.01) — au prestataire.
            'rejected' => [
                'title' => 'Invoice rejected: :reference',
                'body' => 'Your invoice :reference of :amount for the job ":request" was rejected. Reason: :reason. Correct it and send it again from your jobs.',
                'sms' => 'Takussan: invoice :reference rejected. Correct it and send it again.',
            ],
        ],
        // TCK-2985 (ADR-0132 § 6) — le résumé du lundi du bailleur.
        'owner' => [
            'weekly_digest' => [
                'title' => 'Your week with :agency',
                'body' => ':agency — rent collected: :paid_count (:paid_total). Overdue: :late_count (:late_total). Maintenance opened: :maintenance_opened, closed: :maintenance_closed. Visits confirmed: :visits.',
                // Exigée par la parité des surfaces : le résumé ne part JAMAIS par SMS.
                'sms' => 'Takussan — :agency, your week: :paid_count rent(s) collected, :late_count overdue.',
                'mail_subject' => 'Your weekly summary — :agency',
                'mail_body' => "Here is last week on your properties managed by :agency.\nRent collected: :paid_count (:paid_total).\nRent overdue: :late_count (:late_total).\nMaintenance opened: :maintenance_opened; closed: :maintenance_closed.\nVisits confirmed: :visits.",
            ],
        ],
        'owner_statement' => [
            'available' => [
                'title' => 'Your :period management statement is available',
                'body' => 'Your management statement for :period is available in your space.',
                'sms' => 'Takussan: :period management statement available.',
            ],
        ],
        'review' => [
            'to_moderate' => [
                'title' => 'Review to moderate: :subject',
                'body' => 'A new review (:rating/5) on “:subject” is awaiting your approval.',
                'sms' => 'Takussan: review to moderate on “:subject”.',
            ],
            'received' => [
                'title' => 'New review: :subject',
                'body' => 'A review (:rating/5) on “:subject” has just been published. You can reply from your reviews inbox.',
                'sms' => 'Takussan: new review on “:subject”.',
            ],
        ],
        'moderation' => [
            'property_hidden' => [
                'title' => 'Listing taken down: :property',
                'body' => 'Your listing “:property” was taken down by the platform following a report. Reason: :reason_code. Only the platform can put it back online.',
                'body_unnamed' => 'Your listing “:property” was taken down by the platform. Only the platform can put it back online.',
                'sms' => 'Takussan: listing “:property” taken down by the platform.',
            ],
            'property_removed' => [
                'title' => 'Listing removed: :property',
                'body' => 'Your listing “:property” was removed by the platform following a report. Reason: :reason_code.',
                'body_unnamed' => 'Your listing “:property” was removed by the platform.',
                'sms' => 'Takussan: listing “:property” removed by the platform.',
            ],
            'report_upheld' => [
                'title' => 'Report handled: :property',
                'body' => 'Thank you: the listing “:property” you reported has been taken down.',
                'sms' => 'Takussan: your report of “:property” was upheld.',
            ],
            'report_dismissed' => [
                'title' => 'Report reviewed: :property',
                'body' => 'We reviewed your report of the listing “:property” and did not uphold it.',
                'sms' => 'Takussan: report of “:property” reviewed.',
            ],
        ],
    ],

    // TCK-588 — textes des classes Notification qui écrivaient leur prose en dur (français seulement).
    'threshold_alert_mail' => [
        'subject' => '[Takussan] KPI alert — :metric',
        'intro' => 'A monitored metric has crossed its threshold.',
        'above' => ':metric: :value is above :threshold (severity: :severity).',
        'below' => ':metric: :value is below :threshold (severity: :severity).',
        'action' => 'Open the dashboard',
        'cooldown' => '{1} This alert will not be sent again for :hours hour.|[0,*] This alert will not be sent again for :hours hours.',
        // P155.04 (TCK-1439) — libellés des écrans d'origine (`dashboard.kpis.metrics`,
        // `dashboard.alerts.severities`), au lieu des codes.
        'metrics' => [
            'unpaid_rate_percent' => 'Unpaid rate',
            'occupancy_rate_percent' => 'Occupancy rate',
            'overdue_count' => 'Overdue (count)',
            'overdue_amount' => 'Overdue (amount)',
            'bookings_pending' => 'Pending bookings',
            'maintenance_open' => 'Open maintenance',
        ],
        'severities' => [
            'info' => 'Info',
            'warning' => 'Warning',
            'critical' => 'Critical',
        ],
    ],
    'urgent_maintenance' => [
        'subject' => 'URGENT: :title',
        'subject_escalation' => 'URGENT ESCALATION: :title',
        'greeting' => 'Hello,',
        'intro' => 'An URGENT maintenance request was submitted for the property.',
        'intro_became_urgent' => 'A maintenance request was raised to URGENT for the property.',
        'job' => 'Job: :title',
        'intro_escalation' => 'Maintenance request #:id (:title) is URGENT and has not been handled for more than 30 minutes.',
        // TCK-3730 (P318.03) — la seule adresse d'assistance, quand l'agence fermée n'a plus personne.
        'assistance' => 'The agency :agency is closed and has no staff left: this request (no. :id, property “:property”) comes to you.',
        'cta' => 'Please take charge of this request immediately.',
        'title' => 'Urgent: :title',
        'title_escalation' => 'Urgent escalation: :title',
    ],
    'activity_log_export' => [
        'subject' => 'Your audit log export is ready',
        'greeting' => 'Hello,',
        'intro' => '{1} Your audit log export (:count entry) is ready.|[0,*] Your audit log export (:count entries) is ready.',
        'expires' => 'The download link expires in 24 hours.',
        'action' => 'Download the export',
        'file' => 'File: :filename',
    ],
    'report_export' => [
        'subject' => 'Your report export is ready',
        'intro' => 'The export of the report ":report" is ready for download.',
        'action' => 'Download',
        'expires' => 'This link expires in 7 days.',
        // P155.04 (TCK-1439) — libellés de `reporting.tabs`, au lieu des codes.
        'reports' => [
            'growth' => 'Growth',
            'revenue' => 'Revenue',
            'cohorts' => 'Cohorts',
            'funnel' => 'Funnel',
        ],
    ],

    // TCK-587 — un bailleur rattaché propose un bien à son agence (brouillon privé à relire).
    'property_proposed' => [
        'title' => 'Property proposed by a landlord: :title',
    ],
    // TCK-748 — texte de départ de l'éditeur de gabarits (console super-admin), une langue par
    // fichier. Syntaxe `{{ … }}` de NotificationTemplateService, pas `:param` : ces chaînes ne
    // passent jamais par trans() avec des paramètres.
    'editable_templates' => [
        'booking_confirmed' => [
            'subject' => 'Booking confirmed',
            'body' => 'Hello {{ user.first_name }}, your booking {{ booking.code }} is confirmed.',
        ],
        'payment_received' => [
            'subject' => 'Payment received',
            'body' => 'Hello {{ user.first_name }}, payment received: {{ payment.amount }} {{ payment.currency }}.',
        ],
        'maintenance_created' => [
            'subject' => 'Maintenance request created',
            'body' => 'Hello {{ user.first_name }}, request {{ maintenance.reference }} created for {{ property.title }}.',
        ],
    ],
];
