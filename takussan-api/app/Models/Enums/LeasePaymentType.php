<?php

namespace App\Models\Enums;

enum LeasePaymentType: string
{
    case Rent = 'rent';
    case Charges = 'charges';
    case Deposit = 'deposit';
    case DepositRefund = 'deposit_refund';
    case Regularization = 'regularization';
    case Penalty = 'penalty';
    /** TCK-4062 (ADR-0174) — une part du prix d'une vente, saisie reçue ; détenue pour l'acheteur jusqu'à la conclusion. */
    case SalePrice = 'sale_price';
}
