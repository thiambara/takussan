<?php

/*
 * TCK-594 (ADR-0039) — money going out: payouts, four eyes, destinations, invoices.
 */
return [
    // P352.07 — titre de la tâche ouverte par LeaseDuplicateRefundTaskService.
    'duplicate_refund_task' => ['title' => 'Refund to process — instalment :reference'],
    // Les messages de validation (422 `errors`) : les refus passent par `abort_code` (errors.php).
    'payout' => [
        'no_items' => 'Cite at least one collected payment or maintenance bill.',
        'foreign_item' => 'Item #:id does not belong to this agency or this landlord.',
        'ineligible_item' => 'Item #:id is not a collected payment that can be paid out.',
        'foreign_destination' => 'This payment destination does not belong to the payee.',
    ],

    'statement' => [
        'title' => 'Management statement',
        'annual_title' => 'Annual management certificate',
        'period' => 'Period',
        'landlord' => 'Landlord',
        'property' => 'Property',
        'collected' => 'Rent collected',
        'commission' => 'Commission',
        'fees' => 'Maintenance fees',
        'net' => 'Net',
        'paid_out' => 'Paid out',
        'unpaid' => 'Unpaid for the period',
        'unpaid_as_of' => 'as of :date',
        'late_fees_outstanding' => 'Late fees to collect',
        'payouts' => 'Payouts',
        // P177.03 (TCK-2041) — le versé du relevé se lit au mois (ou à l'année) de son versement.
        'paid_this_month' => 'Paid out this month',
        'paid_this_year' => 'Paid out this year',
        'reference' => 'Reference',
        'date' => 'Date',
        'total' => 'Total',
        'agency' => 'Agency',
        // TCK-2321 (P177.05) — the statement as sent, and what was recorded since.
        'sent_on' => 'Statement sent on :date',
        'rectification' => 'Correction as of :date',
        'rectification_intro' => 'Entries recorded since this statement was sent. The amounts above are those of the statement as sent.',
        'rectification_delta' => 'Difference',
        'rectification_added' => 'Added',
        'rectification_removed' => 'Removed',
        'rectification_line' => 'Line',
        'gross' => 'Collected',
        'exit_penalty' => 'Including early-exit penalty, lease :reference',
        'deposit_retention' => 'Including withheld part of the deposit, lease :reference',
        'clawback' => 'Clawback',
        // TCK-4010 (P346.03) — les colonnes d'une reprise au relevé PDF.
        'clawback_refund' => 'Refund',
        'clawback_commission' => 'Commission returned',
        'clawback_net' => 'Net clawed back',
        // P351.01, P351.03 (ADR-0159) — ce que le bailleur a reçu lui-même, et ce que l'agence lui doit hors d'une pièce.
        'landlord_commission' => 'Commission on a sum you received',
        'credit' => 'Owed by the agency',
        'received_by_landlord' => 'Received by you',
    ],

    'legal' => [
        'ninea' => 'NINEA',
        'rccm' => 'RCCM',
    ],

    // TCK-2909 — the payout notice (`GET /api/payouts/{payout}/notice/pdf`).
    'notice' => [
        'title' => 'Payout notice',
        'nature' => 'Type',
        'paid_on' => 'Paid on',
        'method' => 'Method',
        'transaction' => 'Transaction reference',
        'net' => 'Amount paid',
        'attestation' => 'This notice confirms that the amount shown, net of the management fee, was paid to the landlord.',
        'natures' => [
            'advance' => 'Advance',
            'balance' => 'Balance',
            'deposit_refund' => 'Deposit refund',
            'refund' => 'Refund',
            'provider_bill' => 'Service provider invoice',
        ],
        'methods' => [
            'cash' => 'Cash',
            'bank_transfer' => 'Bank transfer',
            'mobile_money' => 'Mobile money',
            'wave' => 'Wave',
            'orange_money' => 'Orange Money',
            'free_money' => 'Free Money',
            'check' => 'Cheque',
            'card' => 'Card',
        ],
    ],
];
