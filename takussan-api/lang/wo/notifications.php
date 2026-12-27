<?php

return [

    'salutation' => 'Ekip Takussan',
    // P235.03 (TCK-2369) — une personne sans nom dans un avis (`NotificationCode::PARAM_PERSON`).
    // TCK-3240 — deux montants de devises différentes dans la même variable.
    'amounts_and' => ':first et :second',
    'unnamed_person' => '(sans nom)',

    // TCK-249 — Invitation lifecycle emails (Wolof).
    'invitation' => [
        'subject' => 'Am nga invitation Takussan',
        'reminder_subject' => 'Tee — invitation Takussan',
        'greeting' => 'Asalaa Maalekum,',
        'intro' => 'Wax nañu la nga bokk Takussan ni :role.',
        'reminder_intro' => 'Buñ la fàttali: invitation Takussan bi nga jot ni :role mu ngi xaar.',
        'action' => 'Nangu invitation bi',
        'expires_at' => 'Lëkkalekaay bii dafay jeex ci :date.',
        'ignore' => 'Soo xamul invitation bi, mën nga ko bañ.',
    ],

    'invitation_accepted' => [
        'subject' => ':email nangu na sa invitation',
        'greeting' => 'Asalaa Maalekum,',
        'intro' => ':email nangu na sa invitation mu bokk Takussan ni :role.',
        'intervention' => 'Vous l\'aviez invité pour l\'intervention « :title » (:reference). Suivez sa réponse sur la fiche de l\'intervention.',
    ],

    'invitation_expired' => [
        'subject' => 'Invitation bi nga yónni :email jeex na',
        'greeting' => 'Asalaa Maalekum,',
        'intro' => 'Invitation bi nga yónni :email jeex na sa nguñu ko nangu.',
        'advice' => 'Mën nga ko yónniwaat ci sa table de bord.',
    ],

    'registration' => [
        'subject' => 'Dëggël sa adrees e-mail',
        'greeting' => 'Dalal ak jàmm ci Takussan !',
        'intro' => 'Soo bëggee dëggël sa adrees e-mail, bëgg na nga toppël buton bi ci suuf.',
        'action' => 'Dëggël e-mail',
        'expire' => 'Lënk bi di na faat ci :count minit.',
        'ignore' => 'Soo xamul dara ci kayit gii, bul fàtte lu ko moy.',
    ],

    'password_reset' => [
        'subject' => 'Soppi sa baatu jàng (mot de passe)',
        'greeting' => 'Salaam !',
        'intro' => 'Jot nga kayit gii ndax ñu ne ñu soppi sa baatu jàng.',
        'action' => 'Soppi baatu jàng',
        'expire' => 'Lënk bi di na faat ci :count minit.',
        'ignore' => 'Soo ñuulul soppi baatu jàng, bul dara def.',
    ],

    'agency_admin_activation' => [
        'subject' => 'Activez votre compte Takussan',
        'greeting' => 'Bonjour !',
        'intro' => 'Un compte de gérant d\'agence a été créé pour vous sur Takussan. Choisissez votre mot de passe pour l\'activer, puis configurez votre agence.',
        'action' => 'Activer mon compte',
        'expire' => 'Ce lien d\'activation expirera dans :count jours.',
    ],

    'new_booking' => [
        'subject' => 'Reservation bu bees #:reference',
        'greeting' => 'Salaam,',
        'intro' => 'Sa reservation #:reference doon na bind ak di xaaru ngir muccal ko.',
        'details' => 'Bërëb : li dale ci :start ba :end.',
        'sms' => 'Takussan : sa reservation #:reference dafa di xaar muccal. Bërëb li dale ci :start ba :end.',
    ],

    'digest' => [
        'subject' => 'Ñu seetlu Takussan (:count yu bees)',
        'greeting' => 'Salaam,',
        'intro' => 'Lii mooy àq-àq yi nga jot ca demba.',
        'footer' => 'Gis senter bu notifications ngir gis sa yëkkati yépp.',
        'see_all' => 'Gis notifications yépp',
        'unsubscribe' => 'Yëgël ci kanam bu digest',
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
        // TCK-588 — les trois types de délégation manquaient (repli anglais).
        'role_delegated' => 'Ndawal dencukaay',
        'role_delegation_expired' => 'Ndawal bu jeex',
        'role_delegation_revoked' => 'Ndawal bu ñu dindi',
    ],

    'task_due_reminder' => [
        'subject' => 'Fàttalikuwaay : ligéey bi nag — :title',
        'greeting' => 'Salaam,',
        'intro' => 'Sa ligéey « :title » dafa wàcc ëllëg ci :datetime.',
        'intro_soon' => 'Votre tâche « :title » est due le :datetime.',
    ],

    'lease_late_fee_applied' => [
        'subject' => 'Penalité di yengul ñu ko teg ci paye :reference',
        'greeting' => 'Salaam,',
        'intro' => 'Penalité di yengul bu :amount, ñu ko teg ci paye :reference.',
        'details' => 'Ñu ko jeem ci :percent % bi des ci montant bi (:base).',
        // TCK-593 — ce que dit la notification est ce que dit l'écran (`late_fee_payable_online`).
        'pay_online' => 'Dinañu ko yokk ci xaalis bi ngay fey ci internet.',
        'pay_at_agency' => 'Ci sa ajaans nga koy fey ; duñu ko laaj bu ngay fey ci internet.',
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
        'subject' => 'Ndogalu suufeel kont nañ ko jaaxal',
        'greeting' => 'Salaam,',
        'intro' => 'Jot nañu sa ndogalu suufeel kont. Dina jaarukoo ci :date.',
        'consequences' => 'Sa donné personnel ya, dañ leen di anonimiser sax-sax. Donné yu jaadu ag téé yi (paye, bail, fakture) dañ leen di kàllaaxoo waaye sànni leen sa tur.',
        'action' => 'Aju ndogal li',
        'ignore' => 'Bu yaa ko sàppal-li, aju ko leegi te soppi sa baatu jubaale.',
        // P193.04 (TCK-2051) — un compte sans e-mail : SMS au numéro vérifié.
        'sms' => 'Takussan : votre demande de suppression de compte est enregistrée. Elle sera exécutée le :date. Pour l\'annuler, connectez-vous avant cette date.',
    ],

    // TCK-272 — kod bu step-up ngir kont yu amul baatu jubaale bu baax.
    // TCK-596 (ADR-0042 §2) — le code à usage unique qui vaut signature d'un bail.
    'lease_signature_code' => [
        'subject' => 'Sa koodu xaatim bu bayle :reference',
        'greeting' => 'Asalaa maalekum,',
        'intro' => 'Kood bii nga wara bind ngir xaatim bayle :reference :',
        'expires' => 'Kood bii :minutes simili lay dox, benn yoon rekk lañu koy jëfandikoo.',
        'ignore' => 'Soo laajul dara, bul ko faale : bu amul kood bii, dara du xaatimu.',
        'sms' => 'Takussan : sa koodu xaatim bu bayle :reference mooy :code (:minutes simili). Bul ko wax kenn.',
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
        'subject' => 'Sa kod bu dëggal suufeelu kont bi',
        'greeting' => 'Salaam,',
        'intro' => 'Kod bii ngay bind ngir dëggal suufeelu sa kont :',
        'expires' => 'Kod bii dina dox :minutes simili te benn yoon rekk lañu ko mëna jëfandikoo.',
        'ignore' => 'Bu yaa ko sàppal-li, bàyyil e-mail bii : su amul kod bii, dara du suufeel.',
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
        'subject' => 'Faalewu : suufeel kont ci :days fan',
        'greeting' => 'Salaam,',
        'intro' => 'Sa kont di nañu ko suufeel ci :days fan, ci :date. Soo soppee xel, manga ko aju ba leegi.',
        // TCK-3908 — décidée par la plateforme.
        'intro_decided' => 'Takussan a décidé de supprimer votre compte : il sera supprimé dans :days jours, le :date. Pour contester cette décision, annulez la suppression avant cette date.',
        'ignore_decided' => 'Si vous ne contestez pas cette décision, aucune action n\'est requise.',
        'action' => 'Aju ndogal li',
        'ignore' => 'Soo dëggee suufeel bi, ñakkul wax dara.',
        // P193.04 (TCK-2051) — un compte sans e-mail : SMS au numéro vérifié.
        'sms' => 'Takussan : votre compte sera supprimé dans :days jours, le :date. Pour annuler, connectez-vous avant cette date.',
    ],

    'account_deletion_executed' => [
        'subject' => 'Sa kont suufeel nañ ko',
        'greeting' => 'Salaam,',
        'intro' => 'Sa kont Takussan suufeel nañ ko, te sa donné personnel anonimiser nañ leen sax-sax.',
        'retention' => 'Naka noonu mu nekke ci yoonu réew, doxal yi nu mëniw (paye, fakture) lañ kàllaaxoo waaye anonim ci 10 at.',
        'contact' => 'Yoonu sa laaj, jokkok ekipu jëfundikuwaay ya.',
        // P193.04 (TCK-2051) — un compte sans e-mail : SMS au numéro vérifié.
        'sms' => 'Takussan : votre compte a été supprimé et vos données personnelles ont été anonymisées.',
    ],

    'lease_deposit_refunded' => [
        'subject' => 'Restitution de la caution enregistrée — bail :reference',
        'greeting' => 'Salaam,',
        'intro' => 'La restitution de votre caution pour le bail :reference est enregistrée : :amount à vous rendre.',
        'retention' => 'Téye nañ :amount. Mboor : :reason.',
    ],

    'lease_renewed' => [
        'subject' => 'Sa luwé yeesalaat nañ ko — :reference',
        'greeting' => 'Salaam,',
        'intro' => 'Avenant am na ci sa luwé (:reference). Conditions yu bees yi tàmbali nañ.',
        'period' => 'Période : :start ba :end.',
        'period_open' => 'Période : à partir du :start, sans date de fin.',
    ],

    // TCK-265 — one-shot welcome notification fired on Lease.activated.
    'tenant_welcome' => [
        'subject' => 'Dalal jàmm ci sa kër — luwé :reference',
        'subject_deja_en_place' => 'Votre bail :reference est actif',
        'greeting' => 'Salaam,',
        'intro' => 'Sa luwé :reference jàppal na léegi.',
        'body' => 'Xool sa fey yi di ñëw, laaj nañu maintenance ak feeg sa documents ci sa espas waa-kër.',
        'action' => 'Ubbi sama espas waa-kër',
    ],

    // TCK-266 — J+7 reminder when the move-in inventory is still unsigned.
    'tenant_inventory_reminder' => [
        'subject' => 'Faatu — état des lieux war ngaa ko shign (luwé :reference)',
        'greeting' => 'Salaam,',
        'intro' => 'État des lieux bu sa luwé :reference signe nañ ko ba léegi.',
        'body' => 'Ba kerig dossier bi am, war ngaa shigne ko. Dugu ci sa espas waa-kër ngir mottali shignal bi.',
        'action' => 'Shigne état des lieux',
    ],

    'agent_tenant_inventory_reminder' => [
        'subject' => 'Waa-kër bu yegg ci EDL — luwé :reference',
        'greeting' => 'Salaam,',
        'intro' => ':tenant signe wuñu état des lieux entrée bu luwé :reference (lu ëpp 7 fan).',
        'body' => 'Xoolal ak waa-kër bi su fekk dañu ko war di gungé ngir mottali signe bi.',
        'action' => 'Xool onboardings yi yagg',
        'unknown_tenant' => 'Waa-kër bi',
    ],

    'lease_early_termination' => [
        'greeting' => 'Salaam,',
        'penalty_line' => 'Pénalité tas bu jëkk : :amount. War ngaa fey ko bala bisu njëlbeen bi.',
        'requested' => [
            'subject' => 'Tas bu jëkk laaj — luwé :reference',
            'intro' => 'Tas bu jëkk laaj nañ ko ci luwé :reference. Bisu njëlbeen : :date.',
            'intro_by' => 'Une demande de résiliation anticipée a été faite par :author sur le bail :reference. Date effective : :date.',
            'author' => ['tenant' => 'le locataire', 'landlord' => 'le bailleur', 'agency' => 'l\'agence', 'platform' => 'Takussan'],
        ],
        'cancelled' => [
            'subject' => 'Tas bu jëkk neenal — luwé :reference',
            'intro' => 'Tas bu jëkk laaj bi (luwé :reference) neenal nañ ko. Luwé bi des ci jàpp.',
            'intro_by' => 'La demande de résiliation anticipée du bail :reference a été annulée par :author. Le bail reste actif.',
            'author' => ['tenant' => 'le locataire', 'landlord' => 'le bailleur', 'agency' => 'l\'agence', 'platform' => 'Takussan'],
        ],
        'confirmed' => [
            'subject' => 'Luwé jeex na — :reference',
            'intro' => 'Luwé :reference jeex na — bisu :date.',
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
        'subject' => 'Yeesalaat layeer — luwé :reference',
        'greeting' => 'Salaam,',
        'intro' => 'Layeer mensuel bu luwé :reference yeesalaat nañ ko : :old → :new.',
        'effective' => 'Bisu njëlbeen : :date.',
        'reason' => 'Mboor : :reason',
    ],

    'invoice_reminder_sent' => [
        'subject' => 'Faalewu — fakture :reference dafa yengul',
        'greeting' => 'Salaam,',
        'intro' => 'Fakture :reference yengul na :days fan (échéance : :due_date).',
        'amount' => 'Mbooloom dëgg : :amount.',
        'cta' => 'Bëgg na nga fey ko ba leegi ngir bañ jot beneen faalewu.',
    ],

    'booking_expired' => [
        'subject' => 'Laaj reservation #:reference dafa faat',
        'greeting' => 'Salaam,',
        'intro' => 'Sa laaj reservation #:reference ci :property dafa faat.',
        'expired_reason' => 'Laaj bi dafa baña am xalu lu ko jàpp ci diiwaan bi agence bi teg.',
        // TCK-3605 — l'agence suspendue n'a pas « tardé » : elle ne pouvait pas répondre.
        'agency_suspended_reason' => "L'agence qui gère ce bien est suspendue : elle ne pouvait pas répondre à votre demande.",
        'next_steps' => 'Moo man laa laaj waat bu bees su dëkku bi dafa am.',
        'unknown_property' => 'Dëkku bu xamul',
    ],

    'threshold_alert' => [
        'title' => 'Yëgle KPI — :metric',
    ],

    // TCK-575 — e-mail bu export RGPD pare (xoolal fichier fr bi).
    'data_export_ready' => [
        'subject' => 'Sa génne xibaar pare na',
        'greeting' => 'Salaam,',
        'intro' => 'Sa arsiib portabilité Takussan pare na.',
        'action' => 'Ubbi « Samay xibaar »',
        'expires' => '{1} Mën nga ko wàcce ci xët woowu diirub :count fan.|[2,*] Mën nga ko wàcce ci xët woowu diirub :count fan.',
    ],

    // TCK-588 — alertes administrateur (canaux Slack, Discord, e-mail de l'exploitant).
    'admin_alert' => [
        'test_message' => '[TEST] :event tàmbali na ndax test synthétique.',
        'activity_message' => ':event — jëfekat :actor, mbir :subject',
        'failing_suffix' => ' — sondes en échec : :probes',
    ],

    // TCK-588 — salutation et bouton des e-mails rendus par code (CodedNotification).
    'greeting' => 'Salaam aleekum,',
    'open' => 'Ubbi',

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
                'title' => 'Ekibu Takussan seet na sa kont',
                'body' => 'Benn ci ekibu Takussan, :operator, seet na sa kont te soppiwul dara, li dale :started_at ba :ended_at. Lu ko waral : :reason. Defuñu dara ci sa tur.',
                'sms' => 'Takussan : sunu ekib seet na sa kont te soppiwul dara (:operator). Xoolal sa yëgle yi.',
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
                'title' => 'Ajans bi taxawal nañu ko : :agency',
                'body' => 'Platform bi taxawal na ajans :agency. Lu ko waral : :reason. Ay yéenekaayam feeñatul te mënuñu soppi dara ci béréb bi.',
                'sms' => 'Takussan : ajans :agency taxawal nañu ko. Ay yéenekaayam dindi nañu leen ci site bi.',
            ],
            // TCK-3617 (P295.05) — au tiers : ce qui lui reste possible, jamais le motif.
            'suspended_for_client' => [
                'title' => 'Agence suspendue : :agency',
                'body' => "L'agence :agency, qui gère votre dossier, est suspendue sur Takussan. Vous pouvez toujours le consulter, payer en ligne ce qui est dû, annuler votre visite ou votre réservation et donner votre préavis.",
                'sms' => "Takussan : l'agence :agency est suspendue. Votre dossier reste consultable.",
            ],
            'reinstated' => [
                'title' => 'Taxawal gi dindi nañu ko : :agency',
                'body' => 'Taxawal gu ajans :agency dindi nañu ko. Lu ko waral : :reason. Ay yéenekaayam feeñ nañu ci kaw.',
                'sms' => 'Takussan : taxawal gu :agency dindi nañu ko.',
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
                'title' => 'Operatëer bi dindi nañu ko : :operator',
                'body' => 'Dindi nañu :operator ci konsol platform bi. Lu ko waral : :reason.',
                'sms' => 'Takussan : :operator amatul konsol bi.',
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
                'title' => 'Pey kër bi ngir :due_date',
                'body' => 'Sa pey kër bu :amount ngir :property, war nga koo fey ci :due_date.',
                'body_link' => 'Sa pey kër bu :amount ngir :property, war nga koo fey ci :due_date. Fey ci internet : :payment_url',
                'sms' => 'Takussan : pey kër bu :amount, fey ko ci :due_date (:property).',
                'sms_link' => 'Takussan : pey kër bu :amount, fey ko ci :due_date. Fey : :payment_url',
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
                'title' => 'Pey kër bi yàgg na',
                'body' => 'Sa pey kër bu :amount ngir :property, bu waroon a fey ci :due_date, yàgg na :days fan.',
                'body_link' => 'Sa pey kër bu :amount ngir :property, bu waroon a fey ci :due_date, yàgg na :days fan. Fey ci internet : :payment_url',
                'sms' => 'Takussan : pey kër bu :amount yàgg na :days fan (:property).',
                'sms_link' => 'Takussan : pey kër bu :amount yàgg na :days fan. Fey : :payment_url',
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
                'title' => 'Pey kër bu ñu feyul : :property',
                'body' => 'Pey kër bu :amount bu :tenant ngir :property yàgg na :days fan.',
                'sms' => 'Takussan : pey kër bu :amount bu :tenant (:property) yàgg na :days fan.',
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
                'body' => ':count pey kër ci say bail yàgg nañu, mépp lépp :total.',
                'sms' => '{1} Takussan : :count échéance en retard (:total).|[0,*] Takussan : :count échéances en retard (:total).',
            ],
            'recorded' => [
                'title' => 'Fey bi bind nañu ko',
                'body' => 'Sa fey bu :amount ngir :property bind nañu ko.',
                'sms' => 'Takussan : fey bu :amount bind nañu ko (:property).',
                // TCK-1002 — le wolof est en pause : le texte français tel quel.
                'body_link' => 'Votre paiement de :amount pour :property a été enregistré. Votre quittance : :receipt_url',
                'sms_link' => 'Takussan : paiement de :amount enregistré (:property). Quittance : :receipt_url',
            ],
            'received_landlord' => [
                'title' => 'Pey kër bi agsi na : :property',
                'body' => ':tenant fey na :amount ngir :property.',
                'sms' => 'Takussan : :tenant fey na :amount (:property).',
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
                'title' => 'Fey bi agsi na : :property',
                'body' => 'Sa fey bu :amount ngir :property agsi na. Sa kitaas mi ngi ci sa bérab.',
                'body_link' => 'Sa fey bu :amount ngir :property agsi na. Sa kitaas : :receipt_url',
                'sms' => 'Takussan : fey bu :amount agsi na (:property).',
                'sms_link' => 'Takussan : fey bu :amount agsi na (:property). Kitaas : :receipt_url',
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
                'title' => 'Fey bi ñu ko jot ñaari yoon',
                'body' => 'Fey ci internet bu :amount agsi na ngir :reference, te fey nañu ko ba noppi. Delloo ko ki fey walla jox ko beneen.',
                'sms' => 'Takussan : fey bu :amount agsi na ñaari yoon ngir :reference. Delloo ko walla jox ko beneen.',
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
                'title' => 'Pénalité bi ñu ko jot ñaari yoon',
                'body' => 'Pénalité bu :amount ngir :reference, bu ñu fey ba noppi ci agence bi, ñu jot na ko itam ci internet. Delloo ko ki fey walla jox ko beneen.',
                'sms' => 'Takussan : pénalité bu :amount agsi na ñaari yoon ngir :reference. Delloo ko walla jox ko beneen.',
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
                'title' => 'Réservation bu bees',
                'body' => 'Ñu laaj na réservation :reference ngir :property, li dale :start_date ba :end_date.',
                'sms' => 'Takussan : réservation bu bees :reference (:property).',
            ],
            'requested_undated' => [
                'title' => 'Laaj bu bees',
                'body' => 'Ñu def na laaj :reference ngir :property.',
                'sms' => 'Takussan : laaj bu bees :reference (:property).',
            ],
            'confirmed' => [
                'title' => 'Réservation bi dëggal nañu ko',
                'body' => 'Sa réservation :reference ngir :property, li dale :start_date ba :end_date, dëggal nañu ko.',
                'sms' => 'Takussan : réservation :reference dëggal nañu ko (:property, :start_date).',
            ],
            'rejected' => [
                'title' => 'Réservation bi gàntu nañu ko',
                'body' => 'Sa réservation :reference ngir :property, gàntu nañu ko.',
                // TCK-2874 (ADR-0110 § 7) — wolof en pause : le texte français.
                'body_link' => 'Votre réservation :reference pour :property a été refusée. Motif : :reason_code',
                'sms' => 'Takussan : réservation :reference gàntu nañu ko (:property).',
                // TCK-3619 — à un client sans compte : le motif codé, jamais le message du personnel.
                'sms_contact' => 'Takussan : réservation :reference refusée (:property). Motif : :contact_reason.',
            ],
            'cancelled' => [
                'title' => 'Réservation bi neenal nañu ko',
                'body' => 'Réservation :reference ngir :property, neenal nañu ko.',
                // TCK-4026 — au client, le motif que l'agence ou le bailleur a écrit.
                'body_link' => 'La réservation :reference pour :property a été annulée. Motif : :reason',
                'body_by' => 'La réservation :reference pour :property a été annulée par :by.',
                'body_by_link' => 'La réservation :reference pour :property a été annulée par :by. Motif : :reason',
                'sms' => 'Takussan : réservation :reference neenal nañu ko (:property).',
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
                'title' => 'Woote bu :agency',
                'body' => ':agency dafa la woo nga bokk ci ekibam.',
                'sms' => 'Takussan : :agency dafa la woo nga bokk ci ekibam. Nangul fii : :url',
            ],
            'reminder' => [
                'title' => 'Fàttali : woote bu :agency',
                'body' => 'Sa woote ngir bokk ci :agency ngi lay xaar.',
                'sms' => 'Takussan : fàttali — sa woote ngir bokk ci :agency ngi lay xaar : :url',
            ],
            // TCK-2609 — wolof en pause : le texte français tel quel.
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
                'title' => 'Nimero telefon bi soppi nañu ko',
                'body' => 'Nimero telefon bu ñu dëggal ci sa kont, soppi nañu ko. Su dul yow, jokkoo ak support bi.',
                'sms' => 'Takussan : nimero bii du nimero sa kont kenn. Su dul yow moo ko soppi, jokkoo ak support bi.',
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
                'title' => 'Sa kont tëj nañu ko',
                'body' => 'Platform bi tëj na sa kont Takussan. Lu ko waral : :reason. Jokkool ak support bi su la soxlaa.',
                'sms' => 'Takussan : sa kont tëj nañu ko. Jokkool ak support bi.',
            ],
            'reactivated' => [
                'title' => 'Sa kont ubbi nañu ko',
                'body' => 'Sa kont Takussan ubbi nañu ko. Lu ko waral : :reason. Mën nga dugg ci kaw.',
                'sms' => 'Takussan : sa kont ubbi nañu ko.',
            ],
        ],
        'visit' => [
            'reminder' => [
                'title' => 'Fàttali seetlu : :property',
                'body' => 'Fàttali : seetlu :property mu ngi ci :scheduled_at.',
                'sms' => 'Takussan : seetlu :property ci :scheduled_at.',
            ],
            'requested' => [
                'title' => 'Laaj seetaan : :property',
                'body' => 'Waxtu bi ñu laaj : :scheduled_at. Ngir jokkoo ak ki bëgg seetaan : :contact.',
                'mail_body' => "Am na ku laaj seetaan :property.\nWaxtu bi ñu laaj : :scheduled_at (waxtu :timezone).\nNgir jokkoo ak ki bëgg seetaan : :contact.",
                // TCK-2717 — sans `contact` (le bailleur d'un bien d'agence, sur une visite à fiche) : la phrase sans lui.
                'body_unnamed' => 'Créneau demandé : :scheduled_at.',
                'mail_body_unnamed' => "Une demande de visite pour :property.\nCréneau demandé : :scheduled_at (fuseau :timezone).",
                'sms' => 'Takussan : laaj seetaan ngir :property ci :scheduled_at (:timezone).',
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
                'title' => 'Beneen waxtu : :property',
                'body' => 'Ki bëgg seetaan joxe na :scheduled_at. Seetaan bi dafay xaar nga dëggal ko.',
                'mail_body' => "Ki bëgg seetaan :property joxe na beneen waxtu. Seetaan bi dafay xaar nga dëggal ko.\nWaxtu bi mu joxe : :scheduled_at (waxtu :timezone).",
                'sms' => 'Takussan : ki bëgg seetaan joxe na :scheduled_at (:timezone) ngir :property.',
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
                'title' => 'Ki bëgg seetaan neenal na : :property',
                'body' => 'Ki bëgg seetaan neenal na seetaan bu waroon am ci :scheduled_at.',
                'mail_body' => "Ki bëgg seetaan neenal na seetaanu :property.\nWaroon na am ci :scheduled_at (waxtu :timezone).",
                'sms' => 'Takussan : ki bëgg seetaan neenal na seetaanu :property ci :scheduled_at (:timezone).',
            ],
            'confirmed' => [
                'title' => 'Seetaan dëggal nañu ko : :property',
                'body' => 'Sa seetaanu :property dëggal nañu ko ci :scheduled_at.',
                'mail_body' => "Sa laaju seetaan ngir :property dëggal nañu ko.\nWaxtu bi : :scheduled_at (waxtu :timezone).",
                'sms' => 'Takussan : sa seetaanu « :property » dëggal nañu ko ci :scheduled_at (:timezone).',
            ],
            'rescheduled' => [
                'title' => 'Waxtu seetaanu :property soppiku na',
                'body' => 'Waxtu bu bees : :scheduled_at.',
                'mail_body' => "Ajaans bi toxal na sa seetaanu :property.\nWaxtu bu bees : :scheduled_at (waxtu :timezone).",
                'sms' => 'Takussan : sa seetaanu « :property » toxal nañu ko ci :scheduled_at (:timezone).',
            ],
            'cancelled' => [
                'title' => 'Sa seetaanu :property neenal nañu ko',
                'body' => 'Seetaan bu waroon am ci :scheduled_at neenal nañu ko.',
                'mail_body' => "Ajaans bi neenal na sa seetaanu :property.\nWaroon na am ci :scheduled_at (waxtu :timezone).",
                'sms' => 'Takussan : sa seetaanu « :property » bu waroon am ci :scheduled_at (:timezone), neenal nañu ko.',
            ],
        ],
        'message' => [
            'received' => [
                'title' => 'Bataaxal bu bees bu :sender',
                'body' => ':sender : :excerpt',
                'sms' => 'Takussan : bataaxal bu bees bu :sender.',
            ],
            // TCK-2966 (ADR-0128 § 6) — en wo, le texte français tel quel (wolof en pause depuis le 2026-10-16).
            'mention' => [
                'title' => ':sender vous a mentionné',
                'body' => ':sender : :excerpt',
                'sms' => 'Takussan : :sender vous a mentionné dans un message.',
            ],
            // TCK-861 (P38.07) — en wo, le texte français tel quel (wolof en pause depuis le 2026-10-16).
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
                'title' => 'Laaj bu bees bu :name — :contact',
                'body' => ':name (:contact) : :message',
                'sms' => 'Takussan : laaj bu bees bu :name.',
            ],
            'acknowledged' => [
                'title' => 'Sa laaj agsi na',
                'body' => 'Sa laaj ci « :about » yónne nañu ko. Dinañu la tontu ci lu gaaw, ci telefon walla ci e-mail.',
                'sms' => 'Takussan : sa laaj ci :about yónne nañu ko.',
            ],
        ],
        'governance' => [
            'role_capabilities_changed' => [
                'title' => 'Sañ-sañu ab warugar soppiku na',
                'body' => 'Sañ-sañu warugar :role soppiku na, :actor moo ko def.',
                'sms' => 'Takussan : sañ-sañu :role soppiku na (:actor).',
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
                'title' => 'Saytukat bu bees',
                'body' => 'Jox nañu :member sañ-sañu saytukat, :actor moo ko def.',
                'sms' => 'Takussan : :member saytukat la léegi (:actor).',
            ],
            'data_exported' => [
                'title' => 'Génne ay xibaar',
                'body' => 'Génne nañu xibaari kiliyaan yi, :actor moo ko def.',
                'sms' => 'Takussan : :actor génne na xibaari kiliyaan yi.',
            ],
            'integration_changed' => [
                'title' => 'Jokkoo bi soppiku na',
                'body' => 'Jokkoo :provider soppiku na, :actor moo ko def.',
                'sms' => 'Takussan : jokkoo :provider soppiku na (:actor).',
            ],
            'approval_threshold_changed' => [
                'title' => 'Dayob nangu bi soppiku na',
                'body' => 'Dayob nangu yónnee xaalis yi soppiku na, :actor moo ko def.',
                'sms' => 'Takussan : dayob nangu bi soppiku na (:actor).',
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
                'title' => 'Kayitu KYC bi dina jeex',
                'body' => 'Kayitu dénkaane bu njiit li dina jeex ci :expires_at. Yónneel beneen ngir ajãs bi des ci wóor.',
                'sms' => 'Takussan : kayitu KYC bu njiit li dina jeex ci :expires_at.',
            ],
            'submitted' => [
                'title' => 'KYC agence bu ñu war a seet',
                'body' => 'Dossier KYC bu :agency yónne nañu ko.',
                'sms' => 'Takussan : KYC bu :agency war nañu ko seet.',
            ],
            'verified' => [
                'title' => 'KYC agence bi baax na',
                'body' => 'Sa dossier KYC seet nañu ko, baax na.',
                'sms' => 'Takussan : sa dossier KYC baax na.',
            ],
            'rejected' => [
                'title' => 'KYC agence bi gàntu nañu ko',
                'body' => 'Sa dossier KYC gàntu nañu ko : :reason',
                'sms' => 'Takussan : sa dossier KYC gàntu nañu ko.',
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
                'title' => 'Ndawal dencukaay — :role',
                'body' => 'Jot nga ndawal :role ba :ends_at.',
                'sms' => 'Takussan : jot nga :role ba :ends_at.',
            ],
            'activated_delegator' => [
                'title' => 'Ndawal dencukaay — :role',
                'body' => 'Ndawal :role bi nga jox :beneficiary tàmbali na.',
                'sms' => 'Takussan : ndawal :role ngir :beneficiary tàmbali na.',
            ],
            'expired' => [
                'title' => 'Ndawal bi jeex na — :role',
                'body' => 'Sa ndawal ngir :role jeex na.',
                'sms' => 'Takussan : ndawal :role jeex na.',
            ],
            'expired_delegator' => [
                'title' => 'Ndawal bi jeex na — :role',
                'body' => 'Ndawal :role bi nga jox :beneficiary jeex na.',
                'sms' => 'Takussan : ndawal :role ngir :beneficiary jeex na.',
            ],
            'revoked' => [
                'title' => 'Ndawal bi dindi nañu ko — :role',
                'body' => 'Sa ndawal ngir :role dindi nañu ko.',
                'sms' => 'Takussan : ndawal :role dindi nañu ko.',
            ],
            'revoked_delegator' => [
                'title' => 'Ndawal bi dindi nañu ko — :role',
                'body' => 'Dindi nga ndawal :role bi nga joxoon :beneficiary.',
                'sms' => 'Takussan : ndawal :role bu :beneficiary dindi nañu ko.',
            ],
        ],
        'bank_statement' => [
            'imported' => [
                'title' => 'Relevé bi dugg na',
                'body' => 'Sa relevé :bank (:lines rëdd) pare na ngir rapprochement.',
                'sms' => 'Takussan : relevé :bank dugg na.',
                'body_unnamed' => '{1} Votre relevé (:lines ligne) est prêt à être rapproché.|[0,*] Votre relevé (:lines lignes) est prêt à être rapproché.',
                'sms_unnamed' => 'Takussan : relevé importé.',
            ],
            'finalized' => [
                'title' => 'Relevé bi tëj nañu ko',
                'body' => 'Relevé bi dale :period_start ba :period_end tëj nañu ko (:confirmed/:total rëdd yu ñu rapprocher).',
                'sms' => 'Takussan : relevé :period_start ba :period_end tëj nañu ko.',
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
                'title' => 'Laaj bu bees ngir defar',
                'body' => 'Ñu yónne na laaj ngir defar (:reference) ci :property.',
                'sms' => 'Takussan : laaj ngir defar :reference (:property).',
            ],
            'assigned' => [
                'title' => 'Liggéey bu bees : :request',
                'body' => 'Jox nañu la benn liggéey ci :property. Nangu ko walla bañ ko ci xëtam.',
                'sms' => 'Takussan : Liggéey bu bees : :request',
            ],
            'unassigned' => [
                'title' => 'Liggéey bi jële nañu ko : :request',
                'body' => 'Liggéey bi « :request » jotatuloo ko.',
                'sms' => 'Takussan : Liggéey bi jële nañu ko : :request',
            ],
            'accepted' => [
                'title' => 'Liggéey bi nangu nañu ko : :request',
                'body' => ':provider nangu na liggéey bi « :request ».',
                'sms' => 'Takussan : Liggéey bi nangu nañu ko : :request',
            ],
            'declined' => [
                'title' => 'Liggéey bi bañ nañu ko : :request',
                'body' => ':provider bañ na liggéey bi « :request ». Lu tax : :reason',
                'sms' => 'Takussan : Liggéey bi bañ nañu ko : :request',
            ],
            'completed' => [
                'title' => 'Liggéey bi jeex na : :request',
                'body' => 'Prestataire bi jeexal na liggéey bi « :request ». Ki laaj war na wóoral ne defar nañu ko.',
                'body_by' => 'L\'intervention « :request » a été marquée terminée par :by. Le demandeur doit confirmer la réparation.',
                'sms' => 'Takussan : Liggéey bi jeex na : :request',
            ],
            'confirmed' => [
                'title' => 'Defar bi wóor na : :request',
                'body' => 'Ki laaj wóoral na defar bi : liggéey bi « :request » tëj nañu ko.',
                'body_by' => 'La réparation a été confirmée par :by : l\'intervention « :request » est clôturée.',
                'sms' => 'Takussan : Defar bi wóor na : :request',
            ],
            'contested' => [
                'title' => 'Defar bi ñu ngi koy weddi : :request',
                'body' => 'Jafe-jafe bi des na ci « :request ». Kàddu : :comment',
                'body_by' => 'La réparation de « :request » est contestée par :by : le problème persiste. Commentaire : :comment',
                'sms' => 'Takussan : Defar bi ñu ngi koy weddi : :request',
            ],
            'auto_closed' => [
                'title' => 'Liggéey bi tëj nañu ko : :request',
                'body' => 'Ndax tontu amul ci :days fan, liggéey bi « :request » tëju na ci boppam.',
                'sms' => 'Takussan : Liggéey bi tëj nañu ko : :request',
            ],
            'cancelled' => [
                'title' => 'Liggéey bi neenal nañu ko : :request',
                'body' => 'Liggéey bi « :request » neenal nañu ko.',
                'body_by' => 'L\'intervention « :request » a été annulée par :by.',
                'sms' => 'Takussan : Liggéey bi neenal nañu ko : :request',
            ],
            'step_acknowledged' => [
                'title' => 'Sa laaj « :request » : jot nañu ko',
                'body' => 'Sa laaj liggéey léegi mungi : jot nañu ko.',
                'sms' => 'Takussan : Sa laaj « :request » : jot nañu ko',
            ],
            'step_assigned' => [
                'title' => 'Sa laaj « :request » : jox nañu ko ku koy def',
                'body' => 'Sa laaj liggéey léegi mungi : jox nañu ko ku koy def.',
                'sms' => 'Takussan : Sa laaj « :request » : jox nañu ko ku koy def',
            ],
            'step_in_progress' => [
                'title' => 'Sa laaj « :request » : liggéey bi dafa ndeyi',
                'body' => 'Sa laaj liggéey léegi mungi : liggéey bi dafa ndeyi.',
                'sms' => 'Takussan : Sa laaj « :request » : liggéey bi dafa ndeyi',
            ],
            'step_completed' => [
                'title' => 'Sa laaj « :request » : liggéey bi jeex na',
                'body' => 'Sa laaj liggéey léegi mungi : liggéey bi jeex na.',
                'sms' => 'Takussan : Sa laaj « :request » : liggéey bi jeex na',
            ],
            'step_closed' => [
                'title' => 'Sa laaj « :request » : tëj nañu ko',
                'body' => 'Sa laaj liggéey léegi mungi : tëj nañu ko.',
                'sms' => 'Takussan : Sa laaj « :request » : tëj nañu ko',
            ],
            'step_cancelled' => [
                'title' => 'Sa laaj « :request » : neenal nañu ko',
                'body' => 'Sa laaj liggéey léegi mungi : neenal nañu ko.',
                'body_by' => 'Votre demande d\'intervention a été annulée par :by.',
                'sms' => 'Takussan : Sa laaj « :request » : neenal nañu ko',
            ],
            'step_acknowledged_scheduled' => [
                'title' => 'Sa laaj « :request » : jot nañu ko',
                'body' => 'Sa laaj liggéey léegi mungi : jot nañu ko. Prestataire bi dina ñëw ci :scheduled_at.',
                'sms' => 'Takussan : Sa laaj « :request » : jot nañu ko',
            ],
            'step_assigned_scheduled' => [
                'title' => 'Sa laaj « :request » : jox nañu ko ku koy def',
                'body' => 'Sa laaj liggéey léegi mungi : jox nañu ko ku koy def. Prestataire bi dina ñëw ci :scheduled_at.',
                'sms' => 'Takussan : Sa laaj « :request » : jox nañu ko ku koy def',
            ],
            'step_in_progress_scheduled' => [
                'title' => 'Sa laaj « :request » : liggéey bi dafa ndeyi',
                'body' => 'Sa laaj liggéey léegi mungi : liggéey bi dafa ndeyi. Prestataire bi dina ñëw ci :scheduled_at.',
                'sms' => 'Takussan : Sa laaj « :request » : liggéey bi dafa ndeyi',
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
                'title' => 'Laaj devis : :request',
                'body' => 'Ñu ngi lay laaj devis ngir liggéey bi « :request ».',
                'sms' => 'Takussan : laaj devis ngir « :request ».',
            ],
            'submitted' => [
                'title' => 'Devis bi yónne nañu ko : :request',
                'body' => 'Devis bu :amount yónne nañu ko ngir liggéey bi « :request ».',
                'sms' => 'Takussan : devis bu :amount ngir « :request ».',
            ],
            'approved' => [
                'title' => 'Devis bi nangu nañu ko : :request',
                'body' => 'Sa devis ngir liggéey bi « :request » nangu nañu ko.',
                'sms' => 'Takussan : devis ngir « :request » nangu nañu ko.',
            ],
            'rejected' => [
                'title' => 'Devis bi gàntu nañu ko : :request',
                'body' => 'Sa devis ngir liggéey bi « :request » gàntu nañu ko. Lu tax : :reason',
                'sms' => 'Takussan : devis ngir « :request » gàntu nañu ko.',
            ],
            // TCK-3712 — au prestataire : la décision est reprise.
            'reopened' => [
                'title' => 'Décision reprise : :request',
                'body' => 'La décision sur votre devis pour l\'intervention « :request » est reprise : il attend une nouvelle décision. Ne commencez pas les travaux.',
                'sms' => 'Takussan : décision reprise sur le devis de « :request ».',
            ],
            'awaiting_owner' => [
                'title' => 'Sa ndigal la ñuy xaar : :request',
                'body' => 'Benn devis bu :amount ngir « :request » ëpp na plafond bi nga déggoo ak sa agence. Nangu ko walla bañ ko.',
                'sms' => 'Takussan : Sa ndigal la ñuy xaar : :request',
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
                'title' => 'Bayle bu ñuy xaatimal : :reference',
                'body' => 'Bayle :reference bu :property pare na. Jàngal kontraa bi, te xaatimal ko ak kood bi ngay jot.',
                'sms' => 'Takussan : bayle :reference pare na ngir xaatim.',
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
                'title' => ':signer xaatim na bayle :reference',
                'body' => ':signer xaatim na bayle :reference bu :property. Sa xaatim lañuy xaar.',
                'sms' => 'Takussan : :signer xaatim na bayle :reference.',
            ],
            'signature_completed' => [
                'title' => 'Bayle :reference xaatimu na',
                'body' => 'Ñaari wàll yi xaatim nañu bayle :reference bu :property. Leegi mu ngi dox.',
                'sms' => 'Takussan : bayle :reference xaatimu na te mu ngi dox.',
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
                'title' => 'Ay kër dëppoo nañu ak say kiliyaan',
                'body' => ':properties bien(s) récent(s), de nouveau disponible(s) ou dont le prix a changé correspondent à :prospects de vos prospects.',
                'sms' => 'Takussan : :properties kër dëppoo nañu ak :prospects ci say kiliyaan.',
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
                'title' => 'Yégle bi nangu nañu ko : :property',
                'body' => 'Sa yégle « :property » nangu nañu ko, ñépp mën nañu koo gis léegi.',
                'sms' => 'Takussan : yégle « :property » nangu nañu ko.',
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
                'title' => 'Yégle bi gàntu nañu ko : :property',
                'body' => 'Sa yégle « :property » gàntu nañu ko. Ngirte : :reason. Mën nga koo defar te yónneewaat ko ci sa bérab.',
                'sms' => 'Takussan : yégle « :property » gàntu nañu ko.',
            ],
            'unpublished_contact_erased' => [
                'title' => 'Yéenekaay bi dindi nañu ko : :property',
                'body' => 'Yéenekaay :property (:reference) dindi nañu ko ci site bi : ki ñuy jokkoo ak moom far na kontam. Joxal ko benn ajaŋ te ngay ko siiwal ci kaw : :url',
                'sms' => 'Takussan : yéenekaay :reference dindi nañu ko, amatul ku ñuy jokkoo.',
            ],
            'calendar_conflict' => [
                'title' => 'Calendrier yi dañuy xeex : :property',
                'body' => 'Calendrier « :feed » dafa tëj :property li dale :start_date ba :end_date, fekk réservation bu ñu dëggal moo jël bis yooyu. Dara neenalu ci : xoolal ñaari plateforme yi.',
                'sms' => 'Takussan : calendrier yi dañuy xeex ci :property (:start_date).',
            ],
            'calendar_feed_failing' => [
                'title' => 'Calendrier bi ñu jële du dox : :property',
                'body' => 'Calendrier « :feed » bu :property mënul a synchroniser ñetti yoon yu toftalloo. Xoolal lien bi.',
                'sms' => 'Takussan : calendrier « :feed » mënatul a synchroniser.',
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
                'title' => 'Reversement :reference ngir nangu',
                'body' => 'Reversement :reference bu :amount mi ngi xaar nga nangu ko.',
                'sms' => 'Takussan : reversement :reference bu :amount ngir nangu.',
            ],
            'due' => [
                'title' => 'Reversement :reference war na',
                'body' => 'Reversement :reference bu :amount jot na : def ko, te bind référence bi.',
                'sms' => 'Takussan : reversement :reference war na.',
            ],
            'processed' => [
                'title' => 'Reversement :reference dem na',
                'body' => 'Reversement bu :amount dañu la ko yónnee. Référence bu transaction bi : :transaction. Destination : :destination.',
                'sms' => 'Takussan : reversement bu :amount dem na.',
            ],
            'failed' => [
                'title' => 'Reversement :reference lajj na',
                'body' => 'Reversement :reference bu :amount demul. Lu ko waral : :reason.',
                'sms' => 'Takussan : reversement :reference lajj na.',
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
                'title' => 'Destination de paiement yokk nañu ko',
                'body' => 'Destination de paiement :destination dañu ko yokk ci sa compte. Su dul yaa ko def, jokkool ak sa agence léegi.',
                'sms' => 'Takussan : destination :destination dañu ko yokk ci sa compte.',
            ],
            'updated' => [
                'title' => 'Destination de paiement soppi nañu ko',
                'body' => 'Destination de paiement :destination dañu ko soppi ci sa compte. Su dul yaa ko def, jokkool ak sa agence léegi.',
                'sms' => 'Takussan : destination :destination dañu ko soppi ci sa compte.',
            ],
            'removed' => [
                'title' => 'Destination de paiement far nañu ko',
                'body' => 'Destination de paiement :destination dañu ko far ci sa compte. Su dul yaa ko def, jokkool ak sa agence léegi.',
                'sms' => 'Takussan : destination :destination dañu ko far ci sa compte.',
            ],
        ],
        'payout_threshold' => [
            'relax_requested' => [
                'title' => 'Woyofal seuil bu reversement yi, war nañu ko dëggal',
                'body' => 'Benn ci mbootaayu :agency laaj na ñu woyofal seuil d\'approbation bu reversement yi. Dara du soppiku fii ak benn approbateur bu ñaareel dëggal ko ci réglages bu agence bi.',
                'sms' => 'Takussan : woyofal seuil bu reversement yu :agency, war nañu ko dëggal.',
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
                'title' => 'Sa relevé de gérance :period am na',
                'body' => 'Sa relevé de gérance bu :period mi ngi ci sa espace.',
                'sms' => 'Takussan : sa relevé de gérance :period am na.',
            ],
        ],
        'review' => [
            'to_moderate' => [
                'title' => 'Xalaat bu ñuy saytu : :subject',
                'body' => 'Xalaat bu bees (:rating/5) ci « :subject » mi ngi xaar sa ndigal.',
                'sms' => 'Takussan : xalaat bu ñuy saytu ci « :subject ».',
            ],
            'received' => [
                'title' => 'Xalaat bu bees : :subject',
                'body' => 'Xalaat (:rating/5) ci « :subject » génn na. Mën nga ko tontu ci sa boîte xalaat yi.',
                'sms' => 'Takussan : xalaat bu bees ci « :subject ».',
            ],
        ],
        'moderation' => [
            'property_hidden' => [
                'title' => 'Yégle bi dindi nañu ko : :property',
                'body' => 'Platform bi dindi na sa yégle « :property » ci site bi ndax ab signalement. Ngirte : :reason_code. Platform bi rekk mën koo delloo ci internet.',
                'body_unnamed' => 'Votre annonce « :property » a été retirée du site par la plateforme. Seule la plateforme peut la remettre en ligne.',
                'sms' => 'Takussan : platform bi dindi na yégle « :property ».',
            ],
            'property_removed' => [
                'title' => 'Yégle bi far nañu ko : :property',
                'body' => 'Platform bi far na sa yégle « :property » ndax ab signalement. Ngirte : :reason_code.',
                'body_unnamed' => 'Votre annonce « :property » a été supprimée par la plateforme.',
                'sms' => 'Takussan : platform bi far na yégle « :property ».',
            ],
            'report_upheld' => [
                'title' => 'Signalement bi defar nañu ko : :property',
                'body' => 'Jërëjëf : yégle « :property » bi nga signaler, dindi nañu ko ci site bi.',
                'sms' => 'Takussan : sa signalement ci « :property » nangu nañu ko.',
            ],
            'report_dismissed' => [
                'title' => 'Signalement bi saytu nañu ko : :property',
                'body' => 'Saytu nañu sa signalement ci yégle « :property », waaye nanguñu ko.',
                'sms' => 'Takussan : saytu nañu signalement ci « :property ».',
            ],
        ],
    ],

    // TCK-588 — les e-mails de visite partaient en ANGLAIS à un wolophone (fallback_locale = en).

    // TCK-588 — textes des classes Notification qui écrivaient leur prose en dur (français seulement).
    'threshold_alert_mail' => [
        'subject' => '[Takussan] Alerte KPI — :metric',
        'intro' => 'Benn métrique bu ñuy topp weesu na seuil bi.',
        'above' => ':metric : :value ëpp na :threshold (sévérité : :severity).',
        'below' => ':metric : :value wàcc na ci suufu :threshold (sévérité : :severity).',
        'action' => 'Xool tableau de bord bi',
        'cooldown' => 'Alerte bii duñu ko yónneewaat ci biir :hours waxtu.',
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
        'subject' => 'GAAW : :title',
        'subject_escalation' => 'GAAW LOOL : :title',
        'greeting' => 'Salaam aleekum,',
        'intro' => 'Ñu yónne na laaj defar bu GAAW ngir kër gi.',
        'intro_became_urgent' => 'Une demande de maintenance est passée en URGENTE pour le bien.',
        'job' => 'Liggéey : :title',
        'intro_escalation' => 'Laaj defar #:id (:title) dafa GAAW te kenn jàppagul ko ci lu ëpp 30 simili.',
        // TCK-3730 (P318.03) — la seule adresse d'assistance, quand l'agence fermée n'a plus personne.
        'assistance' => 'L\'agence :agency est fermée et n\'a plus aucun personnel : cette demande (n° :id, bien « :property ») vous revient.',
        'cta' => 'Jàppal laaj bii léegi.',
        'title' => 'Gaaw : :title',
        'title_escalation' => 'Gaaw lool : :title',
    ],
    'activity_log_export' => [
        'subject' => 'Sa export journal d\'audit pare na',
        'greeting' => 'Salaam aleekum,',
        'intro' => 'Sa export journal d\'audit (:count rëdd) pare na.',
        'expires' => 'Lien bi ngir yeb dina jeex ci 24 waxtu.',
        'action' => 'Yeb export bi',
        'file' => 'Fichier : :filename',
    ],
    'report_export' => [
        'subject' => 'Sa export rapport pare na',
        'intro' => 'Export rapport « :report » pare na, mën nga koo yeb.',
        'action' => 'Yeb',
        'expires' => 'Lien bii dina jeex ci 7 fan.',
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
        'title' => 'Kër gu ab boroom kër yónnee : :title',
    ],
    // TCK-748 — texte de départ de l'éditeur de gabarits (console super-admin), une langue par
    // fichier. Syntaxe `{{ … }}` de NotificationTemplateService, pas `:param` : ces chaînes ne
    // passent jamais par trans() avec des paramètres. Le texte français tel quel : wolof en pause
    // depuis le 2026-10-16, l'enregistrement ne persiste pas une langue laissée intacte.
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
