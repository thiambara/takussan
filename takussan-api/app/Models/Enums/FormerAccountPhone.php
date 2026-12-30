<?php

namespace App\Models\Enums;

/**
 * TCK-3328 (P278.06) — un contact sur place porte un numéro que le titulaire du bien vient de quitter
 * (`property_contacts.former_account_phone` ; `null` : rien à signaler).
 */
enum FormerAccountPhone: string
{
    /** Bien né du radar : le contact n'est plus servi, et prendra le prochain numéro vérifié du compte. */
    case Suspended = 'suspended';

    /** Contact saisi à la main : servi tel quel, son remplacement est proposé au titulaire. */
    case Proposed = 'proposed';
}
