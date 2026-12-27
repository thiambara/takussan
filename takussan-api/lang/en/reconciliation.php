<?php

return [
    'notifications' => [
        'imported' => [
            'title' => 'Statement imported',
            'body' => 'Your statement :bank (:lines_count lines) is ready for reconciliation.',
        ],
        'finalized' => [
            'title' => 'Statement finalized',
            'body' => 'Statement :period has been finalized (:confirmed/:total lines reconciled).',
        ],
    ],

    'validation' => [
        'duplicate_file' => 'This statement has already been imported for this agency.',
        'currency_mismatch' => 'Line currency (:line) does not match payment currency (:payment).',
        'cross_agency' => 'The target payment does not belong to this agency.',
        'already_reconciled' => 'This payment is already reconciled to another line.',
        'statement_closed' => 'This statement is finalized, no modification allowed.',
        'direction_mismatch' => 'A credit is reconciled with a collection, a debit with a payout.',
        'csv_column' => 'A column is designated by its header name or by its position.',
        'payout_not_completed' => 'Only a completed payout can be reconciled with a debit.',
        'invoice_not_reconcilable' => 'Only a sent, overdue or paid invoice can be reconciled with a credit.',
        'received_by_landlord' => 'The landlord received this payment themselves: it does not reach your account.',
        'settled_by_platform' => 'This payment was collected by the platform: it reaches your account with the platform payout, not on its own.',
        // TCK-2793 — la pénalité payée seule d'une échéance, sa seconde part.
        'late_fee_not_reconcilable' => 'This instalment has no late fee paid on its own online, collected by your agency, to reconcile.',
        'payment_ignored' => 'This payment was removed from the reconciliation list: put it back before confirming it.',
        'payment_cancelled' => 'This payment is cancelled: it expects no credit. Look for the amount paid in excess instead.',
        'duplicate_not_reconcilable' => 'This amount arrived together with the payment it came with: it has no separate credit.',
        'platform_payout_not_paid' => 'Only a paid platform payout can be reconciled with a credit.',
        'file_not_utf8' => 'The file is not UTF-8 encoded: export it again as UTF-8 from your bank or spreadsheet.',
        // TCK-3655
        'file_unreadable_characters' => 'This file contains unreadable characters. Export it again as CSV.',
    ],

    'status' => [
        'processing' => 'Processing',
        'ready_for_review' => 'Ready for review',
        'partially_reconciled' => 'Partially reconciled',
        'reconciled' => 'Reconciled',
        'archived' => 'Archived',
        'failed' => 'Analysis failed',
    ],

    'line_status' => [
        'unmatched' => 'Unmatched',
        'suggested' => 'Suggested',
        'confirmed' => 'Reconciled',
        'ignored' => 'Ignored',
    ],
];
