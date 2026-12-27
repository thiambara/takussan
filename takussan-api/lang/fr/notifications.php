<?php

return [

    'salutation' => 'L\'équipe Takussan',
    // P235.03 (TCK-2369) — une personne sans nom dans un avis (`NotificationCode::PARAM_PERSON`).
    // TCK-3240 — deux montants de devises différentes dans la même variable.
    'amounts_and' => ':first et :second',
    'unnamed_person' => '(sans nom)',

    // TCK-249 — Invitation lifecycle emails (initial + reminder + inviter
    // notifications on acceptance/expiration).
    'invitation' => [
        'subject' => 'Vous avez reçu une invitation Takussan',
        'reminder_subject' => 'Rappel — votre invitation Takussan',
        'greeting' => 'Bonjour,',
        'intro' => 'Vous avez été invité(e) à rejoindre Takussan en tant que :role.',
        'reminder_intro' => 'Petit rappel : votre invitation Takussan en tant que :role est toujours en attente.',
        'action' => 'Accepter l\'invitation',
        'expires_at' => 'Ce lien expire le :date.',
        'ignore' => 'Si cette invitation ne vous concerne pas, vous pouvez ignorer cet e-mail.',
    ],

    'invitation_accepted' => [
        'subject' => ':email a accepté votre invitation',
        'greeting' => 'Bonjour,',
        'intro' => ':email vient d\'accepter votre invitation et a rejoint la plateforme en tant que :role.',
        'intervention' => 'Vous l\'aviez invité pour l\'intervention « :title » (:reference). Suivez sa réponse sur la fiche de l\'intervention.',
    ],

    'invitation_expired' => [
        'subject' => 'Votre invitation à :email a expiré',
        'greeting' => 'Bonjour,',
        'intro' => 'L\'invitation que vous aviez envoyée à :email a expiré sans être acceptée.',
        'advice' => 'Vous pouvez la renvoyer depuis votre tableau de bord pour relancer le destinataire.',
    ],

    'registration' => [
        'subject' => 'Confirmez votre adresse e-mail',
        'greeting' => 'Bienvenue sur Takussan !',
        'intro' => 'Veuillez confirmer votre adresse e-mail en cliquant sur le bouton ci-dessous.',
        'action' => 'Vérifier l\'e-mail',
        'expire' => 'Ce lien de vérification expirera dans :count minutes.',
        'ignore' => 'Si vous n\'avez pas créé de compte, aucune action supplémentaire n\'est requise.',
    ],

    'password_reset' => [
        'subject' => 'Réinitialisation de votre mot de passe',
        'greeting' => 'Bonjour !',
        'intro' => 'Vous recevez cet e-mail car nous avons reçu une demande de réinitialisation de mot de passe pour votre compte.',
        'action' => 'Réinitialiser le mot de passe',
        'expire' => 'Ce lien de réinitialisation expirera dans :count minutes.',
        'ignore' => 'Si vous n\'avez pas demandé de réinitialisation, aucune action supplémentaire n\'est requise.',
    ],

    'agency_admin_activation' => [
        'subject' => 'Activez votre compte Takussan',
        'greeting' => 'Bonjour !',
        'intro' => 'Un compte de gérant d\'agence a été créé pour vous sur Takussan. Choisissez votre mot de passe pour l\'activer, puis configurez votre agence.',
        'action' => 'Activer mon compte',
        'expire' => 'Ce lien d\'activation expirera dans :count jours.',
    ],

    'new_booking' => [
        'subject' => 'Nouvelle réservation #:reference',
        'greeting' => 'Bonjour,',
        'intro' => 'Votre réservation #:reference a été créée et est en attente de confirmation.',
        'details' => 'Séjour : du :start au :end.',
        'sms' => 'Takussan : votre réservation #:reference est en attente de confirmation. Séjour du :start au :end.',
    ],

    'digest' => [
        'subject' => 'Votre récapitulatif Takussan (:count nouvelles)',
        'greeting' => 'Bonjour,',
        'intro' => 'Voici un résumé des notifications reçues depuis hier.',
        'footer' => 'Consultez le centre de notifications pour voir toutes vos alertes.',
        'see_all' => 'Voir toutes les notifications',
        'unsubscribe' => 'Se désabonner des e-mails récapitulatifs',
    ],

    // TCK-2633 — le nom des filtres de `GET /api/notifications` dans un 422.
    'attributes' => [
        'filters' => 'filtres',
        'unread_filter' => 'non lues',
        'action_filter' => 'à traiter',
        'family_filter' => 'famille',
    ],
    'types' => [
        'booking' => 'Réservations',
        'payment' => 'Paiements',
        'lease' => 'Baux',
        'maintenance' => 'Maintenance',
        'visit' => 'Visites',
        'message' => 'Messages',
        'system' => 'Système',
        'bank_statement_imported' => 'Relevé bancaire importé',
        'bank_statement_finalized' => 'Relevé bancaire clôturé',
        'role_delegated' => 'Délégation de rôle',
        'role_delegation_expired' => 'Délégation expirée',
        'role_delegation_revoked' => 'Délégation révoquée',
    ],

    'lease_late_fee_applied' => [
        'subject' => 'Pénalité de retard appliquée sur le paiement :reference',
        'greeting' => 'Bonjour,',
        'intro' => 'Une pénalité de retard de :amount a été appliquée au paiement :reference.',
        'details' => 'Calculée à :percent % du solde restant dû (:base).',
        // TCK-593 — ce que dit la notification est ce que dit l'écran (`late_fee_payable_online`).
        'pay_online' => 'Elle sera ajoutée au montant de votre paiement en ligne.',
        'pay_at_agency' => 'Elle est à régler auprès de votre agence ; elle ne sera pas demandée lors du paiement en ligne.',
    ],

    'task_due_reminder' => [
        'subject' => 'Rappel : tâche due bientôt — :title',
        'greeting' => 'Bonjour,',
        'intro' => 'Votre tâche « :title » est due demain à :datetime.',
        'intro_soon' => 'Votre tâche « :title » est due le :datetime.',
    ],

    // TCK-3908 (P334.04) — l'effacement décidé par la plateforme.
    'account_deletion_decided' => [
        'subject' => 'Takussan a décidé de supprimer votre compte',
        'greeting' => 'Bonjour,',
        'intro' => 'Takussan a décidé de supprimer votre compte. La suppression sera exécutée le :date.',
        'consequences' => 'Vos données personnelles seront anonymisées de manière irréversible. Les enregistrements comptables et légaux (paiements, baux, factures) seront conservés sous forme anonyme conformément à la loi.',
        'action' => 'Contester la suppression',
        'ignore' => 'Pour contester cette décision, connectez-vous avant cette date et annulez la suppression depuis votre profil : la personne qui l\'a décidée en sera prévenue. Si votre compte est bloqué, contactez le support.',
        'sms' => 'Takussan a décidé de supprimer votre compte le :date. Pour contester, connectez-vous avant cette date et annulez la suppression.',
    ],

    'account_deletion_requested' => [
        'subject' => 'Demande de suppression de compte enregistrée',
        'greeting' => 'Bonjour,',
        'intro' => 'Nous avons enregistré votre demande de suppression de compte. Elle sera exécutée le :date.',
        'consequences' => 'Vos données personnelles seront anonymisées de manière irréversible. Les enregistrements comptables et légaux (paiements, baux, factures) seront conservés sous forme anonyme conformément à la loi.',
        'action' => 'Annuler la suppression',
        'ignore' => 'Si vous n\'êtes pas à l\'origine de cette demande, annulez-la immédiatement et changez votre mot de passe.',
        // P193.04 (TCK-2051) — un compte sans e-mail : SMS au numéro vérifié.
        'sms' => 'Takussan : votre demande de suppression de compte est enregistrée. Elle sera exécutée le :date. Pour l\'annuler, connectez-vous avant cette date.',
    ],

    // TCK-272 — code de step-up pour les comptes sans mot de passe
    // utilisable (OAuth, invitation, provisioning). Pas de lien cliquable :
    // c'est la confirmation d'un acte destructif, pas une invitation à agir.
    // TCK-596 (ADR-0042 §2) — le code à usage unique qui vaut signature d'un bail.
    'lease_signature_code' => [
        'subject' => 'Votre code de signature du bail :reference',
        'greeting' => 'Bonjour,',
        'intro' => 'Voici le code à saisir pour signer le bail :reference :',
        'expires' => 'Ce code est valable :minutes minutes et ne peut servir qu\'une seule fois.',
        'ignore' => 'Si vous n\'avez rien demandé, ignorez ce message : sans ce code, rien n\'est signé.',
        'sms' => 'Takussan : votre code de signature du bail :reference est :code (valable :minutes min). Ne le communiquez à personne.',
    ],
    // TCK-2646 (ADR-0098) — le code qui authentifie le locataire signant l'état des lieux sur le
    // téléphone de l'agent. SMS seulement : pas de version e-mail.
    // TCK-2982 (ADR-0132 § 5) — le code de signature par lien d'action, au numéro du lien.
    'action_link_signature_code' => [
        'sms' => "Takussan : code pour signer l'état des lieux (bail :reference) : :code, valable :minutes min. Ne le communiquez à personne.",
    ],
    'inventory_signature_code' => [
        'sms' => 'Takussan : code de signature de l\'état des lieux (bail :reference) : :code, valable :minutes min. Saisissez-le vous-même, devant l\'agent.',
    ],
    'account_deletion_step_up' => [
        'subject' => 'Votre code de confirmation de suppression de compte',
        'greeting' => 'Bonjour,',
        'intro' => 'Voici le code à saisir pour confirmer la suppression de votre compte :',
        'expires' => 'Ce code est valable :minutes minutes et ne peut servir qu\'une seule fois.',
        'ignore' => 'Si vous n\'êtes pas à l\'origine de cette demande, ignorez cet e-mail : sans ce code, rien ne sera supprimé.',
    ],

    // TCK-3602 (P296.06)
    'linked_account_step_up' => [
        'subject' => 'Votre code pour modifier vos comptes connectés',
        'greeting' => 'Bonjour,',
        'intro' => 'Voici le code à saisir pour lier ou détacher un compte Google ou Facebook :',
        'expires' => 'Ce code est valable :minutes minutes et ne peut servir qu\'une seule fois.',
        'ignore' => 'Si vous n\'êtes pas à l\'origine de cette demande, ignorez cet e-mail : sans ce code, rien ne change.',
    ],

    'account_deletion_reminder' => [
        'subject' => 'Rappel : suppression de compte dans :days jours',
        'greeting' => 'Bonjour,',
        'intro' => 'Votre compte sera supprimé dans :days jours, le :date. Si vous changez d\'avis, vous pouvez encore annuler la suppression.',
        // TCK-3908 — décidée par la plateforme.
        'intro_decided' => 'Takussan a décidé de supprimer votre compte : il sera supprimé dans :days jours, le :date. Pour contester cette décision, annulez la suppression avant cette date.',
        'ignore_decided' => 'Si vous ne contestez pas cette décision, aucune action n\'est requise.',
        'action' => 'Annuler la suppression',
        'ignore' => 'Si vous confirmez la suppression, aucune action n\'est requise.',
        // P193.04 (TCK-2051) — un compte sans e-mail : SMS au numéro vérifié.
        'sms' => 'Takussan : votre compte sera supprimé dans :days jours, le :date. Pour annuler, connectez-vous avant cette date.',
    ],

    'account_deletion_executed' => [
        'subject' => 'Votre compte a été supprimé',
        'greeting' => 'Bonjour,',
        'intro' => 'Votre compte Takussan a été supprimé et vos données personnelles ont été anonymisées de manière irréversible.',
        'retention' => 'Conformément à nos obligations légales, certains enregistrements comptables (paiements, factures) sont conservés sous forme anonyme pendant 10 ans.',
        'contact' => 'Pour toute question, contactez notre service client.',
        // P193.04 (TCK-2051) — un compte sans e-mail : SMS au numéro vérifié.
        'sms' => 'Takussan : votre compte a été supprimé et vos données personnelles ont été anonymisées.',
    ],

    'lease_deposit_refunded' => [
        'subject' => 'Restitution de la caution enregistrée — bail :reference',
        'greeting' => 'Bonjour,',
        'intro' => 'La restitution de votre caution pour le bail :reference est enregistrée : :amount à vous rendre.',
        'retention' => 'Une retenue de :amount a été appliquée. Motif : :reason.',
    ],

    'lease_renewed' => [
        'subject' => 'Votre bail a été renouvelé — :reference',
        'greeting' => 'Bonjour,',
        'intro' => 'Un avenant a été créé pour votre bail (:reference). Les nouvelles conditions sont désormais applicables.',
        'period' => 'Période : du :start au :end.',
        'period_open' => 'Période : à partir du :start, sans date de fin.',
    ],

    // TCK-265 — one-shot welcome notification fired on Lease.activated.
    'tenant_welcome' => [
        'subject' => 'Bienvenue chez vous — bail :reference',
        'subject_deja_en_place' => 'Votre bail :reference est actif',
        'greeting' => 'Bonjour,',
        'intro' => 'Votre bail :reference est désormais actif.',
        'body' => 'Retrouvez vos prochaines échéances, demandez une intervention et accédez à vos documents depuis votre espace résident.',
        'action' => 'Ouvrir mon espace résident',
    ],

    // TCK-266 — J+7 reminder when the move-in inventory is still unsigned.
    'tenant_inventory_reminder' => [
        'subject' => 'Rappel — état des lieux à signer (bail :reference)',
        'greeting' => 'Bonjour,',
        'intro' => 'Votre état des lieux d\'entrée pour le bail :reference n\'a pas encore été signé.',
        'body' => 'Sans état des lieux signé, votre dossier reste incomplet. Connectez-vous à votre espace résident pour finaliser la signature.',
        'action' => 'Signer l\'état des lieux',
    ],

    'agent_tenant_inventory_reminder' => [
        'subject' => 'Locataire en retard sur son EDL — bail :reference',
        'greeting' => 'Bonjour,',
        'intro' => ':tenant n\'a pas encore signé l\'état des lieux d\'entrée du bail :reference (plus de 7 jours).',
        'body' => 'Vérifiez avec votre locataire si une relance ou une assistance est nécessaire pour finaliser la signature.',
        'action' => 'Voir les onboardings en retard',
        'unknown_tenant' => 'Le locataire',
    ],

    'lease_early_termination' => [
        'greeting' => 'Bonjour,',
        'penalty_line' => 'Pénalité de résiliation anticipée : :amount. À régler avant la date effective.',
        'requested' => [
            'subject' => 'Résiliation anticipée demandée — bail :reference',
            'intro' => 'Une demande de résiliation anticipée a été initiée sur le bail :reference. Date effective : :date.',
            'intro_by' => 'Une demande de résiliation anticipée a été faite par :author sur le bail :reference. Date effective : :date.',
            'author' => ['tenant' => 'le locataire', 'landlord' => 'le bailleur', 'agency' => 'l\'agence', 'platform' => 'Takussan'],
        ],
        'cancelled' => [
            'subject' => 'Résiliation anticipée annulée — bail :reference',
            'intro' => 'La demande de résiliation anticipée du bail :reference a été annulée. Le bail reste actif.',
            'intro_by' => 'La demande de résiliation anticipée du bail :reference a été annulée par :author. Le bail reste actif.',
            'author' => ['tenant' => 'le locataire', 'landlord' => 'le bailleur', 'agency' => 'l\'agence', 'platform' => 'Takussan'],
        ],
        'confirmed' => [
            'subject' => 'Bail résilié — :reference',
            'intro' => 'Le bail :reference est désormais clôturé à compter du :date.',
        ],
    ],

    // TCK-3780 (P326.06, ADR-0151 § 5) — la rupture d'une vente signée.
    'sale_cancellation' => [
        'requested' => [
            'subject' => 'Annulation de la vente demandée — contrat :reference',
            'intro' => 'L\'annulation de la vente a été demandée sur le contrat :reference. Date d\'effet : :date.',
            'intro_by' => 'L\'annulation de la vente a été demandée par :author sur le contrat :reference. Date d\'effet : :date.',
            'author' => ['tenant' => 'l\'acheteur', 'landlord' => 'le vendeur', 'agency' => 'l\'agence', 'platform' => 'Takussan'],
        ],
        'cancelled' => [
            'subject' => 'Annulation de la vente retirée — contrat :reference',
            'intro' => 'La demande d\'annulation du contrat :reference a été retirée. La vente reste active.',
            'intro_by' => 'La demande d\'annulation du contrat :reference a été retirée par :author. La vente reste active.',
            'author' => ['tenant' => 'l\'acheteur', 'landlord' => 'le vendeur', 'agency' => 'l\'agence', 'platform' => 'Takussan'],
        ],
        'confirmed' => [
            'subject' => 'Vente annulée — contrat :reference',
            'intro' => 'La vente du contrat :reference est annulée à compter du :date.',
        ],
    ],

    'lease_rent_reviewed' => [
        'subject' => 'Révision du loyer — bail :reference',
        'greeting' => 'Bonjour,',
        'intro' => 'Le loyer mensuel du bail :reference a été révisé : :old → :new.',
        'effective' => 'Date d\'effet : :date.',
        'reason' => 'Motif : :reason',
    ],

    'invoice_reminder_sent' => [
        'subject' => 'Rappel — facture :reference en retard',
        'greeting' => 'Bonjour,',
        'intro' => 'La facture :reference est en retard de :days jours (échéance : :due_date).',
        'amount' => 'Montant dû : :amount.',
        'cta' => 'Merci de procéder au règlement dès que possible pour éviter de nouveaux rappels.',
    ],

    'booking_expired' => [
        'subject' => 'Demande de réservation #:reference expirée',
        'greeting' => 'Bonjour,',
        'intro' => 'Votre demande de réservation #:reference pour :property a expiré.',
        'expired_reason' => 'La demande de réservation n\'a pas reçu de réponse dans le délai imparti par l\'agence.',
        // TCK-3605 — l'agence suspendue n'a pas « tardé » : elle ne pouvait pas répondre.
        'agency_suspended_reason' => "L'agence qui gère ce bien est suspendue : elle ne pouvait pas répondre à votre demande.",
        'next_steps' => 'Vous pouvez soumettre une nouvelle demande si le bien est toujours disponible.',
        'unknown_property' => 'Bien inconnu',
    ],

    // Titre du feed in-app pour ThresholdAlertTriggered — la seule des six classes
    // dotées d'un toAppNotification() dont le sujet e-mail était codé en dur.
    'threshold_alert' => [
        'title' => 'Alerte KPI — :metric',
    ],

    // TCK-575 — l'e-mail de fin d'export RGPD. Rédigé en français en dur jusque-là : un
    // utilisateur `en` ou `wo` le recevait en français. Le lien mène à la page « Mes données »
    // du FRONT : l'ancien lien visait l'hôte de l'API, qui exige un jeton Bearer (401 au clic).
    'data_export_ready' => [
        'subject' => 'Votre export de données est prêt',
        'greeting' => 'Bonjour,',
        'intro' => 'Votre archive de portabilité Takussan est prête.',
        'action' => 'Ouvrir « Mes données »',
        'expires' => '{1} Elle reste téléchargeable depuis cette page pendant :count jour.|[2,*] Elle reste téléchargeable depuis cette page pendant :count jours.',
    ],

    // TCK-588 — alertes administrateur (canaux Slack, Discord, e-mail de l'exploitant).
    'admin_alert' => [
        'test_message' => '[TEST] :event déclenché par test synthétique.',
        'activity_message' => ':event — acteur :actor, objet :subject',
        'failing_suffix' => ' — sondes en échec : :probes',
    ],

    // TCK-588 — salutation et bouton des e-mails rendus par code (CodedNotification).
    'greeting' => 'Bonjour,',
    'open' => 'Ouvrir',

    // TCK-4074 — la partie qui a fait le geste, après « par » (`NotificationCode::PARAM_PARTY`).
    'parties' => [
        'client' => 'le client',
        'requester' => 'le demandeur',
        'provider' => 'le prestataire',
        'tenant' => 'le locataire',
        'landlord' => 'le bailleur',
        'agency' => 'l\'agence',
        'holder' => 'la personne qui l’avait pris',
    ],

    // TCK-4058 — ce qu'est une échéance de bail qui n'est pas un loyer (`NotificationCode::PARAM_PAYMENT_KIND`).
    'payment_kinds' => [
        'deposit' => 'caution',
        'charges' => 'charges',
        'regularization' => 'régularisation de charges',
        'penalty' => 'pénalité',
        'sale_price' => 'prix de vente',
    ],
    'payment_kinds_sms' => [
        'regularization' => 'régularisation',
    ],

    // TCK-588 (ADR-0032) — une notification est un CODE rendu par surface dans la langue du destinataire : `codes.<code>.<surface>` (title, body, sms ; mail_subject/mail_body retombent sur title/body ; `_link` quand le lien de paiement est fourni). LangGroupParityTest garde les trois langues.
    'codes' => [
        // TCK-2704 — une Vedette ou un Badge a pris fin (`BoostEndedNotification`, texte venu de `credits.boost.ended`).
        'boost' => [
            // Au titulaire du bien.
            'ended' => [
                'title' => 'Mise en avant terminée',
                'body' => 'La mise en avant de « :property » est terminée.',
                'sms' => 'Takussan : la mise en avant de « :property » est terminée.',
            ],
        ],
        'impersonation' => [
            'ended' => [
                'title' => 'Votre compte a été consulté par l\'équipe Takussan',
                'body' => 'Un membre de l\'équipe Takussan, :operator, a consulté votre compte en lecture seule du :started_at au :ended_at. Motif : :reason. Aucune modification n\'a été faite en votre nom.',
                'sms' => 'Takussan : notre équipe a consulté votre compte en lecture seule (:operator). Détails dans vos notifications.',
            ],
        ],
        'agency' => [
            // TCK-2704 — aux super-admins : demande de passage en agence professionnelle (`AgencyUpgradeRequestSubmittedNotification`).
            'upgrade_requested' => [
                'title' => 'Nouvelle demande de passage en agence professionnelle : :agency',
                'body' => 'L\'agence :agency demande à passer en mode professionnel. Examinez la demande.',
                'sms' => 'Takussan : l\'agence :agency demande à passer en agence professionnelle.',
            ],
            'suspended' => [
                'title' => 'Agence suspendue : :agency',
                'body' => 'L\'agence :agency est suspendue par la plateforme. Motif : :reason. Ses annonces ne sont plus publiées et son espace est en lecture seule.',
                'sms' => 'Takussan : l\'agence :agency est suspendue. Ses annonces sont retirées du site.',
            ],
            // TCK-3617 (P295.05) — au tiers : ce qui lui reste possible, jamais le motif.
            'suspended_for_client' => [
                'title' => 'Agence suspendue : :agency',
                'body' => "L'agence :agency, qui gère votre dossier, est suspendue sur Takussan. Vous pouvez toujours le consulter, payer en ligne ce qui est dû, annuler votre visite ou votre réservation et donner votre préavis.",
                'sms' => "Takussan : l'agence :agency est suspendue. Votre dossier reste consultable.",
            ],
            'reinstated' => [
                'title' => 'Suspension levée : :agency',
                'body' => 'La suspension de l\'agence :agency est levée. Motif : :reason. Ses annonces publiques sont de nouveau visibles.',
                'sms' => 'Takussan : la suspension de :agency est levée.',
            ],
            'member_deletion_requested' => [
                'title' => 'Effacement de compte demandé : :member',
                'body' => ':member a demandé l\'effacement de son compte, effectif le :scheduled_for. Son portefeuille dans l\'agence : :tasks tâche(s), :visits visite(s), :maintenance intervention(s), :responsible_properties bien(s) dont il est l\'agent principal, :held_properties bien(s) saisi(s), :collaborations collaboration(s), :customers client(s) suivi(s), :contact_leads demande(s) de contact non traitée(s), :owner_referents bailleur(s) dont il est le référent. Passez-le à un collègue avant cette date depuis l\'équipe : :url',
                'sms' => 'Takussan : :member efface son compte le :scheduled_for. Passez son portefeuille depuis l\'équipe.',
            ],
        ],
        'provider_collaboration' => [
            'ended_by_provider' => [
                'title' => 'Fin de collaboration : :provider',
                'body' => ':provider a mis fin à sa collaboration avec :agency. Ses interventions non terminées ne lui sont plus assignées. Pour retravailler ensemble, envoyez-lui une invitation.',
                'sms' => 'Takussan : :provider a mis fin à sa collaboration avec :agency.',
            ],
            'ended_by_agency' => [
                'title' => 'Fin de collaboration : :agency',
                'body' => ':agency a mis fin à sa collaboration avec vous. Ses interventions non terminées ne vous sont plus assignées.',
                'sms' => 'Takussan : :agency a mis fin à sa collaboration avec vous.',
            ],
            'resumed' => [
                'title' => 'Collaboration reprise : :agency',
                'body' => ':agency reprend sa collaboration avec vous et peut de nouveau vous confier des interventions.',
                'sms' => 'Takussan : :agency reprend sa collaboration avec vous.',
            ],
        ],
        'platform_operator' => [
            'revoked' => [
                'title' => 'Opérateur retiré : :operator',
                'body' => 'L\'accès de :operator à la console plateforme a été retiré. Motif : :reason.',
                'sms' => 'Takussan : l\'accès de :operator à la console est retiré.',
            ],
            // TCK-3081 — le niveau d'un opérateur a changé (ADR-0047, amendement du 2026-12-03).
            'level_changed' => [
                'title' => 'Niveau d\'opérateur changé : :operator',
                'body' => 'Le niveau de :operator à la console plateforme passe de :from à :to. Motif : :reason.',
                'sms' => 'Takussan : :operator passe au niveau :to à la console.',
            ],
        ],
        'lease_payment' => [
            // P351 (TCK-4051) — ce que le bailleur fait lui-même, dit à l'agence.
            'received_by_landlord' => [
                'title' => 'Somme reçue par le bailleur : :property',
                'body' => 'Le bailleur a noté avoir reçu lui-même :amount pour :property. L’agence ne détient pas cette somme : elle n’est pas à lui reverser.',
                'sms' => 'Takussan : le bailleur a reçu lui-même :amount (:property).',
            ],
            'due_soon' => [
                'title' => 'Loyer à payer le :due_date',
                'body' => 'Votre loyer de :amount pour :property est dû le :due_date.',
                'body_link' => 'Votre loyer de :amount pour :property est dû le :due_date. Payer en ligne : :payment_url',
                'sms' => 'Takussan : loyer de :amount dû le :due_date (:property).',
                'sms_link' => 'Takussan : loyer de :amount dû le :due_date. Payer : :payment_url',
                // TCK-2706 — une relance qui fusionne loyer et charges du même jour les nomme et détaille les
                // deux montants (`_rent_charges`, un lien par échéance) ; des charges seules disent « charges ».
                'title_rent_charges' => 'Loyer et charges à payer le :due_date',
                'body_rent_charges' => 'Votre loyer et vos charges pour :property sont dus le :due_date : loyer :rent, charges :charges, total :amount.',
                'body_rent_charges_link' => 'Votre loyer et vos charges pour :property sont dus le :due_date : loyer :rent, charges :charges, total :amount. Payer le loyer : :payment_url — payer les charges : :charges_url',
                'sms_rent_charges' => 'Takussan : loyer :rent + charges :charges = :amount, dus le :due_date (:property).',
                'sms_rent_charges_link' => 'Takussan : loyer :rent + charges :charges = :amount, dus le :due_date. Loyer : :payment_url Charges : :charges_url',
                'title_charges' => 'Charges à payer le :due_date',
                'body_charges' => 'Vos charges de :amount pour :property sont dues le :due_date.',
                'body_charges_link' => 'Vos charges de :amount pour :property sont dues le :due_date. Payer en ligne : :payment_url',
                'sms_charges' => 'Takussan : charges de :amount dues le :due_date (:property).',
                'sms_charges_link' => 'Takussan : charges de :amount dues le :due_date. Payer : :payment_url',
                // TCK-4058 — l'échéance n'est pas un loyer : le texte la nomme.
                'title_kind' => 'À payer le :due_date : :kind',
                'body_kind' => 'Il vous reste :amount à payer pour :property (:kind), le :due_date au plus tard.',
                'body_kind_link' => 'Il vous reste :amount à payer pour :property (:kind), le :due_date au plus tard. Payer en ligne : :payment_url',
                'sms_kind' => 'Takussan : :kind, :amount à payer le :due_date (:property).',
                'sms_kind_link' => 'Takussan : :kind, :amount à payer le :due_date. Payer : :payment_url',
            ],
            'overdue' => [
                'title' => 'Loyer en retard',
                'body' => '{1} Votre loyer de :amount pour :property, dû le :due_date, est en retard de :days jour.|[0,*] Votre loyer de :amount pour :property, dû le :due_date, est en retard de :days jours.',
                'body_link' => '{1} Votre loyer de :amount pour :property, dû le :due_date, est en retard de :days jour. Payer en ligne : :payment_url|[0,*] Votre loyer de :amount pour :property, dû le :due_date, est en retard de :days jours. Payer en ligne : :payment_url',
                'sms' => '{1} Takussan : loyer de :amount en retard de :days jour (:property).|[0,*] Takussan : loyer de :amount en retard de :days jours (:property).',
                'sms_link' => '{1} Takussan : loyer de :amount en retard de :days jour. Payer : :payment_url|[0,*] Takussan : loyer de :amount en retard de :days jours. Payer : :payment_url',
                // TCK-2706 — une relance qui fusionne loyer et charges du même jour les nomme et détaille les
                // deux montants (`_rent_charges`, un lien par échéance) ; des charges seules disent « charges ».
                'title_rent_charges' => 'Loyer et charges en retard',
                'body_rent_charges' => '{1} Votre loyer et vos charges pour :property, dus le :due_date, sont en retard de :days jour : loyer :rent, charges :charges, total :amount.|[0,*] Votre loyer et vos charges pour :property, dus le :due_date, sont en retard de :days jours : loyer :rent, charges :charges, total :amount.',
                'body_rent_charges_link' => '{1} Votre loyer et vos charges pour :property, dus le :due_date, sont en retard de :days jour : loyer :rent, charges :charges, total :amount. Payer le loyer : :payment_url — payer les charges : :charges_url|[0,*] Votre loyer et vos charges pour :property, dus le :due_date, sont en retard de :days jours : loyer :rent, charges :charges, total :amount. Payer le loyer : :payment_url — payer les charges : :charges_url',
                'sms_rent_charges' => '{1} Takussan : loyer :rent + charges :charges = :amount, en retard de :days jour (:property).|[0,*] Takussan : loyer :rent + charges :charges = :amount, en retard de :days jours (:property).',
                'sms_rent_charges_link' => '{1} Takussan : loyer :rent + charges :charges = :amount, en retard de :days jour. Loyer : :payment_url Charges : :charges_url|[0,*] Takussan : loyer :rent + charges :charges = :amount, en retard de :days jours. Loyer : :payment_url Charges : :charges_url',
                'title_charges' => 'Charges en retard',
                'body_charges' => '{1} Vos charges de :amount pour :property, dues le :due_date, sont en retard de :days jour.|[0,*] Vos charges de :amount pour :property, dues le :due_date, sont en retard de :days jours.',
                'body_charges_link' => '{1} Vos charges de :amount pour :property, dues le :due_date, sont en retard de :days jour. Payer en ligne : :payment_url|[0,*] Vos charges de :amount pour :property, dues le :due_date, sont en retard de :days jours. Payer en ligne : :payment_url',
                'sms_charges' => '{1} Takussan : charges de :amount en retard de :days jour (:property).|[0,*] Takussan : charges de :amount en retard de :days jours (:property).',
                'sms_charges_link' => '{1} Takussan : charges de :amount en retard de :days jour. Payer : :payment_url|[0,*] Takussan : charges de :amount en retard de :days jours. Payer : :payment_url',
                // TCK-4058 — l'échéance n'est pas un loyer : le texte la nomme.
                'title_kind' => 'En retard : :kind',
                'body_kind' => '{1} Il vous reste :amount à payer pour :property (:kind). C\'était dû le :due_date, il y a :days jour.|[0,*] Il vous reste :amount à payer pour :property (:kind). C\'était dû le :due_date, il y a :days jours.',
                'body_kind_link' => '{1} Il vous reste :amount à payer pour :property (:kind). C\'était dû le :due_date, il y a :days jour. Payer en ligne : :payment_url|[0,*] Il vous reste :amount à payer pour :property (:kind). C\'était dû le :due_date, il y a :days jours. Payer en ligne : :payment_url',
                'sms_kind' => '{1} Takussan : :kind, :amount en retard de :days jour (:property).|[0,*] Takussan : :kind, :amount en retard de :days jours (:property).',
                'sms_kind_link' => '{1} Takussan : :kind, :amount en retard de :days jour. Payer : :payment_url|[0,*] Takussan : :kind, :amount en retard de :days jours. Payer : :payment_url',
            ],
            'overdue_landlord' => [
                'title' => 'Loyer impayé : :property',
                'body' => '{1} Le loyer de :amount de :tenant pour :property est en retard de :days jour.|[0,*] Le loyer de :amount de :tenant pour :property est en retard de :days jours.',
                'sms' => '{1} Takussan : loyer de :amount de :tenant (:property) en retard de :days jour.|[0,*] Takussan : loyer de :amount de :tenant (:property) en retard de :days jours.',
                // TCK-2706 — une relance qui fusionne loyer et charges du même jour les nomme et détaille les
                // deux montants (`_rent_charges`, un lien par échéance) ; des charges seules disent « charges ».
                'title_rent_charges' => 'Loyer et charges impayés : :property',
                'body_rent_charges' => '{1} Le loyer et les charges de :tenant pour :property sont en retard de :days jour : loyer :rent, charges :charges, total :amount.|[0,*] Le loyer et les charges de :tenant pour :property sont en retard de :days jours : loyer :rent, charges :charges, total :amount.',
                'sms_rent_charges' => '{1} Takussan : loyer :rent + charges :charges = :amount de :tenant (:property), en retard de :days jour.|[0,*] Takussan : loyer :rent + charges :charges = :amount de :tenant (:property), en retard de :days jours.',
                'title_charges' => 'Charges impayées : :property',
                'body_charges' => '{1} Les charges de :amount de :tenant pour :property sont en retard de :days jour.|[0,*] Les charges de :amount de :tenant pour :property sont en retard de :days jours.',
                'sms_charges' => '{1} Takussan : charges de :amount de :tenant (:property) en retard de :days jour.|[0,*] Takussan : charges de :amount de :tenant (:property) en retard de :days jours.',
                // TCK-4058 — l'échéance n'est pas un loyer : le texte la nomme.
                'title_kind' => 'Impayé (:kind) : :property',
                'body_kind' => '{1} :tenant doit encore :amount pour :property (:kind), en retard de :days jour.|[0,*] :tenant doit encore :amount pour :property (:kind), en retard de :days jours.',
                'sms_kind' => '{1} Takussan : :kind, :amount de :tenant (:property) en retard de :days jour.|[0,*] Takussan : :kind, :amount de :tenant (:property) en retard de :days jours.',
            ],
            'overdue_digest' => [
                'title' => '{1} :count échéance en retard|[0,*] :count échéances en retard',
                'body' => '{1} :count échéance de vos baux est en retard, pour un total de :total.|[0,*] :count échéances de vos baux sont en retard, pour un total de :total.',
                'sms' => '{1} Takussan : :count échéance en retard (:total).|[0,*] Takussan : :count échéances en retard (:total).',
            ],
            'recorded' => [
                'title' => 'Paiement enregistré',
                'body' => 'Votre paiement de :amount pour :property a été enregistré.',
                'sms' => 'Takussan : paiement de :amount enregistré (:property).',
                'body_link' => 'Votre paiement de :amount pour :property a été enregistré. Votre quittance : :receipt_url',
                'sms_link' => 'Takussan : paiement de :amount enregistré (:property). Quittance : :receipt_url',
            ],
            'received_landlord' => [
                'title' => 'Loyer reçu : :property',
                'body' => ':tenant a payé :amount pour :property.',
                'sms' => 'Takussan : :tenant a payé :amount (:property).',
                // TCK-4058 — l'échéance n'est pas un loyer : le texte la nomme.
                'title_kind' => 'Paiement reçu : :property',
                'body_kind' => ':tenant a payé :amount pour :property (:kind).',
            ],
            'deposit_received_landlord' => [
                'title' => 'Caution reçue : :property',
                'body' => ':tenant a versé la caution de :amount pour :property. Elle est détenue jusqu\'à la fin du bail : elle n\'est pas un loyer et ne vous est pas reversée.',
                'sms' => 'Takussan : caution de :amount reçue de :tenant (:property), détenue jusqu\'à la fin du bail.',
            ],
            'sale_received_landlord' => [
                'title' => 'Paiement reçu sur la vente : :property',
                'body' => ':tenant a versé :amount pour l\'achat de :property. Cette somme n\'est pas un loyer : si la vente s\'annule, elle se rend à l\'acheteur.',
                'sms' => 'Takussan : :amount reçus de :tenant pour l\'achat de :property.',
            ],
            'settled_online' => [
                'title' => 'Paiement reçu : :property',
                'body' => 'Votre paiement de :amount pour :property a bien été reçu. Votre quittance est disponible dans votre espace.',
                'body_link' => 'Votre paiement de :amount pour :property a bien été reçu. Votre quittance : :receipt_url',
                'sms' => 'Takussan : paiement de :amount reçu (:property).',
                'sms_link' => 'Takussan : paiement de :amount reçu (:property). Quittance : :receipt_url',
            ],
            'refunded' => [
                'title' => 'Remboursement : :property',
                'body' => 'Un remboursement de :amount a été fait sur votre paiement de loyer pour :property. Votre quittance ne couvre plus la somme remboursée.',
                'sms' => 'Takussan : remboursement de :amount sur votre loyer (:property).',
                // TCK-4058 — l'échéance n'est pas un loyer : le texte la nomme.
                'body_kind' => 'Un remboursement de :amount a été fait sur votre paiement pour :property (:kind). Votre reçu ne couvre plus la somme remboursée.',
                'sms_kind' => 'Takussan : remboursement de :amount sur votre paiement, :kind (:property).',
            ],
            'refunded_landlord' => [
                'title' => 'Loyer remboursé : :property',
                'body' => ':amount du loyer payé par :tenant pour :property ont été remboursés par le moyen de paiement en ligne.',
                'sms' => 'Takussan : :amount du loyer de :tenant (:property) remboursés.',
                // TCK-4058 — l'échéance n'est pas un loyer : le texte la nomme.
                'title_kind' => 'Paiement remboursé : :property',
                'body_kind' => ':amount payés par :tenant pour :property (:kind) ont été remboursés par le moyen de paiement en ligne.',
                'sms_kind' => 'Takussan : :amount payés par :tenant (:property, :kind) remboursés.',
            ],
            // TCK-2793 — la pénalité de retard payée seule, remboursée par le moyen de paiement en ligne.
            'late_fee_refunded' => [
                'title' => 'Remboursement : :property',
                'body' => 'Un remboursement de :amount a été fait sur la pénalité de retard que vous avez payée pour :property.',
                'sms' => 'Takussan : remboursement de :amount sur votre pénalité de retard (:property).',
            ],
            'late_fee_refunded_landlord' => [
                'title' => 'Pénalité remboursée : :property',
                'body' => ':amount de la pénalité de retard payée par :tenant pour :property ont été remboursés par le moyen de paiement en ligne.',
                'sms' => 'Takussan : :amount de la pénalité de :tenant (:property) remboursés.',
            ],
            // TCK-3535 (P297.06) — la première échéance peut être la caution : le texte ne dit pas « loyer ».
            'schedule_issued' => [
                'title' => 'Votre échéancier est disponible',
                'body' => 'L\'échéancier de votre bail pour :property est émis. Premier paiement : :amount, dû le :due_date.',
                'sms' => 'Takussan : échéancier émis (:property). Premier paiement : :amount, dû le :due_date.',
            ],
            // P345.04 — l'échéance peut être un loyer ou ses charges : le texte ne dit pas « loyer ».
            'written_off' => [
                'title' => 'Échéance abandonnée : :property',
                'body' => 'L\'agence renonce à l\'échéance du :due_date (:amount) pour :property. Vous n\'avez plus à la payer.',
                'sms' => 'Takussan : l\'échéance du :due_date (:amount) pour :property n\'est plus à payer.',
                // P355.08 — avec la pénalité de retard abandonnée.
                'body_late_fee' => 'L\'agence renonce à l\'échéance du :due_date (:amount) pour :property, et à sa pénalité de retard de :late_fee. Vous n\'avez plus à les payer.',
                'sms_late_fee' => 'Takussan : l\'échéance du :due_date (:amount) et sa pénalité de :late_fee ne sont plus à payer.',
            ],
            'written_off_landlord' => [
                'title' => 'Échéance abandonnée : :property',
                'body' => 'L\'agence renonce à l\'échéance du :due_date (:amount) que devait :tenant pour :property. Rien n\'a été encaissé : elle n\'entrera dans aucun reversement.',
                'sms' => 'Takussan : échéance du :due_date (:amount) de :tenant abandonnée (:property).',
                // P355.08 — avec la pénalité de retard abandonnée.
                'body_late_fee' => 'L\'agence renonce à l\'échéance du :due_date (:amount) que devait :tenant pour :property, et à sa pénalité de retard de :late_fee. Rien n\'a été encaissé : elles n\'entreront dans aucun reversement.',
                'sms_late_fee' => 'Takussan : échéance du :due_date (:amount) et pénalité de :late_fee de :tenant abandonnées (:property).',
            ],
            // P349.01 — l'avis rectificatif d'un encaissement saisi par erreur.
            'annulled' => [
                'title' => 'Paiement annulé : :property',
                'body' => 'Le paiement de :amount enregistré au :paid_at pour :property était une erreur de saisie : il est annulé. L\'échéance du :due_date est de nouveau à payer.',
                'sms' => 'Takussan : paiement de :amount annulé, saisi par erreur (:property). Il reste à payer.',
            ],
            'annulled_landlord' => [
                'title' => 'Paiement annulé : :property',
                'body' => 'Le paiement de :amount de :tenant enregistré au :paid_at pour :property était une erreur de saisie : il est annulé et ne compte plus dans vos encaissements.',
                'sms' => 'Takussan : paiement de :amount (:tenant) annulé, saisi par erreur (:property).',
            ],
            // P355.07, P355.08 (TCK-4053) — la ligne ajoutée à la main, et la pénalité de retard réglée seule.
            'charges_added' => [
                'title' => 'Charges à payer : :property',
                'body' => 'Des charges de :amount sont ajoutées à l\'échéancier de votre bail pour :property : elles sont dues le :due_date.',
                'body_unnamed' => 'Des charges de :amount sont ajoutées à l\'échéancier de votre bail pour :property.',
                'sms' => 'Takussan : charges de :amount ajoutées à payer (:property).',
            ],
            'regularization_added' => [
                'title' => 'Régularisation à payer : :property',
                'body' => 'Une régularisation de :amount est ajoutée à l\'échéancier de votre bail pour :property : elle est due le :due_date.',
                'body_unnamed' => 'Une régularisation de :amount est ajoutée à l\'échéancier de votre bail pour :property.',
                'sms' => 'Takussan : régularisation de :amount ajoutée à payer (:property).',
            ],
            'penalty_added' => [
                'title' => 'Pénalité à payer : :property',
                'body' => 'Une pénalité de :amount est ajoutée à l\'échéancier de votre bail pour :property : elle est due le :due_date.',
                'body_unnamed' => 'Une pénalité de :amount est ajoutée à l\'échéancier de votre bail pour :property.',
                'sms' => 'Takussan : pénalité de :amount ajoutée à payer (:property).',
            ],
            'late_fee_recorded' => [
                'title' => 'Pénalité de retard réglée : :property',
                'body' => 'Votre règlement de :amount pour la pénalité de retard de :property a été enregistré.',
                'sms' => 'Takussan : pénalité de retard de :amount réglée (:property).',
            ],
            'late_fee_received_landlord' => [
                'title' => 'Pénalité de retard reçue : :property',
                'body' => ':tenant a réglé la pénalité de retard de :amount pour :property.',
                'sms' => 'Takussan : :tenant a réglé la pénalité de retard de :amount (:property).',
            ],
        ],
        // TCK-593 — un double encaissement à rembourser, signalé aux admins de l'agence.
        'payment' => [
            'duplicate' => [
                'title' => 'Paiement encaissé deux fois',
                'body' => 'Un paiement en ligne de :amount a été reçu pour :reference, déjà réglée. Remboursez le payeur ou affectez la somme.',
                'sms' => 'Takussan : paiement de :amount reçu en double pour :reference. À rembourser ou affecter.',
            ],
            'duplicate_platform' => [
                'title' => 'À rembourser : :reference',
                'body' => 'Un paiement en ligne de :amount est arrivé en trop pour :reference. Takussan a encaissé cette somme : remboursez le payeur, puis marquez « Doublon remboursé » dans Paiements.',
                'sms' => 'Takussan : :amount reçus en trop pour :reference. À rembourser par la plateforme.',
            ],
            'duplicate_via_platform' => [
                'title' => 'Paiement reçu en trop : :reference',
                'body' => 'Un paiement en ligne de :amount est arrivé en trop pour :reference. Takussan a encaissé cette somme : le remboursement passe par Takussan, vous n\'avez rien à faire.',
                'sms' => 'Takussan : :amount reçus en trop pour :reference. Le remboursement passe par Takussan.',
            ],
            'duplicate_agency_unstaffed' => [
                'title' => 'Trop-payé sans personne pour le rendre : :agency',
                'body' => 'Un paiement en ligne de :amount est arrivé en trop pour :reference. L\'agence :agency l\'a encaissé, mais elle n\'a plus d\'administrateur joignable pour rembourser le payeur.',
                'sms' => 'Takussan : :amount à rendre par :agency (:reference), sans administrateur joignable.',
            ],
            'duplicate_refunded' => [
                'title' => 'Trop-payé remboursé',
                'body' => 'La somme de :amount que vous aviez payée en trop pour :reference vous a été rendue. Vos autres paiements ne changent pas.',
                'sms' => 'Takussan : :amount payés en trop pour :reference vous ont été rendus.',
            ],
            'duplicate_late_fee' => [
                'title' => 'Pénalité encaissée deux fois',
                'body' => 'La pénalité de retard de :amount pour :reference, déjà réglée à l\'agence, a aussi été encaissée en ligne. Remboursez le payeur ou affectez la somme.',
                'sms' => 'Takussan : pénalité de :amount encaissée en double pour :reference. À rembourser ou affecter.',
            ],
            'duplicate_booking_overpaid' => [
                'title' => 'À rembourser : réservation :reference',
                'body' => 'Un paiement en ligne de :amount est arrivé en trop pour la réservation :reference (:property), déjà réglée. Remboursez cette somme au client, puis marquez « Doublon remboursé » sur la réservation.',
                'sms' => 'Takussan : :amount reçus en trop pour la réservation :reference. À rembourser.',
            ],
            'duplicate_booking_closed' => [
                'title' => 'À rembourser : réservation :reference',
                'body' => 'Un paiement en ligne de :amount est arrivé pour la réservation :reference (:property), déjà close. Remboursez le client, puis marquez « Doublon remboursé » sur la réservation.',
                'sms' => 'Takussan : :amount reçus pour la réservation :reference, déjà close. À rembourser.',
            ],
            'duplicate_invoice_cancelled' => [
                'title' => 'À rembourser : facture :reference',
                'body' => 'Un paiement en ligne de :amount est arrivé pour la facture :reference, déjà annulée. Remboursez le client, puis marquez « Doublon remboursé » sur la facture.',
                'sms' => 'Takussan : :amount reçus pour la facture :reference, déjà annulée. À rembourser.',
            ],
        ],
        'booking_payment' => [
            // P351 (TCK-4051) — ce que le bailleur fait lui-même, dit à l'agence.
            'received_by_landlord' => [
                'title' => 'Somme reçue par le bailleur : :property',
                'body' => 'Le bailleur a noté avoir reçu lui-même :amount pour la réservation :reference (:property). L’agence ne détient pas cette somme : elle n’est pas à lui reverser.',
                'sms' => 'Takussan : le bailleur a reçu lui-même :amount pour la réservation :reference.',
            ],
            'returned_by_landlord' => [
                'title' => 'Somme rendue par le bailleur : :property',
                'body' => 'Le bailleur a rendu lui-même :amount au client de la réservation :reference (:property). L’agence n’a rien à rendre au client.',
                'sms' => 'Takussan : le bailleur a rendu lui-même :amount pour la réservation :reference.',
            ],
            'annulled_landlord' => [
                'title' => 'Paiement annulé : :property',
                'body' => 'Le paiement de :amount que vous aviez enregistré au :paid_at pour la réservation :reference (:property) était une erreur de saisie : il est annulé.',
                'sms' => 'Takussan : paiement de :amount annulé sur la réservation :reference.',
            ],
            'received' => [
                'title' => 'Paiement reçu : :property',
                'body' => 'Votre paiement de :amount pour la réservation :reference (:property) a bien été reçu. Votre reçu est disponible sur la réservation.',
                'sms' => 'Takussan : paiement de :amount reçu pour la réservation :reference.',
            ],
            'received_staff' => [
                'title' => 'Réservation payée en ligne : :property',
                'body' => ':customer a payé :amount en ligne pour la réservation :reference (:property).',
                'sms' => 'Takussan : :amount payés en ligne pour la réservation :reference.',
            ],
            'refunded' => [
                'title' => 'Remboursement : :property',
                'body' => 'Un remboursement de :amount a été fait sur votre paiement pour la réservation :reference (:property). Votre reçu porte la somme remboursée.',
                'sms' => 'Takussan : remboursement de :amount sur la réservation :reference.',
            ],
            'refunded_landlord' => [
                'title' => 'Réservation remboursée : :property',
                'body' => ':amount du paiement de :customer pour la réservation :reference (:property) ont été remboursés.',
                'sms' => 'Takussan : :amount remboursés sur la réservation :reference.',
            ],
        ],
        'invoice' => [
            'paid_online' => [
                'title' => 'Facture :reference payée',
                'body' => 'Votre paiement de :amount pour la facture :reference a bien été reçu.',
                'sms' => 'Takussan : paiement de :amount reçu pour la facture :reference.',
            ],
            'paid_online_staff' => [
                'title' => 'Facture :reference payée en ligne',
                'body' => ':customer a payé :amount en ligne pour la facture :reference.',
                'sms' => 'Takussan : facture :reference payée en ligne (:amount).',
            ],
            'refunded' => [
                'title' => 'Facture :reference remboursée',
                'body' => 'Le paiement en ligne de la facture :reference (:customer) a été remboursé : :amount. La facture reste payée ; sa fiche porte la somme rendue.',
                'sms' => 'Takussan : :amount remboursés sur la facture :reference.',
            ],
        ],
        // TCK-2320 (P39.07) — aux admins de l'agence : une ligne d'un reversement de la plateforme déjà
        // versé a été remboursée depuis. Aucun montant n'est écrit.
        'platform_payout' => [
            // TCK-3455
            'awaiting_approval' => [
                'title' => '{1} Un reversement de la plateforme à approuver|[0,*] :count reversements de la plateforme à approuver',
                'body' => '{1} Une période vient d\'être clôturée : un reversement à une agence attend votre approbation.|[0,*] Une période vient d\'être clôturée : :count reversements à des agences attendent votre approbation.',
                'sms' => '{1} Takussan : un reversement de la plateforme à approuver.|[0,*] Takussan : :count reversements de la plateforme à approuver.',
            ],
            'refunded_since_paid' => [
                'title' => 'Paiement remboursé après reversement',
                'body' => 'Le paiement :reference, compris dans le reversement de la plateforme de :period déjà versé à votre agence, a été remboursé depuis par le moyen de paiement en ligne. Aucune retenue n\'est appliquée automatiquement.',
                'sms' => 'Takussan : le paiement :reference du reversement de :period a été remboursé depuis.',
            ],
        ],
        'booking' => [
            // P351 (TCK-4051) — ce que le bailleur fait lui-même, dit à l'agence.
            'confirmed_stakeholder' => [
                'title' => 'Réservation confirmée : :reference',
                'body' => 'La réservation :reference pour :property a été confirmée.',
                'sms' => 'Takussan : réservation :reference confirmée (:property).',
            ],
            'rejected_stakeholder' => [
                'title' => 'Réservation refusée : :reference',
                'body' => 'La réservation :reference pour :property a été refusée. Motif : :reason_code',
                'body_unnamed' => 'La réservation :reference pour :property a été refusée.',
                'sms' => 'Takussan : réservation :reference refusée (:property).',
            ],
            'created' => [
                'title' => 'Nouvelle réservation',
                'body' => 'La réservation :reference a été demandée pour :property, du :start_date au :end_date.',
                'sms' => 'Takussan : nouvelle réservation :reference (:property).',
            ],
            'requested_undated' => [
                'title' => 'Nouvelle demande',
                'body' => 'Une demande :reference a été faite pour :property.',
                'sms' => 'Takussan : nouvelle demande :reference (:property).',
            ],
            'confirmed' => [
                'title' => 'Réservation confirmée',
                'body' => 'Votre réservation :reference pour :property, du :start_date au :end_date, est confirmée.',
                'sms' => 'Takussan : réservation :reference confirmée (:property, :start_date).',
            ],
            'rejected' => [
                'title' => 'Réservation refusée',
                'body' => 'Votre réservation :reference pour :property a été refusée.',
                // TCK-2874 (ADR-0110 § 7) — le motif et la précision du personnel, quand il y en a.
                'body_link' => 'Votre réservation :reference pour :property a été refusée. Motif : :reason_code',
                'sms' => 'Takussan : réservation :reference refusée (:property).',
                // TCK-3619 — à un client sans compte : le motif codé, jamais le message du personnel.
                'sms_contact' => 'Takussan : réservation :reference refusée (:property). Motif : :contact_reason.',
            ],
            'cancelled' => [
                'title' => 'Réservation annulée',
                'body' => 'La réservation :reference pour :property a été annulée.',
                // TCK-4026 — au client, le motif que l'agence ou le bailleur a écrit.
                'body_link' => 'La réservation :reference pour :property a été annulée. Motif : :reason',
                'body_by' => 'La réservation :reference pour :property a été annulée par :by.',
                'body_by_link' => 'La réservation :reference pour :property a été annulée par :by. Motif : :reason',
                'sms' => 'Takussan : réservation :reference annulée (:property).',
            ],
            // TCK-2579 — au client : une candidature ou une offre saisie par l'agence en son nom.
            'recorded_on_behalf' => [
                'title' => 'Demande enregistrée en votre nom',
                'body' => 'L\'agence a enregistré la demande :reference en votre nom pour :property. Vous pouvez l\'annuler depuis vos réservations.',
                'sms' => 'Takussan : demande :reference enregistrée en votre nom (:property). Pour l\'annuler, contactez l\'agence.',
            ],
            // TCK-2734 — au client : un bail a été créé sur le bien pour un autre locataire.
            'application_not_selected' => [
                'title' => 'Candidature non retenue',
                'body' => 'Votre candidature :reference pour :property n\'a pas été retenue : le logement a été attribué à un autre locataire.',
                'sms' => 'Takussan : candidature :reference non retenue (:property).',
            ],
            // TCK-2872 — au client : l'agence lui demande une pièce de son dossier.
            'dossier_piece_requested' => [
                'title' => 'Pièce demandée pour votre dossier',
                'body' => 'Pour votre demande :reference (:property), l\'agence vous demande : :piece. Déposez-la depuis votre réservation avant le :deadline.',
                'body_unnamed' => 'Pour votre demande :reference (:property), l\'agence vous demande : :piece. Déposez-la depuis votre réservation.',
                'sms' => 'Takussan : demande :reference, l\'agence vous demande : :piece. À déposer avant le :deadline.',
                'sms_unnamed' => 'Takussan : pour votre demande :reference (:property), l\'agence vous demande : :piece.',
            ],
            // TCK-2873 — au client : l'agence contre-propose un prix sur son offre.
            'counter_offer_received' => [
                'title' => 'Contre-proposition sur votre offre',
                'body' => 'Pour votre offre :reference (:property), l\'agence vous propose :amount, jusqu\'au :valid_until. Acceptez-la ou déclinez-la depuis votre réservation.',
                'sms' => 'Takussan : offre :reference, l\'agence vous propose :amount jusqu\'au :valid_until.',
            ],
            // TCK-2873 — à l'agence : la réponse du client à la contre-offre.
            'counter_offer_answered' => [
                'title' => 'Réponse à votre contre-proposition',
                'body' => 'Offre :reference (:property) : le client a :answer votre contre-proposition à :amount.',
                'sms' => 'Takussan : offre :reference (:property), le client a :answer votre contre-proposition à :amount.',
            ],
        ],
        // TCK-589 — invitation adressée à un numéro : le nom de l'agence seul, jamais un texte de l'invitant.
        'invitation' => [
            'received' => [
                'title' => 'Invitation de :agency',
                'body' => ':agency vous invite à rejoindre son équipe.',
                'sms' => 'Takussan : :agency vous invite à rejoindre son équipe. Acceptez ici : :url',
            ],
            'reminder' => [
                'title' => 'Rappel : invitation de :agency',
                'body' => 'Votre invitation à rejoindre :agency vous attend.',
                'sms' => 'Takussan : rappel — votre invitation à rejoindre :agency vous attend : :url',
            ],
            // TCK-2609 — à l'invitant : l'invité au lien expiré demande un nouveau lien.
            'renewal_requested' => [
                'title' => 'Nouveau lien demandé : :invitee',
                'body' => ':invitee demande un nouveau lien : son invitation en tant que :role a expiré. Renvoyez-la : :url',
                'sms' => 'Takussan : :invitee demande un nouveau lien d\'invitation.',
            ],
        ],
        // TCK-589 p3-1 — avis à l'ANCIEN numéro remplacé, et au compte. Aucun numéro dans le texte.
        'account' => [
            'deletion_contested' => [
                'title' => 'Effacement contesté : :member',
                'body' => ':member conteste l\'effacement de compte que vous aviez décidé, prévu le :scheduled_for. L\'effacement est annulé et le compte reste ouvert.',
                'sms' => 'Takussan : :member conteste l\'effacement de compte que vous aviez décidé. Il est annulé.',
            ],
            'phone_changed' => [
                'title' => 'Numéro de téléphone remplacé',
                'body' => 'Le numéro de téléphone vérifié de votre compte a été remplacé. Si ce n\'est pas vous, contactez le support.',
                'sms' => 'Takussan : ce numéro n\'est plus celui de votre compte. Si vous n\'êtes pas à l\'origine de ce changement, contactez le support.',
            ],
            // TCK-3594 — par SMS et dans la cloche. L'adresse n'est pas dans le texte : elle appartient à un autre.
            'email_released' => [
                'title' => 'Adresse e-mail retirée de votre compte',
                'body' => 'L\'adresse e-mail de votre compte, jamais vérifiée, a été confirmée par son titulaire : elle a été retirée de votre compte. Vous entrez toujours avec votre numéro, et vous pouvez ajouter une autre adresse depuis votre profil.',
                'sms' => 'Takussan : l\'adresse e-mail non vérifiée de votre compte a été retirée : son titulaire l\'a confirmée. Vous entrez avec ce numéro.',
            ],
            // TCK-3602 — dans la cloche et par e-mail, à la réinitialisation du mot de passe.
            'social_unlinked' => [
                'title' => 'Connexion par Google ou Facebook retirée',
                'body' => 'Votre mot de passe a été réinitialisé, et l\'adresse e-mail de votre compte n\'avait jamais été vérifiée : la connexion par Google ou Facebook a été retirée. Entrez avec votre e-mail et votre nouveau mot de passe.',
                'sms' => 'Takussan : votre mot de passe a été réinitialisé, et la connexion par Google ou Facebook a été retirée de votre compte.',
            ],
            // TCK-2926 (ADR-0124 § 6) — l'admin rappelle au membre d'activer la double authentification.
            'two_factor_reminder' => [
                'title' => 'Activez la double authentification',
                'body' => ':agency vous demande d\'activer la double authentification sur votre compte. Activez-la depuis la sécurité de votre profil.',
                'mail_body' => ":agency vous demande d'activer la double authentification sur votre compte Takussan.\nElle protège l'accès aux données de l'agence : activez-la depuis la page Sécurité de votre profil.",
                'sms' => 'Takussan : :agency vous demande d\'activer la double authentification de votre compte (Profil > Sécurité).',
            ],
            'blocked' => [
                'title' => 'Votre compte est bloqué',
                'body' => 'Votre compte Takussan a été bloqué par la plateforme. Motif : :reason. Contactez le support pour toute question.',
                'sms' => 'Takussan : votre compte est bloqué. Contactez le support.',
            ],
            'reactivated' => [
                'title' => 'Votre compte est réactivé',
                'body' => 'Votre compte Takussan a été réactivé. Motif : :reason. Vous pouvez vous reconnecter.',
                'sms' => 'Takussan : votre compte est réactivé.',
            ],
        ],
        'visit' => [
            'reminder' => [
                'title' => 'Rappel de visite : :property',
                'body' => 'Rappel : la visite de :property est prévue le :scheduled_at.',
                'sms' => 'Takussan : visite de :property le :scheduled_at.',
            ],
            'requested' => [
                'title' => 'Demande de visite : :property',
                'body' => 'Créneau demandé : :scheduled_at. Pour joindre le visiteur : :contact.',
                'mail_body' => "Une demande de visite pour :property.\nCréneau demandé : :scheduled_at (fuseau :timezone).\nPour joindre le visiteur : :contact.",
                // TCK-2717 — sans `contact` (le bailleur d'un bien d'agence, sur une visite à fiche) : la phrase sans lui.
                'body_unnamed' => 'Créneau demandé : :scheduled_at.',
                'mail_body_unnamed' => "Une demande de visite pour :property.\nCréneau demandé : :scheduled_at (fuseau :timezone).",
                'sms' => 'Takussan : demande de visite pour :property le :scheduled_at (:timezone).',
            ],
            // TCK-2502 — une demande par jour et tranche : la tranche est dite, l'heure reste à fixer.
            'requested_window' => [
                'title' => 'Demande de visite : :property',
                'body' => 'Jour demandé : :date, :window — heure à fixer. Pour joindre le visiteur : :contact.',
                'mail_body' => "Une demande de visite pour :property.\nJour demandé : :date, :window — l'heure est à fixer en confirmant la visite.\nPour joindre le visiteur : :contact.",
                // TCK-2717 — sans `contact` (le bailleur d'un bien d'agence, sur une visite à fiche) : la phrase sans lui.
                'body_unnamed' => 'Jour demandé : :date, :window — heure à fixer.',
                'mail_body_unnamed' => "Une demande de visite pour :property.\nJour demandé : :date, :window — l'heure est à fixer en confirmant la visite.",
                'sms' => 'Takussan : demande de visite pour :property le :date, :window (heure à fixer).',
            ],
            'rescheduled_by_visitor' => [
                'title' => 'Autre créneau proposé : :property',
                'body' => 'Le visiteur propose le :scheduled_at. La visite attend votre confirmation.',
                'mail_body' => "Le visiteur a proposé un autre créneau pour :property. La visite attend votre confirmation.\nCréneau proposé : :scheduled_at (fuseau :timezone).",
                'sms' => 'Takussan : le visiteur propose le :scheduled_at (:timezone) pour :property.',
            ],
            // TCK-2849 (ADR-0112 § 4) — le bailleur a confirmé la visite : à l'agent attribué, avec son nom.
            'confirmed_by_owner' => [
                'title' => 'Visite confirmée par le bailleur : :property',
                'body' => ':owner a confirmé la visite du :scheduled_at.',
                'mail_body' => ":owner, bailleur du bien, a confirmé la visite de :property.\nCréneau : :scheduled_at (fuseau :timezone).",
                'sms' => 'Takussan : :owner a confirmé la visite de :property le :scheduled_at (:timezone).',
            ],
            // TCK-2502 — annulations d'une visite demandée par tranche, heure jamais fixée.
            'cancelled_by_visitor_window' => [
                'title' => 'Visite annulée par le visiteur : :property',
                'body' => 'Le visiteur a annulé la visite demandée le :date, :window (heure non fixée).',
                'mail_body' => "Le visiteur a annulé sa demande de visite de :property.\nElle était demandée le :date, :window ; l'heure n'avait pas été fixée.",
                'sms' => 'Takussan : le visiteur a annulé la visite de :property demandée le :date, :window.',
            ],
            // TCK-3603 (P295.07) — à la place du rappel : l'agence du bien est suspendue.
            'agency_suspended' => [
                'title' => 'Visite non assurée : :property',
                'body' => "L'agence qui gère ce bien est suspendue : la visite du :scheduled_at n'est pas assurée. Vous pouvez l'annuler depuis vos visites.",
                'mail_body' => "L'agence qui gère :property est suspendue sur Takussan.\nLa visite prévue le :scheduled_at n'est pas assurée : ne vous déplacez pas sans l'avoir vérifié auprès de l'agence.",
                'sms' => "Takussan : l'agence est suspendue, votre visite du :scheduled_at n'est pas assurée.",
            ],
            // TCK-3732 (P318.04) — à la place du rappel : l'agence est fermée, sans personnel ni bailleur.
            'agency_closed' => [
                'title' => 'Visite non assurée : :property',
                'body' => "L'agence qui gère ce bien a fermé : la visite du :scheduled_at n'est pas assurée. Vous pouvez l'annuler depuis vos visites.",
                'mail_body' => "L'agence qui gère :property a fermé sur Takussan.\nLa visite prévue le :scheduled_at n'est pas assurée : ne vous déplacez pas.",
                'sms' => "Takussan : l'agence a fermé, votre visite du :scheduled_at n'est pas assurée.",
            ],
            // TCK-2871 — l'agence a marqué le visiteur « Absent » : le jour (pas d'heure), et le lien public
            // du bien quand il l'est encore (variantes `_link`).
            'no_show' => [
                'title' => 'Visite manquée : :property',
                'body' => "La visite prévue le :date n'a pas eu lieu. Vous pouvez en demander une autre.",
                'mail_body' => "La visite de :property prévue le :date n'a pas eu lieu.\nContactez l'agence pour en convenir d'une autre.",
                'mail_body_link' => "La visite de :property prévue le :date n'a pas eu lieu.\nPour en demander une autre : :url",
                'sms' => "Takussan : visite du :date manquée. Contactez l'agence pour en reprendre une.",
                // Sans accent hors de la date : en GSM-7, le lien réel (~95 caractères) tient en deux segments.
                'sms_link' => "Takussan : votre visite du :date n'a pas eu lieu. Pour en demander une autre : :url",
            ],
            'cancelled_window' => [
                'title' => 'Votre visite de :property est annulée',
                'body' => 'La visite demandée le :date, :window est annulée.',
                'mail_body' => "L'agence a annulé votre demande de visite de :property.\nElle était demandée le :date, :window.",
                'sms' => 'Takussan : votre visite de « :property » demandée le :date, :window est annulée.',
            ],
            'cancelled_by_visitor' => [
                'title' => 'Visite annulée par le visiteur : :property',
                'body' => 'Le visiteur a annulé la visite prévue le :scheduled_at.',
                'mail_body' => "Le visiteur a annulé sa visite de :property.\nElle était prévue le :scheduled_at (fuseau :timezone).",
                'sms' => 'Takussan : le visiteur a annulé la visite de :property du :scheduled_at (:timezone).',
            ],
            'confirmed' => [
                'title' => 'Visite confirmée : :property',
                'body' => 'Votre visite de :property est confirmée le :scheduled_at.',
                'mail_body' => "Votre demande de visite pour :property est confirmée.\nPlanifiée le :scheduled_at (fuseau :timezone).",
                'sms' => 'Takussan : votre visite de « :property » est confirmée le :scheduled_at (:timezone).',
            ],
            'rescheduled' => [
                'title' => 'Votre visite de :property change d\'heure',
                'body' => 'Nouvel horaire : :scheduled_at.',
                'mail_body' => "L'agence a déplacé votre visite de :property.\nNouvel horaire : :scheduled_at (fuseau :timezone).",
                'sms' => 'Takussan : votre visite de « :property » est déplacée au :scheduled_at (:timezone).',
            ],
            'cancelled' => [
                'title' => 'Votre visite de :property est annulée',
                'body' => 'La visite prévue le :scheduled_at est annulée.',
                'mail_body' => "L'agence a annulé votre visite de :property.\nElle était prévue le :scheduled_at (fuseau :timezone).",
                'sms' => 'Takussan : votre visite de « :property » prévue le :scheduled_at (:timezone) est annulée.',
            ],
        ],
        'message' => [
            'received' => [
                'title' => 'Nouveau message de :sender',
                'body' => ':sender : :excerpt',
                'sms' => 'Takussan : nouveau message de :sender.',
            ],
            // TCK-2966 (ADR-0128 § 6) — une @mention, à la personne mentionnée : l'extrait borné, le nom sans contact.
            'mention' => [
                'title' => ':sender vous a mentionné',
                'body' => ':sender : :excerpt',
                'sms' => 'Takussan : :sender vous a mentionné dans un message.',
            ],
            // TCK-861 (P38.07) — l'invitation à un groupe, ouverte depuis la cloche.
            'group_invite' => [
                'title' => 'Invitation à un groupe : :subject',
                'body' => ':inviter vous a ajouté au groupe « :subject ».',
                'sms' => 'Takussan : :inviter vous a ajouté au groupe « :subject ».',
            ],
        ],
        'lead' => [
            'converted_twice' => [
                'title' => 'Client en double : :customer',
                'body' => ':owner a créé la fiche de :customer depuis une demande. L’agence a déjà une fiche au même numéro ou au même e-mail.',
                'sms' => 'Takussan : la fiche de :customer existe en double.',
            ],
            'received' => [
                'title' => 'Nouvelle demande de :name — :contact',
                'body' => ':name (:contact) : :message',
                'sms' => 'Takussan : nouvelle demande de :name.',
            ],
            'acknowledged' => [
                'title' => 'Votre demande a bien été transmise',
                'body' => 'Votre demande concernant « :about » a bien été transmise. Vous recevrez une réponse au plus vite, par téléphone ou par e-mail.',
                'sms' => 'Takussan : votre demande concernant :about a été transmise.',
            ],
        ],
        'governance' => [
            'role_capabilities_changed' => [
                'title' => 'Droits d\'un rôle modifiés',
                'body' => 'Les droits du rôle :role ont été modifiés par :actor.',
                'sms' => 'Takussan : droits du rôle :role modifiés par :actor.',
                'body_unnamed' => 'Les droits d\'un rôle ont été modifiés par :actor.',
                'sms_unnamed' => 'Takussan : droits d\'un rôle modifiés par :actor.',
            ],
            'role_assigned' => [
                'title' => 'Rôle attribué',
                'body' => 'Le rôle :role a été attribué à :member par :actor.',
                'sms' => 'Takussan : rôle :role attribué à :member par :actor.',
                'body_unnamed' => 'Le rôle :role a été attribué à un membre par :actor.',
                'sms_unnamed' => 'Takussan : rôle :role attribué à un membre par :actor.',
            ],
            'admin_added' => [
                'title' => 'Nouvel administrateur',
                'body' => 'Un accès administrateur a été donné à :member par :actor.',
                'sms' => 'Takussan : :member est désormais administrateur (par :actor).',
            ],
            'data_exported' => [
                'title' => 'Export de données',
                'body' => 'Un export de données clients a été effectué par :actor.',
                'sms' => 'Takussan : export de données clients par :actor.',
            ],
            'integration_changed' => [
                'title' => 'Intégration modifiée',
                'body' => 'L\'intégration :provider a été modifiée par :actor.',
                'sms' => 'Takussan : intégration :provider modifiée par :actor.',
            ],
            'approval_threshold_changed' => [
                'title' => 'Seuil d\'approbation modifié',
                'body' => 'Le seuil d\'approbation des reversements a été modifié par :actor.',
                'sms' => 'Takussan : seuil d\'approbation modifié par :actor.',
            ],
        ],
        // TCK-2783 — `documents:remind-expiring` : une pièce du coffre expire dans 60 puis 7 jours.
        'document' => [
            'expiring_soon' => [
                'title' => 'Pièce bientôt expirée : :document_name',
                'body' => '« :document_name » expire le :expires_at. Ajoutez-en une nouvelle version depuis sa fiche pour garder votre dossier à jour.',
                'sms' => 'Takussan : votre pièce « :document_name » expire le :expires_at.',
            ],
            // TCK-2812 — l'archive préparée d'un dossier du coffre, au seul demandeur.
            // TCK-2916 — l'avis ouvre le coffre, ou la page des paiements pour l'archive des quittances : le texte ne nomme aucun des deux.
            'archive_ready' => [
                'title' => 'Votre archive est prête',
                'body' => 'L’archive que vous avez demandée est prête. Ouvrez cet avis pour la télécharger dans les 24 heures.',
                'sms' => 'Takussan : votre archive est prête dans votre espace, pour 24 heures.',
            ],
            'archive_failed' => [
                'title' => 'Votre archive n’a pas pu être préparée',
                'body' => 'L’archive que vous avez demandée n’a pas pu être préparée. Ouvrez cet avis pour réessayer.',
                'sms' => 'Takussan : votre archive n’a pas pu être préparée. Réessayez depuis votre espace.',
            ],
        ],
        'kyc' => [
            'expiring_soon' => [
                'title' => 'Pièce KYC bientôt expirée',
                'body' => 'La pièce d\'identité du dirigeant expire le :expires_at. Déposez-en une nouvelle pour garder l\'agence vérifiée.',
                'sms' => 'Takussan : la pièce KYC du dirigeant expire le :expires_at.',
            ],
            'submitted' => [
                'title' => 'KYC d\'agence à instruire',
                'body' => 'Le dossier KYC de :agency a été soumis.',
                'sms' => 'Takussan : KYC de :agency à instruire.',
            ],
            'verified' => [
                'title' => 'KYC d\'agence vérifié',
                'body' => 'Votre dossier KYC a été vérifié.',
                'sms' => 'Takussan : votre dossier KYC est vérifié.',
            ],
            'rejected' => [
                'title' => 'KYC d\'agence rejeté',
                'body' => 'Votre dossier KYC a été rejeté : :reason',
                'sms' => 'Takussan : votre dossier KYC a été rejeté.',
            ],
            // TCK-3714
            'reopened' => [
                'title' => 'KYC d\'agence à corriger',
                'body' => 'La vérification de votre agence est retirée. Corrigez votre dossier KYC, puis soumettez-le de nouveau. Motif : :reason',
                'sms' => 'Takussan : la vérification de votre agence est retirée.',
            ],
        ],
        'role_delegation' => [
            'activated' => [
                'title' => 'Rôle délégué — :role',
                'body' => 'Vous avez reçu le rôle :role jusqu\'au :ends_at.',
                'sms' => 'Takussan : rôle :role reçu jusqu\'au :ends_at.',
            ],
            'activated_delegator' => [
                'title' => 'Rôle délégué — :role',
                'body' => 'La délégation à :beneficiary pour le rôle :role est maintenant active.',
                'sms' => 'Takussan : délégation :role à :beneficiary active.',
            ],
            'expired' => [
                'title' => 'Délégation expirée — :role',
                'body' => 'Votre délégation pour le rôle :role a pris fin.',
                'sms' => 'Takussan : délégation :role terminée.',
            ],
            'expired_delegator' => [
                'title' => 'Délégation expirée — :role',
                'body' => 'La délégation à :beneficiary pour le rôle :role a expiré.',
                'sms' => 'Takussan : délégation :role à :beneficiary expirée.',
            ],
            'revoked' => [
                'title' => 'Délégation révoquée — :role',
                'body' => 'Votre délégation pour le rôle :role a été révoquée.',
                'sms' => 'Takussan : délégation :role révoquée.',
            ],
            'revoked_delegator' => [
                'title' => 'Délégation révoquée — :role',
                'body' => 'Vous avez révoqué la délégation de :beneficiary pour le rôle :role.',
                'sms' => 'Takussan : délégation :role de :beneficiary révoquée.',
            ],
        ],
        'bank_statement' => [
            'imported' => [
                'title' => 'Relevé importé',
                'body' => '{1} Votre relevé :bank (:lines ligne) est prêt à être rapproché.|[0,*] Votre relevé :bank (:lines lignes) est prêt à être rapproché.',
                'sms' => 'Takussan : relevé :bank importé.',
                'body_unnamed' => '{1} Votre relevé (:lines ligne) est prêt à être rapproché.|[0,*] Votre relevé (:lines lignes) est prêt à être rapproché.',
                'sms_unnamed' => 'Takussan : relevé importé.',
            ],
            'finalized' => [
                'title' => 'Relevé clôturé',
                'body' => 'Le relevé du :period_start au :period_end a été clôturé (:confirmed/:total lignes rapprochées).',
                'sms' => 'Takussan : relevé du :period_start au :period_end clôturé.',
            ],
        ],
        'maintenance' => [
            // P351 (TCK-4051) — ce que le bailleur fait lui-même, dit à l'agence.
            'assigned_by_owner' => [
                'title' => 'Intervention confiée par le bailleur : :request',
                'body' => 'Le bailleur a confié l’intervention « :request » à :provider.',
                'sms' => 'Takussan : le bailleur a confié « :request » à :provider.',
            ],
            'unassigned_by_owner' => [
                'title' => 'Intervention retirée par le bailleur : :request',
                'body' => 'Le bailleur a retiré l’intervention « :request » au prestataire.',
                'sms' => 'Takussan : le bailleur a retiré « :request » au prestataire.',
            ],
            // TCK-4046 (P354.05) — `assigned`, quand un passage à venir est déjà fixé.
            'assigned_scheduled' => [
                'title' => 'Nouvelle intervention : :request',
                'body' => 'Une intervention vous est confiée à :property. Passage prévu le :scheduled_at. Acceptez-la ou refusez-la depuis sa fiche.',
                'sms' => 'Takussan : Nouvelle intervention : :request',
            ],
            // TCK-3749 (P321.05) — au demandeur, quand le passage tombe avec le prestataire ; ni motif, ni nom.
            'schedule_dropped' => [
                'title' => 'Passage non assuré : « :request »',
                'body' => 'Le passage prévu le :scheduled_at pour l’intervention « :request » n’est plus assuré. Une nouvelle date vous sera communiquée.',
                'sms' => 'Takussan : le passage prévu le :scheduled_at pour « :request » n’est plus assuré.',
            ],
            // TCK-2704 — à l'agence : intervention urgente créée ou passée en urgent (`UrgentMaintenanceCreatedNotification`).
            'urgent_created' => [
                'title' => 'Urgent : :title',
                'body' => 'L\'intervention urgente « :title » attend votre prise en charge.',
                'sms' => 'Takussan : intervention urgente « :title ».',
            ],
            // TCK-2704 — à l'agence : l'intervention urgente n'a pas été prise en charge à temps.
            'urgent_escalated' => [
                'title' => 'Escalade urgente : :title',
                'body' => 'L\'intervention urgente « :title » n\'a toujours pas été prise en charge.',
                'sms' => 'Takussan : escalade urgente, « :title ».',
            ],
            'created' => [
                'title' => 'Nouvelle demande de maintenance',
                'body' => 'Une demande de maintenance (:reference) a été soumise pour :property.',
                'sms' => 'Takussan : demande de maintenance :reference (:property).',
            ],
            'assigned' => [
                'title' => 'Nouvelle intervention : :request',
                'body' => 'Une intervention vous est confiée à :property. Acceptez-la ou refusez-la depuis sa fiche.',
                'sms' => 'Takussan : Nouvelle intervention : :request',
            ],
            'unassigned' => [
                'title' => 'Intervention retirée : :request',
                'body' => 'L\'intervention « :request » ne vous est plus confiée.',
                'sms' => 'Takussan : Intervention retirée : :request',
            ],
            'accepted' => [
                'title' => 'Intervention acceptée : :request',
                'body' => ':provider a accepté l\'intervention « :request ».',
                'sms' => 'Takussan : Intervention acceptée : :request',
            ],
            'declined' => [
                'title' => 'Intervention refusée : :request',
                'body' => ':provider a refusé l\'intervention « :request ». Motif : :reason',
                'sms' => 'Takussan : Intervention refusée : :request',
            ],
            'completed' => [
                'title' => 'Intervention terminée : :request',
                'body' => 'Le prestataire a terminé l\'intervention « :request ». Le demandeur doit confirmer la réparation.',
                'body_by' => 'L\'intervention « :request » a été marquée terminée par :by. Le demandeur doit confirmer la réparation.',
                'sms' => 'Takussan : Intervention terminée : :request',
            ],
            'confirmed' => [
                'title' => 'Réparation confirmée : :request',
                'body' => 'Le demandeur a confirmé la réparation : l\'intervention « :request » est clôturée.',
                'body_by' => 'La réparation a été confirmée par :by : l\'intervention « :request » est clôturée.',
                'sms' => 'Takussan : Réparation confirmée : :request',
            ],
            'contested' => [
                'title' => 'Réparation contestée : :request',
                'body' => 'Le problème persiste sur « :request ». Commentaire : :comment',
                'body_by' => 'La réparation de « :request » est contestée par :by : le problème persiste. Commentaire : :comment',
                'sms' => 'Takussan : Réparation contestée : :request',
            ],
            'auto_closed' => [
                'title' => 'Intervention clôturée : :request',
                'body' => 'Sans réponse sous :days jours, l\'intervention « :request » a été clôturée automatiquement.',
                'sms' => 'Takussan : Intervention clôturée : :request',
            ],
            'cancelled' => [
                'title' => 'Intervention annulée : :request',
                'body' => 'L\'intervention « :request » a été annulée.',
                'body_by' => 'L\'intervention « :request » a été annulée par :by.',
                'sms' => 'Takussan : Intervention annulée : :request',
            ],
            'step_acknowledged' => [
                'title' => 'Votre demande « :request » : prise en compte',
                'body' => 'Votre demande d\'intervention est désormais : prise en compte.',
                'sms' => 'Takussan : Votre demande « :request » : prise en compte',
            ],
            'step_assigned' => [
                'title' => 'Votre demande « :request » : assignée',
                'body' => 'Votre demande d\'intervention est désormais : assignée.',
                'sms' => 'Takussan : Votre demande « :request » : assignée',
            ],
            'step_in_progress' => [
                'title' => 'Votre demande « :request » : en cours',
                'body' => 'Votre demande d\'intervention est désormais : en cours.',
                'sms' => 'Takussan : Votre demande « :request » : en cours',
            ],
            'step_completed' => [
                'title' => 'Votre demande « :request » : terminée',
                'body' => 'Votre demande d\'intervention est désormais : terminée.',
                'sms' => 'Takussan : Votre demande « :request » : terminée',
            ],
            'step_closed' => [
                'title' => 'Votre demande « :request » : clôturée',
                'body' => 'Votre demande d\'intervention est désormais : clôturée.',
                'sms' => 'Takussan : Votre demande « :request » : clôturée',
            ],
            'step_cancelled' => [
                'title' => 'Votre demande « :request » : annulée',
                'body' => 'Votre demande d\'intervention est désormais : annulée.',
                'body_by' => 'Votre demande d\'intervention a été annulée par :by.',
                'sms' => 'Takussan : Votre demande « :request » : annulée',
            ],
            'step_acknowledged_scheduled' => [
                'title' => 'Votre demande « :request » : prise en compte',
                'body' => 'Votre demande d\'intervention est désormais : prise en compte. Passage prévu le :scheduled_at.',
                'sms' => 'Takussan : Votre demande « :request » : prise en compte',
            ],
            'step_assigned_scheduled' => [
                'title' => 'Votre demande « :request » : assignée',
                'body' => 'Votre demande d\'intervention est désormais : assignée. Passage prévu le :scheduled_at.',
                'sms' => 'Takussan : Votre demande « :request » : assignée',
            ],
            'step_in_progress_scheduled' => [
                'title' => 'Votre demande « :request » : en cours',
                'body' => 'Votre demande d\'intervention est désormais : en cours. Passage prévu le :scheduled_at.',
                'sms' => 'Takussan : Votre demande « :request » : en cours',
            ],
            // TCK-2012 (P184.01) — le passage fixé ou déplacé, à toutes les parties sauf l'auteur.
            'schedule_changed' => [
                'title' => 'Passage prévu : « :request »',
                'body' => 'Le passage pour l\'intervention « :request » est prévu le :scheduled_at.',
                'sms' => 'Takussan : passage prévu le :scheduled_at pour « :request ».',
            ],
            // TCK-2786 — l'agence relance le bailleur : le devis attend toujours sa décision.
            'owner_reminder' => [
                'title' => 'Rappel : votre accord est requis pour « :request »',
                'body' => 'Votre agence vous rappelle qu\'un devis de :amount pour « :request » attend votre décision. Approuvez-le ou refusez-le.',
                'sms' => 'Takussan : rappel, votre accord est requis pour « :request ».',
            ],
            // TCK-2917 (ADR-0118) — l'annulation avec le motif de qui annule (le SMS ne le porte pas).
            'cancelled_with_reason' => [
                'title' => 'Intervention annulée : :request',
                'body' => 'L\'intervention « :request » a été annulée. Motif : :reason',
                'body_by' => 'L\'intervention « :request » a été annulée par :by. Motif : :reason',
                'sms' => 'Takussan : Intervention annulée : :request',
            ],
            'step_cancelled_with_reason' => [
                'title' => 'Votre demande « :request » : annulée',
                'body' => 'Votre demande d\'intervention a été annulée. Motif : :reason',
                'body_by' => 'Votre demande d\'intervention a été annulée par :by. Motif : :reason',
                'sms' => 'Takussan : Votre demande « :request » : annulée',
            ],
            // TCK-2917 — à l'agence et au prestataire : le locataire demande un autre créneau.
            'reschedule_requested' => [
                'title' => 'Autre créneau demandé : « :request »',
                'body' => 'Le locataire demande un autre créneau pour « :request ». Créneaux proposés : :slots. Le créneau actuel ne change pas tant que vous n\'en posez pas un nouveau.',
                'sms' => 'Takussan : le locataire demande un autre créneau pour « :request ».',
            ],
        ],
        'maintenance_quote' => [
            // TCK-3751 (P321.06) — de même, avec le motif du refus.
            'rejected_by_owner' => [
                'title' => 'Devis refusé par le bailleur : :request',
                'body' => 'Le bailleur a refusé le devis pour l’intervention « :request ». Motif : :reason',
                'sms' => 'Takussan : le bailleur a refusé le devis pour « :request ».',
            ],
            // TCK-3751 (P321.06) — à l'agence, qui avait soumis le devis au bailleur ; sans montant.
            'approved_by_owner' => [
                'title' => 'Devis approuvé par le bailleur : :request',
                'body' => 'Le bailleur a approuvé le devis pour l’intervention « :request ».',
                'sms' => 'Takussan : le bailleur a approuvé le devis pour « :request ».',
            ],
            'requested' => [
                'title' => 'Demande de devis : :request',
                'body' => 'Un devis vous est demandé pour l\'intervention « :request ».',
                'sms' => 'Takussan : devis demandé pour « :request ».',
            ],
            'submitted' => [
                'title' => 'Devis soumis : :request',
                'body' => 'Un devis de :amount a été soumis pour l\'intervention « :request ».',
                'sms' => 'Takussan : devis de :amount soumis pour « :request ».',
            ],
            'approved' => [
                'title' => 'Devis approuvé : :request',
                'body' => 'Votre devis pour l\'intervention « :request » a été approuvé.',
                'sms' => 'Takussan : devis approuvé pour « :request ».',
            ],
            'rejected' => [
                'title' => 'Devis rejeté : :request',
                'body' => 'Votre devis pour l\'intervention « :request » a été rejeté. Motif : :reason',
                'sms' => 'Takussan : devis rejeté pour « :request ».',
            ],
            // TCK-3712 — au prestataire : la décision est reprise.
            'reopened' => [
                'title' => 'Décision reprise : :request',
                'body' => 'La décision sur votre devis pour l\'intervention « :request » est reprise : il attend une nouvelle décision. Ne commencez pas les travaux.',
                'sms' => 'Takussan : décision reprise sur le devis de « :request ».',
            ],
            'awaiting_owner' => [
                'title' => 'Votre accord est requis : :request',
                'body' => 'Un devis de :amount pour « :request » dépasse le plafond de travaux convenu avec votre agence. Approuvez-le ou refusez-le.',
                'sms' => 'Takussan : Votre accord est requis : :request',
            ],
        ],
        // TCK-596 (ADR-0042 §9) — signature du bail.
        'lease' => [
            // P351 (TCK-4051) — ce que le bailleur fait lui-même, dit à l'agence.
            'rent_reviewed_agency' => [
                'title' => 'Loyer révisé : :reference',
                'body' => 'Le loyer du bail :reference pour :property passe de :old à :new à partir du :effective_date.',
                'sms' => 'Takussan : loyer du bail :reference révisé (:old -> :new) au :effective_date.',
            ],
            'renewed_agency' => [
                'title' => 'Bail renouvelé : :reference',
                'body' => 'Le bail pour :property est renouvelé sous la référence :reference, du :start_date au :end_date. Loyer : :old avant, :new désormais.',
                'body_unnamed' => 'Le bail pour :property est renouvelé sous la référence :reference à partir du :start_date, sans date de fin. Loyer : :old avant, :new désormais.',
                'sms' => 'Takussan : bail :reference renouvelé à partir du :start_date, loyer de :new.',
            ],
            'created_by_landlord' => [
                'title' => 'Bail créé par le bailleur : :reference',
                'body' => 'Le bailleur a créé le bail :reference pour :property. L’agent et la commission restent à saisir.',
                'sms' => 'Takussan : le bailleur a créé le bail :reference (:property).',
            ],
            // TCK-3753 (P321.07) — au bailleur, quand l'agence renouvelle sans signature à recueillir.
            'renewed_landlord' => [
                'title' => 'Bail renouvelé : :reference',
                'body' => 'Votre bail pour :property est renouvelé sous la référence :reference, du :start_date au :end_date, pour un loyer de :rent.',
                'body_unnamed' => 'Votre bail pour :property est renouvelé sous la référence :reference à partir du :start_date, sans date de fin, pour un loyer de :rent.',
                'sms' => 'Takussan : bail :reference renouvelé à partir du :start_date, loyer de :rent.',
            ],
            'signature_requested' => [
                'title' => 'Bail à signer : :reference',
                'body' => 'Le bail :reference pour :property est prêt. Lisez le contrat, puis signez-le avec le code que vous recevrez.',
                'sms' => 'Takussan : le bail :reference est prêt à signer.',
            ],
            // P355.01 à P355.03, P355.05, P355.06, P355.08 (TCK-4053).
            'signature_requested_again' => [
                'title' => 'Bail à signer de nouveau : :reference',
                'body' => 'Un nouveau contrat remplace celui que vous aviez signé pour le bail :reference, :property. Votre signature ne compte plus : relisez le contrat, puis signez-le de nouveau.',
                'sms' => 'Takussan : le contrat du bail :reference a été remplacé, il est à signer de nouveau.',
            ],
            'activated_landlord' => [
                'title' => 'Bail actif : :reference',
                'body' => 'Le bail :reference pour :property, signé sur papier, est enregistré et actif du :start_date au :end_date, pour un loyer de :rent.',
                'body_unnamed' => 'Le bail :reference pour :property, signé sur papier, est enregistré et actif à partir du :start_date, sans date de fin, pour un loyer de :rent.',
                'title_sale' => 'Contrat de vente actif : :reference',
                'body_sale' => 'Le contrat de vente :reference pour :property, signé sur papier, est enregistré et actif à partir du :start_date.',
                'sms' => 'Takussan : le bail :reference, signé sur papier, est actif.',
            ],
            'draft_abandoned' => [
                'title' => 'Brouillon de bail abandonné : :reference',
                'body' => 'Le brouillon du bail :reference que vous aviez ouvert pour :property a été abandonné. Il n\'engage personne.',
                'sms' => 'Takussan : le brouillon du bail :reference a été abandonné.',
            ],
            'exit_penalty_received_landlord' => [
                'title' => 'Indemnité de départ reçue : :property',
                'body' => 'L\'indemnité de départ anticipé de :amount du bail :reference (:property) est réglée. Elle vous revient : elle figure sur sa propre ligne dans votre relevé.',
                'sms' => 'Takussan : indemnité de départ de :amount réglée (bail :reference).',
            ],
            'exit_penalty_waived' => [
                'title' => 'Indemnité de départ abandonnée : :reference',
                'body' => 'L\'agence renonce à l\'indemnité de départ anticipé de :amount du bail :reference (:property). Elle n\'est plus à payer.',
                'sms' => 'Takussan : l\'indemnité de départ de :amount du bail :reference n\'est plus à payer.',
            ],
            'deposit_refunded_landlord' => [
                'title' => 'Restitution de caution enregistrée : :reference',
                'body' => 'La restitution de la caution du bail :reference (:property) est enregistrée : :amount à rendre au locataire, :retained retenus. Motif : :reason',
                'body_unnamed' => 'La restitution de la caution du bail :reference (:property) est enregistrée : :amount à rendre au locataire, sans retenue.',
                'sms' => 'Takussan : restitution de caution de :amount enregistrée (bail :reference).',
            ],
            'deposit_refund_reversed' => [
                'title' => 'Restitution de caution annulée : :reference',
                'body' => 'La restitution de :amount enregistrée sur la caution du bail :reference (:property) n\'a pas abouti : elle est annulée. Cette somme n\'a pas été versée et reste détenue.',
                'sms' => 'Takussan : restitution de caution de :amount annulée (bail :reference).',
            ],
            'signed_by_party' => [
                'title' => 'Bail :reference signé par :signer',
                'body' => ':signer a signé le bail :reference pour :property. Il attend votre signature.',
                'sms' => 'Takussan : :signer a signé le bail :reference.',
            ],
            'signature_completed' => [
                'title' => 'Bail :reference signé',
                'body' => 'Les deux parties ont signé le bail :reference pour :property. Il est désormais actif.',
                'sms' => 'Takussan : le bail :reference est signé et actif.',
            ],
            // TCK-3606 — à l'agence : le bail activé recouvre des séjours confirmés.
            'overlaps_confirmed_stays' => [
                'title' => 'Bail sur des séjours confirmés : :property',
                'body' => '{1} Le bail :reference de :property est actif, et :count séjour confirmé tombe sur ses dates, du :start_date au :end_date. Rien n\'a été annulé : à vous de voir avec le voyageur.|[0,*] Le bail :reference de :property est actif, et :count séjours confirmés tombent sur ses dates, le premier du :start_date au :end_date. Rien n\'a été annulé : à vous de voir avec les voyageurs.',
                'sms' => 'Takussan : le bail :reference tombe sur des séjours confirmés de :property (:start_date).',
            ],
            // TCK-2642 — au bailleur, quand le loyer de son bail est révisé.
            'rent_reviewed_landlord' => [
                'title' => 'Loyer révisé : :reference',
                'body' => 'Le loyer du bail :reference pour :property passe de :old à :new à partir du :effective_date.',
                'sms' => 'Takussan : loyer du bail :reference révisé (:old -> :new) au :effective_date.',
            ],
            // TCK-3627 (P299.03) — à l'agence, une fois par mois manquant.
            'schedule_gap' => [
                'title' => '{1} Un mois sans loyer : bail :reference|[0,*] :count mois sans loyer : bail :reference',
                'body' => '{1} Aucun loyer n\'a été émis en :from pour le bail :reference (:property). Il n\'est pas créé d\'office : émettez-le depuis la fiche du bail s\'il est dû.|[0,*] Aucun loyer n\'a été émis pour :count mois du bail :reference (:property), entre :from et :to. Ils ne sont pas créés d\'office : émettez ceux qui sont dus depuis la fiche du bail.',
                'sms' => '{1} Takussan : aucun loyer émis en :from pour le bail :reference.|[0,*] Takussan : :count mois sans loyer émis pour le bail :reference, entre :from et :to.',
            ],
            // P345.02 — la plateforme met fin au bail d'un bailleur dont le compte est fermé.
            'ended_by_platform' => [
                'title' => 'Fin de votre bail le :effective_date',
                'body' => 'Le bailleur ne peut plus gérer votre bail :reference pour :property. Takussan y met fin : il s\'arrête le :effective_date, au terme du préavis. Vous n\'avez aucune pénalité à payer. Le loyer reste dû jusqu\'à cette date.',
                'sms' => 'Takussan : votre bail :reference (:property) prend fin le :effective_date. Aucune pénalité à payer.',
            ],
        ],
        // TCK-2913 (ADR-0098, amendement B) — l'état des lieux signé par les deux parties : son PDF.
        'inventory' => [
            // TCK-3745 — à chaque partie dont la signature manque, à la soumission et après la première signature.
            'signature_requested' => [
                'title' => 'État des lieux à signer : bail :reference',
                'body' => 'L’état des lieux du bail :reference pour :property attend votre signature. Ouvrez sa fiche pour le relire, puis signez-le.',
                'sms' => 'Takussan : l’état des lieux du bail :reference attend votre signature.',
            ],
            // TCK-3741 — à l'autre partie et à l'agence, quand une partie conteste ; sans le motif.
            'disputed' => [
                'title' => 'État des lieux contesté : bail :reference',
                'body' => 'L’état des lieux du bail :reference pour :property a été contesté. Ouvrez sa fiche pour lire la contestation.',
                'body_by' => 'L’état des lieux du bail :reference pour :property a été contesté par :by. Ouvrez sa fiche pour lire la contestation.',
                'sms' => 'Takussan : l’état des lieux du bail :reference a été contesté.',
            ],
            'signed_pdf_available' => [
                'title' => 'État des lieux signé : bail :reference',
                'body' => 'Le locataire et le bailleur ont signé l’état des lieux du bail :reference pour :property. Téléchargez son PDF depuis la fiche de l’état des lieux.',
                'sms' => 'Takussan : l’état des lieux du bail :reference est signé. Son PDF est dans votre espace.',
            ],
            // TCK-3553 — à qui avait signé, quand l'état des lieux revient en brouillon.
            'signature_withdrawn' => [
                'title' => 'Signature effacée : état des lieux du bail :reference',
                'body' => 'L’état des lieux du bail :reference pour :property est revenu en brouillon : votre signature est effacée. Il vous sera proposé de le signer de nouveau.',
                'sms' => 'Takussan : l’état des lieux du bail :reference est revenu en brouillon, votre signature est effacée.',
            ],
        ],
        'commitment' => [
            // TCK-3755 (P321.08) — au bénéficiaire, quand une personne reporte ou annule l'engagement.
            'cancelled' => [
                'title' => 'Engagement annulé : « :title »',
                'body' => 'L’engagement « :title » est annulé. Il n’est plus attendu.',
                'body_by' => 'L’engagement « :title » a été annulé par :by. Il n’est plus attendu.',
                'sms' => 'Takussan : l’engagement « :title » est annulé.',
            ],
            // TCK-3755 (P321.08) — au bénéficiaire, quand une personne reporte ou annule l'engagement.
            'rescheduled' => [
                'title' => 'Engagement reporté : « :title »',
                'body' => 'L’engagement « :title » est reporté au :due_at.',
                'body_by' => 'L’engagement « :title » a été reporté par :by au :due_at.',
                'sms' => 'Takussan : l’engagement « :title » est reporté au :due_at.',
            ],
        ],
        'prospect_match' => [
            'digest' => [
                'title' => 'Des biens correspondent à vos prospects',
                'body' => ':properties bien(s) récent(s), de nouveau disponible(s) ou dont le prix a changé correspondent à :prospects de vos prospects.',
                'sms' => 'Takussan : :properties bien(s) correspondent à :prospects de vos prospects.',
            ],
        ],
        'property' => [
            // TCK-2704 — aux admins de l'agence : un bailleur propose un bien (`PropertyProposedNotification`).
            'proposed' => [
                'title' => 'Bien proposé par un bailleur : :property',
                'body' => 'Un bailleur propose « :property » à votre agence. Ouvrez-le pour l\'examiner.',
                'sms' => 'Takussan : un bailleur propose « :property » à votre agence.',
            ],
            'approved' => [
                'title' => 'Bien approuvé : :property',
                'body' => 'Votre bien « :property » a été approuvé et est maintenant visible sur la plateforme.',
                'sms' => 'Takussan : annonce « :property » approuvée.',
            ],
            'approved_offline' => [
                'title' => 'Bien approuvé : :property',
                'body' => 'Votre bien « :property » a été approuvé. Il n\'est pas encore en ligne : il reste à le publier depuis sa fiche.',
                'sms' => 'Takussan : annonce « :property » approuvée, à publier.',
            ],
            'approved_offline_owner' => [
                'title' => 'Bien approuvé : :property',
                'body' => 'Votre bien « :property » a été approuvé. Il n\'est pas encore en ligne : c\'est votre agence qui le publie.',
                'sms' => 'Takussan : annonce « :property » approuvée. Votre agence la publiera.',
            ],
            'assigned_to_owner' => [
                'title' => 'Un bien saisi à votre nom : :property',
                'body' => 'Votre agence a enregistré le bien « :property » à votre nom. Vous le retrouvez dans vos biens, avec ses baux et votre relevé de gérance.',
                'sms' => 'Takussan : le bien « :property » est enregistré à votre nom.',
            ],
            'owner_not_transferred' => [
                'title' => 'Bien resté à l\'agence : :property',
                'body' => ':owner a accepté votre invitation, mais le bien « :property » n\'a pas pu lui passer. Ouvrez la fiche du bien pour vérifier son bailleur.',
                'sms' => 'Takussan : « :property » n\'a pas pu passer à :owner.',
            ],
            'submitted_for_review' => [
                'title' => 'Bien à modérer : :property',
                'body' => 'Le bien « :property » attend votre validation avant d\'être publié.',
                'sms' => 'Takussan : bien à modérer, « :property ».',
            ],
            'rejected' => [
                'title' => 'Bien refusé : :property',
                'body' => 'Votre bien « :property » a été refusé. Motif : :reason. Vous pouvez corriger l\'annonce et la resoumettre depuis votre espace.',
                'sms' => 'Takussan : annonce « :property » refusée.',
            ],
            'unpublished_contact_erased' => [
                'title' => 'Annonce retirée : :property',
                'body' => 'L\'annonce :property (:reference) a été retirée du site : son seul contact a effacé son compte. Attribuez-lui un agent puis republiez-la : :url',
                'sms' => 'Takussan : l\'annonce :reference est retirée faute de contact.',
            ],
            'calendar_conflict' => [
                'title' => 'Conflit de calendrier : :property',
                'body' => 'Le calendrier « :feed » bloque :property du :start_date au :end_date, alors qu\'une réservation confirmée occupe ces dates. Rien n\'a été annulé : vérifiez les deux plateformes.',
                'sms' => 'Takussan : conflit de calendrier sur :property (:start_date).',
            ],
            'calendar_feed_failing' => [
                'title' => 'Calendrier importé en échec : :property',
                'body' => 'Le calendrier « :feed » de :property ne se synchronise plus depuis trois tentatives. Vérifiez son lien.',
                'sms' => 'Takussan : le calendrier « :feed » ne se synchronise plus.',
            ],
            // TCK-2432 — au titulaire d'un bien publié par le Radar, quand sa dernière annonce source a disparu.
            'source_listing_gone' => [
                'title' => 'Votre bien est-il toujours disponible ? :property',
                'body' => 'L\'annonce d\'origine de « :property » n\'est plus en ligne. Ouvrez le bien pour nous dire s\'il est loué, vendu ou toujours disponible.',
                'sms' => 'Takussan : « :property » est-il toujours disponible ?',
            ],
        ],
        // TCK-2661 — une commission payée au bénéficiaire.
        'commission' => [
            'paid' => [
                'title' => '{1} Commission payée|[0,*] :count commissions payées',
                'body' => '{1} Votre commission de :amount vous a été payée.|[0,*] :count de vos commissions vous ont été payées, pour un total de :amount.',
                'sms' => '{1} Takussan : votre commission de :amount a été payée.|[0,*] Takussan : :count commissions payées (:amount).',
            ],
            // TCK-3710 (P314.08)
            'reopened' => [
                'title' => 'Commission remise à payer',
                'body' => 'Votre commission de :amount est remise à payer par l\'agence. Motif : :reason.',
                'sms' => 'Takussan : votre commission de :amount est remise à payer.',
            ],
        ],
        // TCK-594 (ADR-0039) — les sorties d'argent.
        'payout' => [
            'awaiting_approval' => [
                'title' => 'Reversement :reference à approuver',
                'body' => 'Le reversement :reference de :amount attend votre approbation.',
                'sms' => 'Takussan : reversement :reference de :amount à approuver.',
            ],
            'due' => [
                'title' => 'Reversement :reference à effectuer',
                'body' => 'Le reversement :reference de :amount est arrivé à échéance : effectuez-le, puis saisissez sa référence.',
                'sms' => 'Takussan : reversement :reference à effectuer.',
            ],
            'processed' => [
                'title' => 'Reversement :reference effectué',
                'body' => 'Un reversement de :amount vous a été versé. Référence de la transaction : :transaction. Destination : :destination.',
                'sms' => 'Takussan : reversement de :amount effectué.',
            ],
            'failed' => [
                'title' => 'Reversement :reference en échec',
                'body' => 'Le reversement :reference de :amount n\'a pas abouti. Motif : :reason.',
                'sms' => 'Takussan : reversement :reference en échec.',
            ],
            // TCK-4014 (ADR-0039, point 2.8) — la reprise d'une pièce déjà reversée, puis remboursée.
            'clawback_recorded' => [
                'title' => 'Reprise à prévoir : :landlord',
                'body' => 'Une somme déjà reversée à :landlord pour :property a été remboursée au payeur. :amount se retiendront sur son prochain reversement.',
                'sms' => 'Takussan : :amount à reprendre à :landlord (:property).',
            ],
            'clawback_recorded_landlord' => [
                'title' => 'Votre prochain reversement baissera',
                'body' => 'Une somme déjà reversée pour :property a été remboursée au payeur. Votre prochain reversement sera diminué de :amount.',
                'sms' => 'Takussan : votre prochain reversement sera diminué de :amount (:property).',
            ],
        ],
        'payout_method' => [
            'added' => [
                'title' => 'Destination de paiement ajoutée',
                'body' => 'La destination de paiement :destination a été ajoutée à votre compte. Si vous n\'êtes pas à l\'origine de ce changement, contactez votre agence immédiatement.',
                'sms' => 'Takussan : destination :destination ajoutée à votre compte.',
            ],
            'updated' => [
                'title' => 'Destination de paiement modifiée',
                'body' => 'La destination de paiement :destination a été modifiée sur votre compte. Si vous n\'êtes pas à l\'origine de ce changement, contactez votre agence immédiatement.',
                'sms' => 'Takussan : destination :destination modifiée sur votre compte.',
            ],
            'removed' => [
                'title' => 'Destination de paiement supprimée',
                'body' => 'La destination de paiement :destination a été supprimée de votre compte. Si vous n\'êtes pas à l\'origine de ce changement, contactez votre agence immédiatement.',
                'sms' => 'Takussan : destination :destination supprimée de votre compte.',
            ],
        ],
        'payout_threshold' => [
            'relax_requested' => [
                'title' => 'Assouplissement du seuil des reversements à confirmer',
                'body' => 'Un membre de l\'agence :agency demande d\'assouplir le seuil d\'approbation des reversements. Rien ne change tant qu\'un second approbateur ne l\'a pas confirmé depuis les réglages de l\'agence.',
                'sms' => 'Takussan : assouplissement du seuil des reversements de :agency à confirmer.',
            ],
        ],
        'service_provider_bill' => [
            'kept_on_reopen' => [
                'title' => 'Facture d\'intervention maintenue : :reference',
                'body' => 'L\'intervention « :request » a été contestée ou annulée, mais sa facture :reference de :amount est déjà payée, refacturée au bailleur ou en cours de paiement : elle n\'est pas annulée. Vérifiez-la et régularisez-la à la main.',
                'sms' => 'Takussan : facture :reference maintenue, intervention contestée ou annulée. À régulariser.',
            ],
            // TCK-3706 (P314.01) — au prestataire.
            'rejected' => [
                'title' => 'Facture rejetée : :reference',
                'body' => 'Votre facture :reference de :amount pour l\'intervention « :request » a été rejetée. Motif : :reason. Corrigez-la et renvoyez-la depuis vos interventions.',
                'sms' => 'Takussan : facture :reference rejetée. Corrigez-la et renvoyez-la.',
            ],
        ],
        // TCK-2985 (ADR-0132 § 6) — le résumé du lundi du bailleur.
        'owner' => [
            'weekly_digest' => [
                'title' => 'Votre semaine avec :agency',
                'body' => ':agency — loyers encaissés : :paid_count (:paid_total). En retard : :late_count (:late_total). Interventions ouvertes : :maintenance_opened, closes : :maintenance_closed. Visites confirmées : :visits.',
                // Exigée par la parité des surfaces : le résumé ne part JAMAIS par SMS.
                'sms' => 'Takussan — :agency, votre semaine : :paid_count loyer(s) encaissé(s), :late_count en retard.',
                'mail_subject' => 'Votre résumé de la semaine — :agency',
                'mail_body' => "Voici la semaine écoulée sur vos biens gérés par :agency.\nLoyers encaissés : :paid_count (:paid_total).\nLoyers en retard : :late_count (:late_total).\nInterventions ouvertes : :maintenance_opened ; closes : :maintenance_closed.\nVisites confirmées : :visits.",
            ],
        ],
        'owner_statement' => [
            'available' => [
                'title' => 'Relevé de gérance :period disponible',
                'body' => 'Votre relevé de gérance pour :period est disponible dans votre espace.',
                'sms' => 'Takussan : relevé de gérance :period disponible.',
            ],
        ],
        'review' => [
            'to_moderate' => [
                'title' => 'Avis à modérer : :subject',
                'body' => 'Un nouvel avis (:rating/5) sur « :subject » attend votre validation.',
                'sms' => 'Takussan : avis à modérer sur « :subject ».',
            ],
            'received' => [
                'title' => 'Nouvel avis : :subject',
                'body' => 'Un avis (:rating/5) sur « :subject » vient d\'être publié. Vous pouvez y répondre depuis votre boîte des avis.',
                'sms' => 'Takussan : nouvel avis sur « :subject ».',
            ],
        ],
        'moderation' => [
            'property_hidden' => [
                'title' => 'Annonce retirée : :property',
                'body' => 'Votre annonce « :property » a été retirée du site par la plateforme à la suite d\'un signalement. Motif : :reason_code. Seule la plateforme peut la remettre en ligne.',
                'body_unnamed' => 'Votre annonce « :property » a été retirée du site par la plateforme. Seule la plateforme peut la remettre en ligne.',
                'sms' => 'Takussan : annonce « :property » retirée par la plateforme.',
            ],
            'property_removed' => [
                'title' => 'Annonce supprimée : :property',
                'body' => 'Votre annonce « :property » a été supprimée par la plateforme à la suite d\'un signalement. Motif : :reason_code.',
                'body_unnamed' => 'Votre annonce « :property » a été supprimée par la plateforme.',
                'sms' => 'Takussan : annonce « :property » supprimée par la plateforme.',
            ],
            'report_upheld' => [
                'title' => 'Signalement traité : :property',
                'body' => 'Merci : l\'annonce « :property » que vous avez signalée a été retirée du site.',
                'sms' => 'Takussan : votre signalement de « :property » a été retenu.',
            ],
            'report_dismissed' => [
                'title' => 'Signalement examiné : :property',
                'body' => 'Nous avons examiné votre signalement de l\'annonce « :property » et ne l\'avons pas retenu.',
                'sms' => 'Takussan : signalement de « :property » examiné.',
            ],
        ],
    ],

    // TCK-588 — textes des classes Notification qui écrivaient leur prose en dur (français seulement).
    'threshold_alert_mail' => [
        'subject' => '[Takussan] Alerte KPI — :metric',
        'intro' => 'Une métrique surveillée a franchi son seuil.',
        'above' => ':metric : :value dépasse :threshold (sévérité : :severity).',
        'below' => ':metric : :value est inférieur à :threshold (sévérité : :severity).',
        'action' => 'Voir le tableau de bord',
        'cooldown' => '{1} Cette alerte ne sera pas renvoyée pendant :hours heure.|[0,*] Cette alerte ne sera pas renvoyée pendant :hours heures.',
        // P155.04 (TCK-1439) — libellés des écrans d'origine (`dashboard.kpis.metrics`,
        // `dashboard.alerts.severities`), au lieu des codes.
        'metrics' => [
            'unpaid_rate_percent' => 'Taux d\'impayés',
            'occupancy_rate_percent' => 'Taux d\'occupation',
            'overdue_count' => 'Impayés (nombre)',
            'overdue_amount' => 'Impayés (montant)',
            'bookings_pending' => 'Réservations en attente',
            'maintenance_open' => 'Maintenance ouverte',
        ],
        'severities' => [
            'info' => 'Info',
            'warning' => 'Attention',
            'critical' => 'Critique',
        ],
    ],
    'urgent_maintenance' => [
        'subject' => 'URGENT : :title',
        'subject_escalation' => 'ESCALADE URGENTE : :title',
        'greeting' => 'Bonjour,',
        'intro' => 'Une demande de maintenance URGENTE a été soumise pour le bien.',
        'intro_became_urgent' => 'Une demande de maintenance est passée en URGENTE pour le bien.',
        'job' => 'Intervention : :title',
        'intro_escalation' => 'La demande de maintenance #:id (:title) est URGENTE et n\'a pas été traitée depuis plus de 30 minutes.',
        // TCK-3730 (P318.03) — la seule adresse d'assistance, quand l'agence fermée n'a plus personne.
        'assistance' => 'L\'agence :agency est fermée et n\'a plus aucun personnel : cette demande (n° :id, bien « :property ») vous revient.',
        'cta' => 'Veuillez prendre en charge cette demande immédiatement.',
        'title' => 'Urgent : :title',
        'title_escalation' => 'Escalade urgente : :title',
    ],
    'activity_log_export' => [
        'subject' => 'Votre export du journal d\'audit est prêt',
        'greeting' => 'Bonjour,',
        'intro' => '{1} Votre export du journal d\'audit (:count entrée) est prêt.|[0,*] Votre export du journal d\'audit (:count entrées) est prêt.',
        'expires' => 'Le lien de téléchargement expire dans 24 heures.',
        'action' => 'Télécharger l\'export',
        'file' => 'Fichier : :filename',
    ],
    'report_export' => [
        'subject' => 'Votre export de rapport est prêt',
        'intro' => 'L\'export du rapport « :report » est prêt au téléchargement.',
        'action' => 'Télécharger',
        'expires' => 'Ce lien expire dans 7 jours.',
        // P155.04 (TCK-1439) — libellés de `reporting.tabs`, au lieu des codes.
        'reports' => [
            'growth' => 'Croissance',
            'revenue' => 'Revenu',
            'cohorts' => 'Cohortes',
            'funnel' => 'Funnel',
        ],
    ],

    // TCK-587 — un bailleur rattaché propose un bien à son agence (brouillon privé à relire).
    'property_proposed' => [
        'title' => 'Bien proposé par un bailleur : :title',
    ],
    // TCK-748 — texte de départ de l'éditeur de gabarits (console super-admin), une langue par
    // fichier. Syntaxe `{{ … }}` de NotificationTemplateService, pas `:param` : ces chaînes ne
    // passent jamais par trans() avec des paramètres.
    'editable_templates' => [
        'booking_confirmed' => [
            'subject' => 'Réservation confirmée',
            'body' => 'Bonjour {{ user.first_name }}, votre réservation {{ booking.code }} est confirmée.',
        ],
        'payment_received' => [
            'subject' => 'Paiement reçu',
            'body' => 'Bonjour {{ user.first_name }}, paiement reçu: {{ payment.amount }} {{ payment.currency }}.',
        ],
        'maintenance_created' => [
            'subject' => 'Maintenance créée',
            'body' => 'Bonjour {{ user.first_name }}, demande {{ maintenance.reference }} créée pour {{ property.title }}.',
        ],
    ],
];
