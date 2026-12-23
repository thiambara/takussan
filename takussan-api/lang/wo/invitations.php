<?php

/**
 * TCK-249 — Invitation strings (Wolof).
 *
 * Initial pass focused on the user-facing error messages and email
 * vocabulary. Full editorial review is tracked separately under the
 * i18n cleanup tickets.
 */
return [
    'roles' => [
        'owner' => 'borom',
        'agent' => 'agent',
        'agency_admin' => 'jiitalkat agence',
        'service_provider' => 'jaaykat liggéey',
        'super_admin' => 'super-administrateur',
        // TCK-3081 — les niveaux d'opérateur, rendus par `PARAM_ROLE` (changement de niveau).
        'support' => 'opérateur de support',
        'viewer' => 'opérateur en lecture seule',
        // P155.01 (TCK-1437) — rôles d'`AgentInvitationService::ALLOWED_ROLES`.
        'agent_senior' => 'agent senior',
        'agent_manager' => 'agent manager',
        // P15.01 (TCK-2351) — inviter le locataire à créer son compte.
        'tenant' => 'locataire',
    ],
    'errors' => [
        // TCK-455 — invitation bu xamul lu mu takk sa sàq day sos ab sàq bu
        // nekkul ci dara. Bàyyi ko ci bind bi.
        'invitable_required' => 'Invitation bii war na wax profil bi mu takk sàq bi.',
        'invitable_unknown' => 'Xeetu profil bii mënul jot invitation.',
        'invitable_mismatch' => 'Profil bi ñu tànn dëppoowul ak rol :role (li ñu doon xaar : :expected).',
        'role_has_no_invitable' => 'Rol :role mënul jot invitation ci yoon wii : amul profil bu ko takk.',
        'duplicate_pending' => 'Am na ndaw lu xaaru ngir email bi (#:id).',
        'requires_login' => 'Email bii dafa am ab compte. Dugg al ngir nangu invitation bi.',
        'email_mismatch' => 'Email bu nga dugg ci compte bi du jaadu ak email bu invitation bi.',
        'phone_mismatch' => 'Nimero kont bi nga duggee waxul ak bu woote bi.',
        'token_not_found' => 'Lëkkalekaay bi gisuñu ko.',
        'token_expired' => 'Lëkkalekaay bi jeex na.',
        'token_accepted' => 'Lëkkalekaay bi nanguwoon nañu ko.',
        'token_revoked' => 'Lëkkalekaay bi indi nañu ko ci suuf.',
        'token_sent' => 'Lëkkalekaay bi ngir xaar la.',
        'cannot_create' => 'Amul nga ndimbal ngir yónni invitation.',
        'cannot_view' => 'Amul nga ndimbal ngir gis invitation bi.',
        'cannot_revoke' => 'Amul nga ndimbal ngir indi invitation bi ci suuf.',
        // TCK-2927 (ADR-0123 § 2)
        'cannot_share' => 'Seule une invitation d\'équipe adressée à un numéro, sans e-mail, peut se partager par lien.',
        'cannot_resend' => 'Invitation bi mënuñu koo bañ a yónni.',
        'already_accepted' => 'Invitation bi nanguwoon nañu ko, mënuñu koo indi ci suuf.',
        'invalid_role' => 'Wàll bi laaj nga, du baax ngir invitation.',
        'cross_agency' => 'Mënul nga woo nit ci agence wenn.',
    ],
];
