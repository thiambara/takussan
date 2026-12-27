<?php

/*
|--------------------------------------------------------------------------
| Erreurs métier de l'API (TCK-588, ADR-0032)
|--------------------------------------------------------------------------
| Une erreur métier est un CODE (`abort_code(403, 'payout.landlord_not_in_agency')`) et ce
| message, rendu dans la langue négociée de la requête. `http.*` couvre toute autre
| HttpException (policy, modèle introuvable, `abort(403)` nu) : bootstrap/app.php.
| Mêmes clés et mêmes placeholders en fr, en et wo : tests/Unit/Lang/LangGroupParityTest.php.
*/

return [
    'account_deletion' => [
        'already_executed' => 'La suppression a déjà été exécutée.',
        'grace_expired' => 'Le délai d\'annulation a expiré.',
        'has_obligations' => 'Ce compte a encore des engagements en cours (baux, échéances, factures, réservations ou reversements) : ils doivent être soldés avant l\'effacement.',
        'no_channel' => 'Ajoutez d\'abord une adresse e-mail ou un numéro à votre profil : nous y enverrons le code.',
        'step_up_obligations' => 'Votre compte a encore des engagements en cours : terminez-les, puis redemandez un code.',
    ],
    'activity_log' => [
        'export_too_large' => 'Trop de lignes pour un export : resserrez les filtres.',
        'export_needs_email' => 'Cet export dépasse 5 000 lignes : il est préparé puis envoyé par e-mail. Ajoutez une adresse e-mail à votre compte, ou resserrez les filtres.',
        'export_link_invalid' => 'Lien expiré ou invalide.',
        'date_range_inverted' => 'La date de début doit précéder la date de fin, ou lui être égale.',
        'date_range_too_long' => 'La période exportée ne doit pas dépasser un an.',
    ],
    'agency' => [
        // TCK-2937 (ADR-0125) — l'agence ouverte depuis l'orientation.
        'already_admin' => 'Vous administrez déjà une agence : passez par son espace.',
        'ninea_taken' => 'Ce NINEA est déjà porté par une autre agence.',
        'phone_unverified' => 'Vérifiez d\'abord votre numéro de téléphone pour ouvrir une agence.',
        'unverified_publication' => 'Votre agence doit être vérifiée par notre équipe avant de mettre un bien en ligne.',
        'active_profile_missing' => 'Aucun profil d\'agence actif.',
        'admin_email_taken' => 'Un compte existe déjà avec cet e-mail d\'administrateur.',
        'admin_phone_taken' => 'Un compte existe déjà avec ce numéro vérifié du gérant.',
        'context_missing' => 'Aucune agence active.',
        'currency_locked' => 'La devise de l\'agence ne peut pas être changée.',
        'id_required' => 'L\'agence doit être précisée.',
        'individual_no_custom_roles' => 'Les agences individuelles n\'ont pas de rôles personnalisés.',
        'individual_no_owner_invites' => 'Les agences individuelles ne peuvent pas inviter de propriétaires.',
        'individual_no_team' => 'Les agences individuelles n\'ont pas d\'équipe à gérer.',
        'kyc_not_verified' => 'Le KYC de l\'agence doit être vérifié avant de vérifier l\'agence.',
        // TCK-3738 (P318.06) — rouvrir une agence fermée, puis lui nommer un administrateur.
        'not_closed' => 'Cette agence n\'est pas fermée.',
        'reopen_kyc_not_verified' => 'Le dossier de vérification de l\'agence n\'est plus valide : elle rouvre par une nouvelle décision sur ce dossier.',
        'not_active' => 'Cette agence n\'est pas active : rouvrez-la d\'abord.',
        'has_administrator' => 'Cette agence a déjà un administrateur : c\'est à lui de nommer les autres.',
        'not_suspended' => 'Cette agence n\'est pas suspendue.',
        'reinstate_first' => 'Cette agence est suspendue : levez d\'abord la suspension, avec un motif.',
        'staff_only' => 'Cette donnée est réservée au personnel de l\'agence.',
        'standard_only' => 'Cette fonctionnalité est réservée aux agences standard.',
        'suspended' => 'Cette agence est suspendue : ses données restent consultables et exportables, mais aucune modification n\'est possible.',
        // TCK-3617 (P295.05) — le même refus, dit à qui n'est pas de l'agence.
        'suspended_tiers' => "L'agence qui gère ce dossier est suspendue : ce geste n'est pas possible tant que la suspension dure. Vous pouvez toujours consulter le dossier, payer en ligne ce qui est dû, annuler votre visite ou votre réservation et donner votre préavis.",
    ],
    'agency_member' => [
        'already_in_other_agency' => 'Cet utilisateur appartient déjà à une autre agence.',
        'cannot_remove_last_admin' => 'Impossible de retirer le dernier administrateur de l\'agence.',
        'cannot_remove_primary_admin' => 'Impossible de retirer l\'administrateur principal de l\'agence.',
        'not_in_agency' => 'Cet utilisateur ne fait pas partie de cette agence.',
        'not_staff' => "Seuls un agent ou un administrateur de l'agence se retirent de l'équipe ; un bailleur n'en fait pas partie.",
        'portfolio_not_empty' => 'Ce membre porte encore un portefeuille : faites la passation, ou confirmez le retrait sans repreneur.',
        'handover_conflict' => 'Le portefeuille de ce membre a changé pendant la passation : rien n\'a été transmis, relancez-la.',
        'user_not_found_by_email' => 'Aucun utilisateur actif n\'a été trouvé pour cet email.',
    ],
    'agency_role' => [
        'capability_not_held' => 'Vous ne pouvez accorder que les droits que vous tenez vous-même.',
        'clone_type_mismatch' => 'Le rôle source ne cible pas le même type de profil.',
        'in_use' => 'Ce rôle est encore attribué : réaffectez les profils avant de le supprimer.',
        'last_administrator' => 'Dernier administrateur de l\'agence : ce rôle lui retirerait la gestion des rôles, et personne ne pourrait la lui rendre.',
        'not_clonable' => 'Ce rôle n\'est pas clonable.',
        'other_agency' => 'Ce rôle appartient à une autre agence.',
        'own_assignment' => 'Vous ne pouvez pas changer votre propre rôle dans l\'agence.',
        'own_role' => 'Vous ne pouvez pas changer le rôle que vous portez.',
        'platform_capability' => 'Capacité réservée à la plateforme : :capabilities. Aucun rôle d\'agence ne peut la porter.',
        'profile_type_mismatch' => 'Ce rôle ne cible pas le même type de profil.',
    ],
    'agency_upgrade' => [
        // TCK-1003 — l'approbation d'une demande de passage exige un dossier KYC vérifié.
        'kyc_not_verified' => 'Le dossier KYC de l\'agence doit être vérifié avant d\'approuver son passage en agence professionnelle.',
        // TCK-2681 — le plan du passage (billing.upgrade_plan_code) est introuvable ou retiré.
        'plan_unavailable' => 'Le plan du passage en pro est introuvable ou retiré : réactivez-le avant d\'approuver.',
        // TCK-2730 — l'abonnement ouvert porte une commission ou des quotas négociés : le passage les clôturerait sans les reporter.
        'subscription_has_overrides' => 'L\'abonnement en cours de cette agence porte des dérogations (commission ou quotas) : retirez-les avant d\'approuver son passage en agence professionnelle.',
        // TCK-3080 — « Relancer pour le KYC » d'une demande de passage.
        'kyc_already_verified' => 'Le dossier KYC de cette agence est déjà vérifié : il n\'y a rien à relancer.',
        'not_pending' => 'Cette demande de passage est déjà tranchée.',
        'remind_too_soon' => 'Une relance a déjà été envoyée il y a moins de 24 heures.',
    ],
    'agent_absence' => [
        'overlaps' => 'Une absence de ce membre est déjà prévue ou en cours sur cette période.',
        // TCK-2666 — modifier une absence terminée ou révoquée.
        'closed' => 'Cette absence est terminée ou révoquée : elle ne se modifie plus.',
    ],
    'agent_handover' => [
        'member_not_staff' => "La passation ne concerne qu'un agent ou un administrateur de l'agence ; un bailleur n'en fait pas l'objet.",
    ],
    'ai' => [
        'eval' => [
            'already_running' => 'Une évaluation de ce candidat est déjà en cours pour ce rôle.',
            'job_failed' => "L'évaluation a échoué : le worker l'a interrompue avant la fin.",
            'job_lost' => "L'évaluation a été perdue : son worker s'est arrêté avant d'écrire un résultat.",
            'no_cases' => "Ce rôle n'a aucun jeu de cas à évaluer.",
            'no_provider' => "Aucun fournisseur d'IA n'est sélectionnable : posez d'abord une clé.",
            'suite_already_running' => 'Une évaluation complète est déjà en cours.',
        ],
        'evaluation_below_baseline' => "Ce modèle a été évalué sous la référence : indiquez un motif pour l'affecter quand même.",
        'evaluation_usage_disabled' => 'Cet usage est coupé : rétablissez-le pour évaluer un modèle.',
        'model_in_use' => 'Ce modèle est encore employé. Chaînes en base : :roles. Modèles forcés : :usages. Chaînes de repli de la configuration : :fallback_roles.',
        'model_kind_mismatch' => 'Ce modèle ne fait pas ce que ce rôle demande : choisissez-en un autre, ou corrigez sa nature dans le catalogue.',
        'model_not_in_config' => "Ce modèle n'a pas d'entrée dans la configuration : il se retire, il ne s'efface pas.",
        'model_unpriced' => "Ce modèle n'a pas de tarif : il ne peut pas être affecté.",
        'no_text_model' => 'Ajoutez un modèle de texte pour tester cette connexion.',
        'provider_host_not_allowed' => "L'adresse de ce fournisseur n'est pas sur un hôte accepté.",
        'provider_key_missing' => "Aucune clé n'est configurée pour ce fournisseur.",
        'provider_redirected' => "Ce fournisseur a répondu par une redirection : la demande n'a pas été renvoyée.",
        'provider_role_mismatch' => 'Ce fournisseur ne sert pas ce rôle : les embeddings, la transcription et le texte ne se mélangent pas, et seul un fournisseur qui transcrit sert la transcription.',
        'provider_unreachable' => "Rien n'est envoyé à ce fournisseur : refus de l'entraînement non déclaré, ou adresse non acceptée.",
        'provider_unknown' => 'Fournisseur IA inconnu.',
        'role_unknown' => 'Rôle IA inconnu.',
        'usage_unknown' => 'Usage IA inconnu.',
    ],
    'alert_rule' => [
        'event_unknown' => 'Événement retiré : cette règle ne sonnera plus, son test est refusé.',
    ],
    // TCK-3054 — la relance d'une annonce.
    'announcement' => [
        'not_stopped' => 'Seule une annonce arrêtée peut être relancée.',
    ],
    'auth' => [
        'account_blocked' => 'Ce compte est bloqué.',
        'insufficient_privileges' => 'Droits insuffisants.',
        'oauth_email_taken' => 'Un compte existe déjà avec cette adresse e-mail. Entrez avec votre e-mail, ou réinitialisez votre mot de passe.',
        'oauth_not_configured' => 'Cette connexion externe n\'est pas configurée.',
        'oauth_state_invalid' => 'La connexion a expiré ou est invalide. Recommencez.',
        'super_admin_required' => 'Accès réservé aux super-administrateurs.',
        'unauthenticated' => 'Vous devez être connecté.',
    ],
    'booking' => [
        // TCK-2734 (décision 7 du porteur, 2026-11-12 : le bail libère le bien à son envoi en signature)
        'application_already_accepted' => 'Une autre candidature est déjà acceptée sur ce bien : annulez-la, ou envoyez son bail en signature, avant d\'en accepter une seconde.',
        'cannot_cancel' => 'Cette réservation ne peut pas être annulée dans son état actuel.',
        'cannot_expire' => 'Cette réservation ne peut pas être expirée : elle doit être en attente.',
        // TCK-2873 (ADR-0110 § 5)
        'counter_offer_expired' => 'Cette contre-proposition a expiré : elle ne peut plus être acceptée ni déclinée.',
        'counter_offer_not_allowed' => 'Seule une offre d\'achat en attente peut recevoir une contre-proposition.',
        'counter_offer_customer_without_account' => 'Ce client n\'a pas de compte : il ne pourrait pas répondre à une contre-offre.',
        'counter_offer_not_open' => 'Cette contre-proposition n\'attend plus de réponse : elle a été remplacée, déjà traitée, ou l\'offre n\'est plus en attente.',
        // TCK-2579
        'customer_required' => 'Une réservation saisie par l\'agence doit désigner un client.',
        'dates_overlap' => 'Une autre réservation confirmée occupe déjà ces dates sur ce bien.',
        'dates_unavailable' => 'Ces dates ne sont pas disponibles pour ce bien.',
        // TCK-2872 (ADR-0110 § 2)
        'dossier_closed' => 'Cette demande est close : son dossier reste lisible, mais n\'accepte plus de pièce ni de demande.',
        'dossier_not_found' => 'Cette réservation n\'a pas de dossier : seules une candidature et une offre en ont un.',
        'dossier_piece_not_found' => 'Cette pièce ne fait pas partie du dossier de cette demande.',
        'dossier_piece_received' => 'Cette pièce est déjà reçue : il n\'y a rien à demander.',
        'dossier_request_throttled' => 'Cette pièce a déjà été demandée il y a moins de 24 heures.',
        'expire_race' => 'Le statut de la réservation a changé entre-temps. Rechargez la page.',
        // TCK-2870 (ADR-0110 § 1)
        'field_not_for_kind' => 'Ce champ n\'appartient pas à cette nature de demande : une candidature dit sa durée, une offre son financement, son délai et ses conditions, un séjour aucun des deux.',
        // TCK-2893 (ADR-0110 § 3)
        'guarantor_already_attached' => 'Ce garant est déjà rattaché à cette demande.',
        'guarantor_not_attached' => 'Ce garant n\'est pas rattaché à cette demande.',
        'guarantor_not_for_kind' => 'Seules une candidature et une offre peuvent avoir un garant.',
        // TCK-2579
        'kind_mismatch' => 'Cette nature de demande ne correspond pas au bien : une candidature vise une location au mois, une offre un bien à vendre.',
        // TCK-2893 (ADR-0110 § 3)
        'max_guarantors' => 'Une demande ne peut pas avoir plus de 3 garants.',
        'not_found' => 'Réservation introuvable.',
        'not_in_active_agency' => 'Cette réservation n\'appartient pas à votre agence active.',
        'not_pending_confirm' => 'Seule une réservation en attente peut être confirmée.',
        'not_pending_reject' => 'Seule une réservation en attente peut être refusée.',
        // TCK-3697 (P309.04)
        'customer_unavailable' => 'Cette fiche client n\'appartient pas à l\'agence du bien, ou vous n\'y avez pas accès.',
        'own_property' => 'Vous ne pouvez pas réserver votre propre bien.',
        // TCK-2747 (décision 6 du porteur, 2026-11-12)
        'property_already_leased' => 'Ce logement est loué, ou un bail est en préparation, pour la date d\'entrée demandée : la candidature ne peut être acceptée que pour une entrée après la fin du bail.',
        // TCK-3245 (P267.06, décision du porteur)
        'property_deleted' => 'Ce bien a été supprimé : la demande ne peut plus être acceptée. Refusez-la pour prévenir le client.',
        'property_unavailable' => 'Ce bien n\'est pas disponible à la réservation.',
        // TCK-3761 (P325.04, décision du porteur)
        'stay_ended' => 'Ce séjour est terminé : la demande ne peut plus être acceptée. Refusez-la pour prévenir le client.',
    ],
    'booking_payment' => [
        // TCK-3732 (P318.04)
        'agency_closed' => "L'agence de ce séjour a fermé : il ne se paie plus. Vous pouvez annuler votre réservation.",
        // P349.06 — « Saisi par erreur » : chaque refus dit quoi défaire.
        'annul_in_payout' => 'Cet acompte est dans le reversement :reference, pas encore versé : annulez d\'abord ce reversement.',
        'annul_not_paid' => 'Seul un paiement encaissé s\'annule.',
        'annul_reconciled' => 'Cet acompte est rapproché de la banque : annulez d\'abord le rapprochement.',
        'annul_refunded' => 'Cet acompte a déjà été remboursé, en tout ou en partie : il ne s\'annule plus.',
        'annul_settled_online' => 'Ce paiement a été réglé en ligne : il passe par le fournisseur, il ne s\'annule pas ici.',
        'booking_not_confirmed' => 'Cette demande n\'est pas encore acceptée : l\'acompte se paie une fois la réservation confirmée.',
        'booking_not_payable' => 'Cette réservation n\'est plus en attente ni confirmée : elle ne se paie plus.',
        'exceeds_remaining' => 'Ce montant dépasse le reste dû de la réservation (:remaining).',
        'no_duplicate_to_refund' => 'Aucun encaissement ne reste à rembourser sur ce paiement.',
        'duplicate_refund_by_platform' => 'Takussan a encaissé cette somme : son remboursement passe par Takussan.',
        'not_a_stay' => 'Seul un séjour se paie sur la réservation : une candidature ou une offre ne se règle pas ici.',
        'nothing_due' => 'Cette réservation est soldée : il ne reste rien à payer.',
        'receipt_unpaid' => 'La quittance est disponible uniquement pour un paiement acquitté.',
        'refund_exceeds_paid' => 'Le remboursement ne peut pas dépasser le montant payé.',
        'refund_fractional' => 'Ce montant comporte des décimales que la devise du paiement n\'a pas.',
        'refund_settled_by_platform' => 'Cet acompte a été encaissé en ligne par la plateforme : son remboursement passe par le fournisseur de paiement.',
        'refund_unpaid' => 'Seul un paiement acquitté peut être remboursé.',
    ],
    'boost' => [
        'bump_cooldown' => 'Ce bien a été remonté il y a moins de 24 heures. Nouvelle remontée possible à partir du :available_at.',
        'idempotency_key_reused' => 'Cette demande d’achat a déjà servi pour une autre offre ou un autre bien. Rouvrez la fenêtre d’achat.',
        'no_space' => 'Ce bien n’est rattaché à aucun espace : il ne peut pas être mis en avant.',
        'not_live' => 'Cette mise en avant est déjà terminée.',
        'offer_featured_only' => 'Seule une Vedette peut être offerte.',
        'product_inactive' => 'Cette offre n’est plus proposée.',
        'property_not_public' => 'Seul un bien publié et visible peut être mis en avant.',
        'stats_window_too_wide' => 'La période ne peut pas dépasser 92 jours.',
    ],
    'business_enum' => [
        'value_in_use' => 'Cette valeur est utilisée et ne peut pas être supprimée.',
        'value_not_found' => 'Valeur introuvable.',
    ],
    'calendar' => [
        'feed_agency_required' => "Choisissez l'agence de votre lien d'agenda : vous travaillez pour plusieurs agences.",
        'feed_not_staff' => "Le lien d'agenda est réservé au personnel d'une agence et aux prestataires.",
        'other_agency_forbidden' => 'Seuls les administrateurs peuvent consulter d\'autres agences.',
    ],
    'calendar_feed' => [
        'limit_reached' => 'Ce bien a atteint le nombre maximal de calendriers importés.',
        'property_closed' => 'Ce bien est archivé, vendu ou n\'est plus loué à la nuit ou à la semaine : son calendrier ne se synchronise plus.',
        'sync_throttled' => 'Ce calendrier vient d\'être synchronisé. Réessayez dans une minute.',
        'unsafe_url' => 'Ce lien de calendrier ne peut pas être importé : il doit être en HTTPS et pointer vers un service public.',
    ],
    'commission' => [
        // TCK-3710 (P314.08) — remettre à payer une ligne déjà due.
        'already_due' => 'Cette commission est déjà à payer.',
        'not_due' => 'Seule une commission due peut être marquée versée ou annulée.',
        // TCK-2661 — le solde groupé et la date du paiement.
        'settle_mismatch' => 'Ces commissions ne peuvent pas être soldées ensemble : elles doivent toutes appartenir au même bénéficiaire, dans votre agence.',
        // P268.07 — un solde groupé est dans une seule devise.
        'mixed_currencies' => 'Ces commissions sont dans des devises différentes : payez-les séparément.',
        'paid_before_earned' => 'La date de paiement précède la date à laquelle une commission a été acquise.',
    ],
    'credits' => [
        'insufficient' => 'Solde insuffisant : il vous manque :missing crédits (solde : :balance).',
        'no_space' => 'Aucun espace actif : sélectionnez un espace pour consulter ses crédits.',
        // TCK-2525 (amendement du 2026-11-16 d'ADR-0061) — l'achat de la mise en avant d'une agence.
        'spotlight_sale_closed' => 'La mise en avant de l’agence n’est pas en vente pour le moment.',
        'spotlight_directory_wide_closed' => 'La place de l’annuaire sans ville n’est pas en vente : choisissez une ville.',
        'spotlight_agency_not_listed' => 'Votre agence n’apparaît pas dans l’annuaire de cette ville : publiez au moins un bien dans cette ville avant d’acheter sa mise en avant.',
        'spotlight_taken' => 'La place de cette ville est déjà prise sur cette période.',
        'spotlight_no_free_period' => 'Aucune période libre pour cette ville dans les :days prochains jours.',
        'spotlight_too_far' => 'La mise en avant se réserve au plus :days jours à l’avance.',
        'spotlight_key_reused' => 'Cette demande d’achat a déjà servi pour une autre ville : rouvrez le formulaire.',
    ],
    // TCK-3051 — une décision sur un fil signalé ne se prend qu'une fois.
    'common' => [
        'changed_since_read' => 'Le contenu a changé depuis que vous l\'avez lu. Relisez-le, puis recommencez.',
    ],
    'conversation_report' => [
        'already_handled' => 'Les signalements de ce fil ont déjà été traités.',
    ],
    'conversation' => [
        // TCK-2859 (ADR-0114 § 2) — un seul signalement par auteur et par fil.
        'already_reported' => 'Vous avez déjà signalé cette conversation.',
        'participant_not_found' => 'Ce participant ne fait pas partie de la conversation.',
        'participant_required' => 'Il faut au moins un autre participant.',
    ],
    'customer' => [
        'attached_to_open_lease' => 'Ce client est titulaire d\'un bail en attente de signature ou en cours : il ne peut pas être supprimé tant que ce bail est ouvert.',
        'duplicate' => 'Un client de votre agence porte déjà ce numéro ou cette adresse e-mail.',
        // P15.01 (TCK-2351) — inviter le client de la fiche à créer son compte.
        'invite_already_linked' => "Cette fiche est déjà rattachée à un compte : il n'y a personne à inviter.",
        'invite_no_contact' => "Cette fiche n'a pas de coordonnée où envoyer l'invitation : ajoutez une adresse e-mail.",
        'pipeline_stage_invalid' => 'Étape de suivi invalide.',
        // TCK-2591 — l'écart d'une étape proposée qui a changé depuis l'affichage.
        'suggested_stage_stale' => "Cette étape proposée n'est plus d'actualité : rechargez la fiche.",
        // TCK-2874 (ADR-0110 § 8) — défaire le passage en Négociation fait par l'acceptation.
        'stage_undo_unavailable' => "Cette étape a changé depuis l'acceptation : il n'y a plus rien à annuler.",
        'stage_undo_expired' => "Le passage en Négociation ne s'annule que dans les 24 heures qui suivent l'acceptation.",
    ],
    'dashboard' => [
        'invalid_scope' => 'Le périmètre demandé doit être « mine » ou « agency ».',
        // TCK-2791 — `period` des tableaux de bord : une liste fermée.
        // TCK-2865 — `last_12_months` ajouté à la liste.
        'invalid_period' => 'La période demandée doit être « current_month », « last_month » ou « last_12_months ».',
    ],
    'data_export' => [
        'expired' => 'Cet export de données a expiré.',
    ],
    'deposit_refund' => [
        'already_refunded' => 'La caution a déjà été intégralement remboursée pour ce bail.',
        'amount_required' => 'Le montant du remboursement est obligatoire et doit être supérieur à zéro.',
        'exceeds_remaining' => 'Le montant dépasse la caution restante à rembourser.',
        'held_by_landlord' => 'Le bailleur a reçu cette caution : lui seul peut la rendre au locataire.',
        'lease_not_ended' => 'Le bail doit être terminé ou expiré pour rembourser la caution.',
        'no_deposit' => 'Aucun montant de caution à rembourser.',
        'not_collected' => 'Aucune caution n\'a été encaissée pour ce bail : rien n\'est à rembourser.',
        'reason_required' => 'Un motif est obligatoire pour un remboursement partiel.',
    ],
    'document' => [
        // TCK-2770 — l'archive d'un dossier du coffre
        'archive_empty' => 'Ce dossier ne contient aucun document à archiver.',
        'archive_no_readable_file' => 'Aucune pièce de ce dossier n\'a pu être jointe. Déposez-les à nouveau.',
        'archive_too_large' => 'Ce dossier dépasse ce qu\'une archive peut réunir (:max_files documents, :max_mb Mo) : téléchargez ses documents un par un.',
        'archive_unavailable' => 'Les documents de ce dossier ne se téléchargent pas en archive.',
        'archive_render_busy' => 'Le service qui produit les documents est saturé : réessayez dans une minute.',
        'archive_render_failed' => 'Un document de ce dossier n\'a pas pu être produit : l\'archive n\'a pas été créée. Réessayez, ou téléchargez ses documents un par un.',
        // TCK-2812 — le lien signé de l'archive préparée
        'archive_link_invalid' => 'Ce lien de téléchargement n’est pas valide, ou il a expiré.',
        'archive_expired' => 'Cette archive n’est plus disponible : préparez-en une nouvelle.',
        'file_missing' => 'Aucun fichier n\'est joint à ce document.',
        // TCK-2759 (ADR-0099, amendement du 2026-11-12)
        'internal_customer_only' => 'Seul un document de fiche client peut être gardé pour l\'agence.',
        'internal_own_upload' => 'Une pièce déposée par le client lui-même reste visible pour lui.',
        // TCK-2655
        'invalid_target' => 'La cible attendue est « lease:{id} » ou « property:{id} ».',
        'owner_not_found' => 'L\'objet auquel rattacher le document est introuvable.',
        'profile_piece_not_versioned' => 'Une pièce de profil ne se versionne pas : renvoyez-la depuis votre profil.',
        // TCK-2909
        'profile_piece_by_kyc' => "Une pièce d'identité, un RIB ou un NINEA se dépose depuis le parcours des pièces du profil.",
        'pdf_template_missing' => 'Le modèle de document est introuvable.',
        'pdf_uploader_missing' => 'Le document ne peut pas être généré sans auteur.',
        'unsupported_type' => 'Ce type d\'objet ne peut pas porter de document.',
        'verify_forbidden' => 'Seuls les administrateurs peuvent vérifier les documents.',
        // TCK-3429 (P289.05)
        'version_file_missing' => 'Le fichier de cette version est introuvable : elle ne peut pas être restaurée.',
        'version_mismatch' => 'Cette version n\'appartient pas à ce document.',
        'version_not_found' => 'Version introuvable.',
    ],
    'email' => [
        'already_verified' => 'Cette adresse e-mail est déjà vérifiée.',
        'missing' => 'Aucune adresse e-mail n\'est enregistrée sur ce compte.',
        'change_requires_proof' => 'Une adresse e-mail vérifiée ne se remplace pas encore depuis le profil.',
    ],
    'export' => [
        'forbidden' => 'Vous n\'avez pas le droit d\'exporter ces données.',
        'entity_unknown' => 'Export inconnu.',
        // TCK-2866 (ADR-0115) — le fichier gardé d'un export, passé son échéance.
        'file_expired' => 'Ce fichier d\'export a expiré : relancez l\'export.',
    ],
    'failed_job' => [
        'bulk_retry_limit' => 'Trop de tâches en échec pour les relancer en une fois.',
        // TCK-3071 — le rejeu d'une tâche non sûre, refusé sans `force`.
        'replay_unsafe' => 'Ce rejeu peut appliquer une seconde fois un geste d\'argent ou un envoi : confirmez avec « Rejouer quand même ».',
    ],
    'feature_flag' => [
        'unknown' => 'Fonctionnalité inconnue.',
    ],
    'filter' => [
        'identifier_invalid' => 'Le filtre :filter attend un identifiant numérique.',
    ],
    'geo' => [
        'link_unresolved' => 'Ce lien ne mène à aucune position lisible.',
        'merge_into_self' => 'Un quartier ne se fusionne pas avec lui-même.',
        'merge_other_city' => 'Les deux quartiers doivent appartenir à la même ville.',
        'merge_target_inactive' => 'Le quartier cible est refusé ou déjà fusionné.',
        'name_taken' => 'Ce nom est déjà pris dans cette ville.',
        'neighborhood_not_pending' => 'Ce quartier n\'est plus en attente de modération.',
    ],
    'geo_cover' => [
        'attribution_required' => 'Ce fichier exige désormais de créditer son auteur : il ne peut pas servir de photo de quartier.',
        'not_approved' => 'Seul un quartier approuvé, non fusionné, peut recevoir une photo.',
        'source_invalid' => 'Le fichier de Wikimedia n\'est pas une image JPEG, PNG ou WebP de 10 Mo au plus, servie par upload.wikimedia.org.',
        'source_not_found' => 'Ce fichier n\'existe pas sur Wikimedia Commons.',
        'source_unavailable' => 'Wikimedia Commons ne répond pas. Réessayez plus tard, ou envoyez la photo vous-même.',
    ],
    'guarantor' => [
        // TCK-2893
        'attached_to_open_booking' => 'Ce garant est déclaré sur une candidature ou une offre en cours : retirez-le d\'abord de la demande.',
        'attached_to_open_lease' => 'Ce garant est rattaché à un bail en attente de signature ou en cours : détachez-le d\'abord du bail.',
    ],
    // TCK-3071 — relancer les sondes : une fois toutes les 30 s par opérateur.
    'health' => [
        'refresh_throttled' => 'Les sondes viennent d\'être relancées. Réessayez dans :seconds s.',
    ],
    'http' => [
        'bad_gateway' => 'Un service partenaire n\'a pas répondu correctement.',
        'bad_request' => 'La requête est invalide.',
        'client_error' => 'La demande n\'a pas pu aboutir.',
        'conflict' => 'L\'opération entre en conflit avec l\'état actuel.',
        'forbidden' => 'Vous n\'avez pas accès à cette action.',
        'gateway_timeout' => 'Un service partenaire a mis trop de temps à répondre.',
        'gone' => 'Cette ressource n\'est plus disponible.',
        'locked' => 'Cette ressource est verrouillée.',
        'method_not_allowed' => 'Cette méthode n\'est pas autorisée sur cette adresse.',
        'not_acceptable' => 'Le format demandé n\'est pas disponible.',
        'not_found' => 'La ressource demandée est introuvable.',
        'page_expired' => 'La session a expiré. Rechargez la page.',
        'payload_too_large' => 'Le contenu envoyé est trop volumineux.',
        'payment_required' => 'Un paiement est requis.',
        'request_timeout' => 'La requête a pris trop de temps.',
        'server_error' => 'Une erreur est survenue. Réessayez plus tard.',
        'service_unavailable' => 'Le service est momentanément indisponible.',
        'too_many_requests' => 'Trop de tentatives. Réessayez dans quelques instants.',
        'unauthorized' => 'Vous devez être connecté.',
        'unprocessable' => 'La demande ne peut pas être traitée.',
        'unsupported_media_type' => 'Ce type de fichier n\'est pas pris en charge.',
    ],
    'idempotency' => [
        'in_progress' => 'Cette demande est déjà en cours d’envoi. Patientez quelques secondes, puis réessayez.',
        'key_invalid' => 'Cette clé d’envoi n’a pas la forme attendue.',
        'key_reused' => 'Cette demande a déjà été envoyée avec un autre contenu. Rechargez la page, puis renvoyez-la.',
    ],
    'impersonation' => [
        'no_session' => 'Aucune session d\'impersonation n\'est ouverte.',
        'query_refused' => 'Ouvrir ou fermer une impersonation ne prend aucun paramètre dans l\'adresse.',
        'read_only' => 'Lecture seule pendant l\'impersonation : aucune modification n\'est possible.',
        'target_inactive' => 'Ce compte n\'est pas actif : il ne peut pas être consulté en impersonation.',
        'target_operator' => 'Un opérateur de la plateforme ne peut pas être consulté en impersonation.',
        'target_self' => 'Vous ne pouvez pas vous emprunter vous-même.',
    ],
    'integration' => [
        'not_payment' => 'Seule une intégration de paiement a une adresse de notification.',
        'other_agency_forbidden' => 'Vous ne pouvez gérer que les intégrations de votre agence.',
        'provider_retired' => 'Fournisseur retiré : cette intégration ne se teste plus, et ses identifiants ne se remplacent plus.',
    ],
    'inventory' => [
        'already_signed_landlord' => 'Le bailleur a déjà signé cet état des lieux.',
        'already_signed_tenant' => 'Le locataire a déjà signé cet état des lieux.',
        'cannot_dispute' => 'Cet état des lieux ne peut pas être contesté dans son état actuel.',
        'cannot_sign' => 'Cet état des lieux ne peut pas être signé dans son état actuel.',
        'not_draft' => 'Seul un état des lieux en brouillon peut être modifié.',
        'not_draft_submit' => 'Seul un état des lieux en brouillon peut être soumis à signature.',
        'pdf_unsigned' => 'Le PDF est disponible une fois que les deux parties ont signé.',
        'signed_locked' => 'Un état des lieux signé ne peut plus être modifié.',
        'tenant_not_found' => 'Le locataire du bail est introuvable.',
        // TCK-2646 — la sortie ne reprend qu'une entrée signée du bail ou d'un bail qu'il renouvelle.
        'entry_inventory_invalid' => 'Seule une entrée signée de ce bail, ou d\'un bail qu\'il renouvelle, peut être reprise par la sortie.',
        // TCK-2647 — un brouillon garde des éléments sans état ; la soumission les refuse.
        'unqualified_elements' => 'Chaque élément doit avoir un état avant la soumission à signature.',
        // TCK-3553 (ADR-0098) — le retour en brouillon, et les photos lues avant chaque signature.
        'cannot_return_to_draft' => 'Cet état des lieux ne peut plus revenir en brouillon : les deux parties l\'ont signé, ou il n\'attend pas de signature.',
        'photo_missing' => 'Une photo est introuvable (pièce : :rooms). L\'agence doit la remplacer avant toute signature.',
        'photo_missing_unnamed' => 'Une photo de cet état des lieux est introuvable. L\'agence doit la remplacer avant toute signature.',
        'photos_unavailable' => 'Les photos de cet état des lieux ne peuvent pas être lues pour le moment. Réessayez dans quelques minutes.',
    ],
    // TCK-2646 (ADR-0098) — la signature du locataire sur le téléphone de l'agent, par code SMS.
    'inventory_signature' => [
        'code_required' => 'Saisissez le code reçu par le locataire.',
        'code_locked' => 'Trop de codes faux : la signature sur place est bloquée pendant 15 minutes.',
        'invalid_code' => 'Code invalide ou expiré.',
        'resend_too_soon' => 'Un code vient d\'être envoyé : patientez une minute avant d\'en demander un autre.',
        'sms_not_sent' => 'Le code n\'a pas pu partir par SMS : réessayez dans une minute, ou faites signer le locataire depuis son compte.',
        'sms_limit_reached' => 'Trop de codes demandés par SMS en une heure : redemandez-en un dans :minutes min, ou faites signer depuis son propre compte.',
        'tenant_without_phone' => 'Le locataire n\'a pas de compte avec un numéro vérifié : il signe depuis son compte.',
        'tenant_without_account' => 'Le locataire n\'a pas encore de compte : invitez-le depuis sa fiche, il pourra ensuite signer.',
        // TCK-2913 (ADR-0098, amendement A) — le code du bailleur part au numéro vérifié de son compte.
        'landlord_without_phone' => 'Le bailleur n\'a pas de compte avec un numéro vérifié : il signe depuis son compte, ou vous signez pour son compte.',
        'signatory_unavailable' => 'Cette personne ne peut pas signer pour le moment.',
    ],
    'invitation' => [
        // TCK-3857 (ADR-0123, amendement du 2026-12-26) — un lien partagé que le code ne peut pas ouvrir.
        'share_country_not_allowed' => 'Les codes par SMS ne sont pas envoyés vers cet indicatif : ce lien ne pourrait pas être ouvert. Invitez cette personne par e-mail.',
        // TCK-3859 (ADR-0033, amendement du 2026-12-26) — un compte ne naît pas sans voie d'entrée.
        'email_required_for_country' => "Les codes par SMS ne sont pas envoyés vers cet indicatif. Ajoutez l'adresse e-mail de cette personne : l'invitation partira par e-mail.",
        'email_required' => 'Les codes de connexion ne sont pas envoyés vers ce numéro. Donnez une adresse e-mail pour créer votre compte.',
        'email_taken' => "Cette adresse a déjà un compte. Demandez à l'agence de vous y inviter, ou donnez une autre adresse.",
        'already_member' => 'Ce compte est déjà membre de l\'agence sous ce profil : l\'invitation n\'a rien à ajouter.',
        'sms_daily_cap_reached' => 'Le plafond journalier d\'invitations par SMS de l\'agence est atteint. Réessayez demain, ou invitez par e-mail.',
        // TCK-2927 (ADR-0123 § 4) — invitation partagée : le lien ne prouve pas le numéro.
        'code_required' => 'Cette invitation s\'accepte par le code envoyé par SMS au numéro invité.',
        'phone_mismatch' => 'Ce numéro n\'est pas celui qui a reçu l\'invitation.',
        'profile_unavailable' => 'Le profil visé par cette invitation n\'est plus disponible (suspendu ou inactif). Demandez une nouvelle invitation à l\'agence.',
        'service_provider_profile_exists' => 'Ce compte a déjà un profil de prestataire. Demandez à l\'agence de vous inviter à l\'adresse ou au numéro de ce compte : l\'invitation rejoindra alors ce profil.',
        'email_mismatch' => 'L\'email du compte connecté ne correspond pas à celui de l\'invitation.',
        // TCK-3223 (P263.03) — le compte du destinataire est bloqué : le refus ne le nomme pas.
        'recipient_unreachable' => 'Cette personne ne peut pas être jointe pour le moment.',
        'requires_login' => 'Cet email correspond à un compte existant. Veuillez vous connecter pour accepter l\'invitation.',
        'token_accepted' => 'Cette invitation a déjà été acceptée.',
        'token_expired' => 'Cette invitation a expiré.',
        'token_not_found' => 'Cette invitation est introuvable.',
        'token_revoked' => 'Cette invitation a été révoquée.',
        // TCK-3225 (P263.04) — l'émetteur est bloqué : `suspended` à qui la relance, `token_suspended` à l'invité.
        'suspended' => 'Cette invitation est suspendue. Annulez-la, puis envoyez-en une nouvelle.',
        'token_suspended' => 'Cette invitation ne peut pas être acceptée pour le moment. Demandez-en une nouvelle à l\'agence.',
        'token_sent' => 'Cette invitation est encore en attente d\'acceptation.',
        // P15.01 (TCK-2351) — la fiche visée a reçu un autre compte depuis l'envoi.
        'tenant_already_linked' => "Cette fiche a été rattachée à un autre compte depuis l'envoi de l'invitation. Demandez une nouvelle invitation à l'agence.",
    ],
    'invoice' => [
        'amount_too_large' => 'Le montant total de la facture dépasse le maximum enregistrable.',
        'cannot_cancel' => 'Cette facture ne peut pas être annulée dans son état actuel.',
        'cannot_credit' => 'Seule une facture payée puis entièrement remboursée, sans avoir, reçoit un avoir.',
        'cannot_mark_paid' => 'Cette facture ne peut pas être marquée payée dans son état actuel.',
        'cannot_reopen' => 'Seule une facture marquée payée, sans avoir, se remet à payer.',
        'due_date_passed' => 'L\'échéance de la facture est passée. Choisissez-en une nouvelle pour l\'envoyer.',
        'foreign_target' => 'Ce bail ou cette réservation ne relève pas de l\'agence de la facture.',
        'no_duplicate_to_refund' => 'Aucun encaissement ne reste à rembourser sur cette facture.',
        'duplicate_refund_by_platform' => 'Takussan a encaissé cette somme : son remboursement passe par Takussan.',
        'not_draft_send' => 'Seule une facture en brouillon peut être envoyée.',
        'recipient_mismatch' => 'Le destinataire de la facture doit être le client de la réservation ou le locataire du bail.',
        'reopen_paid_out' => 'Cette somme est déjà dans un reversement au bailleur : annulez d\'abord ce reversement.',
        'exit_penalty_in_notice' => 'L\'indemnité de ce départ est encore attendue : renoncez-y depuis la fiche du bail, « Renoncer à l\'indemnité ».',
        'reopen_reconciled' => 'Ce règlement est rapproché de la banque : annulez d\'abord le rapprochement.',
        'reopen_settled_online' => 'Cette facture a été réglée en ligne : son paiement passe par le fournisseur, elle ne se remet pas à payer ici.',
        'status_transition_invalid' => 'Ce changement de statut de la facture n\'est pas autorisé.',
        'target_not_billable' => 'Une réservation annulée, refusée ou expirée, ou un bail non signé, ne se facture pas.',
        'target_not_found' => 'L\'objet à facturer est introuvable.',
        'unsupported_target' => 'Ce type d\'objet ne peut pas être facturé.',
    ],
    'kyc' => [
        'document_file_missing' => 'Le fichier de cette pièce est introuvable.',
        'documents_missing' => 'Pièces KYC manquantes : :missing.',
        'locked' => 'Un dossier KYC vérifié est verrouillé.',
        'not_reopenable' => 'Seul un dossier KYC vérifié peut être rouvert.',
        'not_transitionable' => 'Seul un dossier KYC soumis peut être instruit.',
        'unknown_document_type' => 'Type de pièce KYC inconnu.',
        // TCK-3080 — « Prévenir l'agence » d'une échéance KYC, à la main.
        'remind_too_soon' => 'L\'agence a déjà été prévenue il y a moins de 24 heures.',
        'remind_without_expiry' => 'Ce dossier n\'a pas d\'échéance : il n\'y a rien à rappeler.',
    ],
    'lead' => [
        'already_converted' => 'Cette demande a déjà été convertie en fiche client.',
        'contact_unavailable' => 'Ce bien n\'a plus de contact joignable pour le moment. Votre demande n\'a pas été envoyée.',
        'not_convertible' => 'Seule une demande déposée par le formulaire peut devenir une fiche client.',
        // TCK-2884 — « Annuler » un traitement sur une demande non traitée.
        'not_handled' => 'Cette demande n\'est pas marquée traitée : il n\'y a rien à annuler.',
        'without_agency' => 'Cette demande n\'est rattachée à aucune agence : elle ne peut pas devenir une fiche client.',
    ],
    'lease' => [
        'exit_penalty_not_due' => 'Aucune indemnité de départ n\'est à payer sur ce bail.',
        'exit_penalty_paid' => 'L\'indemnité de départ est déjà réglée : on ne peut plus y renoncer.',
        'commission_forbidden' => 'Seul le personnel de l\'agence autorisé à ouvrir des baux fixe la commission et le négociateur.',
        'commission_locked' => 'La commission et le négociateur se fixent sur un bail en brouillon : une fois activé, sa commission est déjà répartie.',
        'console_end_not_open' => 'La console ne met fin qu\'au bail en cours d\'un hôte particulier bloqué, quand personne d\'autre ne peut agir du côté du bailleur.', // P345.02
        'currency_mismatch' => 'Le bail doit être dans la devise de l\'agence.',
        'guarantor_already_attached' => 'Ce garant est déjà rattaché au bail.',
        // TCK-607 (n3) — ADR-0042, amendement du 2026-11-16.
        'guarantors_frozen' => 'Les garants d\'un bail signé sont figés : seul un bail renouvelé qui n\'a encore aucun garant peut en recevoir un.',
        'max_guarantors' => 'Un bail ne peut pas avoir plus de 3 garants.',
        'not_activatable' => 'Seul un bail en brouillon ou en attente de signature peut être activé.',
        'not_active_schedule' => 'Seul un bail actif peut générer un échéancier.',
        'not_draft_activate' => 'Seul un bail en brouillon peut être activé.',
        // TCK-2764 — abandonner un brouillon jamais envoyé en signature.
        'not_draft_abandon' => 'Seul un bail en brouillon, jamais envoyé en signature, s\'abandonne : un bail envoyé ou en vigueur se résilie.',
        'abandon_has_payments' => 'Une échéance de ce brouillon est saisie : de l\'argent saisi ne disparaît pas avec un brouillon. Annulez-la, puis abandonnez le brouillon.',
        // TCK-2764 4a — seul un état des lieux engagé retient le brouillon ; un brouillon d'état des lieux part avec lui.
        'abandon_has_inventory' => 'Un état des lieux engagé — envoyé en signature, signé ou contesté — est établi sur ce brouillon : il ne disparaît pas avec lui. Ce brouillon ne peut donc pas être abandonné.',
        'not_found' => 'Bail introuvable.',
        // ADR-0148 (TCK-3479)
        'own_tenant' => 'Vous êtes le locataire de ce bail : un autre membre de l\'agence doit l\'établir.',
        'property_already_leased' => 'Un autre bail est en cours sur ce bien à ces dates : celui-ci ne peut pas prendre effet. Changez ses dates, ou attendez la fin de l\'autre bail.',
        // ADR-0148, amendement du 2026-12-25 (TCK-3610)
        'property_already_sold' => 'Une vente de ce bien est déjà signée : celle-ci ne peut pas prendre effet. Annulez d\'abord l\'autre vente si elle n\'aboutit pas.',
        // TCK-3774 (P326.03) — annuler une rupture quand un autre contrat a pris la place.
        'notice_cancel_property_leased' => 'Un nouveau bail a été signé sur ce bien depuis le préavis : le départ ne s\'annule plus.',
        'notice_cancel_property_sold' => 'Une autre vente de ce bien a été signée depuis : cette annulation ne se reprend plus.',
        'rent_review_above_contract_cap' => 'Le contrat signé plafonne la révision du loyer à :max % : ce plafond ne se force pas. Passez par un renouvellement ou un avenant signé.',
        'renewal_overlaps_paid_schedule' => 'Une échéance du bail en cours, dans la période que le renouvellement reprend, est déjà réglée ou en cours de règlement : le renouvellement ne l\'annule pas. Faites commencer le renouvellement après elle ; si elle a été marquée payée par erreur, annulez d\'abord cet encaissement. Un renouvellement déjà en attente de signature se résilie, puis s\'en crée un autre.',
        'termination_overlaps_paid_schedule' => 'Une échéance de loyer postérieure à la date de sortie est déjà réglée ou en cours de règlement : la résiliation ne l\'annule pas. Remboursez-la, puis résiliez.',
        'renewal_parent_not_renewable' => 'Le bail renouvelé n\'est plus en cours (préavis ou résiliation) : ce renouvellement ne peut plus prendre effet. Résiliez-le, puis créez-en un autre si besoin.',
        // TCK-2753 (r0) — un bail échu ne se renouvelle ni sur un bien supprimé, ni au nom d'un bailleur parti.
        'renewal_property_deleted' => 'Le bien de ce bail a été supprimé : le bail ne se renouvelle plus. Créez un nouveau bail sur un bien de l\'agence.',
        'renewal_owner_departed' => 'Le propriétaire de ce bail a quitté l\'agence, ou son accès est suspendu : le bail ne se renouvelle plus à son nom.',
        // TCK-3778 (P326.05, ADR-0151).
        'sale_not_renewable' => 'Une vente ne se renouvelle pas. Pour la corriger, annulez-la, puis refaites un contrat.',
        // ADR-0152 § 5 (TCK-3758)
        'month_not_missing' => 'L\'un de ces mois n\'est pas signalé sans loyer, ou son loyer vient d\'être émis : relisez le bail.',
        'schedule_exists' => 'L\'échéancier a déjà été généré.',
        // ADR-0152 (TCK-3756)
        'settled_month_out_of_range' => 'Le dernier mois réglé doit être compris entre :from et :to, au format AAAA-MM, ou « none » si aucun ne l\'est.',
        'terms_locked' => 'Ces conditions ne se modifient plus une fois le bail envoyé à la signature ou signé : établissez un avenant ou un nouveau bail.',
        // TCK-3622 (P304.07)
        'rent_required' => 'Indiquez un loyer mensuel supérieur à 0.',
        'sale_price_required' => 'Indiquez un prix de vente supérieur à 0.',
        // TCK-3772 (P326.02, ADR-0151 § 2)
        // TCK-4092 (P392.01, P392.03)
        'seasonal_end_required' => 'Indiquez la date de fin : une location saisonnière en a toujours une.',
        'tenant_is_landlord' => 'Le locataire et le bailleur de ce bail sont la même personne.',
        'guarantor_is_tenant' => 'Le locataire ne peut pas être son propre garant.',
        'sale_without_end_date' => 'Une vente n\'a pas de date de fin.',
        // P48.03 (TCK-2352) — le bail tiré d'une réservation.
        // TCK-3697 (P309.04)
        'tenant_unavailable' => 'Cette fiche client n\'appartient pas à l\'agence du bien, ou vous n\'y avez pas accès.',
        'tenant_not_booking_customer' => "Le locataire d'un bail tiré d'une réservation est le client de cette réservation.",
        'booking_closed' => 'Cette demande est close (annulée, refusée ou expirée) : le contrat peut se créer sans elle.',
        // TCK-3783 (P327.09)
        'property_closed' => 'Ce bien est archivé ou vendu : ce contrat ne peut pas être conclu. Remettez d\'abord le bien en ligne.',
    ],
    'lease_signature' => [
        'already_signed' => 'Vous avez déjà signé ce contrat.',
        'code_locked' => 'Trop de codes faux : la signature est bloquée pendant 15 minutes.',
        'contract_missing' => 'Le contrat figé de ce bail est introuvable : la signature est suspendue. Contactez le support.',
        // TCK-3431 (P289.06)
        'contract_unavailable' => 'Le contrat ne peut pas être lu pour le moment. Réessayez dans quelques minutes.',
        'invalid_code' => 'Code invalide ou expiré.',
        'not_requestable' => 'Seul un bail en brouillon ou en attente de signature peut être soumis à signature.',
        'not_requested' => 'Aucun contrat n\'attend de signature : la demande doit d\'abord être lancée.',
        // TCK-3255 (P267.05, décision du porteur)
        'property_deleted' => 'Le bien de ce bail a été supprimé : le bail ne peut plus être envoyé en signature. Créez un nouveau bail sur un bien de l\'agence.',
        'resend_too_soon' => 'Un code vient d\'être envoyé : patientez une minute avant d\'en demander un autre.',
        'seasonal_without_end' => "Ce bail saisonnier n'a pas de date de fin : ajoutez-la avant de l'envoyer en signature.",
        'terms_changed' => 'Le bail a été modifié pendant la préparation du contrat : rien n\'a été figé. Relancez la demande de signature.',
        'term_over' => 'La date de fin de ce bail est passée : il ne se signe plus ici. Corrigez ses dates, ou enregistrez le contrat déjà signé sur papier.', // P359.03
        'sms_not_sent' => 'Le code n\'a pas pu partir par SMS : réessayez dans une minute, ou contactez le support.',
        'sms_limit_reached' => 'Trop de codes demandés par SMS en une heure : redemandez-en un dans :minutes min.',
        'no_destination' => 'Aucun moyen de vous envoyer le code : vérifiez votre numéro de téléphone depuis votre profil, puis réessayez.',
        'tenant_without_account' => 'Le locataire de ce bail n\'a pas de compte : signez sur papier et joignez le contrat numérisé.',
        'tenant_without_name' => 'Le locataire de ce bail n\'a pas de nom : complétez sa fiche (prénom et nom), puis relancez la demande de signature.',
    ],
    'lease_payment' => [
        'not_a_sale' => 'Seule une vente reçoit une part de son prix.', // TCK-4062
        'exceeds_sale_price' => 'Ce montant dépasse ce qui reste à recevoir sur le prix de vente.',
        'cancelled' => 'Cette échéance a été annulée : elle n\'est plus due et ne s\'encaisse pas.',
        'cannot_mark_paid' => 'Seule une échéance en attente, en retard ou partiellement payée peut être marquée payée.',
        'cannot_write_off' => 'Seul un loyer ou des charges encore dus, dont rien n\'a été encaissé, s\'abandonnent.', // P345.04
        // P349.01 — annuler un encaissement : chaque refus dit quoi défaire.
        'annul_not_paid' => 'Seul un encaissement enregistré sur une échéance payée s\'annule.',
        'annul_settled_online' => 'Cette échéance a été réglée en ligne : son paiement passe par le fournisseur, il ne s\'annule pas ici.',
        'annul_reconciled' => 'Cet encaissement est rapproché de la banque : annulez d\'abord le rapprochement.',
        'annul_deposit_refunded' => 'Cette caution a déjà été restituée, en tout ou en partie : son encaissement ne s\'annule plus.',
        'annul_in_payout' => 'Cet encaissement est dans le reversement :reference, pas encore versé : annulez d\'abord ce reversement.',
        'annul_late_fee_not_paid' => 'Seule une pénalité enregistrée comme réglée s\'annule.',
        'annul_late_fee_settled_online' => 'Cette pénalité a été réglée en ligne : son paiement passe par le fournisseur, il ne s\'annule pas ici.',
        'deposit_refund_paid_by_payout' => 'Une caution rendue se règle par son reversement, jamais à la main.',
        'late_fee_not_due' => 'Aucune pénalité de retard ne reste due sur cette échéance.',
        'lease_not_active' => 'Seul un bail actif ou en préavis reçoit une ligne de paiement.',
        'no_duplicate_to_refund' => 'Aucun doublon d\'encaissement ne reste à rembourser sur cette échéance.',
        'duplicate_refund_by_platform' => 'Takussan a encaissé cette somme : son remboursement passe par Takussan.',
        'not_overdue' => 'Seule une échéance due, non soldée et échue se relance.',
        'receipt_not_a_payment' => 'Une caution rendue n\'est pas un paiement du locataire : elle n\'a pas de quittance.',
        'receipt_unpaid' => 'La quittance n\'est délivrée que pour un loyer acquitté.',
        'type_from_schedule' => 'Un loyer ou une caution naît de l\'échéancier du bail : cette saisie ne prend que les charges, régularisations et pénalités.',
    ],
    'mail' => [
        'invitation_not_sent' => 'L\'e-mail d\'invitation n\'a pas pu être envoyé.',
        'password_reset_not_sent' => 'L\'e-mail de réinitialisation du mot de passe n\'a pas pu être envoyé.',
    ],
    'maintenance' => [
        // TCK-2652
        'accept_after_completion' => 'Les travaux sont terminés : l\'intervention ne s\'accepte plus.',
        'actual_cost_needs_owner' => 'Ce coût dépasse le plafond de travaux du bailleur et ce qu\'il a approuvé : seul le bailleur peut l\'inscrire.',
        'already_accepted' => 'L\'intervention est déjà acceptée.',
        'amount_too_large' => 'Ce montant, arrondi à l\'unité de la devise, dépasse le maximum enregistrable.',
        'before_photos_requires_acceptance' => 'Les photos « avant » sont réservées au prestataire qui a accepté l\'intervention.',
        'collaboration_ended_by_provider' => 'Ce prestataire a mis fin à la collaboration : envoyez-lui une invitation, qu\'il devra accepter.',
        'collaboration_transition' => 'Ce changement de statut de collaboration n\'est pas permis.',
        'cost_ambiguous' => 'Indiquez le coût ou le coût réel, pas les deux.',
        'decline_after_accept' => 'L\'intervention a déjà été acceptée ou démarrée : elle ne se refuse plus.',
        'dedicated_endpoint' => 'Ce changement de statut passe par son propre geste, pas par le statut générique.',
        'in_progress' => 'Maintenance en cours. Réessayez dans quelques instants.',
        'no_longer_assigned' => 'Cette intervention a été confiée à un autre prestataire : elle ne s\'accepte plus en votre nom.',
        'photos_closed' => 'Impossible d\'ajouter des photos à une demande clôturée ou annulée.',
        // TCK-2911 (ADR-0120 § 3).
        'quote_alternatives_full' => 'Une intervention compte au plus :max devis concurrents.',
        'quote_amount_too_large' => 'Le montant total du devis dépasse le maximum enregistrable.',
        'quote_expired' => 'Ce devis n\'est plus valable : sa date de validité est passée.',
        'reassign_after_completion' => 'Les travaux sont terminés : l\'intervention ne se réassigne plus.',
        // TCK-4044
        'schedule_changed_since_read' => 'La date du passage a changé. Relisez-la avant d\'accepter.',
        'slot_passed' => 'Le passage prévu est passé. Proposez un nouveau créneau pour accepter.', // P359.01
        'status_transition_invalid' => 'Ce changement de statut de l\'intervention n\'est pas autorisé.',
        'terminal_request' => 'Une demande clôturée ou annulée ne se modifie plus.',
        // TCK-2786
        'not_awaiting_owner' => 'Cette intervention n\'attend pas la décision du bailleur : il n\'y a rien à lui rappeler.',
        'owner_reminder_too_soon' => 'Le bailleur a été relancé il y a moins de 24 heures. Vous pourrez le relancer à partir de :available_at.',
        'owner_unavailable' => 'Le bailleur de ce bien est parti, suspendu ou injoignable : il ne peut pas être relancé.',
        'works_started' => 'Les travaux ont commencé : la décision sur le devis ne se reprend plus.',
    ],
    'media' => [
        'file_rejected' => 'Ce fichier ne peut pas être ajouté : vérifiez sa taille et son format.',
        'photo_storage_failed' => 'Cette photo n\'a pas pu être enregistrée. Réessayez dans un moment.',
        'photo_unprocessable' => 'Cette image ne peut pas être traitée. Vérifiez le fichier puis réessayez.',
        'unsupported_target' => 'Cet objet ne peut pas porter de médias.',
    ],
    'message' => [
        'no_recipient' => 'Aucun destinataire disponible.',
        'self' => 'Vous ne pouvez pas vous écrire à vous-même.',
    ],
    'messaging' => [
        'admin_only' => 'Seul un admin peut effectuer cette action.',
        // TCK-2965 (ADR-0128 § 6) — la note d'équipe refusée en 422 (`ConversationWriter`).
        'team_note_not_staff' => "Seul le personnel de l'agence de cette conversation peut écrire une note d'équipe.",
        'team_note_no_agency' => "Cette conversation n'est rattachée à aucune agence : elle ne peut pas porter de note d'équipe.",
        'team_note_type' => "Une note d'équipe ne peut être qu'un texte, une note vocale ou une pièce jointe.",
        // TCK-2966 (ADR-0128 § 6) — une @mention refusée en 422.
        'mention_not_reader' => 'Vous ne pouvez mentionner que les personnes qui liront ce message.',
        'mention_type' => "Seuls un texte et une note vocale peuvent mentionner quelqu'un.",
        // TCK-2967 (ADR-0128 § 7) — confier un fil, refusé en 422 (`ConversationPilotageController::assign`).
        'assignee_thread_type' => "Seule une salle ou un groupe se confie à une personne de l'agence. Le fil d'un prospect suit le contact principal du bien.",
        'assignee_author_not_staff' => "Seul le personnel de l'agence de cette conversation peut la confier.",
        'assignee_not_staff' => "Cette conversation ne se confie qu'à une personne du personnel de l'agence qui y participe.",
    ],
    'moderation' => [
        'item_id_invalid' => 'Élément de modération invalide.',
        'already_decided' => 'Cet élément a déjà été traité.',
        'claim_not_held' => 'Vous ne tenez pas cet élément.',
        'concurrent_decision' => 'Un autre modérateur agit sur la même annonce : rechargez la file, puis réessayez.',
        'claimed_by_other' => 'Un autre modérateur traite cet élément.',
        'decision_invalid_for_type' => 'Cette décision n\'est pas possible pour ce type d\'élément.',
        'platform_hold' => 'Cette annonce a été retirée par la plateforme : seule la plateforme peut la remettre en ligne.',
        // TCK-3053 — « Retirer du site… » sur un bien déjà verrouillé.
        'platform_hold_exists' => 'Cette annonce est déjà retirée par la plateforme : son verrou se lève par la file de modération.',
    ],
    'onboarding' => [
        'agent_not_owner' => 'Vous n\'avez pas accès à ce profil agent.',
        'auto_space_disabled' => "La création automatique de l'espace est désactivée : passez par l'assistant.",
        'checklist_item_unknown' => 'Étape inconnue.',
        'checklist_not_found' => 'Aucune liste d\'étapes pour ce bail.',
        'owner_not_owner' => 'Vous n\'avez pas accès à ce profil propriétaire.',
        'service_provider_not_owner' => 'Vous ne pouvez pas modifier ce profil prestataire.',
        'service_provider_suspended' => "Ce profil prestataire est suspendu : la fin d'inscription ne le réactive pas.",
    ],
    'owner' => [
        'already_departed' => 'Ce propriétaire a déjà quitté l\'agence.',
        'departure_draft' => 'Ce propriétaire n\'a pas encore rejoint l\'agence : révoquez son invitation plutôt.',
        'departure_individual' => 'Dans une agence individuelle, l\'hôte est aussi le propriétaire : il ne peut pas être retiré de sa propre agence.',
        'departure_not_empty' => 'Ce propriétaire ne peut pas quitter l\'agence tant qu\'il y a des biens, des baux en cours ou de l\'argent qui lui est dû.',
        'departure_self' => 'Vous ne pouvez pas retirer votre propre profil de propriétaire : un autre administrateur doit le faire.',
        'invite_departed' => 'Ce propriétaire a quitté l\'agence : il ne peut pas y être invité de nouveau.',
        // TCK-2753 (r2) — le dossier d'un bailleur parti ou suspendu est figé.
        'profile_read_only' => 'Ce profil de propriétaire n\'est plus actif dans l\'agence (départ ou suspension) : son dossier ne se modifie plus.',
    ],
    'password_reset' => [
        'invalid_link' => 'Ce lien de réinitialisation est invalide ou a expiré. Demandez-en un nouveau.',
    ],
    'payment' => [
        'amount_not_positive' => 'Le montant à payer doit être positif.',
        'amount_short' => 'Le montant reçu est inférieur au montant attendu.',
        'amount_unresolved' => 'Le montant à payer n\'a pas pu être déterminé.',
        'checkout_in_progress' => 'Un paiement en ligne est en cours sur cette échéance : réessayez dans quelques minutes.',
        'currency_mismatch' => 'La devise du paiement reçu ne correspond pas à celle du paiement demandé.',
        'currency_unsupported' => 'Le prestataire :provider n\'accepte pas la devise :currency.',
        'failed_checkout_still_open' => 'Votre premier paiement n\'a pas abouti, mais il est peut-être encore en cours. Reprenez-le avec le même moyen de paiement, ou réessayez dans quelques minutes.',
        'xof_requires_local_provider' => 'Lemon Squeezy n\'accepte pas le XOF : utilisez Wave ou Orange Money pour un paiement en XOF.',
        'filter_days_late_invalid' => 'Filtre de jours de retard invalide : un entier positif ou nul est attendu.',
        'filter_entity_invalid' => 'Filtre de type d\'objet invalide.',
        'agency_forbidden' => 'Vous ne pouvez pas lire les paiements de cette agence.',
        'filter_id_invalid' => 'Filtre d\'identifiant invalide.',
        'filter_payment_method_invalid' => 'Filtre de moyen de paiement invalide.',
        'filter_status_invalid' => 'Filtre de statut invalide.',
        'integration_agency_missing' => 'L\'intégration de paiement ne correspond à aucune agence.',
        'integration_credential_missing' => 'L\'intégration de paiement est incomplète : un identifiant manque.',
        'integration_missing' => 'Aucune intégration de paiement active pour ce prestataire.',
        // TCK-2778 — le lien de la pénalité seule, pour une agence qui ne l'encaisse pas en ligne.
        'late_fee_not_collected_online' => 'Votre agence n\'encaisse pas ses pénalités de retard en ligne : relancez sans lien, la pénalité se règle à l\'agence.',
        'not_payable' => 'Ce paiement n\'est plus payable en ligne : il est déjà réglé, remboursé ou sans montant dû.',
        'paid_amount_invalid' => 'Le montant payé ne peut pas être négatif.',
        'provider_failed' => 'Le prestataire de paiement :provider n\'a pas pu traiter la demande.',
        'provider_invalid_response' => 'Le prestataire de paiement a renvoyé une réponse invalide.',
        'provider_unknown' => 'Prestataire de paiement inconnu.',
        'provider_unsupported' => 'Ce prestataire de paiement n\'est pas pris en charge.',
        'refund_amount_invalid' => 'Le montant remboursé doit être compris entre 0 et le montant du paiement.',
        'status_transition_invalid' => 'Ce changement de statut du paiement n\'est pas autorisé.',
        'type_unknown' => 'Type de paiement inconnu.',
        'webhook_endpoint_missing' => 'L\'intégration de paiement n\'a pas d\'adresse de notification : régénérez-la.',
        'provider_not_available' => 'Le paiement par :provider n\'est pas disponible pour ce règlement.',
        'provider_unavailable' => 'Le prestataire de paiement ne répond pas. Réessayez dans quelques minutes.',
        'integration_misconfigured' => 'Le paiement en ligne est mal configuré pour ce prestataire. Contactez votre agence.',
    ],
    'payout' => [
        // TCK-2909
        'notice_unavailable' => 'Seul un reversement au bailleur, versé, a un avis de versement.',
        // TCK-2863
        'bank_statement_bank_only' => 'Un relevé d\'identité bancaire ne s\'envoie que pour un compte bancaire.',
        'agency_required' => 'Un reversement s\'émet au nom d\'une agence.',
        'already_paid_out' => 'Une des pièces citées est déjà reversée.',
        'amount_changed_since_approval' => 'Le montant a changé depuis l\'approbation : faites-le approuver à nouveau.',
        'destination_changed_since_approval' => 'La destination n\'est plus celle qui a été approuvée : faites approuver à nouveau ce reversement.',
        'verifier_cannot_pay_yet' => 'Vous avez vérifié cette destination il y a moins de 24 heures : un autre membre doit effectuer ce paiement.',
        'approver_verified_destination_recently' => 'Vous avez vérifié cette destination il y a moins de 24 heures : un autre approbateur doit la fixer, ou approuvez sans la citer.',
        'threshold_needs_second_approver' => 'Le seuil ne s\'assouplit qu\'avec un second approbateur : votre agence n\'en a qu\'un.',
        'no_pending_threshold_change' => 'Aucune modification du seuil n\'attend de confirmation.',
        'threshold_request_expired' => 'La demande de relâchement du seuil a expiré : elle doit être refaite.',
        'threshold_request_changed' => 'La demande de relâchement a changé depuis votre lecture : relisez-la avant de confirmer.',
        'awaiting_approval' => 'Ce reversement attend son approbation.',
        // TCK-4012
        'clawback_held' => 'Un reversement pas encore versé porte une part de cette reprise : attendez son versement, ou annulez-le.',
        'clawback_not_due' => 'Cette reprise n\'est plus due.',
        'cannot_cancel' => 'Ce reversement ne peut pas être annulé dans son état actuel.',
        'cannot_fail' => 'Ce reversement ne peut pas être marqué en échec dans son état actuel.',
        'cannot_process' => 'Ce reversement ne peut pas être marqué effectué dans son état actuel.',
        'failure_reason_required' => 'Indiquez le motif de l\'échec.',
        'items_changed' => 'Une pièce de ce reversement n\'est plus payée depuis sa préparation : annulez-le, puis préparez-le à nouveau.',
        'issuer_forbidden' => 'Seuls les membres de l\'agence ou les administrateurs peuvent émettre un reversement.',
        'landlord_not_in_agency' => 'Ce bailleur n\'appartient pas à votre agence.',
        'individual_third_party' => 'Une agence individuelle ne reverse qu\'à son hôte : un tiers est payé par la plateforme.',
        'mixed_currencies' => 'Un reversement ne mélange pas deux devises.',
        // P283.03 (TCK-3481)
        'net_changed' => 'Le montant a changé depuis votre lecture : relisez le calcul avant de créer le reversement.',
        'net_negative' => 'Le montant net ne peut pas être négatif.',
        'not_awaiting_approval' => 'Ce reversement n\'attend pas d\'approbation.',
        'payment_method_required' => 'Indiquez le moyen de paiement.',
        'reference_required' => 'La référence de la transaction est obligatoire hors espèces.',
        'status_transition_invalid' => 'Ce changement de statut du reversement n\'est pas autorisé.',
        'threshold_needs_two_approvers' => 'Le seuil d\'approbation exige au moins deux membres actifs habilités à approuver.',
        'unverified_destination' => 'Ce reversement ne part que vers une destination vérifiée du bénéficiaire, du moyen choisi.',
    ],
    // TCK-3602 (P296.06) — « Comptes connectés ».
    'linked_accounts' => [
        'proof_invalid' => 'Mot de passe ou code incorrect. Rien n\'a changé.',
        'two_factor_invalid' => 'Saisissez le code de votre application de double authentification.',
        'password_expected' => 'Confirmez avec votre mot de passe.',
        'no_channel' => 'Ajoutez d\'abord une adresse e-mail ou un numéro à votre profil : nous y enverrons le code.',
        'taken' => 'Ce compte est déjà lié à un autre compte Takussan.',
        'already_linked' => 'Un compte de ce fournisseur est déjà lié. Détachez-le d\'abord.',
        'last_way_in' => 'C\'est votre seule façon d\'entrer. Vérifiez d\'abord un numéro, ou choisissez un mot de passe.',
    ],
    'phone' => [
        'taken' => 'Ce numéro est déjà vérifié sur un autre compte.',
        'already_verified' => 'Ce numéro est déjà vérifié.',
        'code_invalid' => 'Code de vérification invalide ou expiré.',
        'missing' => 'Aucun numéro de téléphone n\'est enregistré.',
        'resend_too_soon' => 'Un code vient de partir. Vous pourrez en demander un autre dans :seconds s.',
        'send_limit' => 'Trop de codes demandés pour ce numéro. Réessayez dans :minutes min.',
        // P15.05 (TCK-783) — aucun fournisseur n'a accepté le SMS du code.
        'sms_undelivered' => 'Le SMS portant votre code n\'a pas pu être envoyé. Réessayez dans une minute.',
        'send_limit_day' => 'Trop de codes demandés aujourd\'hui pour ce numéro. Réessayez dans :hours h.',
        'change_requires_proof' => 'Pour remplacer un numéro vérifié, confirmez d\'abord que vous le détenez : code reçu sur ce numéro, ou mot de passe.',
        'no_verified_number' => 'Aucun numéro vérifié n\'est enregistré sur ce compte.',
    ],
    // TCK-3027 (ADR-0141 § 5) — les textes d'un lieu dans la console super-admin.
    'place_text' => [
        'already_published' => 'Ce texte est déjà publié.',
        'changed' => 'Ce texte a changé depuis que vous l\'avez ouvert : rechargez-le, relisez-le, puis publiez.',
        'draft_invalid' => 'Le brouillon rédigé ne respecte pas le format des textes de lieu : rien n\'a été enregistré. Redemandez-en un.',
        'draft_refused' => 'La rédaction par l\'IA est indisponible pour le moment (coupée ou plafond du jour atteint).',
        'draft_unavailable' => 'Aucun modèle n\'a pu rédiger le brouillon. Réessayez dans quelques instants.',
        'markdown_code' => 'Ni bloc de code ni tableau : le texte d\'un lieu n\'admet que titres, paragraphes, listes et liens internes.',
        'markdown_external_link' => 'Un lien doit mener à une page du site (commencer par « / »).',
        'markdown_heading' => 'Seuls les titres de niveau 2 (##) et 3 (###) sont admis.',
        'markdown_html' => 'Le texte ne peut pas contenir de HTML.',
        'markdown_image' => 'Le texte ne peut pas contenir d\'image.',
        'not_found' => 'Ce lieu n\'a pas encore de texte dans cette langue.',
        'not_published' => 'Ce texte n\'est pas publié.',
        'place_not_eligible' => 'Seul un quartier approuvé, non fusionné, a une page et peut recevoir un texte.',
    ],
    'plan' => [
        'in_use' => 'Cette offre est utilisée par des abonnements d\'agence.',
        'upgrade_offer_missing' => 'L\'offre du passage en pro n\'est pas disponible pour le moment.',
    ],
    'platform' => [
        'ability_missing' => 'Votre niveau d\'opérateur ne permet pas ce geste.',
        'last_super_admin' => 'Le dernier super-administrateur actif ne peut pas être retiré.',
        // TCK-3081 — changer le niveau d'un opérateur (ADR-0047, amendement du 2026-12-03).
        'operator_level_unchanged' => 'Cet opérateur a déjà ce niveau.',
        'operator_not_found' => 'Ce compte n\'est pas un opérateur actif.',
        // TCK-3081 — jamais son propre niveau.
        'operator_self_level' => 'Vous ne pouvez pas changer votre propre niveau.',
        'operator_self_revoke' => 'Vous ne pouvez pas retirer votre propre accès.',
        'revoke_operator_first' => 'Ce compte est celui d\'un opérateur plateforme : retirez-le d\'abord des opérateurs.',
        'target_is_operator' => 'Seul un super-administrateur peut agir sur le compte d\'un opérateur.',
    ],
    'platform_payout' => [
        'agency_frozen' => 'Cette agence n\'est pas active : ses reversements sont gelés.',
        // TCK-3471 (P293.09) — le super-admin membre de l'agence payée, même suspendu.
        'agency_member' => 'Vous êtes membre de cette agence : une autre personne doit le faire.',
        'agency_unverified' => 'Une agence non vérifiée ne peut pas être payée.',
        'already_exists' => 'Un reversement existe déjà pour cette période.',
        'items_changed' => 'Une ligne de ce reversement n\'est plus payée depuis la clôture : annulez-le, puis clôturez à nouveau la période.',
        'status_transition_invalid' => 'Ce changement de statut du reversement plateforme n\'est pas autorisé.',
        // TCK-3043 — la clôture confirmée sur un aperçu dont le plan a changé (409).
        'preview_stale' => 'Les montants ou les lignes de cette clôture ont changé depuis l\'aperçu : relisez-le avant de clôturer.',
    ],
    'privacy' => [
        'request_closed' => 'Cette demande est close : enregistrez-en une nouvelle.',
        'request_linked_pending' => 'Cette demande suit son cours dans l\'application, qui la répondra : elle ne se clôt pas à la main.',
        // TCK-3089 — « Rattacher un compte » : une demande ne change pas de compte une fois rattachée.
        'request_already_linked' => 'Cette demande est déjà rattachée à un compte.',
    ],
    // TCK-3081 — lier un export à une demande de droits.
    'privacy_request' => [
        'not_linkable' => 'Cette demande ne peut pas recevoir cet export : elle doit être ouverte, du même compte, d\'accès ou de portabilité.',
    ],
    'profile' => [
        'no_longer_active' => 'Votre accès à cet espace a pris fin. Rien n\'a été enregistré.',
        'not_accessible' => 'Ce profil ne vous est pas accessible.',
    ],
    'property' => [
        'advertiser_opted_out' => 'Cet annonceur a demandé le retrait de ses annonces.',
        'cannot_publish' => 'Les biens vendus ou loués ne peuvent pas être publiés.',
        'cannot_unpublish' => 'Seuls les biens disponibles peuvent être dépubliés.',
        'collaborator_exists' => 'Ce collaborateur est déjà ajouté à ce bien.',
        'commission_share_forbidden' => 'Seul le personnel de l\'agence autorisé à ouvrir des baux fixe la part de commission d\'un collaborateur.',
        'collaborator_not_found' => 'Ce collaborateur ne fait pas partie de ce bien.',
        'has_open_lease' => 'Ce bien porte un bail en cours ou en signature : il ne peut pas être supprimé, ni archivé s\'il s\'agit d\'une location.',
        'has_confirmed_booking' => 'Ce bien porte une réservation confirmée : annulez-la avant de supprimer le bien.',
        'has_upcoming_visit' => 'Ce bien porte une visite à venir : annulez-la avant de supprimer le bien.',
        'mandate_not_duplicable' => 'Ce bien est publié sous mandat : il ne peut pas être copié.',
        'not_found' => 'Bien introuvable.',
        'not_pending_moderation' => 'Le bien n\'est pas en attente de modération.',
        'owner_designation_forbidden' => 'Le bailleur ne se désigne pas ici : seul le personnel d\'une agence standard saisit un bien au nom d\'un de ses bailleurs.',
        'owner_not_in_agency' => 'Le bailleur choisi n\'est pas un bailleur actif de l\'agence du bien.',
        'parent_owner_mismatch' => 'Un lot appartient au bailleur du bien qui le contient : ce lot a un autre titulaire.',
        'owner_transfer_forbidden' => 'Ce bien ne change pas de titulaire : il appartient déjà à un bailleur de l\'agence, et un bien ne se retire pas à son bailleur.',
        'pending_owner_not_invited' => 'Ce bailleur n\'est pas une invitation en cours de l\'agence du bien : invitez-le d\'abord, ou choisissez un bailleur inscrit.',
        'primary_not_eligible' => 'Seul un agent actif de l\'agence du bien peut en être l\'agent principal.',
        'primary_requires_agent' => 'Seul un collaborateur de rôle agent peut être l\'agent principal du bien.',
        'publish_contact_incomplete' => "Pour publier, le contact du bien doit avoir un prénom et un numéro vérifié, et les conditions d'utilisation doivent être acceptées.",
        'responsible_agent_co_owner' => 'Un co-propriétaire du bien ne peut pas en devenir l\'agent responsable.',
        'resubmit_not_rejected' => 'Seul un bien refusé peut être resoumis.',
    ],
    // TCK-3328 (P278.06) — remplacer l'ancien numéro d'un contact sur place.
    'property_contact' => [
        'phone_unverified' => 'Vérifiez d\'abord votre nouveau numéro : il prendra ensuite la place de l\'ancien.',
    ],
    'quota' => [
        'agents_exceeded' => 'Le quota d\'agents de votre offre est atteint.',
        'listings_exceeded' => 'Le quota d\'annonces actives de votre offre est atteint.',
    ],
    'reconciliation' => [
        // TCK-2674 — le lot de `confirm-batch`, tout ou rien.
        'batch_not_confirmable' => 'Une des lignes du lot n\'est pas une ligne proposée d\'un relevé ouvert de l\'agence : rien n\'a été confirmé.',
        'cross_agency' => 'Le paiement ciblé n\'appartient pas à cette agence.',
        'duplicate_file' => 'Ce relevé a déjà été importé pour cette agence.',
        // TCK-2932 — sortir un paiement du reste à rapprocher, et l'y remettre.
        'ignored_payment_not_found' => 'Ce paiement ignoré est introuvable dans cette agence.',
        'payment_already_ignored' => 'Ce paiement est déjà sorti du reste à rapprocher.',
        'payment_not_found' => 'Ce paiement est introuvable dans cette agence.',
        'payment_not_pending' => 'Seul un paiement encaissé, hors passerelle et non rapproché peut être sorti du reste à rapprocher.',
        'preview_unreadable' => "Le relevé n'a pas pu être lu : son en-tête ou son contenu ne correspond pas au format choisi.",
    ],
    'reporting' => [
        'invalid_group_by' => 'Le regroupement demandé doit être « tenant » ou « landlord ».',
        // TCK-2866 — `filter[landlord_id]` de la balance âgée (JSON et PDF).
        'invalid_landlord' => 'Le bailleur demandé doit être un identifiant entier.',
        'invalid_period' => 'La période demandée doit être un mois au format AAAA-MM.',
        'range_too_wide' => 'La plage demandée dépasse le plafond de :max intervalles « :granularity ». Réduisez la plage ou élargissez la granularité.',
        'report_unknown' => 'Rapport inconnu.',
    ],
    // TCK-3655 — un corps annoncé en JSON qui ne se décode pas.
    'request' => [
        'body_unreadable' => 'La demande reçue est illisible : envoyez-la de nouveau.',
    ],
    'review' => [
        'agency_already_reviewed' => 'Vous avez déjà donné un avis sur cette agence.',
        // TCK-2672 — un lot dont un avis est inconnu, n'est plus en attente, ou hors du périmètre de l'appelant.
        'batch_not_moderatable' => 'Un des avis du lot ne peut pas être publié par vous : rien n\'a été publié.',
        'moderation_decision_invalid' => 'Décision de modération invalide.',
        'no_reply' => 'Cet avis n\'a pas de réponse à supprimer.',
        'property_already_reviewed' => 'Vous avez déjà donné un avis sur ce bien.',
        'reason_required' => 'Le motif est obligatoire.',
        'reply_rejected' => 'Impossible de répondre à un avis refusé.',
        'status_transition_invalid' => 'Ce changement de statut de l\'avis n\'est pas autorisé.',
        'agent_already_reviewed' => 'Vous avez déjà donné un avis sur cet agent.',
        'intervention_already_reviewed' => 'Vous avez déjà noté ce prestataire pour cette intervention.',
    ],
    'role' => [
        'super_admin_grant_forbidden' => 'Seul un super administrateur peut attribuer le rôle super_admin.',
    ],
    // TCK-2666 — une délégation liée à une absence ne se révoque que par elle.
    'role_delegation' => [
        'covers_absence' => 'Cette délégation couvre une absence : modifiez ou révoquez l\'absence, qui la porte.',
    ],
    // TCK-2866 — les destinataires choisis d'une alerte de seuil : ceux de sa mesure seulement.
    'threshold_alert' => [
        'recipient_not_allowed' => 'Ces destinataires ne peuvent pas recevoir cette alerte : :ids.',
    ],
    // TCK-599 — l'alerte de recherche sans compte.
    'search_alert' => [
        'invalid_token' => 'Ce lien de confirmation n\'est plus valable.',
        'invalid_code' => 'Code incorrect ou expiré.',
    ],
    // TCK-633 (lot C) — le second numéro d'un compte.
    'secondary_phone' => [
        'capacity_reached' => "L'envoi de codes est momentanément suspendu. Réessayez plus tard.",
        'code_invalid' => 'Code de vérification invalide ou expiré.',
        'country_not_allowed' => 'Les codes par SMS ne partent pas vers cet indicatif. Mettez un numéro en :indicatifs où vous êtes joignable.',
        'same_as_primary' => 'Ce numéro est déjà votre numéro principal.',
        'taken' => 'Ce numéro est déjà vérifié sur un autre compte.',
    ],
    'segregation' => [
        'approve' => 'Vous avez préparé ce reversement, ou en êtes le bénéficiaire : un autre membre doit l\'approuver.',
        'pay' => 'Vous avez approuvé ce reversement, ou en êtes le bénéficiaire : un autre membre doit le marquer payé.',
        'prepare' => 'Le bénéficiaire d\'un reversement ne peut pas le préparer.',
    ],
    'service_provider_bill' => [
        // TCK-3704 (P314.03).
        'already_imputed' => 'Cette facture est déjà retenue sur un reversement au bailleur : sa refacturation ne change plus.',
        'already_in_payout' => 'Cette facture d\'intervention est déjà dans un reversement en cours.',
        // TCK-3706 (P314.01) — renvoyer une facture rejetée.
        'already_settled' => 'Cette facture est déjà payée ou retenue sur un reversement au bailleur : elle ne se renvoie pas.',
        // TCK-2911 (ADR-0120 § 1) — « Facturer » depuis le brouillon seulement.
        'not_draft' => 'Cette facture d\'intervention a déjà été envoyée.',
        'not_payable' => 'Seule une facture d\'intervention validée se paie.',
        'not_pending' => 'Cette facture d\'intervention n\'attend plus de validation.',
        'recharge_not_validated' => 'La refacturation au bailleur se choisit à la validation, puis se corrige sur une facture validée ou payée.',
        'replaced' => 'Une autre facture est née pour cette intervention : celle-ci ne se renvoie plus.',
        'request_not_completed' => 'Le travail de cette intervention n\'est pas rendu (contestée, reprise ou annulée) : sa facture ne se valide, ne se paie ni ne se refacture.',
    ],
    'session' => [
        'cannot_revoke_current' => 'Impossible de révoquer la session en cours : déconnectez-vous.',
        'not_found' => 'Session introuvable.',
    ],
    'setting' => [
        'global_forbidden' => 'Seuls les administrateurs de la plateforme gèrent les paramètres globaux.',
        'global_not_writable' => 'La route générique n\'écrit plus les paramètres globaux : réglez-les depuis les paramètres de la plateforme.',
        // TCK-3295 — à la saisie du réglage `radar.mandate_agency_id`.
        'mandate_space_unusable' => 'Cet espace ne peut pas être celui des mandats : il n\'existe pas, ou il n\'est pas actif, pas encore vérifié, soumis à validation ou sans administrateur principal en mesure de se connecter.',
        'other_agency_forbidden' => 'Vous ne pouvez gérer que les paramètres de votre agence.',
    ],
    'share_link' => [
        'download_limit' => 'Ce lien de partage a atteint sa limite de téléchargements.',
        'expired' => 'Ce lien de partage a expiré.',
        'password_in_query' => 'Le mot de passe d\'un lien de partage s\'envoie dans le corps de la requête, jamais dans l\'URL.',
        'password_invalid' => 'Mot de passe invalide.',
        'revoked' => 'Ce lien de partage a été révoqué.',
        'too_many_attempts' => 'Trop de mots de passe incorrects pour ce lien. Réessayez dans quelques minutes.',
    ],
    'super_admin' => [
        'code_invalid' => 'Code TOTP invalide.',
        'enroll_first' => 'Vous devez appeler /super-admin/2fa/enroll avant de confirmer un code.',
        'not_pending' => 'Aucun onboarding super-admin en attente pour ce compte.',
    ],
    'support' => [
        'account_not_locked' => 'Ce compte n\'est pas verrouillé.',
        'cannot_revoke_current' => 'Impossible de révoquer votre propre session en cours.',
        'no_email' => 'Ce compte n\'a pas d\'adresse e-mail : aucun lien de réinitialisation ne peut lui être envoyé.',
        'no_revocable_session' => 'Aucune session à révoquer.',
        'target_super_admin' => 'Les actions de support ne peuvent pas viser un autre super-administrateur.',
        'two_factor_already_disabled' => 'La double authentification est déjà désactivée.',
    ],
    'tags' => [
        'catalog_merge_forbidden' => 'Un équipement du catalogue ne se fusionne pas : seules les propositions se fusionnent.',
        'catalog_rename_forbidden' => 'Un équipement du catalogue ne se renomme pas : seules les propositions se renomment.',
        'merge_into_self' => 'Un équipement ne se fusionne pas avec lui-même.',
        'merge_target_invalid' => 'La cible doit être un équipement approuvé ou en attente.',
        'merge_source_invalid' => 'Seul un équipement se fusionne dans un équipement.',
        'name_taken' => 'Ce nom est déjà utilisé par une autre étiquette.',
        'not_pending' => 'Cet équipement n\'est plus en attente de modération.',
    ],
    'task' => [
        'assignee_not_staff' => 'La personne assignée doit être vous-même ou un membre du personnel de l\'agence.',
        'assignee_other_agency' => 'La personne assignée doit appartenir à votre agence.',
        // TCK-3697 (P309.04)
        'parent_unavailable' => 'Ce bien ou cette fiche client n\'existe pas, ou vous n\'y avez pas accès.',
    ],
    'team' => [
        // TCK-2926 (ADR-0124 § 6) — le rappel de la double authentification.
        'two_factor_already_enabled' => 'Ce membre a déjà activé la double authentification : il n\'y a rien à rappeler.',
        'two_factor_reminder_throttled' => 'Un rappel a déjà été envoyé à ce membre il y a moins de 24 heures.',
        'last_role_manager' => 'Ce membre est le dernier à pouvoir gérer les rôles de l\'agence. Confiez d\'abord cette gestion à un autre membre.',
        'member_not_found' => 'Cette personne n\'est pas membre de l\'équipe de cette agence.',
        'admin_departure_reserved' => 'Seul un administrateur actif de l\'agence peut retirer un administrateur ou changer son rôle.',
        'admin_suspension_reserved' => 'Seul un administrateur actif de l\'agence peut suspendre ou réactiver un administrateur.',
        'nothing_to_reactivate' => 'Ce membre n\'a aucun profil suspendu à réactiver dans cette agence. Une invitation en attente s\'accepte, elle ne se réactive pas.',
        'nothing_to_suspend' => 'Ce membre n\'a aucun profil actif à suspendre dans cette agence.',
        'suspension_primary_admin' => 'L\'administrateur principal de l\'agence ne peut pas être suspendu.',
        'suspension_self' => 'Vous ne pouvez pas vous suspendre vous-même.',
    ],
    'two_factor' => [
        'already_enabled' => 'La double authentification est déjà activée.',
        'code_invalid' => 'Code invalide.',
        'enable_first' => 'Commencez par activer la double authentification.',
        'not_enabled' => 'La double authentification n\'est pas activée.',
        'not_in_setup' => 'La double authentification n\'est pas en cours de configuration.',
        'password_or_code_invalid' => 'Mot de passe ou code invalide.',
    ],
    'unavailability' => [
        'imported_locked' => 'Ces dates viennent d\'un calendrier importé : retirez-les sur la plateforme d\'origine.',
        'overlaps_booking' => 'Une réservation confirmée occupe déjà ces dates.',
    ],
    'user' => [
        'already_blocked' => 'Ce compte est déjà bloqué.',
        'cannot_block_self' => 'Vous ne pouvez pas bloquer votre propre compte.',
        'cannot_erase_self' => 'Vous ne pouvez pas effacer votre propre compte depuis la console : passez par votre espace personnel.',
        'not_blocked' => 'Ce compte n\'est pas bloqué.',
        'not_in_active_agency' => 'L’utilisateur cible n’appartient pas à votre agence active.',
        'role_change_self' => 'Vous ne pouvez pas changer votre propre rôle.',
        'role_last_admin' => 'Impossible de retirer le dernier administrateur de l\'agence.',
        'role_member_not_active' => 'Ce membre n\'est pas actif dans l\'agence : réactivez-le avant de changer son rôle.',
        'role_primary_admin' => 'Impossible de retirer son rôle à l\'administrateur principal de l\'agence.',
    ],
    'visit' => [
        'schedule_changed_since_read' => 'L\'heure de la visite a changé. Relisez-la avant de confirmer.',
        'active_limit_reached' => 'Vous avez déjà :max visites en cours sur ce bien. Annulez-en une avant d\'en demander une autre.',
        'already_assigned' => 'Cette visite est déjà prise en charge par un autre membre de l\'agence.',
        // TCK-2585 — attribution en lot : l'agent désigné n'est pas du personnel de l'agence du bien.
        // TCK-2716 — « Créer sa fiche » depuis une visite.
        'agency_mismatch' => 'Le client naîtrait dans une autre agence que celle du bien de la visite : passez sur l\'espace de cette agence.',
        'agent_not_staff' => 'L\'agent choisi doit faire partie du personnel de l\'agence du bien.',
        // TCK-2744 — l'agent a déjà une visite confirmée qui chevauche cette heure (sur un autre bien).
        'agent_overlap' => 'L\'agent est déjà pris à cette heure par une autre visite confirmée.',
        'cannot_cancel' => 'Cette visite ne peut pas être annulée dans son état actuel.',
        'cannot_complete' => 'Cette visite ne peut pas être terminée dans son état actuel.',
        'cannot_mark_no_show' => 'Seule une visite planifiée ou confirmée dont l\'heure est passée peut être marquée absente.',
        'closed' => 'Une visite terminée ou annulée ne peut plus être modifiée.',
        // TCK-2716 — une visite rattachée n'est jamais rattachée à une autre fiche.
        'customer_already_linked' => 'Cette visite a déjà sa fiche client.',
        'feedback_agent_only' => 'Seul l\'agent en charge peut donner l\'avis de l\'agent.',
        'feedback_not_completed' => 'L\'avis n\'est possible qu\'une fois la visite terminée.',
        'feedback_visitor_only' => 'Seul le visiteur peut donner l\'avis du client.',
        'feedback_window_closed' => 'Le délai pour donner un avis sur cette visite est passé.',
        'not_scheduled_confirm' => 'Seule une visite planifiée peut être confirmée.',
        'own_property' => 'Ce bien est le vôtre : vous n\'avez pas à en demander la visite.',
        'property_closed' => 'Ce bien n\'est plus disponible : la visite ne change plus de créneau.',
        'property_unavailable' => 'Ce bien n\'est pas ouvert aux visites.',
        'reassign_forbidden' => 'Changer l\'agent d\'une visite déjà attribuée demande le droit d\'attribuer.',
        'report_exists' => 'Cette visite a déjà son compte rendu : modifiez-le.',
        'report_missing' => 'Cette visite n\'a pas encore de compte rendu à modifier.',
        'report_not_closable' => 'Seule une visite terminée, ou confirmée dont l\'heure est passée, reçoit un compte rendu.',
        'reschedule_inactive' => 'Seule une visite en attente ou confirmée peut changer de créneau.',
        'slot_overlap' => 'Une autre visite confirmée occupe déjà ce créneau sur ce bien.',
        'staff_only' => 'Seul le personnel de l\'agence du bien peut confirmer, clore, annuler ou déplacer cette visite.',
        // TCK-3763 (P325.05) — l'heure fixée est passée, la visite n'a pas été confirmée.
        'time_passed' => 'Cette visite n\'a pas été confirmée et son heure est passée : fixez une nouvelle heure pour la confirmer.',
        // TCK-2502 — confirmer une visite demandée par tranche, c'est en fixer l'heure.
        'time_required' => 'Cette visite a été demandée pour une tranche de la journée : fixez l\'heure pour la confirmer.',
    ],
    'webhook' => [
        'body_unreadable' => 'Le corps de la notification est illisible : renvoyez-la.',
        'endpoint_gone' => 'Cette adresse de notification n\'est plus en service : chaque intégration a désormais la sienne.',
        'endpoint_unknown' => 'Adresse de notification inconnue.',
        'ip_allowlist_not_configured' => 'La liste des adresses autorisées n\'est pas configurée.',
        'ip_not_allowed' => 'Adresse d\'origine non autorisée.',
        'signature_invalid' => 'Signature invalide.',
        'signature_missing' => 'Signature manquante.',
        'signature_not_configured' => 'La vérification de signature n\'est pas configurée.',
        'transaction_id_missing' => 'Identifiant de transaction manquant.',
        'verify_token_invalid' => 'Jeton de vérification d\'abonnement invalide.',
    ],
    'wizard_draft' => [
        'not_found' => 'Aucun brouillon.',
    ],
    'webhook_log' => [
        'not_replayable' => 'Cette ligne du journal ne se rejoue pas : seul un webhook authentifié, en échec ou non apparié, au corps conservé, peut l\'être.',
        'integration_unavailable' => 'L\'intégration qui avait validé ce webhook n\'est plus active : il ne peut pas être rejoué.',
    ],
    'radar' => [
        'captures' => [
            'too_large' => 'Une capture est trop grande : 20 000 pixels de côté et 40 millions de pixels au plus.',
            'unreadable' => 'Une capture ne se lit pas comme une image : envoyez une capture JPEG, PNG ou WebP.',
        ],
        'url' => [
            'invalid' => 'Cette URL ne se lit pas : son nom d\'hôte est illisible.',
            'airbnb' => 'Airbnb n\'est pas une source du Radar : son contenu ne se collecte pas.',
        ],
        'listing' => [
            'nothing_to_update' => 'Aucun champ à corriger : envoyez au moins un champ de la fiche.',
            'stage_conflict' => 'Cette annonce n\'est plus à cette étape : le geste n\'est pas permis.',
            'no_source_photos' => 'Cette annonce n\'a aucune photo à récupérer à la source : déposez-en à la main.',
            // TCK-3066 — `POST listings/{listing}/source` hors de `extraction_failed`.
            'not_failed' => 'L\'extraction de cette annonce n\'a pas échoué : une source ne s\'ajoute qu\'à une extraction en échec.',
        ],
        'duplicate' => [
            'self' => 'Une annonce ne peut pas être le doublon d\'elle-même.',
            'chain' => 'Cette annonce est déjà un doublon, ou pointe déjà vers celle-ci : choisissez l\'annonce d\'origine.',
        ],
        'advertiser' => [
            'phone_invalid' => 'Ce numéro ne se lit pas comme un numéro sénégalais.',
            'phone_unknown' => 'Ce numéro n\'apparaît pas dans l\'annonce : on ne rattache qu\'un numéro qu\'elle a lu.',
            'claim_required' => 'Prenez d\'abord cet annonceur en charge : le geste exige la prise en charge.',
            'claimed_by_other' => 'Cet annonceur est pris en charge par un autre opérateur jusqu\'à :claimed_until.',
            'claim_not_held' => 'Cette prise en charge n\'est pas la vôtre : elle ne se rend pas.',
            'do_not_contact' => 'Cet annonceur a demandé à ne plus être contacté : aucun message ne lui est préparé ni envoyé.',
            'busy' => 'Cet annonceur change en ce moment : réessayez dans un instant.',
            'phone_registered' => 'Ce numéro est déjà celui d\'un compte : le Radar ne publie pas dans un compte existant, seule la réclamation est proposée à son titulaire.',
            'account_unavailable' => 'Le compte rattaché à cet annonceur est supprimé ou bloqué, ou son espace est suspendu : rien n\'y est publié.',
            'account_not_deleted' => 'Le compte rattaché à cet annonceur n\'est pas supprimé : seul un compte supprimé se délie.',
        ],
        'outreach' => [
            'locale_unsupported' => 'Cette langue n\'est pas prise en charge pour le message d\'accord.',
            'listing_foreign' => 'Une de ces annonces n\'est pas celle de cet annonceur.',
            'listing_not_ready' => 'Une de ces annonces n\'est pas prête à être démarchée : elle doit être validée (ou déjà contactée, pour une relance).',
            'listing_consented' => 'Une de ces annonces est déjà couverte par un accord valide : inutile de la démarcher à nouveau.',
            'listing_pending' => 'Un message déjà envoyé pour l\'une de ces annonces attend encore une issue : relancez-le, ou saisissez son issue.',
            'follow_up_invalid' => 'Ce message ne se relance pas : il doit être envoyé, sans issue, et être le dernier de sa chaîne.',
            'follow_up_limit' => 'Le nombre de relances est atteint pour ce message.',
            'not_prepared' => 'Ce message n\'est plus à l\'état préparé : il ne se modifie ni ne s\'envoie plus.',
            'parts_missing' => 'La salutation et le résumé doivent être écrits : aucun des deux ne peut être vide.',
            'nothing_to_update' => 'Aucun champ à modifier : indiquez la salutation ou le résumé.',
            'not_sent' => 'Ce message n\'a pas été envoyé : aucune réponse ni issue ne s\'y enregistre.',
            'outcome_final' => 'Ce message est clos : ni réponse ni issue ne s\'y ajoute plus.',
            'superseded' => 'Ce message a été relancé : déposez la réponse ou l\'issue sur la dernière relance.',
            'reply_pending' => 'Une réponse de ce message attend encore sa vérification ou son issue : attendez son verdict, ou posez son issue, avant d\'aller plus loin.',
        ],
        'consent' => [
            'reply_required' => 'Aucune réponse n\'est déposée sur ce message : déposez les captures de l\'annonceur avant de confirmer l\'accord.',
            'reason_required' => 'Le verdict de l\'IA ne va pas dans le sens d\'un accord (:discordances) : écrivez le motif de la confirmation.',
            // TCK-3191 (ADR-0143 amendé) — trancher une réponse reçue après l'issue.
            'already_settled' => 'Cette réponse est déjà tranchée.',
            'outcome_required' => 'Ce message n\'a pas encore d\'issue finale : posez-la pour trancher la réponse.',
            'refusal_reason_required' => 'L\'IA a lu un refus dans cette réponse : tranchez-la en STOP, ou écrivez pourquoi elle reste sans suite.',
        ],
        'message' => [
            'generation_incomplete' => 'Le modèle n\'a pas rédigé la salutation et le résumé : écrivez-les vous-même.',
        ],
        'review' => [
            'incomplete' => 'La fiche est incomplète : le type, le contrat, le prix et un quartier du référentiel sont requis.',
        ],
        'photo' => [
            'not_found' => 'Cette photo n\'est pas dans la réserve de cette annonce.',
            'reserve_full' => 'La réserve de photos est pleine : :max photos au plus.',
            'too_large' => 'Une photo est trop grande : ses dimensions dépassent les bornes acceptées.',
            'unreadable' => 'Une photo ne se lit pas comme une image : envoyez un JPEG, un PNG ou un WebP.',
        ],
        'publish' => [
            'listing_foreign' => 'Une de ces annonces n\'est pas celle de cet annonceur, ou n\'existe pas.',
            'not_covered' => 'Une de ces annonces n\'est pas couverte par un accord confirmé et non révoqué : elle ne se publie pas.',
            'photos_pending' => 'Les photos d\'une de ces annonces sont encore en préparation : attendez la fin, ou relancez la lecture.',
            'no_photo' => 'Une de ces annonces n\'a aucune photo dans sa réserve : récupérez-en à la source, ou déposez-en.',
            'missing_field' => 'Une de ces annonces est incomplète : le type, le contrat, le prix et un quartier du référentiel sont requis.',
            'too_many_photos' => 'Ces annonces ont :count photos en tout, et une publication en accepte :max au plus : publiez-les en plusieurs fois.',
            'activation_unavailable' => "La connexion par téléphone est éteinte dans cet environnement : le compte créé pour l'annonceur ne pourrait pas s'ouvrir par code SMS. Rien ne se publie tant qu'elle ne l'est pas.",
            'otp_preview_active' => "L'aperçu des codes SMS est actif dans cet environnement : le code d'activation reviendrait dans la réponse, et quiconque connaît le numéro de l'annonceur pourrait ouvrir son compte. Rien ne se publie tant qu'il l'est.",
            'nothing_published' => 'Aucun bien n\'est publié pour cet annonceur : il n\'y a pas de message à composer.',
            // TCK-2394 (ADR-0079)
            'under_mandate' => 'Les biens de cet annonceur sont publiés sous mandat : il ne se publie plus pour lui dans un compte.',
        ],
        // TCK-2395 — le démarchage par l'API, depuis le numéro WhatsApp dédié au Radar.
        'whatsapp' => [
            'not_configured' => 'Le numéro WhatsApp du Radar n\'est pas configuré : envoyez ce message par WhatsApp, à la main.',
            'same_number' => 'Le numéro ou le jeton configuré pour le Radar est celui des notifications : il ne sert jamais à prospecter. Rien n\'est envoyé.',
            'template_missing' => 'Aucun modèle Meta approuvé pour cette version des clauses ou cette langue : envoyez ce message par WhatsApp, à la main.',
            'message_mismatch' => 'Le modèle Meta ne redonnerait pas exactement le texte enregistré de ce message : préparez-en un nouveau.',
            'send_failed' => 'Meta a refusé l\'envoi (:reason) : rien n\'est enregistré, le message reste préparé.',
            'summary_too_long' => 'Pour un envoi par l\'API, le résumé ne doit pas dépasser :max caractères : raccourcissez-le, ou envoyez ce message par WhatsApp, à la main.',
        ],
        // TCK-2390 — la réclamation par l'annonceur, page publique : aucun mot du Radar.
        'claim' => [
            'invalid' => 'Ce lien n\'existe pas.',
            'expired' => 'Ce lien a expiré. Répondez au message reçu pour en demander un nouveau.',
            'revoked' => 'Ce lien n\'est plus valable.',
            'purged' => 'Ce lien n\'est plus valable : il ne sert plus qu\'à ne plus être contacté.',
            'unavailable' => 'Cette page n\'est pas disponible pour le moment. Réessayez plus tard.',
            'account_unavailable' => 'Le compte lié à ce numéro ne peut pas être ouvert ici. Écrivez-nous pour le retrouver.',
            'terms_outdated' => 'Les conditions d\'utilisation ont changé depuis l\'ouverture de cette page : rechargez-la pour lire la version en vigueur.',
            'listing_unavailable' => 'Une de ces annonces n\'est plus proposée : rechargez la page.',
            'nothing_selected' => 'Choisissez au moins une annonce à publier.',
            'login_required' => 'Ce numéro a déjà un compte Takussan : connectez-vous d\'abord.',
            'wrong_account' => 'Vous êtes connecté avec un autre compte : déconnectez-vous, puis rouvrez ce lien.',
            'account_changed' => 'Ce compte a changé entre-temps : rechargez la page.',
            'support_required' => 'Ce numéro est lié à deux comptes Takussan : écrivez-nous, nous les réunirons.',
            // TCK-2394 (ADR-0079) — un mandat posé après la reprise, sur un annonceur délié de son compte (TCK-2421).
            'under_mandate' => 'Vos annonces sont de nouveau diffusées par Takussan pour votre compte : rechargez la page pour les reprendre dans votre propre espace.',
            'name_contains_phone' => 'Le prénom et le nom de l\'espace ne peuvent pas contenir de numéro de téléphone.',
            // TCK-2421 — un bien sous mandat porte de la gestion : la reprise passe par le support.
            'mandate_support_required' => 'Vos annonces diffusées par Takussan ne peuvent pas être reprises depuis cette page : écrivez-nous, nous les déplacerons dans votre espace.',
            // TCK-2421 — l'espace de l'annonceur n'est pas actif (suspendu ou inactif) : ses biens restent sous mandat, en ligne.
            'space_suspended' => 'Votre espace Takussan n\'est pas actif : vos annonces restent diffusées par Takussan pour votre compte, et vous pourrez les reprendre une fois votre espace rétabli.',
            // TCK-3193 — son agence attend sa première vérification : ses biens restent sous mandat, en ligne.
            'space_unverified' => 'Votre agence n\'est pas encore vérifiée : vos annonces restent diffusées par Takussan pour votre compte, et vous pourrez les reprendre une fois votre agence vérifiée.',
            // TCK-3195 — hors mandat, son agence attend sa première vérification : rien ne s'y publie encore.
            'agency_unverified' => 'Votre agence n\'est pas encore vérifiée : vos annonces ne peuvent pas y être publiées pour l\'instant.',
            // TCK-2446 — hors mandat, l'espace du compte n'est pas actif : rien ne s'y publie, la réclamation est refusée.
            'space_unavailable' => 'Votre espace Takussan n\'est pas actif : vos annonces ne peuvent pas y être publiées pour l\'instant. Écrivez-nous pour le réactiver.',
        ],
        // TCK-2392 — la collecte automatique et la fusion des doublons entre sites.
        'merge' => [
            'not_automatic' => 'Cette annonce n\'a pas été fusionnée automatiquement : seule une fusion automatique se sépare ici.',
        ],
        'crawl' => [
            'active' => 'Un passage est déjà en cours sur ce site : attendez sa fin.',
            'unknown_site' => 'Ce site n\'est pas collecté : aucun adaptateur ne le lit.',
            // TCK-2438 — les URL de départ réglées dans la console.
            'start_urls_too_many' => 'Trop d\'URL de départ : :max au plus par site.',
            'start_url_too_long' => 'Cette URL de départ est trop longue : :max caractères au plus.',
            'start_url_invalid' => 'Cette URL de départ n\'est pas acceptée : une adresse https, sans identifiants, port ni fragment (#).',
            'start_url_host' => 'Cette URL de départ n\'est pas sur le site : elle doit partir de :hosts.',
            'start_url_duplicate' => 'Cette URL de départ est déjà dans la liste.',
            'discovery_unavailable' => 'Ce site ne publie aucun plan de site lisible : la découverte par sitemap n\'y est pas possible.',
        ],
        // TCK-2468 / TCK-2469 (ADR-0087) — les cibles du Radar et la demande qui les tient à jour.
        'targets' => [
            'retired' => 'Cette cible est retirée : elle ne se modifie plus. Créez-en une nouvelle.',
            'duplicate' => 'Une cible porte déjà exactement ces critères.',
            'too_many' => 'Défaire cette révision dépasserait le plafond des cibles de la demande (:max au plus).',
            'revision_reverted' => 'Cette révision est déjà défaite.',
            'revision_superseded' => 'Une cible de cette révision a changé depuis (épinglée, mise en pause ou retirée) : la révision ne se défait plus.',
        ],
        'demand' => [
            'too_many' => 'Le plafond des cibles de la demande est atteint (:max au plus).',
            'invalid_operation' => 'Cette opération n\'est pas reconnue.',
            'unknown_target' => 'Cette cible n\'existe pas ou est retirée.',
            'target_protected' => 'Cette cible est tenue par l\'opérateur : la demande ne la touche pas.',
            'uncovered' => 'Ces critères ne couvrent aucune des recherches citées.',
            'invalid_name' => 'Le nom de la cible est vide.',
        ],
        // TCK-2394 (ADR-0077, lot 4) — la relance d'activation ; (ADR-0079) la publication sous mandat.
        'activation' => [
            'already_active' => 'Le compte de cet annonceur est déjà activé : il n\'y a plus rien à relancer.',
            'revoked' => 'Un accord de cet annonceur est retiré, ou son numéro est effacé : aucune relance ne lui est préparée.',
            'nothing_published' => 'Aucun bien publié pour cet annonceur n\'est en ligne : la relance n\'aurait rien à dire.',
            'too_soon' => 'La dernière relance, ou la mise en ligne, date de moins d\'une période : la prochaine relance part à partir de :available_at.',
            'under_mandate' => 'Les biens de cet annonceur sont publiés sous mandat : il n\'a pas de compte à activer.',
            'just_sent' => 'Cette relance vient d\'être marquée envoyée : un second marquage ne compterait pas une relance de plus.',
        ],
        // TCK-3063 (ADR-0143) — « Relancer la réclamation ».
        'claim_reminder' => [
            'revoked' => 'Un accord de cet annonceur est retiré, ou son numéro est effacé : aucune relance ne lui est envoyée.',
            'nothing_to_claim' => 'Cet annonceur n\'a rien à réclamer : aucune annonce sous accord confirmé n\'attend sa publication, ou il les a déjà réclamées et elles sont en cours de publication.',
            'expired' => 'Le lien de réclamation a expiré : une relance ne le prolonge pas, il faut un nouvel accord.',
            'reply_pending' => 'Une réponse de cet annonceur attend d\'être tranchée : rien ne lui est envoyé avant.',
            'limit_reached' => 'Les relances de réclamation sont épuisées : un super-administrateur peut publier pour lui.',
            'too_soon' => 'La dernière relance de réclamation est trop récente : la prochaine sera possible plus tard.',
            'not_claimed_by_you' => 'Prenez d\'abord cet annonceur en charge : la relance part sous votre nom.',
        ],
        'mandate' => [
            'disabled' => 'La publication sous mandat est éteinte (ADR-0079 proposé) : rien ne se publie sous mandat.',
            'space_missing' => 'Aucun espace des mandats n\'est désigné, ou il n\'est pas actif, pas encore vérifié, soumis à validation ou sans administrateur principal en mesure de se connecter : désignez-en un dans les paramètres de la plateforme.',
            'account_exists' => 'Un compte est déjà rattaché à cet annonceur : publiez pour lui dans son espace, pas sous mandat.',
        ],
    ],
    'pay_link' => [
        'not_found' => 'Ce lien de paiement n\'existe pas.',
        'gone' => 'Ce lien de paiement n\'est plus valide. Demandez-en un nouveau à :agency.',
        'receipt_unavailable' => 'La quittance n\'est disponible qu\'une fois le paiement reçu.',
    ],
    // TCK-2811 — un échec du pilote PDF, sur toute route qui rend un PDF
    'pdf' => [
        'render_busy' => 'Le service qui produit les documents PDF est saturé : réessayez dans une minute.',
        'render_failed' => 'Le document PDF n\'a pas pu être produit. Réessayez dans un instant.',
    ],
    // TCK-2969 (ADR-0130) — les engagements du fil.
    'commitment' => [
        'no_agency' => "Cette conversation n'est rattachée à aucune agence : elle ne peut pas porter d'engagement.",
        'team_note_source' => "Un engagement ne se note pas depuis une note d'équipe.",
        'source_elsewhere' => "Ce message n'appartient pas à cette conversation.",
        'holder_not_participant' => "La personne qui s'engage doit participer à la conversation.",
        'beneficiary_not_participant' => "La personne envers qui l'on s'engage doit participer à la conversation.",
        'not_yours' => 'Vous ne pouvez noter que votre propre engagement.',
        'due_in_past' => "L'échéance d'un engagement doit être à venir.",
        'invalid_state' => "Ce geste n'est pas possible dans l'état actuel de l'engagement.",
        // TCK-2970 (ADR-0130 §§ 3 et 4)
        'already_reopened' => "Cet engagement a déjà été rouvert une fois par l'une des deux parties : seule l'agence peut le rouvrir de nouveau.",
        'reminded_recently' => 'Une relance a déjà été envoyée il y a moins de 24 heures.',
    ],
    // TCK-2974 (ADR-0131) — le copilote du fil
    'copilote' => [
        'indisponible' => 'L\'assistant n\'est pas disponible pour vous dans cette conversation.',
        'resume_inutile' => 'Il n\'y a pas assez de nouveaux messages à résumer.',
        'coupe' => 'L\'assistant est désactivé pour le moment.',
        'budget_epuise' => 'L\'assistant a atteint sa limite du jour. Réessayez demain.',
        'echec' => 'L\'assistant n\'a pas pu répondre. Réessayez dans un instant.',
        'question_en_cours' => 'Une question est déjà en cours.', // TCK-3165
        // TCK-2975 — la décision sur une proposition.
        'suggestion_introuvable' => 'Cette proposition est introuvable.',
        'suggestion_purgee' => 'Cette proposition a expiré et ne peut plus être décidée.',
        'deja_decidee' => 'Vous avez déjà décidé de cette proposition.',
    ],
    // TCK-2981 (ADR-0132) — « Joindre par WhatsApp ».
    'pont' => [
        'not_allowed' => "Vous ne pouvez pas joindre quelqu'un par WhatsApp dans cette conversation.",
        'not_participant' => "Cette personne n'est pas un participant actif de cette conversation.",
        'no_phone' => "Cette personne n'a pas de numéro de téléphone.",
        'invalid_phone' => "Le numéro de téléphone de cette personne n'est pas valide.",
        'opted_out' => 'Cette personne a refusé les messages sur ce numéro.',
        'already_joined' => 'Cette personne est déjà jointe dans cette conversation.',
        'customer_not_in_room' => "Cette fiche n'appartient pas au bail de cette conversation.",
        'numero_deja_a_un_compte' => 'Ce numéro est déjà porté par un autre compte.',
        'invitation_refused' => "L'invitation n'a pas pu partir. Réessayez.",
        'invitation_uncertain' => "Nous ne savons pas si l'invitation est partie. Attendez quelques minutes avant de la renvoyer.",
        'invitation_unavailable' => 'Les invitations WhatsApp ne sont pas encore disponibles.',
        'unreachable' => 'Cette personne ne peut pas être jointe pour le moment.',
        'link_not_resendable' => "Ce lien n'est plus à renvoyer : il est arrivé, ou le geste n'est plus attendu.",
        'link_not_sent' => "Le lien n'a pas pu partir. Réessayez.",
        'link_uncertain' => 'Nous ne savons pas si le lien est parti. Attendez quelques minutes avant de le renvoyer.',
    ],
    // TCK-2982 (ADR-0132 § 5) — le lien d'action signé.
    'action_link' => [
        'expired' => 'Ce lien a expiré.',
        'used' => 'Ce lien a déjà servi.',
        'revoked' => "Ce lien n'est plus valable.",
        'code_required' => 'Saisissez le code reçu par SMS.',
        'code_invalid' => "Ce code n'est pas le bon.",
        'code_locked' => "Trop d'essais : réessayez plus tard.",
        'resend_too_soon' => 'Patientez avant de demander un nouveau code.',
        'no_phone' => 'Aucun numéro ne peut recevoir le code.',
        'sms_not_sent' => "Le code n'a pas pu être envoyé. Réessayez.",
        'sms_limit_reached' => 'Trop de codes demandés par SMS en une heure : redemandez-en un dans :minutes min.',
        'nothing_to_sign' => 'Il ne vous reste rien à signer.',
    ],
];
