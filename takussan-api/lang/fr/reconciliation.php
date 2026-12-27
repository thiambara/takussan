<?php

return [
    'notifications' => [
        'imported' => [
            'title' => 'Relevé importé',
            'body' => 'Votre relevé :bank (:lines_count lignes) est prêt à être rapproché.',
        ],
        'finalized' => [
            'title' => 'Relevé clôturé',
            'body' => 'Le relevé :period a été clôturé (:confirmed/:total lignes rapprochées).',
        ],
    ],

    'validation' => [
        'duplicate_file' => 'Ce relevé a déjà été importé pour cette agence.',
        'currency_mismatch' => 'La devise de la ligne (:line) ne correspond pas à celle du paiement (:payment).',
        'cross_agency' => 'Le paiement ciblé n\'appartient pas à cette agence.',
        'already_reconciled' => 'Ce paiement est déjà rapproché à une autre ligne.',
        'statement_closed' => 'Ce relevé est clôturé, modification impossible.',
        'direction_mismatch' => 'Un crédit se rapproche d\'un encaissement, un débit d\'un reversement.',
        'csv_column' => 'Une colonne se désigne par son nom d\'en-tête ou par sa position.',
        'payout_not_completed' => 'Seul un reversement émis peut être rapproché d\'un débit.',
        'invoice_not_reconcilable' => 'Seule une facture envoyée, en retard ou payée peut être rapprochée d\'un crédit.',
        'received_by_landlord' => 'Le bailleur a reçu ce paiement lui-même : il n\'arrive pas sur votre compte.',
        'settled_by_platform' => 'Ce paiement a été encaissé par la plateforme : il arrive sur votre compte avec son reversement, pas seul.',
        // TCK-2793 — la pénalité payée seule d'une échéance, sa seconde part.
        'late_fee_not_reconcilable' => 'Cette échéance n\'a pas de pénalité payée seule en ligne, encaissée par votre agence, à rapprocher.',
        'payment_ignored' => 'Ce paiement est sorti du reste à rapprocher : remettez-le avant de le confirmer.',
        'payment_cancelled' => 'Ce paiement est annulé : il n\'attend aucun crédit. Cherchez plutôt la somme payée en trop.',
        'duplicate_not_reconcilable' => 'Cette somme est arrivée avec le paiement qu\'elle accompagne : elle n\'a pas de crédit à part.',
        'platform_payout_not_paid' => 'Seul un reversement de la plateforme payé peut être rapproché d\'un crédit.',
        'file_not_utf8' => 'Le fichier n\'est pas encodé en UTF-8 : réexportez-le en UTF-8 depuis votre banque ou votre tableur.',
        // TCK-3655
        'file_unreadable_characters' => 'Ce fichier contient des caractères illisibles. Réexportez-le en CSV.',
    ],

    'status' => [
        'processing' => 'En cours d\'analyse',
        'ready_for_review' => 'À vérifier',
        'partially_reconciled' => 'Partiellement rapproché',
        'reconciled' => 'Rapproché',
        'archived' => 'Archivé',
        'failed' => 'Échec de l\'analyse',
    ],

    'line_status' => [
        'unmatched' => 'Non matchée',
        'suggested' => 'Suggérée',
        'confirmed' => 'Rapprochée',
        'ignored' => 'Ignorée',
    ],
];
