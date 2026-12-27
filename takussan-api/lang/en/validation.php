<?php

return [
    // Core Laravel validation messages (subset).
    'required' => 'The :attribute field is required.',
    'email' => 'The :attribute must be a valid email address.',
    'min' => [
        'string' => 'The :attribute must be at least :min characters.',
        'numeric' => 'The :attribute must be at least :min.',
    ],
    'max' => [
        'string' => 'The :attribute may not be greater than :max characters.',
        'numeric' => 'The :attribute may not be greater than :max.',
    ],
    'unique' => 'The :attribute has already been taken.',
    'exists' => 'The selected :attribute is invalid.',

    'rules' => [
        'phone' => 'The phone number must be a valid Senegalese phone number (e.g. +221 77 123 45 67 or 771234567).',
        // TCK-566 — the number an SMS code is sent to: E.164, country code first.
        'phone_e164' => 'The phone number must be in international format, country code first (e.g. +221771234567).',
        // TCK-574 — a national trunk prefix 0 after the country code.
        'phone_trunk_prefix' => 'Remove the 0 after the country code: +33 06 12 34 56 78 is written +33 6 12 34 56 78.',
        'currency' => 'The currency must be one of: :allowed.',
        'date_range' => 'The date must be on or after :start.',
        'strong_password' => 'The password must contain at least 8 characters, including one uppercase letter, one lowercase letter, one digit and one special character.',
        // TCK-3651 (P301.04) — App\Rules\MotDePasseSansOctetNul.
        'password_null_byte' => 'The password contains an invisible character that is not accepted. Type it on the keyboard instead of pasting it.',
        // TCK-598 — l'hôte d'une visite virtuelle hors de la liste d'autorisation (`config/catalogue.php`).
        'virtual_tour_host' => 'This virtual tour link is not accepted: only YouTube, Vimeo, Matterport and Kuula links are, over https.',
        // TCK-2752 — the shape of a received date-time (App\Rules\InstantIso).
        'instant' => 'The :attribute field must be a date (YYYY-MM-DD) or an ISO 8601 date-time (YYYY-MM-DDTHH:MM, seconds and offset optional), between 1970 and 2100.',
        // TCK-2768 — the shape of a received date that names a day (App\Rules\JourIso).
        'jour' => 'The :attribute field must be a date in YYYY-MM-DD format, between :min and :max.',
        // TCK-4015 (ADR-0158, point 7) — la date d'un règlement saisi à la main.
        'encaissement_futur' => 'The date a payment was received cannot be in the future.',
        // TCK-4095 — la date d'un fait accompli (virement, clôture, état des lieux, facture émise).
        'fait_futur' => 'The date cannot be in the future.',
    ],
    'max_guarantors_reached' => 'A lease cannot have more than 3 guarantors.',
    'bounds_format' => 'The :attribute must be four comma-separated numbers: sw_lat,sw_lng,ne_lat,ne_lng.',
    'geo_radius_requires_point' => 'The :attribute field requires a complete point: both lat and lng must be provided.',
    'sort_distance_requires_point' => 'Sorting by distance requires a complete point: both lat and lng must be provided.',
    'commission_share_exceeds_cap' => 'The sum of commission shares for this property cannot exceed 100%.',
    /*
    | Field names (TCK-749): the same keys as the French block, in the same order. A field missing
    | here falls back to Laravel's spaced snake_case (« period end »), which is not an error.
    */
    'attributes' => [
        // Bail déjà commencé (ADR-0152)
        'rent_settled_until' => 'last settled rent month',
        'deposit_settled' => 'deposit already paid',
        'arrears_rent' => 'rent of the overdue months',
        // Bookings
        'start_date' => 'start date',
        'end_date' => 'end date',
        'guests' => 'number of guests',
        'property_id' => 'property',
        'customer_id' => 'customer',
        'total_amount' => 'total amount',
        'deposit_amount' => 'deposit',
        'currency' => 'currency',
        'message' => 'message',
        'notes' => 'notes',
        'offer_amount' => 'offer amount',
        'offer_expires_at' => 'offer expiry date',
        'expires_at' => 'expiry date',
        'terms_accepted' => 'acceptance of the terms',
        'scheduled_at' => 'scheduled date',
        'payment_method' => 'payment method',
        // Identity and account
        'first_name' => 'first name',
        'last_name' => 'last name',
        'name' => 'name',
        'email' => 'email address',
        'phone' => 'phone number',
        'password' => 'password',
        'occupation' => 'occupation',
        'employer' => 'employer',
        'monthly_income' => 'monthly income',
        'id_type' => 'ID type',
        'id_number' => 'ID number',
        // Frequent fields
        'reason' => 'reason',
        'description' => 'description',
        'title' => 'title',
        'type' => 'type',
        'status' => 'status',
        'role' => 'role',
        'agency_id' => 'agency',
        'user_id' => 'user',
        'lease_id' => 'lease',
        'amount' => 'amount',
        'starts_at' => 'start date',
        'ends_at' => 'end date',
        'period_start' => 'period start',
        'period_end' => 'period end',
        'due_date' => 'due date',
        'paid_at' => 'payment date',
        'effective_date' => 'effective date',
        'trial_ends_at' => 'end of the trial period',
        'comment' => 'comment',
        'rating' => 'rating',
        'priority' => 'priority',
        'subject' => 'subject',
        'content' => 'content',
        'body' => 'content',
        'label' => 'label',
        'file' => 'file',
        'photos' => 'photos',
        'commission_rate' => 'commission rate',
    ],
];
