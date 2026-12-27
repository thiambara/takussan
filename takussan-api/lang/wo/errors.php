<?php

/*
|--------------------------------------------------------------------------
| Njuumte yu API bi (TCK-588, ADR-0032)
|--------------------------------------------------------------------------
| Une erreur métier est un CODE (`abort_code(403, 'payout.landlord_not_in_agency')`) et ce
| message, rendu dans la langue négociée de la requête. `http.*` couvre toute autre
| HttpException (policy, modèle introuvable, `abort(403)` nu) : bootstrap/app.php.
| Mêmes clés et mêmes placeholders en fr, en et wo : tests/Unit/Lang/LangGroupParityTest.php.
*/

return [
    'account_deletion' => [
        'already_executed' => 'Suufeel bi ëpp na, jaarewul.',
        'grace_expired' => 'Waxtu wu nga manon a baña la, jeexna.',
        'has_obligations' => 'Kont bii am na ay liggéey yu des (bay, fey, faktiir walla resërwaasiyon) : war nañu leen jeexal balaa ñu koy far.',
        'no_channel' => 'Ajoutez d\'abord une adresse e-mail ou un numéro à votre profil : nous y enverrons le code.',
        'step_up_obligations' => 'Votre compte a encore des engagements en cours : terminez-les, puis redemandez un code.',
    ],
    'activity_log' => [
        'export_too_large' => 'Bari na lool ngir génne ko : wàññil seetu yi.',
        'export_needs_email' => 'Cet export dépasse 5 000 lignes : il est préparé puis envoyé par e-mail. Ajoutez une adresse e-mail à votre compte, ou resserrez les filtres.',
        'export_link_invalid' => 'Lënk bi jeex na walla baaxul.',
        'date_range_inverted' => 'La date de début doit précéder la date de fin, ou lui être égale.',
        'date_range_too_long' => 'La période exportée ne doit pas dépasser un an.',
    ],
    'agency' => [
        // TCK-2937 (ADR-0125) — l'agence ouverte depuis l'orientation.
        'already_admin' => 'Vous administrez déjà une agence : passez par son espace.',
        'ninea_taken' => 'Ce NINEA est déjà porté par une autre agence.',
        'phone_unverified' => 'Vérifiez d\'abord votre numéro de téléphone pour ouvrir une agence.',
        'unverified_publication' => 'Votre agence doit être vérifiée par notre équipe avant de mettre un bien en ligne.',
        'active_profile_missing' => 'Amul benn profil agence bu dox.',
        'admin_email_taken' => 'Am na compte bu am e-mail administrateur bii ba noppi.',
        'admin_phone_taken' => 'Un compte existe déjà avec ce numéro vérifié du gérant.',
        'context_missing' => 'Amul benn agence bu dox.',
        'currency_locked' => 'La devise de l\'agence ne peut pas être changée.',
        'id_required' => 'War nga wax agence bi.',
        'individual_no_custom_roles' => 'Ajance ind amul rol yu ñu defar ci boppam.',
        'individual_no_owner_invites' => 'Ajance ind doxoo mën inviter borom kër.',
        'individual_no_team' => 'Ajance ind amul kuréel mu mën a toppatoo.',
        'kyc_not_verified' => 'KYC agence bi war nañu ko dëggal balaa ñuy dëggal agence bi.',
        // TCK-3738 (P318.06) — rouvrir une agence fermée, puis lui nommer un administrateur.
        'not_closed' => 'Cette agence n\'est pas fermée.',
        'reopen_kyc_not_verified' => 'Le dossier de vérification de l\'agence n\'est plus valide : elle rouvre par une nouvelle décision sur ce dossier.',
        'not_active' => 'Cette agence n\'est pas active : rouvrez-la d\'abord.',
        'has_administrator' => 'Cette agence a déjà un administrateur : c\'est à lui de nommer les autres.',
        'not_suspended' => 'Ajaans bii taxawaluñu ko.',
        'reinstate_first' => 'Ajaans bii dañu ko taxawal : neddi taxawal bi ci kanam, ak ab lay.',
        'staff_only' => 'Xibaar yii, liggéeykati ajaans bi rekk ñoo ko moom.',
        'standard_only' => 'Fonctionnalité bii, agence standard yi rekk ñoo ko am.',
        'suspended' => 'Ajaans bii dañu ko taxawal : sa bataaxal yi mën nañu leen jàng ak génne, waaye dara mënul soppiku.',
        // TCK-3617 (P295.05) — le même refus, dit à qui n'est pas de l'agence.
        'suspended_tiers' => "L'agence qui gère ce dossier est suspendue : ce geste n'est pas possible tant que la suspension dure. Vous pouvez toujours consulter le dossier, payer en ligne ce qui est dû, annuler votre visite ou votre réservation et donner votre préavis.",
    ],
    'agency_member' => [
        'already_in_other_agency' => 'Jàngalekat bi nekk na ci beneen agence.',
        'cannot_remove_last_admin' => 'Du ñu mën digal mujj admin bi ci agence bi.',
        'cannot_remove_primary_admin' => 'Mën nañu digal admin bu njëkk bi.',
        'not_in_agency' => 'Jàngalekat bi nekkul ci agence bi.',
        'not_staff' => 'Ajaŋ walla njiitu ajaans bi rekk lañu mën a génne ci ekip bi ; boroom kër bokkul ci.',
        'portfolio_not_empty' => 'Ki nga bëgg a génne am na liggéey yu mu yor : jox ko keneen, walla nangu génne ko te kenn du ko jël.',
        'handover_conflict' => 'Liggéey yi mu yor soppiku nañu bi ñuy jox : dara jaxasul, def ko ba ñaareel.',
        'user_not_found_by_email' => 'Ngemb bu email bi, jàngalekat amul.',
    ],
    'agency_role' => [
        'capability_not_held' => 'Vous ne pouvez accorder que les droits que vous tenez vous-même.',
        'clone_type_mismatch' => 'Rôle bi ñu jële jubluwul ci benn xeetu profil.',
        'in_use' => 'Rôle bii dañu koy jëfandikoo: jox profil yi beneen rôle balaa ngay ko far.',
        'last_administrator' => 'Mujj administrateur agence bi la: rôle bii dina ko jële toppatoo rôle yi, te kenn du ko ko mën a delloo.',
        'not_clonable' => 'Rôle bii mënuñu ko duppi.',
        'other_agency' => 'Rôle bii ci beneen agence la bokk.',
        'own_assignment' => 'Vous ne pouvez pas changer votre propre rôle dans l\'agence.',
        'own_role' => 'Vous ne pouvez pas changer le rôle que vous portez.',
        'platform_capability' => 'Capacité bu plateforme bi rekk: :capabilities. Benn rôle agence mënu ko yor.',
        'profile_type_mismatch' => 'Rôle bii jubluwul ci benn xeetu profil.',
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
        'overlaps' => 'Ñàkk bu jëm ci moom dafa am ba noppi walla mu ngi dox ci diir boobu.',
        // TCK-2666 — modifier une absence terminée ou révoquée.
        'closed' => 'Cette absence est terminée ou révoquée : elle ne se modifie plus.',
    ],
    'agent_handover' => [
        'member_not_staff' => 'Jox liggéey bi, ajaŋ walla njiitu ajaans bi rekk la jëm ; boroom kër bokkul ci.',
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
        'account_blocked' => 'Kont bii dañu ko tëj.',
        'insufficient_privileges' => 'Sañ-sañ yi doyuñu.',
        'oauth_email_taken' => 'Un compte existe déjà avec cette adresse e-mail. Entrez avec votre e-mail, ou réinitialisez votre mot de passe.',
        'oauth_not_configured' => 'Connexion bii configurerouñu ko.',
        'oauth_state_invalid' => 'Connexion bi jeex na walla baaxul. Tàmbaliwaatal.',
        'super_admin_required' => 'Super-administrateur yi rekk ñoo mën a dugg fii.',
        'unauthenticated' => 'War nga dugg ci sa compte.',
    ],
    'booking' => [
        // TCK-2734 (décision 7 du porteur, 2026-11-12 : le bail libère le bien à son envoi en signature)
        'application_already_accepted' => 'Une autre candidature est déjà acceptée sur ce bien : annulez-la, ou envoyez son bail en signature, avant d\'en accepter une seconde.',
        'cannot_cancel' => 'Wootu bii mënuñu ko neenal ni mu nekke léegi.',
        'cannot_expire' => 'Wootu bii mënuñu ko jeexal: war na nekk ci xaar.',
        // TCK-2873 (ADR-0110 § 5)
        'counter_offer_expired' => 'Cette contre-proposition a expiré : elle ne peut plus être acceptée ni déclinée.',
        'counter_offer_not_allowed' => 'Seule une offre d\'achat en attente peut recevoir une contre-proposition.',
        'counter_offer_customer_without_account' => 'Ce client n\'a pas de compte : il ne pourrait pas répondre à une contre-offre.',
        'counter_offer_not_open' => 'Cette contre-proposition n\'attend plus de réponse : elle a été remplacée, déjà traitée, ou l\'offre n\'est plus en attente.',
        // TCK-2579
        'customer_required' => 'Une réservation saisie par l\'agence doit désigner un client.',
        'dates_overlap' => 'Beneen wootu bu ñu dëggal am na ba noppi ci bés yii ci kër gii.',
        'dates_unavailable' => 'Bis yii jëfandikoowuñu leen ci kër gii.',
        // TCK-2872 (ADR-0110 § 2)
        'dossier_closed' => 'Cette demande est close : son dossier reste lisible, mais n\'accepte plus de pièce ni de demande.',
        'dossier_not_found' => 'Cette réservation n\'a pas de dossier : seules une candidature et une offre en ont un.',
        'dossier_piece_not_found' => 'Cette pièce ne fait pas partie du dossier de cette demande.',
        'dossier_piece_received' => 'Cette pièce est déjà reçue : il n\'y a rien à demander.',
        'dossier_request_throttled' => 'Cette pièce a déjà été demandée il y a moins de 24 heures.',
        'expire_race' => 'Statut wootu bi soppiku na ci diggante bi. Yeesalal page bi.',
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
        'not_found' => 'Wootu bi gisuñu ko.',
        'not_in_active_agency' => 'Wootu bii bokkul ci sa agence bu dox bi.',
        'not_pending_confirm' => 'Wootu buy xaar rekk lañu mën a dëggal.',
        'not_pending_reject' => 'Wootu buy xaar rekk lañu mën a bañ.',
        // TCK-3697 (P309.04)
        'customer_unavailable' => 'Cette fiche client n\'appartient pas à l\'agence du bien, ou vous n\'y avez pas accès.',
        'own_property' => 'Mënuloo woote sa kër boppam.',
        // TCK-2747 (décision 6 du porteur, 2026-11-12)
        'property_already_leased' => 'Ce logement est loué, ou un bail est en préparation, pour la date d\'entrée demandée : la candidature ne peut être acceptée que pour une entrée après la fin du bail.',
        // TCK-3245 (P267.06, décision du porteur)
        'property_deleted' => 'Ce bien a été supprimé : la demande ne peut plus être acceptée. Refusez-la pour prévenir le client.',
        'property_unavailable' => 'Kër gii nekkul ci woote.',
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
        'receipt_unpaid' => 'Quittance bi, fay bu ñu fay ba noppi rekk la.',
        'refund_exceeds_paid' => 'Delloo bi mënul a ëpp xaalis bi ñu fay.',
        'refund_fractional' => 'Limu bii am na ay ñaari lim yu xaalis bi amul.',
        'refund_settled_by_platform' => 'Cet acompte a été encaissé en ligne par la plateforme : son remboursement passe par le fournisseur de paiement.',
        'refund_unpaid' => 'Fay bu ñu fay ba noppi rekk lañu mën a delloo.',
    ],
    'boost' => [
        'bump_cooldown' => 'Kër gii yékkati nañu ko des na 24 waxtu. Mën ngeen ko yékkati ci :available_at.',
        'idempotency_key_reused' => 'Cette demande d’achat a déjà servi pour une autre offre ou un autre bien. Rouvrez la fenêtre d’achat.',
        'no_space' => 'Kër gii bokkul ci benn bérab : mënuñu ko yokk gis-gis.',
        'not_live' => 'Yokk gis-gis gii jeex na.',
        'offer_featured_only' => 'Vedette rekk lañu mën a may.',
        'product_inactive' => 'Jaay gii amatul.',
        'property_not_public' => 'Kër gu ñu siiwal te ñu koy gis rekk lañu mën a yokk gis-gis.',
        'stats_window_too_wide' => 'Diir bi mënul ëpp 92 fan.',
    ],
    'business_enum' => [
        'value_in_use' => 'Valeur bii dañu koy jëfandikoo, mënuñu ko far.',
        'value_not_found' => 'Valeur bi gisuñu ko.',
    ],
    'calendar' => [
        'feed_agency_required' => "Choisissez l'agence de votre lien d'agenda : vous travaillez pour plusieurs agences.",
        'feed_not_staff' => 'Lëkkalekaayu ajandaa bi, liggéeykatu ajaans ak prestataire yi rekk la.',
        'other_agency_forbidden' => 'Administrateur yi rekk ñoo mën a xool yeneen agence.',
    ],
    'calendar_feed' => [
        'limit_reached' => 'Kër gii dafa egg ci lim bu mag bi ci calendrier yu ñu jële.',
        'property_closed' => 'Kër gii dañu ko denc, jaay ko, walla duñu ko luwe ci guddi walla ci ayubés : calendrier bi dootul synchroniser.',
        'sync_throttled' => 'Calendrier bii leegi lañu ko synchroniser. Jéemaatal ci benn simili.',
        'unsafe_url' => 'Lien calendrier bii mënuñu koo jële : dafa wara nekk HTTPS te jëm ci benn service bu ubbeeku.',
    ],
    'commission' => [
        // TCK-3710 (P314.08) — remettre à payer une ligne déjà due.
        'already_due' => 'Cette commission est déjà à payer.',
        'not_due' => 'Komisiyoŋ bu ñu war a fey rekk lañu mën a bind ne fey nañu ko walla neenal ko.',
        // TCK-2661 — le solde groupé et la date du paiement.
        'settle_mismatch' => 'Ces commissions ne peuvent pas être soldées ensemble : elles doivent toutes appartenir au même bénéficiaire, dans votre agence.',
        // P268.07 — un solde groupé est dans une seule devise.
        'mixed_currencies' => 'Ces commissions sont dans des devises différentes : payez-les séparément.',
        'paid_before_earned' => 'La date de paiement précède la date à laquelle une commission a été acquise.',
    ],
    'credits' => [
        'insufficient' => 'Sa kredi doyul : des na la :missing kredi (sa kredi : :balance).',
        'no_space' => 'Amul bérab bu dox : tannal benn bérab ngir gis ay kredi am.',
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
        'participant_not_found' => 'Participant bii bokkul ci waxtaan wi.',
        'participant_required' => 'War na am beneen participant benn lu mu gën a tuuti.',
    ],
    'customer' => [
        'attached_to_open_lease' => 'Ce client est titulaire d\'un bail en attente de signature ou en cours : il ne peut pas être supprimé tant que ce bail est ouvert.',
        'duplicate' => 'Am na kiliyaan ci sa ajaans bu am nimero bii walla email bii.',
        // P15.01 (TCK-2351) — inviter le client de la fiche à créer son compte.
        'invite_already_linked' => "Cette fiche est déjà rattachée à un compte : il n'y a personne à inviter.",
        'invite_no_contact' => "Cette fiche n'a pas de coordonnée où envoyer l'invitation : ajoutez une adresse e-mail.",
        'pipeline_stage_invalid' => 'Étape bi baaxul.',
        // TCK-2591 — l'écart d'une étape proposée qui a changé depuis l'affichage.
        'suggested_stage_stale' => "Cette étape proposée n'est plus d'actualité : rechargez la fiche.",
        // TCK-2874 (ADR-0110 § 8) — défaire le passage en Négociation fait par l'acceptation.
        'stage_undo_unavailable' => "Cette étape a changé depuis l'acceptation : il n'y a plus rien à annuler.",
        'stage_undo_expired' => "Le passage en Négociation ne s'annule que dans les 24 heures qui suivent l'acceptation.",
    ],
    'dashboard' => [
        'invalid_scope' => 'Wàll wi ñu laaj war na nekk « mine » walla « agency ».',
        // TCK-2791 — `period` des tableaux de bord : une liste fermée.
        // TCK-2865 — `last_12_months` ajouté à la liste.
        'invalid_period' => 'La période demandée doit être « current_month », « last_month » ou « last_12_months ».',
    ],
    'data_export' => [
        'expired' => 'Export données bii jeex na.',
    ],
    'deposit_refund' => [
        'already_refunded' => 'Kaution bi delloo nañu ko ba noppi.',
        'amount_required' => 'Mbënd mi war a am, bu nu war a delloo.',
        'exceeds_remaining' => 'Mbënd mi gënal kaution bi des.',
        'held_by_landlord' => 'Le bailleur a reçu cette caution : lui seul peut la rendre au locataire.',
        'lease_not_ended' => 'Luwé bi war a jeex walla mujj bala ñu delloo kaution.',
        'no_deposit' => 'Amul kaution bu ñuy delloo.',
        'not_collected' => 'Aucune caution n\'a été encaissée pour ce bail : rien n\'est à rembourser.',
        'reason_required' => 'Su delloo gi gen, motivation lañu war a indi.',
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
        'file_missing' => 'Amul benn fichier bu ñu takk ci document bii.',
        // TCK-2759 (ADR-0099, amendement du 2026-11-12)
        'internal_customer_only' => 'Seul un document de fiche client peut être gardé pour l\'agence.',
        'internal_own_upload' => 'Une pièce déposée par le client lui-même reste visible pour lui.',
        // TCK-2655
        'invalid_target' => 'La cible attendue est « lease:{id} » ou « property:{id} ».',
        'owner_not_found' => 'Mbir mi ñuy takk document bi gisuñu ko.',
        'profile_piece_not_versioned' => 'Une pièce de profil ne se versionne pas : renvoyez-la depuis votre profil.',
        // TCK-2909
        'profile_piece_by_kyc' => "Une pièce d'identité, un RIB ou un NINEA se dépose depuis le parcours des pièces du profil.",
        'pdf_template_missing' => 'Modèle document bi gisuñu ko.',
        'pdf_uploader_missing' => 'Document bi mënuñu ko defar te amul ki ko def.',
        'unsupported_type' => 'Xeetu mbir mii mënul am document.',
        'verify_forbidden' => 'Administrateur yi rekk ñoo mën a dëggal document yi.',
        // TCK-3429 (P289.05)
        'version_file_missing' => 'Le fichier de cette version est introuvable : elle ne peut pas être restaurée.',
        'version_mismatch' => 'Version bii bokkul ci document bii.',
        'version_not_found' => 'Version bi gisuñu ko.',
    ],
    'email' => [
        'already_verified' => 'Adrees e-mail bii dëggal nañu ko ba noppi.',
        'missing' => 'Amul benn adrees e-mail ci kont bii.',
        'change_requires_proof' => 'Adrees e-mail bu ñu dëggal mënuñu ko soppi ci profil bi léegi.',
    ],
    'export' => [
        'forbidden' => 'Amuloo sañ-sañ génne donne yii.',
        'entity_unknown' => 'Export bii xamuñu ko.',
        // TCK-2866 (ADR-0115) — le fichier gardé d'un export, passé son échéance.
        'file_expired' => 'Ce fichier d\'export a expiré : relancez l\'export.',
    ],
    'failed_job' => [
        'bulk_retry_limit' => 'Liggéey yu daanu dafa bari lool ngir tàmbaliwaat leen benn yoon.',
        // TCK-3071 — le rejeu d'une tâche non sûre, refusé sans `force`.
        'replay_unsafe' => 'Ce rejeu peut appliquer une seconde fois un geste d\'argent ou un envoi : confirmez avec « Rejouer quand même ».',
    ],
    'feature_flag' => [
        'unknown' => 'Fonctionnalité bii xamuñu ko.',
    ],
    'filter' => [
        'identifier_invalid' => 'Filtre :filter dafay xaar identifiant bu nekk nimero.',
    ],
    'geo' => [
        'link_unresolved' => 'Lien bii jëmul ci benn bérab bu ñu man a jàng.',
        'merge_into_self' => 'Benn gox du boole ak boppam.',
        'merge_other_city' => 'Ñaari gox yi war nañu bokk ci benn dëkk.',
        'merge_target_inactive' => 'Gox bi ñu jëm dañu ko bañ, walla boole nañu ko ba noppi.',
        'name_taken' => 'Tur wii am na ba noppi ci dëkk bii.',
        'neighborhood_not_pending' => 'Gox bii nekkatul di xaar ñu saytu ko.',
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
        'attached_to_open_lease' => 'Garant bii dafa lëkkaloo ak ab bayle buy xaar xaatim walla bu ngi dox : nangeel ko jëlee ci bayle bi njëkk.',
    ],
    // TCK-3071 — relancer les sondes : une fois toutes les 30 s par opérateur.
    'health' => [
        'refresh_throttled' => 'Les sondes viennent d\'être relancées. Réessayez dans :seconds s.',
    ],
    'http' => [
        'bad_gateway' => 'Benn service bu nu bokk tontuwul ni mu waroon.',
        'bad_request' => 'Laaj bi baaxul.',
        'client_error' => 'Laaj bi mënul a mat.',
        'conflict' => 'Jëf ji dafa juuyoo ak ni mbir mi nekke léegi.',
        'forbidden' => 'Amuloo sañ-sañ def lii.',
        'gateway_timeout' => 'Benn service bu nu bokk yàgg na lool ci tontu.',
        'gone' => 'Lii amatul.',
        'locked' => 'Lii dañu ko tëj.',
        'method_not_allowed' => 'Méthode bii nangouñu ko ci adrees bii.',
        'not_acceptable' => 'Format bi nga laaj amul.',
        'not_found' => 'Lii nga laaj gisuñu ko.',
        'page_expired' => 'Session bi jeex na. Yeesalal page bi.',
        'payload_too_large' => 'Li nga yónni dafa rëy lool.',
        'payment_required' => 'Fay dafa war.',
        'request_timeout' => 'Laaj bi yàgg na lool.',
        'server_error' => 'Njuumte am na. Jéemaatal ci kanam.',
        'service_unavailable' => 'Service bi nekkul fi léegi.',
        'too_many_requests' => 'Jéem nga lu bari. Jéemaatal ci kanam.',
        'unauthorized' => 'War nga dugg ci sa compte.',
        'unprocessable' => 'Laaj bi mënuñu ko def.',
        'unsupported_media_type' => 'Xeetu fichier bii nangouñu ko.',
    ],
    'idempotency' => [
        'in_progress' => 'Cette demande est déjà en cours d’envoi. Patientez quelques secondes, puis réessayez.',
        'key_invalid' => 'Cette clé d’envoi n’a pas la forme attendue.',
        'key_reused' => 'Cette demande a déjà été envoyée avec un autre contenu. Rechargez la page, puis renvoyez-la.',
    ],
    'impersonation' => [
        'no_session' => 'Amul jël-bopp bu ubbeeku.',
        'query_refused' => 'Ubbi walla tëj ab impersonation du jël benn paramètre ci adrees bi.',
        'read_only' => 'Jàng rekk ci jël-bopp bi : mënuloo soppi dara.',
        'target_inactive' => 'Kont bii doxul : mënuloo ko jël ni sa bopp.',
        'target_operator' => 'Mënuloo jël ni sa bopp ab liggéeykatu platform bi.',
        'target_self' => 'Mënuloo jël sa bopp ni beneen.',
    ],
    'integration' => [
        'not_payment' => 'Intégration fay rekk moo am adrees notification.',
        'other_agency_forbidden' => 'Intégration yu sa agence rekk nga mën a toppatoo.',
        'provider_retired' => 'Fournisseur retiré : cette intégration ne se teste plus, et ses identifiants ne se remplacent plus.',
    ],
    'inventory' => [
        'already_signed_landlord' => 'Boroom kër gi signer na état des lieux bii ba noppi.',
        'already_signed_tenant' => 'Luwekat bi signer na état des lieux bii ba noppi.',
        'cannot_dispute' => 'État des lieux bii mënuñu ko xuloo ni mu nekke léegi.',
        'cannot_sign' => 'État des lieux bii mënuñu ko signer ni mu nekke léegi.',
        'not_draft' => 'État des lieux bu nekk brouillon rekk lañu mën a soppi.',
        'not_draft_submit' => 'État des lieux bu nekk brouillon rekk lañu mën a yónni ngir signature.',
        'pdf_unsigned' => 'PDF bi dina am su ñaari wàll yi signeree.',
        'signed_locked' => 'État des lieux bu ñu signer, mënatuñu ko soppi.',
        'tenant_not_found' => 'Luwekat bu bail bi gisuñu ko.',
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
        'sms_daily_cap_reached' => 'Limu woote yi ci SMS ci bés bi jot na ci agence bi. Jéemaatal ëllëg, walla woo ko ci e-mail.',
        // TCK-2927 (ADR-0123 § 4) — invitation partagée : le lien ne prouve pas le numéro.
        'code_required' => 'Cette invitation s\'accepte par le code envoyé par SMS au numéro invité.',
        'phone_mismatch' => 'Nimero bii du bi ñu yónne woote bi.',
        'profile_unavailable' => 'Le profil visé par cette invitation n\'est plus disponible (suspendu ou inactif). Demandez une nouvelle invitation à l\'agence.',
        'service_provider_profile_exists' => 'Ce compte a déjà un profil de prestataire. Demandez à l\'agence de vous inviter à l\'adresse ou au numéro de ce compte : l\'invitation rejoindra alors ce profil.',
        'email_mismatch' => 'Email bu nga dugg ci compte bi du jaadu ak email bu invitation bi.',
        // TCK-3223 (P263.03) — le compte du destinataire est bloqué : le refus ne le nomme pas.
        'recipient_unreachable' => 'Cette personne ne peut pas être jointe pour le moment.',
        'requires_login' => 'Email bii dafa am ab compte. Dugg al ngir nangu invitation bi.',
        'token_accepted' => 'Lëkkalekaay bi nanguwoon nañu ko.',
        'token_expired' => 'Lëkkalekaay bi jeex na.',
        'token_not_found' => 'Lëkkalekaay bi gisuñu ko.',
        'token_revoked' => 'Lëkkalekaay bi indi nañu ko ci suuf.',
        // TCK-3225 (P263.04) — l'émetteur est bloqué : `suspended` à qui la relance, `token_suspended` à l'invité.
        'suspended' => 'Cette invitation est suspendue. Annulez-la, puis envoyez-en une nouvelle.',
        'token_suspended' => 'Cette invitation ne peut pas être acceptée pour le moment. Demandez-en une nouvelle à l\'agence.',
        'token_sent' => 'Lëkkalekaay bi ngir xaar la.',
        // P15.01 (TCK-2351) — la fiche visée a reçu un autre compte depuis l'envoi.
        'tenant_already_linked' => "Cette fiche a été rattachée à un autre compte depuis l'envoi de l'invitation. Demandez une nouvelle invitation à l'agence.",
    ],
    'invoice' => [
        'amount_too_large' => 'Le montant total de la facture dépasse le maximum enregistrable.',
        'cannot_cancel' => 'Facture bii mënuñu ko neenal ni mu nekke léegi.',
        'cannot_credit' => 'Seule une facture payée puis entièrement remboursée, sans avoir, reçoit un avoir.',
        'cannot_mark_paid' => 'Facture bii mënuñu ko màndargaal ni lu ñu fay ni mu nekke léegi.',
        'cannot_reopen' => 'Seule une facture marquée payée, sans avoir, se remet à payer.',
        'due_date_passed' => 'L\'échéance de la facture est passée. Choisissez-en une nouvelle pour l\'envoyer.',
        'foreign_target' => 'Bii bail walla bii réservation bokkul ci agence bu facture bi.',
        'no_duplicate_to_refund' => 'Aucun encaissement ne reste à rembourser sur cette facture.',
        'duplicate_refund_by_platform' => 'Takussan a encaissé cette somme : son remboursement passe par Takussan.',
        'not_draft_send' => 'Facture bu nekk brouillon rekk lañu mën a yónni.',
        'recipient_mismatch' => 'Le destinataire de la facture doit être le client de la réservation ou le locataire du bail.',
        'reopen_paid_out' => 'Cette somme est déjà dans un reversement au bailleur : annulez d\'abord ce reversement.',
        'exit_penalty_in_notice' => 'L\'indemnité de ce départ est encore attendue : renoncez-y depuis la fiche du bail, « Renoncer à l\'indemnité ».',
        'reopen_reconciled' => 'Ce règlement est rapproché de la banque : annulez d\'abord le rapprochement.',
        'reopen_settled_online' => 'Cette facture a été réglée en ligne : son paiement passe par le fournisseur, elle ne se remet pas à payer ici.',
        'status_transition_invalid' => 'Soppi statut facture bii nangouñu ko.',
        'target_not_billable' => 'Une réservation annulée, refusée ou expirée, ou un bail non signé, ne se facture pas.',
        'target_not_found' => 'Mbir mi ñuy facturer gisuñu ko.',
        'unsupported_target' => 'Xeetu mbir mii mënuñu ko facturer.',
    ],
    'kyc' => [
        'document_file_missing' => 'Le fichier de cette pièce est introuvable.',
        'documents_missing' => 'Kayitu KYC yu des: :missing.',
        'locked' => 'Dossier KYC bu ñu dëggal, dañu koy tëj.',
        'not_reopenable' => 'Seul un dossier KYC vérifié peut être rouvert.',
        'not_transitionable' => 'Dossier KYC bu ñu yónni rekk lañu mën a saytu.',
        'unknown_document_type' => 'Xeetu kayitu KYC bii xamuñu ko.',
        // TCK-3080 — « Prévenir l'agence » d'une échéance KYC, à la main.
        'remind_too_soon' => 'L\'agence a déjà été prévenue il y a moins de 24 heures.',
        'remind_without_expiry' => 'Ce dossier n\'a pas d\'échéance : il n\'y a rien à rappeler.',
    ],
    'lead' => [
        'already_converted' => 'Laaj bii def nañu ko fiche kiliyaan ba noppi.',
        'contact_unavailable' => 'Kër gii amul ku ñu mën a jokkoo léegi. Sa laaj yónnewul.',
        'not_convertible' => 'Laaj bu ñu yónne ci formulaire bi rekk moo mën a nekk fiche kiliyaan.',
        // TCK-2884 — « Annuler » un traitement sur une demande non traitée.
        'not_handled' => 'Cette demande n\'est pas marquée traitée : il n\'y a rien à annuler.',
        'without_agency' => 'Laaj bii amul benn ajaans : du mën a nekk fiche kiliyaan.',
    ],
    'lease' => [
        'exit_penalty_not_due' => 'Aucune indemnité de départ n\'est à payer sur ce bail.',
        'exit_penalty_paid' => 'L\'indemnité de départ est déjà réglée : on ne peut plus y renoncer.',
        'commission_forbidden' => 'Personelu ajaans bi rekk ñoo mën a tëral komisioŋ bi ak ki ko jëflante, su ñu leen may ubbi ay kontaraa.',
        'commission_locked' => 'Komisioŋ bi ak ki ko jëflante dañuy tëru ci kontaraa bu nekkagul ci jëfandikoo : bu ñu ko taalee, komisioŋ bi séddalees na ko ba noppi.',
        'console_end_not_open' => 'La console ne met fin qu\'au bail en cours d\'un hôte particulier bloqué, quand personne d\'autre ne peut agir du côté du bailleur.', // P345.02
        'currency_mismatch' => 'Le bail doit être dans la devise de l\'agence.',
        'guarantor_already_attached' => 'Garant bii takk nañu ko ci bail bi ba noppi.',
        // TCK-607 (n3) — ADR-0042, amendement du 2026-11-16.
        'guarantors_frozen' => 'Les garants d\'un bail signé sont figés : seul un bail renouvelé qui n\'a encore aucun garant peut en recevoir un.',
        'max_guarantors' => 'Benn luwé du mën a am lu ëpp 3 ñu koy wóolu.',
        'not_activatable' => 'Bayle bu nekk ci brouillon walla buñuy xaar xaatim rekk lañu mën a doxal.',
        'not_active_schedule' => 'Bail buy dox rekk moo mën a defar échéancier.',
        'not_draft_activate' => 'Bail bu nekk brouillon rekk lañu mën a doxal.',
        // TCK-2764 — abandonner un brouillon jamais envoyé en signature.
        'not_draft_abandon' => 'Seul un bail en brouillon, jamais envoyé en signature, s\'abandonne : un bail envoyé ou en vigueur se résilie.',
        'abandon_has_payments' => 'Une échéance de ce brouillon est saisie : de l\'argent saisi ne disparaît pas avec un brouillon. Annulez-la, puis abandonnez le brouillon.',
        // TCK-2764 4a — seul un état des lieux engagé retient le brouillon ; un brouillon d'état des lieux part avec lui.
        'abandon_has_inventory' => 'Un état des lieux engagé — envoyé en signature, signé ou contesté — est établi sur ce brouillon : il ne disparaît pas avec lui. Ce brouillon ne peut donc pas être abandonné.',
        'not_found' => 'Bail bi gisuñu ko.',
        // ADR-0148 (TCK-3479)
        'own_tenant' => 'Vous êtes le locataire de ce bail : un autre membre de l\'agence doit l\'établir.',
        'property_already_leased' => 'Un autre bail est en cours sur ce bien à ces dates : celui-ci ne peut pas prendre effet. Changez ses dates, ou attendez la fin de l\'autre bail.',
        // ADR-0148, amendement du 2026-12-25 (TCK-3610)
        'property_already_sold' => 'Une vente de ce bien est déjà signée : celle-ci ne peut pas prendre effet. Annulez d\'abord l\'autre vente si elle n\'aboutit pas.',
        // TCK-3774 (P326.03) — annuler une rupture quand un autre contrat a pris la place.
        'notice_cancel_property_leased' => 'Un nouveau bail a été signé sur ce bien depuis le préavis : le départ ne s\'annule plus.',
        'notice_cancel_property_sold' => 'Une autre vente de ce bien a été signée depuis : cette annulation ne se reprend plus.',
        'rent_review_above_contract_cap' => 'Kontra bi ñu xaatim dafa tëj soppi lowe bi ci :max % : mënuñu ko forcer. Jaaral ci yeesal bayle bi walla ab yokk bu ñu xaatim.',
        'renewal_overlaps_paid_schedule' => 'Une échéance du bail en cours, dans la période que le renouvellement reprend, est déjà réglée ou en cours de règlement : le renouvellement ne l\'annule pas. Faites commencer le renouvellement après elle ; si elle a été marquée payée par erreur, annulez d\'abord cet encaissement. Un renouvellement déjà en attente de signature se résilie, puis s\'en crée un autre.',
        'termination_overlaps_paid_schedule' => 'Une échéance de loyer postérieure à la date de sortie est déjà réglée ou en cours de règlement : la résiliation ne l\'annule pas. Remboursez-la, puis résiliez.',
        'renewal_parent_not_renewable' => 'Bayle bi ñuy yeesal du dox ba tey (yégle walla dakkal) : yeesal bii mënul a am doole. Dakkal ko, ba noppi defar beneen su soxlawee.',
        // TCK-2753 (r0) — un bail échu ne se renouvelle ni sur un bien supprimé, ni au nom d'un bailleur parti.
        'renewal_property_deleted' => 'Le bien de ce bail a été supprimé : le bail ne se renouvelle plus. Créez un nouveau bail sur un bien de l\'agence.',
        'renewal_owner_departed' => 'Le propriétaire de ce bail a quitté l\'agence, ou son accès est suspendu : le bail ne se renouvelle plus à son nom.',
        // TCK-3778 (P326.05, ADR-0151).
        'sale_not_renewable' => 'Une vente ne se renouvelle pas. Pour la corriger, annulez-la, puis refaites un contrat.',
        // ADR-0152 § 5 (TCK-3758)
        'month_not_missing' => 'L\'un de ces mois n\'est pas signalé sans loyer, ou son loyer vient d\'être émis : relisez le bail.',
        'schedule_exists' => 'Échéancier bi defar nañu ko ba noppi.',
        // ADR-0152 (TCK-3756)
        'settled_month_out_of_range' => 'Le dernier mois réglé doit être compris entre :from et :to, au format AAAA-MM, ou « none » si aucun ne l\'est.',
        'terms_locked' => 'Sarti bayle bu ñu xaatim mënuñu leen soppi : defal ab yokk walla bayle bu bees.',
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
        'already_signed' => 'Xaatim nga kontraa bii ba noppi.',
        'code_locked' => 'Kood yu baaxul bari nañu : xaatim bi tëju na diirub 15 simili.',
        'contract_missing' => 'Kontraa bu taxaw bu bayle bii gisuñu ko : xaatim bi taxaw na. Jokkooal ak ndimbal.',
        // TCK-3431 (P289.06)
        'contract_unavailable' => 'Le contrat ne peut pas être lu pour le moment. Réessayez dans quelques minutes.',
        'invalid_code' => 'Kood bi baaxul walla jeex na.',
        'not_requestable' => 'Bayle bu nekk ci brouillon walla buñuy xaar xaatim rekk lañu mën a yónne ngir xaatim.',
        'not_requested' => 'Amul kontraa buñuy xaar xaatim : laaj bi lañu wara jëkk a yónne.',
        // TCK-3255 (P267.05, décision du porteur)
        'property_deleted' => 'Le bien de ce bail a été supprimé : le bail ne peut plus être envoyé en signature. Créez un nouveau bail sur un bien de l\'agence.',
        'resend_too_soon' => 'Yónne nañu kood leegi : xaaral benn simili balaa ngay laaj beneen.',
        'seasonal_without_end' => "Ce bail saisonnier n'a pas de date de fin : ajoutez-la avant de l'envoyer en signature.",
        'terms_changed' => 'Bayle bi soppiku na bi ñuy waajal kontra bi : dara fëjjul. Laajaatal xaatim bi.',
        'term_over' => 'La date de fin de ce bail est passée : il ne se signe plus ici. Corrigez ses dates, ou enregistrez le contrat déjà signé sur papier.', // P359.03
        'sms_not_sent' => 'Le code n\'a pas pu partir par SMS : réessayez dans une minute, ou contactez le support.',
        'sms_limit_reached' => 'Trop de codes demandés par SMS en une heure : redemandez-en un dans :minutes min.',
        'no_destination' => 'Aucun moyen de vous envoyer le code : vérifiez votre numéro de téléphone depuis votre profil, puis réessayez.',
        'tenant_without_account' => 'Kiy luye bayle bii amul kont : xaatimal ci kayit te boole ci kontraa bi ñu scanné.',
        'tenant_without_name' => 'Le locataire de ce bail n\'a pas de nom : complétez sa fiche (prénom et nom), puis relancez la demande de signature.',
    ],
    'lease_payment' => [
        'not_a_sale' => 'Seule une vente reçoit une part de son prix.', // TCK-4062
        'exceeds_sale_price' => 'Ce montant dépasse ce qui reste à recevoir sur le prix de vente.',
        'cancelled' => 'Fey bii, yeesal bi moo ko far : warul ñu koy fey te duñu ko jël.',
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
        'deposit_refund_paid_by_payout' => 'Kaution bu ñu delloo, ci reversement bi lañu koy fey, du ak loxo.',
        'late_fee_not_due' => 'Amul penalité bu des ci fey bii.',
        'lease_not_active' => 'Seul un bail actif ou en préavis reçoit une ligne de paiement.',
        'no_duplicate_to_refund' => 'Aucun doublon d\'encaissement ne reste à rembourser sur cette échéance.',
        'duplicate_refund_by_platform' => 'Takussan a encaissé cette somme : son remboursement passe par Takussan.',
        'not_overdue' => 'Seule une échéance due, non soldée et échue se relance.',
        'receipt_not_a_payment' => 'Kaution bu ñu delloo du fey bu luwékat bi : amul kitaas.',
        'receipt_unpaid' => 'Kitaas bi, ñu ngi koy jox rekk su luyer bi feyoo.',
        'type_from_schedule' => 'Un loyer ou une caution naît de l\'échéancier du bail : cette saisie ne prend que les charges, régularisations et pénalités.',
    ],
    'mail' => [
        'invitation_not_sent' => 'E-mail invitation bi mënuñu ko yónni.',
        'password_reset_not_sent' => 'E-mail soppi baatu jàll bi mënuñu ko yónni.',
    ],
    'maintenance' => [
        // TCK-2652
        'accept_after_completion' => 'Les travaux sont terminés : l\'intervention ne s\'accepte plus.',
        'actual_cost_needs_owner' => 'Njëg jii weesu na digu liggéey bu boroom kër gi ak li mu nangu : boroom kër gi rekk mën koo bind.',
        'already_accepted' => 'Liggéey bi nangu nañu ko ba noppi.',
        'amount_too_large' => 'Lim bii, bu ñu ko yokk ba unité devise bi, ëpp na li ñu mëna bind.',
        'before_photos_requires_acceptance' => 'Nataal yu « laata » yi, prestataire bi nangu liggéey bi rekk moo leen mën a yónnee.',
        'collaboration_ended_by_provider' => 'Ce prestataire a mis fin à la collaboration : envoyez-lui une invitation, qu\'il devra accepter.',
        'collaboration_transition' => 'Soppi statut collaboration bii sañuñu ko.',
        'cost_ambiguous' => 'Joxeel coût bi walla coût bu dëgg bi, du ñaar yépp.',
        'decline_after_accept' => 'Liggéey bi nangu nañu ko walla tàmbali nañu ko ba noppi : mënatul a bañ.',
        'dedicated_endpoint' => 'Soppi statut bii am na yoonam bu ko moom, du jaar ci statut bu ñépp.',
        'in_progress' => 'Maintenance mi ngi dox. Jéemaatal ci kanam.',
        'no_longer_assigned' => 'Cette intervention a été confiée à un autre prestataire : elle ne s\'accepte plus en votre nom.',
        'photos_closed' => 'Mënuñu yokk nataal ci laaj bu ñu tëj walla neenal.',
        // TCK-2911 (ADR-0120 § 3).
        'quote_alternatives_full' => 'Une intervention compte au plus :max devis concurrents.',
        'quote_amount_too_large' => 'Limu devis bi yépp ëpp na li ñu mëna bind.',
        'quote_expired' => 'Devis bii amatul solo : bisu jeexitalam wees na.',
        'reassign_after_completion' => 'Liggéey bi jeex na : liggéey bi kenn du ko jotaat.',
        // TCK-4044
        'schedule_changed_since_read' => 'La date du passage a changé. Relisez-la avant d\'accepter.',
        'slot_passed' => 'Le passage prévu est passé. Proposez un nouveau créneau pour accepter.', // P359.01
        'status_transition_invalid' => 'Soppi statut intervention bii nangouñu ko.',
        'terminal_request' => 'Laaj bu ñu tëj walla bu ñu neenal, kenn mënatu koo soppi.',
        // TCK-2786
        'not_awaiting_owner' => 'Cette intervention n\'attend pas la décision du bailleur : il n\'y a rien à lui rappeler.',
        'owner_reminder_too_soon' => 'Le bailleur a été relancé il y a moins de 24 heures. Vous pourrez le relancer à partir de :available_at.',
        'owner_unavailable' => 'Le bailleur de ce bien est parti, suspendu ou injoignable : il ne peut pas être relancé.',
        'works_started' => 'Les travaux ont commencé : la décision sur le devis ne se reprend plus.',
    ],
    'media' => [
        'file_rejected' => 'Ce fichier ne peut pas être ajouté : vérifiez sa taille et son format.',
        'photo_storage_failed' => 'Cette photo n\'a pas pu être enregistrée. Réessayez dans un moment.',
        'photo_unprocessable' => 'Nataal bii mënuñu ko liggéeyal. Seetal fichier bi te jéemaat.',
        'unsupported_target' => 'Mbir mii mënul am média.',
    ],
    'message' => [
        'no_recipient' => 'Amul kenn ku ñu mën a yónnee.',
        'self' => 'Mënuloo bindal sa bopp.',
    ],
    'messaging' => [
        'admin_only' => 'Admin rekk moo mën def lii.',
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
        'item_id_invalid' => 'Élément modération bi baaxul.',
        'already_decided' => 'Lii, defar nañu ko ba noppi.',
        'claim_not_held' => 'Yaw jàppuloo lii.',
        'concurrent_decision' => 'Beneen modérateur moo ngi def lenn ci annonce bii : yeesal file bi, ba noppi jéemaat.',
        'claimed_by_other' => 'Beneen modérateur moo ngi ci lii.',
        'decision_invalid_for_type' => 'Dogal bii mënul am ci xeetu lii.',
        'platform_hold' => 'Platform bi moo far yégle bii : platform bi rekk mën koo delloo ci internet.',
        // TCK-3053 — « Retirer du site… » sur un bien déjà verrouillé.
        'platform_hold_exists' => 'Cette annonce est déjà retirée par la plateforme : son verrou se lève par la file de modération.',
    ],
    'onboarding' => [
        'agent_not_owner' => 'Amul nga sañ-sañ ci profil agent bii.',
        'auto_space_disabled' => 'Sos bérëb bu boppam dañu ko fay : jaaral ci wizard bi.',
        'checklist_item_unknown' => 'Étape bii xamuñu ko.',
        'checklist_not_found' => 'Amul benn liste ci bail bii.',
        'owner_not_owner' => 'Amul nga acces ci profil borom kër bii.',
        'service_provider_not_owner' => 'Mënuloo soppi profil prestataire bii.',
        'service_provider_suspended' => 'Profil prestataire bii dañu ko taxawal : jeexal bindu bi du ko yeesal.',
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
        'amount_not_positive' => 'Xaalis bi ñuy fay war na ëpp tus.',
        'amount_short' => 'Xaalis bi ñu jot moo gën a tuuti xaalis bi ñu xaaroon.',
        'amount_unresolved' => 'Xaalis bi ñuy fay, mënuñu ko xam.',
        'checkout_in_progress' => 'Fey ci internet mungi dox ci bii échéance : jéemaatal ci ay simili.',
        'currency_mismatch' => 'La devise du paiement reçu ne correspond pas à celle du paiement demandé.',
        'currency_unsupported' => 'Prestataire :provider nanguwul xaalisu :currency.',
        'failed_checkout_still_open' => 'Votre premier paiement n\'a pas abouti, mais il est peut-être encore en cours. Reprenez-le avec le même moyen de paiement, ou réessayez dans quelques minutes.',
        'xof_requires_local_provider' => 'Lemon Squeezy nanguwul XOF : jëfandikoo Wave walla Orange Money ngir fey ci XOF.',
        'filter_days_late_invalid' => 'Filtre de jours de retard invalide : un entier positif ou nul est attendu.',
        'filter_entity_invalid' => 'Filtre xeetu mbir bi baaxul.',
        'agency_forbidden' => 'Vous ne pouvez pas lire les paiements de cette agence.',
        'filter_id_invalid' => 'Filtre d\'identifiant invalide.',
        'filter_payment_method_invalid' => 'Filtre de moyen de paiement invalide.',
        'filter_status_invalid' => 'Filtre statut bi baaxul.',
        'integration_agency_missing' => 'Intégration fay bi méngoowul ak benn agence.',
        'integration_credential_missing' => 'Intégration fay bi matul: benn identifiant amul.',
        'integration_missing' => 'Amul benn intégration fay buy dox ci prestataire bii.',
        // TCK-2778 — le lien de la pénalité seule, pour une agence qui ne l'encaisse pas en ligne.
        'late_fee_not_collected_online' => 'Votre agence n\'encaisse pas ses pénalités de retard en ligne : relancez sans lien, la pénalité se règle à l\'agence.',
        'not_payable' => 'Fey bii mënatul a fey ci internet : fey nañ ko ba noppi, delloo nañ ko, walla amul dara lu ñu war a fey.',
        'paid_amount_invalid' => 'Xaalis bi ñu fay mënul a nekk ci suufu tus.',
        'provider_failed' => 'Prestataire fay :provider mënul def laaj bi.',
        'provider_invalid_response' => 'Prestataire fay bi delloo na tontu bu baaxul.',
        'provider_unknown' => 'Prestataire fay bii xamuñu ko.',
        'provider_unsupported' => 'Prestataire fay bii nangouñu ko.',
        'refund_amount_invalid' => 'Xaalis bi ñuy delloo war na nekk diggante 0 ak xaalisu fay bi.',
        'status_transition_invalid' => 'Soppi statut fay bii nangouñu ko.',
        'type_unknown' => 'Xeetu fay bii xamuñu ko.',
        'webhook_endpoint_missing' => 'Intégration fay bi amul adrees notification : defaraatal ko.',
        'provider_not_available' => 'Fey ak :provider amul ngir fey bii.',
        'provider_unavailable' => 'Jottalikatu fey bi tontuwul. Jéemaatal ci ay simili.',
        'integration_misconfigured' => 'Feyu internet bi baaxul ngir jottalikat bii. Jokkool ak sa ajaas.',
    ],
    'payout' => [
        // TCK-2909
        'notice_unavailable' => 'Seul un reversement au bailleur, versé, a un avis de versement.',
        // TCK-2863
        'bank_statement_bank_only' => 'Un relevé d\'identité bancaire ne s\'envoie que pour un compte bancaire.',
        'agency_required' => 'Reversement dañu koy def ci turu agence.',
        'already_paid_out' => 'Benn ci pièce yi dañu ko delloo ba noppi.',
        'amount_changed_since_approval' => 'Montant bi soppiku na ginnaaw ba ñu ko nangoo : nangu ko ci kanam.',
        'destination_changed_since_approval' => 'Fi ñuy yónne xaalis bi du fi ñu nangoo woon : nanguloo reversement bii ci kanam.',
        'verifier_cannot_pay_yet' => 'Yaa seetlu fi ñuy yónne xaalis bi, 24 waxtu jotul : keneen ci mbootaay bi war na fey.',
        'approver_verified_destination_recently' => 'Yaa seetlu destination bii, 24 waxtu jotul : keneen ku mën a nangu war na ko tànn, walla nga nangu te bañ ko tudd.',
        'threshold_needs_second_approver' => 'Seuil bi du woyofu fii ak approbateur bu ñaareel : agence bi benn rekk la am.',
        'no_pending_threshold_change' => 'Amul benn coppite ci seuil bi buy xaar ñu dëggal ko.',
        'threshold_request_expired' => 'Laaj bi ngir yolomal seuil bi jeex na : war nañu ko defaat.',
        'threshold_request_changed' => 'Laaj bi soppiku na ginaaw bi nga ko jàngee : jàngaatal ko bala nga koy dëggal.',
        'awaiting_approval' => 'Bii reversement mi ngi xaar ñu nangu ko.',
        // TCK-4012
        'clawback_held' => 'Un reversement pas encore versé porte une part de cette reprise : attendez son versement, ou annulez-le.',
        'clawback_not_due' => 'Cette reprise n\'est plus due.',
        'cannot_cancel' => 'Reversement bii mënuñu ko neenal ni mu nekke léegi.',
        'cannot_fail' => 'Reversement bii mënuñu ko màndargaal ni lu daanu ni mu nekke léegi.',
        'cannot_process' => 'Reversement bii mënuñu ko màndargaal ni lu ñu def ni mu nekke léegi.',
        'failure_reason_required' => 'Waxal lu tax mu daanu.',
        'items_changed' => 'Une pièce de ce reversement n\'est plus payée depuis sa préparation : annulez-le, puis préparez-le à nouveau.',
        'issuer_forbidden' => 'Way agence walla administrateur yi rekk ñoo mën a génne reversement.',
        'landlord_not_in_agency' => 'Boroom kër gii bokkul ci sa agence.',
        'individual_third_party' => 'Agence bu benn nit du fey kenn ku dul boroom bi : platform bi mooy fey ñeneen ñi.',
        'mixed_currencies' => 'Reversement du boole ñaari devise.',
        // P283.03 (TCK-3481)
        'net_changed' => 'Le montant a changé depuis votre lecture : relisez le calcul avant de créer le reversement.',
        'net_negative' => 'Xaalis net bi mënul a nekk ci suufu tus.',
        'not_awaiting_approval' => 'Bii reversement du xaar ñu nangu ko.',
        'payment_method_required' => 'Wax naka lañuy feyee.',
        'reference_required' => 'Référence bu transaction bi war na, su du ci espèces.',
        'status_transition_invalid' => 'Soppi statut reversement bii nangouñu ko.',
        'threshold_needs_two_approvers' => 'Seuil d\'approbation bi dafay laaj ñaari membre yu am sañ-sañ nangu.',
        'unverified_destination' => 'Bii reversement mën na dem rekk ci destination bu ñu vérifier bu ki ñuy fey.',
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
        'taken' => 'Nimero bii, beneen kont la ko wóor.',
        'already_verified' => 'Nimero bii dëggal nañu ko ba noppi.',
        'code_invalid' => 'Code dëggal bi baaxul walla jeex na.',
        'missing' => 'Amuloo benn nimero telefon bu ñu bind.',
        'resend_too_soon' => 'Yónne nañu code leegi. Mën ngaa laaj beneen ci :seconds s.',
        'send_limit' => 'Laaj nga code yu bari ci nimero bii. Jéemaatal ci :minutes min.',
        // P15.05 (TCK-783) — aucun fournisseur n'a accepté le SMS du code.
        'sms_undelivered' => 'Le SMS portant votre code n\'a pas pu être envoyé. Réessayez dans une minute.',
        'send_limit_day' => 'Laaj nga code yu bari tey ci nimero bii. Jéemaatal ci :hours h.',
        'change_requires_proof' => 'Ngir soppi nimero bu ñu dëggal, wonal ci kanam ne yaa ko yor : code bi ñu yónne ci nimero boobu, walla sa baatu jàll.',
        'no_verified_number' => 'Amul benn nimero bu ñu dëggal ci kont bii.',
    ],
    // TCK-3027 (ADR-0141 § 5) — wolof en pause (décision du 2026-10-16) : le texte français tel quel.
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
        'in_use' => 'Offre bii, ay abonnement agence ñoo ko jëfandikoo.',
        'upgrade_offer_missing' => 'L\'offre du passage en pro n\'est pas disponible pour le moment.',
    ],
    'platform' => [
        'ability_missing' => 'Sa daraja operatëer mayu la nga def lii.',
        'last_super_admin' => 'Mënuñu dindi super-administratëer bu mujj bi.',
        // TCK-3081 — changer le niveau d'un opérateur (ADR-0047, amendement du 2026-12-03).
        'operator_level_unchanged' => 'Cet opérateur a déjà ce niveau.',
        'operator_not_found' => 'Kont bii du operatëer bu dox.',
        // TCK-3081 — jamais son propre niveau.
        'operator_self_level' => 'Vous ne pouvez pas changer votre propre niveau.',
        'operator_self_revoke' => 'Mënuloo dindi sa bopp.',
        'revoke_operator_first' => 'Kont bii ab operatëer la : dindi ko ci operatëer yi njëkk.',
        'target_is_operator' => 'Super-administratëer rekk mën a def dara ci kontu operatëer.',
    ],
    'platform_payout' => [
        'agency_frozen' => 'Bii agence du active : reversement yi dañu leen taxawal.',
        // TCK-3471 (P293.09) — le super-admin membre de l'agence payée, même suspendu.
        'agency_member' => 'Vous êtes membre de cette agence : une autre personne doit le faire.',
        'agency_unverified' => 'Agence bu ñu vérifierul mënuñu ko fey.',
        'already_exists' => 'Am na reversement ci période bii ba noppi.',
        'items_changed' => 'Une ligne de ce reversement n\'est plus payée depuis la clôture : annulez-le, puis clôturez à nouveau la période.',
        'status_transition_invalid' => 'Soppi statut reversement plateforme bii nangouñu ko.',
        // TCK-3043 — la clôture confirmée sur un aperçu dont le plan a changé (409).
        'preview_stale' => 'Les montants ou les lignes de cette clôture ont changé depuis l\'aperçu : relisez-le avant de clôturer.',
    ],
    'privacy' => [
        'request_closed' => 'Laaj bii tëju na : bindal beneen.',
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
        'not_accessible' => 'Profil bii, sañuloo ko jëfandikoo.',
    ],
    'property' => [
        'advertiser_opted_out' => 'Cet annonceur a demandé le retrait de ses annonces.',
        'cannot_publish' => 'Mbaar yi ñu jaay walla ñu luwé du ñu mën a siiwal.',
        'cannot_unpublish' => 'Mbaar yi ñu mën a jël rekk la ñu mën a xëccu.',
        'collaborator_exists' => 'Jàngalekat bi ci mbaar mi nekk na.',
        'commission_share_forbidden' => 'Seul le personnel de l\'agence autorisé à ouvrir des baux fixe la part de commission d\'un collaborateur.',
        'collaborator_not_found' => 'Jàngalekat bii bokkul ci kër gii.',
        'has_open_lease' => 'Ce bien porte un bail en cours ou en signature : il ne peut pas être supprimé, ni archivé s\'il s\'agit d\'une location.',
        'has_confirmed_booking' => 'Ce bien porte une réservation confirmée : annulez-la avant de supprimer le bien.',
        'has_upcoming_visit' => 'Ce bien porte une visite à venir : annulez-la avant de supprimer le bien.',
        'mandate_not_duplicable' => 'Ce bien est publié sous mandat : il ne peut pas être copié.',
        'not_found' => 'Kër gi gisuñu ko.',
        'not_pending_moderation' => 'Kër gi nekkul ci xaar modération.',
        'owner_designation_forbidden' => 'Le bailleur ne se désigne pas ici : seul le personnel d\'une agence standard saisit un bien au nom d\'un de ses bailleurs.',
        'owner_not_in_agency' => 'Le bailleur choisi n\'est pas un bailleur actif de l\'agence du bien.',
        'parent_owner_mismatch' => 'Un lot appartient au bailleur du bien qui le contient : ce lot a un autre titulaire.',
        'owner_transfer_forbidden' => 'Ce bien ne change pas de titulaire : il appartient déjà à un bailleur de l\'agence, et un bien ne se retire pas à son bailleur.',
        'pending_owner_not_invited' => 'Ce bailleur n\'est pas une invitation en cours de l\'agence du bien : invitez-le d\'abord, ou choisissez un bailleur inscrit.',
        'primary_not_eligible' => 'Ajaa bu dox ci ajaasu kër gi rekk moo mën a nekk ajaa bu njëkk bi.',
        'primary_requires_agent' => 'Jàngalekat bu am wàll ajaa rekk moo mën a nekk ajaa bu njëkk bu kër gi.',
        'publish_contact_incomplete' => 'Ngir siiwal, ki ñuy woo ci kër gi war na am tur ak nimero bu ñu wóor, te war nañu nangu sàrt yi.',
        'responsible_agent_co_owner' => 'Ku bokk moom kër gi mënul a nekk ajaa bi ko yor.',
        'resubmit_not_rejected' => 'Kër gu ñu bañ rekk lañu mën a yónniwaat.',
    ],
    // TCK-3328 (P278.06) — remplacer l'ancien numéro d'un contact sur place.
    'property_contact' => [
        'phone_unverified' => 'Vérifiez d\'abord votre nouveau numéro : il prendra ensuite la place de l\'ancien.',
    ],
    'quota' => [
        'agents_exceeded' => 'Quota agent yi ci sa offre yegg na.',
        'listings_exceeded' => 'Quota annonce yuy dox ci sa offre yegg na.',
    ],
    'reconciliation' => [
        // TCK-2674 — le lot de `confirm-batch`, tout ou rien.
        'batch_not_confirmable' => 'Une des lignes du lot n\'est pas une ligne proposée d\'un relevé ouvert de l\'agence : rien n\'a été confirmé.',
        'cross_agency' => 'Bii paiement du ci bii agence.',
        'duplicate_file' => 'Bii relevé dañu ko wone nanu bii agence.',
        // TCK-2932 — sortir un paiement du reste à rapprocher, et l'y remettre.
        'ignored_payment_not_found' => 'Ce paiement ignoré est introuvable dans cette agence.',
        'payment_already_ignored' => 'Ce paiement est déjà sorti du reste à rapprocher.',
        'payment_not_found' => 'Ce paiement est introuvable dans cette agence.',
        'payment_not_pending' => 'Seul un paiement encaissé, hors passerelle et non rapproché peut être sorti du reste à rapprocher.',
        'preview_unreadable' => "Le relevé n'a pas pu être lu : son en-tête ou son contenu ne correspond pas au format choisi.",
    ],
    'reporting' => [
        'invalid_group_by' => 'Mboolo mi ñu laaj war na nekk « tenant » walla « landlord ».',
        // TCK-2866 — `filter[landlord_id]` de la balance âgée (JSON et PDF).
        'invalid_landlord' => 'Le bailleur demandé doit être un identifiant entier.',
        'invalid_period' => 'La période demandée doit être un mois au format AAAA-MM.',
        'range_too_wide' => 'Diggante bi nga laaj ëpp na :max intervalle « :granularity ». Wàññil diggante bi walla yokk granularité bi.',
        'report_unknown' => 'Rapport bii xamuñu ko.',
    ],
    // TCK-3655 — un corps annoncé en JSON qui ne se décode pas.
    'request' => [
        'body_unreadable' => 'La demande reçue est illisible : envoyez-la de nouveau.',
    ],
    'review' => [
        // TCK-2672 — un lot dont un avis est inconnu, n'est plus en attente, ou hors du périmètre de l'appelant.
        'batch_not_moderatable' => 'Un des avis du lot ne peut pas être publié par vous : rien n\'a été publié.',
        'agency_already_reviewed' => 'Joxe nga xalaat ci agence bii ba noppi.',
        'moderation_decision_invalid' => 'Dogal modération bi baaxul.',
        'no_reply' => 'Xalaat bii amul tontu buñu mën a far.',
        'property_already_reviewed' => 'Joxe nga xalaat ci kër gii ba noppi.',
        'reason_required' => 'War nga wax lu tax.',
        'reply_rejected' => 'Mënuñu tontu xalaat bu ñu bañ.',
        'status_transition_invalid' => 'Soppi statut xalaat bii nangouñu ko.',
        'agent_already_reviewed' => 'Joxe nga xalaat ci agent bii ba noppi.',
        'intervention_already_reviewed' => 'Joxe nga xalaat ci prestataire bii ci liggéey bii ba noppi.',
    ],
    'role' => [
        'super_admin_grant_forbidden' => 'Super admin rekk mën na jox super_admin.',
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
        'invalid_token' => 'Lënk bii dëggëlu bi amatul solo.',
        'invalid_code' => 'Kood bi baaxul walla jeex na.',
    ],
    // TCK-633 (lot C) — le second numéro d'un compte.
    'secondary_phone' => [
        'capacity_reached' => 'Yónnee kood yi taxaw na ci kanam. Jéemaatal ci kanam.',
        'code_invalid' => 'Code dëggal bi baaxul walla jeex na.',
        'country_not_allowed' => 'Les codes par SMS ne partent pas vers cet indicatif. Mettez un numéro en :indicatifs où vous êtes joignable.',
        'same_as_primary' => 'Nimero bii mooy sa nimero bu njëkk.',
        'taken' => 'Nimero bii, beneen kont la ko wóor.',
    ],
    'segregation' => [
        'approve' => 'Yaa waajal bii reversement, walla yaa koy jot : beneen membre war na ko nangu.',
        'pay' => 'Yaa nangu bii reversement, walla yaa koy jot : beneen membre war na ko màrke ni dañu ko fey.',
        'prepare' => 'Ki ñuy fey reversement bi warul ko waajal.',
    ],
    'service_provider_bill' => [
        // TCK-3704 (P314.03).
        'already_imputed' => 'Cette facture est déjà retenue sur un reversement au bailleur : sa refacturation ne change plus.',
        'already_in_payout' => 'Bii facture d\'intervention mi ngi ci reversement bu ñu nekk di def.',
        // TCK-3706 (P314.01) — renvoyer une facture rejetée.
        'already_settled' => 'Cette facture est déjà payée ou retenue sur un reversement au bailleur : elle ne se renvoie pas.',
        // TCK-2911 (ADR-0120 § 1) — « Facturer » depuis le brouillon seulement.
        'not_draft' => 'Cette facture d\'intervention a déjà été envoyée.',
        'not_payable' => 'Facture d\'intervention bu ñu valider rekk lañuy fey.',
        'not_pending' => 'Bii facture d\'intervention du xaar validation.',
        'recharge_not_validated' => 'La refacturation au bailleur se choisit à la validation, puis se corrige sur une facture validée ou payée.',
        'replaced' => 'Une autre facture est née pour cette intervention : celle-ci ne se renvoie plus.',
        'request_not_completed' => 'Le travail de cette intervention n\'est pas rendu (contestée, reprise ou annulée) : sa facture ne se valide, ne se paie ni ne se refacture.',
    ],
    'session' => [
        'cannot_revoke_current' => 'Mënuñu dindi session bi ngay jëfandikoo: génnal ci sa compte.',
        'not_found' => 'Session bi gisuñu ko.',
    ],
    'setting' => [
        'global_forbidden' => 'Administrateur plateforme yi rekk ñoo yor paramètre global yi.',
        'global_not_writable' => 'Yoon wu yépp wi du bindati paramètre global yi : soppil leen ci paramètre platform bi.',
        // TCK-3295 — à la saisie du réglage `radar.mandate_agency_id`.
        'mandate_space_unusable' => 'Cet espace ne peut pas être celui des mandats : il n\'existe pas, ou il n\'est pas actif, pas encore vérifié, soumis à validation ou sans administrateur principal en mesure de se connecter.',
        'other_agency_forbidden' => 'Paramètre yu sa agence rekk nga mën a toppatoo.',
    ],
    'share_link' => [
        'download_limit' => 'Lënku séddoo bii yegg na ci limite téléchargement bi.',
        'expired' => 'Lënku séddoo bii jeex na.',
        'password_in_query' => 'Baatu jàll bu lien bi, ci biir laaj bi lañu koy yónnee, du ci URL bi.',
        'password_invalid' => 'Baatu jàll bi baaxul.',
        'revoked' => 'Lënku séddoo bii dindi nañu ko.',
        'too_many_attempts' => 'Baatu jàll yu baaxul bari na ci lien bii. Jéemaatal ci ay simili.',
    ],
    'super_admin' => [
        'code_invalid' => 'Kodu TOTP du baax.',
        'enroll_first' => 'Defal /super-admin/2fa/enroll bu jëkk ngir confirmer sa kod.',
        'not_pending' => 'Amul benn onboarding super-admin ci sa kont.',
    ],
    'support' => [
        'account_not_locked' => 'Compte bii tëjuñu ko.',
        'cannot_revoke_current' => 'Mënuñu dindi sa session bi ngay jëfandikoo.',
        'no_email' => 'Ce compte n\'a pas d\'adresse e-mail : aucun lien de réinitialisation ne peut lui être envoyé.',
        'no_revocable_session' => 'Amul benn session buñu mën a dindi.',
        'target_super_admin' => 'Jëfi support mënuñu jublu ci beneen super-administrateur.',
        'two_factor_already_disabled' => 'Double authentification bi fey nañu ko ba noppi.',
    ],
    'tags' => [
        'catalog_merge_forbidden' => 'Un équipement du catalogue ne se fusionne pas : seules les propositions se fusionnent.',
        'catalog_rename_forbidden' => 'Un équipement du catalogue ne se renomme pas : seules les propositions se renomment.',
        'merge_into_self' => 'Benn jumtukaay du boole ak boppam.',
        'merge_target_invalid' => 'Li ñu jëm war na doon jumtukaay bu ñu nangu walla buy xaar.',
        'merge_source_invalid' => 'Jumtukaay rekk mooy boole ak jumtukaay.',
        'name_taken' => 'Tur wii, beneen etiket jël na ko ba noppi.',
        'not_pending' => 'Jumtukaay bii nekkatul di xaar ñu saytu ko.',
    ],
    'task' => [
        'assignee_not_staff' => 'Ki nga jox liggéey bi war na doon yaw walla kenn ci liggéeykat yu ajaans bi.',
        'assignee_other_agency' => 'Ki ñu dénk liggéey bi war na bokk ci sa agence.',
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
        'admin_suspension_reserved' => 'Administraateur bu dox ci ajaas bi rekk mën a taxawal walla delloo administraateur.',
        'nothing_to_reactivate' => 'Bokk bii amul benn profil bu ñu taxawal buñu mën a delloo ci ajaas bii. Woote buñu xaar dañuy nangu, duñu ko delloo.',
        'nothing_to_suspend' => 'Bokk bii amul benn profil buy dox buñu mën a taxawal ci ajaas bii.',
        'suspension_primary_admin' => 'Mënuñu taxawal njiitu ajaans bi.',
        'suspension_self' => 'Mënoo taxawal sa bopp.',
    ],
    'two_factor' => [
        'already_enabled' => 'Double authentification bi doxal nañu ko ba noppi.',
        'code_invalid' => 'Code bi baaxul.',
        'enable_first' => 'Njëkkal doxal double authentification bi.',
        'not_enabled' => 'Double authentification bi doxaluñu ko.',
        'not_in_setup' => 'Double authentification bi nekkul ci configuration.',
        'password_or_code_invalid' => 'Baatu jàll bi walla code bi baaxul.',
    ],
    'unavailability' => [
        'imported_locked' => 'Bis yii ci calendrier bu ñu jële lañu bawoo : far leen ci plateforme bi mu bawoo.',
        'overlaps_booking' => 'Réservation bu ñu dëggal jël na bis yii ba noppi.',
    ],
    'user' => [
        'already_blocked' => 'Ce compte est déjà bloqué.',
        'cannot_block_self' => 'Mën nga téqale sa bopp.',
        'cannot_erase_self' => 'Mënoo far sa kont ci konsol bi : jaaral ci sa bopp.',
        'not_blocked' => 'Kont bii tëjuñu ko.',
        'not_in_active_agency' => 'Jàngalekat bi tànn nga ñoom du ci sa agence bi nga di liggéeyal.',
        'role_change_self' => 'Mënoo soppi sa rol ci sa bopp.',
        'role_last_admin' => 'Du ñu mën digal mujj admin bi ci agence bi.',
        'role_member_not_active' => 'Bokk bii doxul ci agence bi : delloo ko balaa ngay soppi rolam.',
        'role_primary_admin' => 'Mënuñu jële rolu njiitu agence bi.',
    ],
    'visit' => [
        'schedule_changed_since_read' => 'L\'heure de la visite a changé. Relisez-la avant de confirmer.',
        'active_limit_reached' => 'Am nga ba noppi :max seeti yuy dox ci kër gii. Neenalal benn balaa ngay laaj beneen.',
        'already_assigned' => 'Seetaan bii, keneen ci ajaans bi moo ko jël.',
        // TCK-2585 — attribution en lot : l'agent désigné n'est pas du personnel de l'agence du bien.
        // TCK-2716 — « Créer sa fiche » depuis une visite.
        'agency_mismatch' => 'Le client naîtrait dans une autre agence que celle du bien de la visite : passez sur l\'espace de cette agence.',
        'agent_not_staff' => 'L\'agent choisi doit faire partie du personnel de l\'agence du bien.',
        // TCK-2744 — l'agent a déjà une visite confirmée qui chevauche cette heure (sur un autre bien).
        'agent_overlap' => 'L\'agent est déjà pris à cette heure par une autre visite confirmée.',
        'cannot_cancel' => 'Seeti bii mënuñu ko neenal ni mu nekke léegi.',
        'cannot_complete' => 'Seeti bii mënuñu ko jeexal ni mu nekke léegi.',
        'cannot_mark_no_show' => 'Seule une visite planifiée ou confirmée dont l\'heure est passée peut être marquée absente.',
        'closed' => 'Seeti bu jeex walla bu ñu neenal, mënatuñu ko soppi.',
        // TCK-2716 — une visite rattachée n'est jamais rattachée à une autre fiche.
        'customer_already_linked' => 'Cette visite a déjà sa fiche client.',
        'feedback_agent_only' => 'Agent bi ko yor rekk moo mën a joxe xalaatu agent bi.',
        'feedback_not_completed' => 'Xalaat bi, su seeti bi jeexee rekk lañu ko mën a joxe.',
        'feedback_visitor_only' => 'Ki seeti rekk moo mën a joxe xalaatu kiliyaan bi.',
        'feedback_window_closed' => 'Jamono joxe xalaat ci seeti bii wees na.',
        'not_scheduled_confirm' => 'Seeti bu ñu planifier rekk lañu mën a dëggal.',
        'own_property' => 'Ce bien est le vôtre : vous n\'avez pas à en demander la visite.',
        'property_closed' => 'Ce bien n\'est plus disponible : la visite ne change plus de créneau.',
        'property_unavailable' => 'Kër gii, seeti mënuñu ko.',
        'reassign_forbidden' => 'Soppi ajaanu seetaan bu ñu joxe ba noppi, laaj na sañ-sañu joxe.',
        'report_exists' => 'Cette visite a déjà son compte rendu : modifiez-le.',
        'report_missing' => 'Cette visite n\'a pas encore de compte rendu à modifier.',
        'report_not_closable' => 'Seule une visite terminée, ou confirmée dont l\'heure est passée, reçoit un compte rendu.',
        'reschedule_inactive' => 'Seetaan bu ngi xaar walla bu ñu dëggal rekk moo mën a soppi waxtu.',
        'slot_overlap' => 'Beneen seeti bu ñu dëggal am na ba noppi ci waxtu wii ci kër gii.',
        'staff_only' => 'Liggéeykatu ajaans bu kër gi rekk mën a dëggal, jeexal, neenal walla toxal seetaan bii.',
        // TCK-3763 (P325.05) — l'heure fixée est passée, la visite n'a pas été confirmée.
        'time_passed' => 'Cette visite n\'a pas été confirmée et son heure est passée : fixez une nouvelle heure pour la confirmer.',
        // TCK-2502 — confirmer une visite demandée par tranche, c'est en fixer l'heure.
        'time_required' => 'Cette visite a été demandée pour une tranche de la journée : fixez l\'heure pour la confirmer.',
    ],
    'webhook' => [
        'body_unreadable' => 'Le corps de la notification est illisible : renvoyez-la.',
        'endpoint_gone' => 'Adrees bii dootul liggéey : intégration bu nekk am na sa adrees.',
        'endpoint_unknown' => 'Adrees bii xamuñu ko.',
        'ip_allowlist_not_configured' => 'Liste adrees yu ñu nangu configurerouñu ko.',
        'ip_not_allowed' => 'Adrees bi mu jóge nangouñu ko.',
        'signature_invalid' => 'Signature bi baaxul.',
        'signature_missing' => 'Signature bi amul.',
        'signature_not_configured' => 'Dëggal signature bi configurerouñu ko.',
        'transaction_id_missing' => 'Identifiant transaction bi amul.',
        'verify_token_invalid' => 'Jeton de vérification d\'abonnement invalide.',
    ],
    'wizard_draft' => [
        'not_found' => 'Amul benn brouillon.',
    ],
    'webhook_log' => [
        'not_replayable' => 'Bind bii mënuñu ko defaat : webhook bu ñu wóor, bu dañu ci tële walla bu amul lu mu méngóo, te ñu denc corps bi rekk lañuy defaat.',
        'integration_unavailable' => 'Intégration bi wóoral webhook bii dootul dox : mënuñu ko defaat.',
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
        'not_found' => 'Lien fey bii amul.',
        'gone' => 'Lien fey bii jariñatul. Laajal :agency benn bu bees.',
        'receipt_unavailable' => 'Kitaas bi dafay am su fey bi agsee rekk.',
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
