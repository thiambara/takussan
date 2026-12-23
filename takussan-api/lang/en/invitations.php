<?php

return [
    'roles' => [
        'owner' => 'owner',
        'agent' => 'agent',
        'agency_admin' => 'agency administrator',
        'service_provider' => 'service provider',
        'super_admin' => 'super administrator',
        // TCK-3081 — les niveaux d'opérateur, rendus par `PARAM_ROLE` (changement de niveau).
        'support' => 'support operator',
        'viewer' => 'read-only operator',
        // P155.01 (TCK-1437) — rôles d'`AgentInvitationService::ALLOWED_ROLES`.
        'agent_senior' => 'senior agent',
        'agent_manager' => 'agent manager',
        // P15.01 (TCK-2351) — inviter le locataire à créer son compte.
        'tenant' => 'tenant',
    ],
    'errors' => [
        // TCK-455 — an invitation that doesn't know what it attaches the
        // account to creates an accepted account that belongs to nothing.
        'invitable_required' => 'This invitation must state the profile it attaches the account to.',
        'invitable_unknown' => 'This profile type cannot receive an invitation.',
        'invitable_mismatch' => 'The target profile does not match the :role role (expected: :expected).',
        'role_has_no_invitable' => 'The :role role cannot be invited through this path: no profile would be attached to it.',
        'duplicate_pending' => 'An invitation is already pending for this email (#:id).',
        'requires_login' => 'This email maps to an existing account. Please log in to accept the invitation.',
        'email_mismatch' => 'The logged-in account email does not match this invitation.',
        'phone_mismatch' => 'The signed-in account\'s phone number does not match the invitation.',
        'token_not_found' => 'This invitation cannot be found.',
        'token_expired' => 'This invitation has expired.',
        'token_accepted' => 'This invitation has already been accepted.',
        'token_revoked' => 'This invitation has been revoked.',
        'token_sent' => 'This invitation is still pending acceptance.',
        'cannot_create' => 'You do not have permission to send invitations.',
        'cannot_view' => 'You do not have permission to view this invitation.',
        'cannot_revoke' => 'You do not have permission to revoke this invitation.',
        // TCK-2927 (ADR-0123 § 2)
        'cannot_share' => 'Only a team invitation addressed to a phone number, without an email, can be shared by link.',
        'cannot_resend' => 'This invitation can no longer be resent.',
        'already_accepted' => 'This invitation has already been accepted and cannot be revoked.',
        'invalid_role' => 'The requested role is not allowed for invitations.',
        'cross_agency' => 'You cannot invite someone into a different agency.',
    ],
];
