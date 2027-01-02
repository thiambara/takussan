<?php

namespace App\Services\Invitation;

use App\Domain\Notifications\NotificationCode;
use App\Exceptions\ApiError;
use App\Listeners\Notifications\RienPourUnCompteNonJoignable;
use App\Mail\InvitationMailable;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\AgencyAdminProfileStatus;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\InvitationStatus;
use App\Models\Invitation;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use App\Notifications\InvitationAcceptedNotification;
use App\Notifications\InvitationExpiredNotification;
use App\Services\Agency\TempsDeSuspension;
use App\Services\Auth\PhoneLoginService;
use App\Services\Auth\PhoneVerificationService;
use App\Services\Auth\SuperAdminCooptationService;
use App\Services\Billing\QuotaResolver;
use App\Services\Membership\ProfileMaterializer;
use App\Services\Model\CustomerService;
use App\Services\Model\NotificationService;
use App\Services\Notifications\ContactSansCompte;
use App\Services\Notifications\Sms\DeferredSmsGuard;
use App\Services\Notifications\Sms\PhoneNumber;
use App\Services\Notifications\Sms\SmsOutcome;
use App\Services\Profiles\ServiceProviderCollaborationService;
use App\Services\Property\PrimaryPropertyContact;
use App\Services\Property\PropertyOwnerTransfer;
use App\Services\Property\TitulaireALaSaisie;
use App\Support\CanonicalPhone;
use App\Support\CaseInsensitive;
use App\Support\LienFront;
use App\Support\Masking;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * TCK-249 — orchestrates the unified invitation lifecycle.
 *
 * One service, one transaction per state transition, one activity log entry
 * per transition. Public methods are the *only* legal entry points for
 * mutating an Invitation — controllers, FormRequests, jobs and the cron
 * commands all delegate here so business rules (dedup, transactional accept,
 * idempotent reminder, role scoping) live in exactly one place.
 *
 * State machine:
 *
 *     send()  ──▶  sent ──▶ accept()  ──▶ accepted   (terminal)
 *                    │
 *                    ├──▶  revoke()  ──▶ revoked     (terminal)
 *                    │
 *                    └──▶  expire()  ──▶ expired     (terminal, cron-driven)
 *                              │
 *                              └─ remindIfDue() may fire once between sent
 *                                 and expired (idempotent via last_reminded_at)
 */
class InvitationService
{
    /**
     * TCK-455 — À QUOI un rôle rattache le compte qu'il invite.
     *
     * ── Le défaut mesuré ─────────────────────────────────────────────────
     *
     * `POST /api/invitations` rendait **201** sur `{email, role:'agent'}` sans
     * `invitable_type`. L'acceptation rendait **200** et créait bien un `User`
     * — qui n'était membre de RIEN : `isAgentAt`, `isOwnerAt` et
     * `isAgencyAdminAt` tous faux. Un couloir sans issue, au bout d'un
     * courriel d'invitation.
     *
     * La mesure du 2026-08-29 a pris les DEUX types d'agence, chaîne entière :
     * une agence `standard` se comportait exactement comme une `individual`.
     * Le défaut n'avait donc rien à voir avec le type d'agence — c'est
     * `'invitable_type' => ['nullable']` plus `$payload['invitable_type'] ?? null`
     * repris tel quel : **rien, nulle part, n'exigeait qu'une invitation sache
     * à quoi elle rattache le compte.**
     *
     * ── Pourquoi une TABLE et pas un simple `required` ───────────────────
     *
     * Un `invitable_type` présent ne suffit pas à tenir la promesse « une
     * invitation acceptée rend un compte membre de quelque chose » : c'est
     * `finalizeAccept()` qui rattache, et il ne rattache que pour les rôles
     * qu'il connaît. Un couple incohérent — `role=owner` avec un
     * `AgentProfile`, ou n'importe quel `invitable_type` sur un rôle absent de
     * sa liste — repasserait 201 puis referait le même couloir sans issue.
     * La table dit donc le COUPLE, et se lit à côté de la liste de rôles de
     * `finalizeAccept()` : les deux disent la même chose et doivent bouger
     * ensemble.
     *
     * `agency_admin` (P242.01, TCK-2365, ADR-0031 amendé le 2026-10-25) cible,
     * comme l'agent, un `AgentProfile` brouillon : l'acceptation l'active et
     * matérialise en plus l'`AgencyAdminProfile` ({@see self::finalizeAccept()}).
     * Il en était absent (TCK-392) parce que l'acceptation ne matérialisait
     * aucun profil d'administrateur ; le second administrateur passait par
     * `POST /agencies/{id}/members`, retirée, qui l'activait sans accord.
     *
     * @var array<string,class-string>
     */
    public const INVITABLE_TYPE_BY_ROLE = [
        'owner' => OwnerProfile::class,
        'agent' => AgentProfile::class,
        'agent_senior' => AgentProfile::class,
        'agent_manager' => AgentProfile::class,
        'agency_admin' => AgentProfile::class,
        'service_provider' => ServiceProviderProfile::class,
        // P15.01 (TCK-2351) — inviter le locataire à créer son compte : la cible est la fiche
        // client, qui reçoit le compte à l'acceptation ({@see self::lierLaFiche()}).
        'tenant' => Customer::class,
    ];

    /**
     * TCK-455 — les rôles pour lesquels l'ABSENCE d'`invitable` est légitime.
     *
     * `super_admin` est une cooptation hors agence
     * ({@see SuperAdminCooptationService}) : elle n'a
     * aucun profil à cibler, et son acceptation passe par une branche à elle.
     * Le `nullable` d'origine était commenté « pour la cooptation super-admin »
     * — un cas réel, jamais distingué des autres. Il l'est ici.
     *
     * @var list<string>
     */
    public const ROLES_WITHOUT_INVITABLE = ['super_admin'];

    /**
     * Default token lifetime (days). Kept here so the cron + the controller
     * + the resend path all agree.
     */
    public const DEFAULT_TTL_DAYS = 7;

    /**
     * Reminder offset (days after the last issue — `send` or `resend` —, read as
     * `expires_at` − `DEFAULT_TTL_DAYS`). Cron `invitations:remind`
     * fires once per invitation, idempotent on `last_reminded_at`.
     */
    public const REMINDER_OFFSET_DAYS = 2;

    /**
     * P179.01 (TCK-2155, décision du porteur du 2026-10-24) — essais du rappel au plus, un par
     * jour : un SMS que tous les fournisseurs refusent se retente, sans plus. Un rappel posé
     * épuise le compte ({@see self::remindPending()}).
     */
    public const MAX_REMINDER_ATTEMPTS = 3;

    /**
     * Send a new invitation.
     *
     * Pre-conditions:
     *  - email is RFC-valid (handled by the caller's FormRequest)
     *  - the caller has authorised the gesture: the per-role routes by
     *    their profile policy's `invite` (TCK-256/258/260), the cooptation
     *    by {@see SuperAdminCooptationService} — the service trusts the
     *    caller for permission, but still guards data integrity below.
     *    There is no generic creation route any more (P208.01, TCK-2190).
     *
     * Behaviour:
     *  - Generates a 64-char URL-safe token, retries on the (extremely
     *    unlikely) collision rather than relying on UNIQUE-violation
     *    bubbling up to the user.
     *  - If the (email, invitable_type, agency_id) tuple already has a
     *    `sent` invitation, throws an HTTP 409 — the caller's UI must
     *    instruct the inviter to use "resend" instead.
     *  - If `email` already maps to a `User` row, links it via
     *    `invited_user_id` so the accept flow can short-circuit to "login
     *    + accept".
     *  - Sends the localized email via the Mailable, after the outermost
     *    commit (TCK-690).
     *  - Logs an `invitation_sent` activity row.
     *
     * @param  array<string,mixed>  $payload
     */
    public function send(array $payload, User $inviter): Invitation
    {
        // TCK-589 — le destinataire est l'e-mail, ou à défaut le NUMÉRO (lien par SMS).
        $email = filled($payload['email'] ?? null) ? CaseInsensitive::fold(trim((string) $payload['email'])) : null;
        $phone = filled($payload['phone'] ?? null) ? PhoneNumber::normalize((string) $payload['phone']) : null;
        if ($email === null && $phone === null) {
            throw new \InvalidArgumentException('Une invitation exige un e-mail ou un numéro.');
        }
        $role = (string) $payload['role'];
        $invitableType = $payload['invitable_type'] ?? null;
        $invitableId = $payload['invitable_id'] ?? null;
        $agencyId = $payload['agency_id'] ?? null;
        // TCK-728 (P29.01) — UNE langue par invitation, écrite ici et relue à chaque envoi
        // (envoi, relance, rappel) : `fr` explicite, comme tout contact sans compte
        // ({@see ContactSansCompte::DEFAULT_LOCALE}), jamais la langue négociée de l'invitant
        // ni celle du worker qui joue la relance. Le compte du destinataire, s'il existe,
        // garde la priorité à l'envoi ({@see self::preferredLocale()}).
        $metadata = [...($payload['metadata'] ?? []), 'locale' => ContactSansCompte::DEFAULT_LOCALE];

        // TCK-2927 (ADR-0123 § 1) — une invitation PARTAGÉE : rien ne part, l'invitant reçoit le lien.
        // Adressée au seul numéro (le code SMS y prouvera le destinataire), jamais à un e-mail.
        $partagee = ($payload['delivery'] ?? null) === Invitation::DELIVERY_SHARE;
        if ($partagee) {
            if ($email !== null || $phone === null) {
                throw new \InvalidArgumentException('Une invitation partagée exige un numéro, sans e-mail.');
            }
            $metadata['delivery'] = Invitation::DELIVERY_SHARE;
            $this->refuserUnLienQueLeCodeNOuvrePas($phone);
        }

        // TCK-3859 (P329.02, ADR-0033, amendement du 2026-12-26) — le compte né de cette invitation n'aurait aucune
        // voie d'entrée : les codes ne partent pas vers ce numéro, et il n'aurait pas d'adresse.
        if (! $partagee && $email === null && ! PhoneVerificationService::countryAllowed((string) $phone)) {
            throw self::refusSurLeChamp('email', new ApiError(422, 'invitation.email_required_for_country'));
        }

        // TCK-455 — refus À L'ÉMISSION d'une invitation qui ne rattache à
        // rien. Le garde vit ICI : `send()` est le seul point que traversent
        // les services par rôle et la cooptation. (La FormRequest de la
        // création générique qui le rejouait est partie avec elle, P208.01.)
        self::assertInvitationAttachesToSomething($role, $invitableType);

        // Dedup guard: a pending `sent` invitation for the same
        // (email, invitable_type, agency_id) tuple is a 409 — the caller
        // is supposed to call `resend()` on the existing one instead.
        //
        // TCK-368 — le couple gardé s'écrit UNE fois, dans
        // {@see self::liveSlotOccupant()} : la relance interroge le même
        // créneau avant de ressusciter une ligne périmée, et deux
        // expressions du même couple auraient divergé.
        $existing = $this->liveSlotOccupant($email, $phone, $invitableType, $agencyId);

        if ($existing !== null) {
            // 409 Conflict (HttpException, picked up by the framework's
            // exception renderer). We surface the existing id so the UI
            // can offer a one-click "resend" without a second round-trip.
            throw new HttpException(
                409,
                __('invitations.errors.duplicate_pending', ['id' => $existing->id]),
            );
        }

        $existingUser = $this->recipientAccount($email, $phone);
        if (! $partagee) {
            $this->assertRecipientReachable($existingUser);
        }

        // TCK-2927 — une invitation partagée n'envoie aucun SMS : elle ne consomme pas le plafond.
        if ($email === null && ! $partagee) {
            $this->reserveAgencySms($agencyId);
        }

        $invitation = DB::transaction(function () use (
            $email, $phone, $role, $invitableType, $invitableId, $agencyId, $metadata, $inviter, $existingUser, $partagee
        ): Invitation {
            $invitation = Invitation::query()->create([
                'token' => $this->generateUniqueToken(),
                'email' => $email,
                'phone' => $phone,
                'invited_user_id' => $existingUser?->id,
                'invited_by' => $inviter->id,
                'invitable_type' => $invitableType,
                'invitable_id' => $invitableId,
                'agency_id' => $agencyId,
                'role' => $role,
                'status' => InvitationStatus::Sent->value,
                'expires_at' => now()->addDays(self::DEFAULT_TTL_DAYS),
                'metadata' => $metadata,
            ]);

            activity('Invitation')
                ->performedOn($invitation)
                ->causedBy($inviter)
                ->withProperties([
                    'email' => $email,
                    'role' => $role,
                    'agency_id' => $agencyId,
                    // TCK-2927 (ADR-0123 § 6) — le canal, jamais le jeton ni le lien.
                    'delivery' => $partagee ? Invitation::DELIVERY_SHARE : null,
                ])
                ->event('invitation_sent')
                ->log('invitation_sent');

            return $invitation;
        });

        // Mail send is intentionally *outside* the DB transaction — a
        // transient SMTP failure shouldn't roll back the freshly persisted
        // invitation row (the inviter can `resend` later without losing
        // state). Queueing the mailable would push the failure surface
        // even further away from the request.
        //
        // TCK-690 — « outside » vaut aussi pour la transaction de l'APPELANT :
        // les trois services par rôle appellent `send()` depuis la leur.
        // `afterCommit` attend le commit le plus externe (exécution immédiate
        // s'il n'y en a pas), et n'envoie rien si l'appelant échoue ensuite.
        // TCK-2927 (ADR-0123 § 1) — partagée : l'invitant envoie lui-même le lien ({@see self::shareUrl()}).
        if (! $partagee) {
            DB::afterCommit(fn () => $this->deliver($invitation, $existingUser));
        }

        return $invitation;
    }

    /**
     * TCK-2927 (ADR-0123 § 1) — le lien d'acceptation complet, celui du courriel et du SMS
     * ({@see self::deliver()}) : un secret porteur, rendu à l'invitant d'une invitation partagée par
     * les deux seules réponses qui l'émettent, jamais journalisé.
     */
    public static function shareUrl(string $token): string
    {
        return LienFront::vers('/invitations/accept?token='.$token);
    }

    /**
     * TCK-2927 (ADR-0123 § 2) — renouveler le lien d'une invitation que l'invitant partage lui-même :
     * jeton neuf (l'ancien lien rend 404), échéance repartie pour {@see self::DEFAULT_TTL_DAYS} jours,
     * rappel remis à zéro, RIEN n'est envoyé. Recevable comme {@see self::resend()} sur `sent` et sur
     * `expired` (résurrection gardée par {@see self::assertSlotIsFree()}), sous le même verrou. Une
     * invitation par SMS renouvelée ainsi devient partagée : le lien ne prouve plus le numéro.
     *
     * La forme de l'invitation (équipe, numéro sans e-mail) est jugée par l'appelant
     * ({@see AgentInvitationService::renewShareLink()}).
     */
    public function renewShareLink(Invitation $invitation, User $actor): Invitation
    {
        if (! in_array($invitation->status, [InvitationStatus::Sent, InvitationStatus::Expired], true)) {
            throw ValidationException::withMessages([
                'status' => [__('invitations.errors.cannot_resend')],
            ])->status(422);
        }
        $reprise = $this->jugerLaReprise($invitation, $actor);
        $this->refuserUnLienQueLeCodeNOuvrePas((string) $invitation->phone);

        return DB::transaction(function () use ($invitation, $actor, $reprise): Invitation {
            /** @var Invitation $fraiche */
            $fraiche = Invitation::query()
                ->whereKey($invitation->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if ($fraiche->status === InvitationStatus::Expired) {
                $this->assertSlotIsFree($fraiche);
                $this->refuserUneEquipePleine($fraiche);
            } elseif ($fraiche->status !== InvitationStatus::Sent) {
                throw ValidationException::withMessages([
                    'status' => [__('invitations.errors.cannot_resend')],
                ])->status(422);
            }

            $fraiche->forceFill([
                'status' => InvitationStatus::Sent->value,
                'token' => $this->generateUniqueToken(),
                'expires_at' => now()->addDays(self::DEFAULT_TTL_DAYS),
                'last_reminded_at' => null,
                'reminder_attempts' => 0,
                'metadata' => [...($fraiche->metadata ?? []), 'delivery' => Invitation::DELIVERY_SHARE],
            ])->save();
            if ($reprise) {
                $this->changerDEmetteur($fraiche, $actor);
            }

            activity('Invitation')
                ->performedOn($fraiche)
                ->causedBy($actor)
                ->event('invitation_share_link_issued')
                ->log('invitation_share_link_issued');

            return $fraiche;
        });
    }

    /**
     * TCK-3857 (P329.01 ; ADR-0123, amendement du 2026-12-26) — une invitation partagée ne s'accepte que par le code SMS, ou
     * par le compte qui a déjà vérifié ce numéro. Vers un indicatif non servi et sans ce compte, son lien ne s'ouvrirait
     * jamais : refusé avant toute écriture, sur `phone`. Le refus suit `sms.otp_allowed_country_codes`.
     */
    private function refuserUnLienQueLeCodeNOuvrePas(string $phone): void
    {
        if (PhoneVerificationService::countryAllowed($phone) || $this->recipientAccount(null, $phone) !== null) {
            return;
        }

        throw self::refusSurLeChamp('phone', new ApiError(422, 'invitation.share_country_not_allowed'));
    }

    /** Un refus à code rendu aussi sur son champ, comme une erreur de validation : le formulaire le montre à sa place. */
    private static function refusSurLeChamp(string $champ, ApiError $refus): ApiError
    {
        return $refus->with(['errors' => [$champ => [$refus->localizedMessage()]]]);
    }

    /**
     * Accept an invitation given its public token.
     *
     * Two flows depending on whether the email already maps to a User:
     *
     *  A. New user: create the User row (random password — they'll set
     *     one via the post-acceptance wizard / password reset), then flip
     *     the polymorphic profile carried by the invitation to `active` if
     *     it has a status enum (TCK-278 — there is no spatie role to attach
     *     under an `agency_id` team any more: the profile IS the role,
     *     ADR-0002),
     *     flip Invitation → `accepted`. All in one transaction — any
     *     failure rolls the whole thing back, leaving the invitation in
     *     `sent` so the inviter can resend / the recipient can retry.
     *
     *  B. Existing user: refuse the public accept and return 401 with
     *     `requires_login=true`. The caller is expected to log in first
     *     and re-hit the endpoint with their bearer token; that path is
     *     handled by `acceptForAuthenticatedUser()` below.
     *
     * @param  array<string,mixed>  $payload  optional `first_name`,
     *                                        `last_name`, `password` for
     *                                        the new-user branch.
     */
    public function accept(string $token, array $payload = [], ?User $authenticated = null): Invitation
    {
        $invitation = $this->lookupActiveInvitation($token);
        $existingUser = $this->recipientAccount($invitation->email, $this->smsRecipient($invitation));

        if ($existingUser !== null) {
            // Branch B — caller must authenticate first.
            if ($authenticated === null || $authenticated->id !== $existingUser->id) {
                // TCK-2727 — l'adresse MASQUÉE, comme l'aperçu public (`recipient.masked`) : la page dit
                // à quel compte se connecter, sans montrer au porteur du jeton une adresse en clair.
                abort_code(401, 'invitation.requires_login', [], [
                    'X-Invitation-Email' => self::emailMasque($invitation),
                    'X-Invitation-Requires-Login' => '1',
                ]);
            }

            return $this->acceptForUser($invitation, $existingUser, $payload);
        }

        // TCK-2610 (ADR-0094 § 7) — un appelant CONNECTÉ n'est jamais doublé d'un nouveau compte : sans
        // compte titulaire du destinataire, il accepte pour lui-même, aux règles d'`acceptForAuthenticatedUser`.
        // Drapeau `auth.phone_login.enabled` éteint comme allumé.
        if ($authenticated !== null) {
            return $this->acceptForAccount($invitation, $authenticated, $payload);
        }

        // Branch A — create the User as part of the accept transaction.
        return $this->acceptAsNewUser($invitation, $payload);
    }

    /**
     * TCK-2727 — l'adresse de l'invitation telle que le 401 `invitation.requires_login` la rend (en-tête
     * `X-Invitation-Email`, relayé dans le corps par les deux routes d'acceptation) : masquée par
     * {@see Masking::email()}, la fonction de l'aperçu public — la même valeur que son `recipient.masked`.
     */
    public static function emailMasque(Invitation $invitation): ?string
    {
        return $invitation->email !== null ? Masking::email($invitation->email) : null;
    }

    /**
     * TCK-2610 (ADR-0094 § 5) — l'acceptation par code SMS : `$user` est le compte dont le numéro vient d'être
     * prouvé par le code (A), ouvert ou créé par {@see PhoneLoginService::authenticate()}. Si un AUTRE compte (E)
     * porte l'e-mail de l'invitation, 401 `invitation.requires_login`, comme l'acceptation sans session ; sinon
     * l'invitation est acceptée pour A, aux règles d'`acceptForAuthenticatedUser`, l'e-mail posé s'il n'en a pas.
     *
     * @param  array<string,mixed>  $payload  `first_name`, `last_name` : écrits seulement sur un compte sans nom
     */
    public function acceptByVerifiedPhone(Invitation $invitation, User $user, array $payload = []): Invitation
    {
        if ($invitation->email !== null) {
            $holder = $this->recipientAccount($invitation->email, null);
            if ($holder !== null && $holder->id !== $user->id) {
                abort_code(401, 'invitation.requires_login', [], [
                    'X-Invitation-Email' => self::emailMasque($invitation),
                    'X-Invitation-Requires-Login' => '1',
                ]);
            }
        }

        return $this->acceptForAccount($invitation, $user, $payload);
    }

    /**
     * TCK-2610 (ADR-0094 § 6-7) — les règles d'`acceptForAuthenticatedUser` pour un compte qui ne porte pas
     * (encore) le destinataire : par SMS, il doit avoir VÉRIFIÉ ce numéro (forme canonique) ; par e-mail, il
     * porte cette adresse, ou n'en porte aucune — elle est alors posée, VÉRIFIÉE (le lien est arrivé à cette
     * adresse, décision du porteur du 2026-11-10). Dans la transaction de l'acceptation : un refus de
     * `finalizeAccept` ne laisse pas l'e-mail posé.
     *
     * @param  array<string,mixed>  $payload
     */
    protected function acceptForAccount(Invitation $invitation, User $user, array $payload = []): Invitation
    {
        if ($invitation->email === null) {
            $sameNumber = $user->phone !== null
                && CanonicalPhone::fold((string) $user->phone) === CanonicalPhone::fold((string) $invitation->phone);
            if (! $sameNumber || $user->phone_verified_at === null) {
                abort_code(403, 'invitation.phone_mismatch');
            }

            return $this->acceptForUser($invitation, $user, $payload);
        }

        $email = trim((string) $user->email);
        if ($email !== '' && CaseInsensitive::fold($email) !== CaseInsensitive::fold($invitation->email)) {
            abort_code(403, 'invitation.email_mismatch');
        }

        return DB::transaction(function () use ($invitation, $user, $payload, $email): Invitation {
            $this->verrouillerLesBiensLies($invitation, $user);
            if ($email === '') {
                $user->forceFill(['email' => $invitation->email, 'email_verified_at' => now()])->save();
            }

            return $this->acceptForUser($invitation, $user, $payload);
        });
    }

    /**
     * Accept on behalf of an already-authenticated user. Used by the
     * frontend after a "requires_login" round-trip.
     */
    public function acceptForAuthenticatedUser(string $token, User $user): Invitation
    {
        $invitation = $this->lookupActiveInvitation($token);

        // TCK-589 — une invitation adressée à un numéro s'accepte par le compte qui
        // a VÉRIFIÉ ce numéro.
        if ($invitation->email === null) {
            if ($user->phone !== $invitation->phone || $user->phone_verified_at === null) {
                abort_code(403, 'invitation.phone_mismatch');
            }
        } elseif (CaseInsensitive::fold(trim((string) $user->email)) !== $invitation->email) {
            abort_code(403, 'invitation.email_mismatch');
        }

        return $this->acceptForUser($invitation, $user);
    }

    /**
     * Revoke a `sent` invitation. Idempotent: revoking an already-revoked
     * row is a no-op; revoking an `accepted` row throws 422.
     */
    public function revoke(Invitation $invitation, User $actor): Invitation
    {
        if ($invitation->status === InvitationStatus::Revoked) {
            return $invitation;
        }

        if ($invitation->status === InvitationStatus::Accepted) {
            throw ValidationException::withMessages([
                'status' => [__('invitations.errors.already_accepted')],
            ])->status(422);
        }

        return DB::transaction(function () use ($invitation, $actor): Invitation {
            // P229.02 (TCK-2223) — relire SOUS le verrou et rejuger : le modèle lié est d'avant
            // la transaction, et une acceptation ou une révocation a pu passer entre-temps.
            /** @var Invitation $fraiche */
            $fraiche = Invitation::query()
                ->whereKey($invitation->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if ($fraiche->status === InvitationStatus::Revoked) {
                return $fraiche;
            }

            if ($fraiche->status === InvitationStatus::Accepted) {
                throw ValidationException::withMessages([
                    'status' => [__('invitations.errors.already_accepted')],
                ])->status(422);
            }

            $fraiche->forceFill([
                'status' => InvitationStatus::Revoked->value,
                'revoked_at' => now(),
            ])->save();
            $this->delierLesBiens($fraiche);

            activity('Invitation')
                ->performedOn($fraiche)
                ->causedBy($actor)
                ->event('invitation_revoked')
                ->log('invitation_revoked');

            return $fraiche->fresh();
        });
    }

    /**
     * P275.06 (TCK-3339) — suspendue, une invitation ne se relance pas (409) ; sauf celle d'un membre PARTI, que la
     * relance reprend au nom de qui relance, s'il pourrait l'émettre lui-même.
     */
    private function jugerLaReprise(Invitation $invitation, User $actor): bool
    {
        if (! $invitation->estSuspendue()) {
            return false;
        }
        abort_code_unless($invitation->emetteurParti(), 409, 'invitation.suspended');
        abort_code_unless($this->peutReprendre($actor, $invitation), 403, 'http.forbidden');

        return true;
    }

    /** Reprendre une invitation d'équipe, c'est l'émettre : les règles de {@see AgentInvitationService::invite()}. */
    public function peutReprendre(User $actor, Invitation $invitation): bool
    {
        $agency = $invitation->agency;

        return $agency !== null
            && $actor->can('invite', [AgentProfile::class, $agency])
            && ($invitation->role !== 'agency_admin' || $actor->can('changeMemberRole', $agency));
    }

    /**
     * P275.06 (TCK-3339) — une invitation ouverte change d'émetteur : son lien, son échéance et son rappel restent.
     * Le droit se juge avant ({@see self::peutReprendre()}).
     */
    public function reprendre(Invitation $invitation, User $actor): void
    {
        DB::transaction(function () use ($invitation, $actor): void {
            $fraiche = Invitation::query()->whereKey($invitation->getKey())->lockForUpdate()->firstOrFail();
            if ($fraiche->status === InvitationStatus::Sent) {
                $this->changerDEmetteur($fraiche, $actor);
            }
        });
    }

    private function changerDEmetteur(Invitation $invitation, User $actor): void
    {
        $ancien = $invitation->invited_by;
        $invitation->forceFill(['invited_by' => $actor->id])->save();
        $invitation->setRelation('inviter', $actor);

        activity('Invitation')
            ->performedOn($invitation)
            ->causedBy($actor)
            ->withProperties(['agency_id' => $invitation->agency_id, 'previous_inviter_id' => $ancien])
            ->event('invitation_taken_over')
            ->log('invitation_taken_over');
    }

    /**
     * P129.03 (TCK-1339) — à la suppression d'une agence, ses invitations
     * ouvertes (`sent`) sont révoquées : elles ne sont plus relancées, et
     * leur lien ne s'accepte plus. Une ligne `invitation_revoked` par
     * invitation, causée par qui supprime.
     */
    public function revokeOpenForAgency(Agency $agency, User $actor): int
    {
        $open = Invitation::query()
            ->where('agency_id', $agency->getKey())
            ->where('status', InvitationStatus::Sent->value)
            ->get();

        foreach ($open as $invitation) {
            $this->revoke($invitation, $actor);
        }

        return $open->count();
    }

    /**
     * P271.01 (TCK-3259), P271.04 (TCK-3315) — à la suppression d'une fiche client ou d'un profil invité, son invitation
     * ouverte (`sent`) est révoquée : plus de rappel, et le lien ne s'ouvre plus. Dans la transaction qui supprime, la cible
     * verrouillée d'abord : c'est l'ordre de l'acceptation (cible → invitation, {@see self::finalizeAccept()}).
     *
     * TCK-3904 (P334.02) — `$agencyId` borne aux invitations d'UNE agence : un prestataire peut être invité par plusieurs.
     */
    public function revokeOpenForInvitable(Model $cible, User $actor, ?int $agencyId = null): void
    {
        Invitation::query()
            ->where('invitable_type', $cible->getMorphClass())
            ->where('invitable_id', $cible->getKey())
            ->when($agencyId !== null, fn ($q) => $q->where('agency_id', $agencyId))
            ->where('status', InvitationStatus::Sent->value)
            ->orderBy('id')
            ->get()
            ->each(fn (Invitation $invitation) => $this->revoke($invitation, $actor));
    }

    /**
     * Resend: regenerate token, push `expires_at` forward by the default
     * TTL, clear the reminder marker (so the recipient gets one again at
     * J+2 from "now") and re-send the email.
     *
     * ## Recevable sur `sent` ET sur `expired` (TCK-368)
     *
     * Une invitation périmée devait auparavant être RÉ-ÉMISE depuis
     * « Inviter » : `send()` ne voyant aucune ligne `sent`, il en créait une
     * SECONDE, et le destinataire se retrouvait avec deux lignes pour une
     * seule invitation (mesuré : `POST /api/invitations` → 201, deux lignes
     * pour le même courriel). La relance ressuscite donc la ligne existante
     * plutôt que d'en laisser naître une voisine — même décision que
     * `SuperAdminCooptationService::resendInvitation()`,
     * désormais prise ICI pour que les deux surfaces en héritent.
     *
     * La résurrection est la SEULE branche qui augmente le nombre de lignes
     * `sent` d'un destinataire : elle est gardée par
     * {@see self::assertSlotIsFree()} (409 nommant la ligne survivante)
     * plutôt que de ressusciter à côté d'une vivante.
     *
     * ## Bascule, courriel et journal sont dans UNE transaction
     *
     * Le jeton était réécrit dans une transaction qui COMMITAIT, PUIS le
     * courriel partait, PUIS le journal s'écrivait. Mesuré avec un envoi en
     * échec : jeton tourné, statut `sent`, ZÉRO entrée d'audit — l'ancien
     * lien du destinataire mort, aucun nouveau parti, et l'écran affichant
     * une invitation « en attente » que personne n'a reçue. Le compromis
     * inverse (commit en échec après un envoi réussi) donne un jeton absent
     * de la base : le destinataire le voit en 404 et l'inviteur le corrige
     * en relançant. *Le premier défaut est silencieux, le second se voit* —
     * c'est ce qui départage (TCK-367, reconduit ici).
     *
     * ## Le SMS, lui, part APRÈS le commit (TCK-589, vérification adverse m1)
     *
     * Le compromis de TCK-367 ne tient pas pour un SMS : il part en file, son
     * échec ne défait donc rien, et un rollback survenu après sa mise en file
     * remettrait au destinataire un jeton absent de la base. Il sort de la
     * transaction ; le courriel y reste.
     */
    public function resend(Invitation $invitation, User $actor): Invitation
    {
        // P271.01 (TCK-3259), P271.04 (TCK-3315) — la cible est supprimée : le lien renvoyé ne rattacherait plus à rien.
        if (! in_array($invitation->status, [InvitationStatus::Sent, InvitationStatus::Expired], true) || $invitation->cibleDisparue()) {
            throw ValidationException::withMessages([
                'status' => [__('invitations.errors.cannot_resend')],
            ])->status(422);
        }

        // TCK-3225 (P263.04) — un lien renvoyé ne s'accepterait pas : elle se révoque, et se réémet. Celle d'un membre
        // parti se reprend (P275.06).
        $reprise = $this->jugerLaReprise($invitation, $actor);
        $this->assertRecipientReachable($this->recipientAccount($invitation->email, $this->smsRecipient($invitation)));

        $fraiche = DB::transaction(function () use ($invitation, $actor, $reprise): Invitation {
            // Relire SOUS le verrou : le modèle vient du route-model binding,
            // donc d'avant la transaction. Le verrou ne ferme la course qu'avec
            // les écrivains qui le prennent aussi : le cron `invitations:expire`
            // et la révocation relisent la ligne sous verrou et rejugent son
            // état (P229.01, P229.02, TCK-2223).
            /** @var Invitation $fraiche */
            $fraiche = Invitation::query()
                ->whereKey($invitation->getKey())
                ->lockForUpdate()
                ->firstOrFail();

            if ($fraiche->status === InvitationStatus::Expired) {
                $this->assertSlotIsFree($fraiche);
                $this->refuserUneEquipePleine($fraiche);
            } elseif ($fraiche->status !== InvitationStatus::Sent) {
                // La ligne a changé d'état entre le binding et le verrou.
                throw ValidationException::withMessages([
                    'status' => [__('invitations.errors.cannot_resend')],
                ])->status(422);
            }

            // TCK-3642 (P308.07) — la place du plafond de l'agence se prend une fois la relance acceptée sous le verrou.
            if ($this->smsRecipient($fraiche) !== null) {
                $this->reserveAgencySms($fraiche->agency_id);
            }

            $fraiche->forceFill([
                'status' => InvitationStatus::Sent->value,
                'token' => $this->generateUniqueToken(),
                'expires_at' => now()->addDays(self::DEFAULT_TTL_DAYS),
                'last_reminded_at' => null,
                'reminder_attempts' => 0,
                // TCK-2927 (ADR-0123 § 5) — la relance ENVOIE le lien : l'invitation cesse d'être partagée.
                'metadata' => Arr::except($fraiche->metadata ?? [], 'delivery'),
            ])->save();
            if ($reprise) {
                $this->changerDEmetteur($fraiche, $actor);
            }

            // Le courriel part DANS la transaction (TCK-367 : un échec la défait).
            if ($this->smsRecipient($fraiche) === null) {
                $this->deliver($fraiche, $this->recipientAccount($fraiche->email, null));
            }

            activity('Invitation')
                ->performedOn($fraiche)
                ->causedBy($actor)
                ->event('invitation_resent')
                ->log('invitation_resent');

            return $fraiche;
        });

        // Le SMS part APRÈS le commit (vérification adverse m1).
        if ($this->smsRecipient($fraiche) !== null) {
            $this->deliver($fraiche, $this->recipientAccount(null, $this->smsRecipient($fraiche)));
        }

        return $fraiche;
    }

    /**
     * Vérification adverse m1 — le plafond journalier des SMS d'invitation d'une agence
     * (`sms.invitation_daily_cap_per_agency`), réservé AVANT toute écriture : un refus
     * ne laisse ni ligne ni jeton tourné. Une invitation sans agence (plateforme) a son
     * propre compteur.
     */
    protected function reserveAgencySms(?int $agencyId): void
    {
        $key = 'invitation-sms-day:'.($agencyId ?? 'platform').':'.now('UTC')->toDateString();
        Cache::add($key, 0, now('UTC')->endOfDay()->addHour());
        $sent = (int) Cache::increment($key);
        $cap = (int) config('sms.invitation_daily_cap_per_agency');

        if ($sent > $cap) {
            if ($sent === $cap + 1) {
                Log::warning('Plafond journalier des SMS d\'invitation atteint pour une agence.', [
                    'agency_id' => $agencyId,
                    'cap' => $cap,
                ]);
            }
            abort_code(429, 'invitation.sms_daily_cap_reached');
        }
    }

    /**
     * Cron entry-point: flip every `sent` invitation whose `expires_at` is
     * in the past to `expired`, notify the inviter, and write an activity
     * row. Idempotent — already-expired rows are skipped by the scope.
     *
     * P229.01, P229.02 (TCK-2223) — chaque ligne est relue sous verrou et la
     * sélection rejugée (`sent`, échue) : une relance, une révocation ou une
     * acceptation jouée pendant le passage n'est pas écrasée, et ni journal
     * ni avis ne partent pour elle. Le temps d'une fenêtre de maintenance est
     * rendu ({@see Invitation::terme()}). Rend les seules invitations expirées.
     *
     * @return Collection<int,Invitation>
     */
    public function expire(): Collection
    {
        $stale = Invitation::query()->expired()->get();

        $expired = new Collection;

        foreach ($stale as $candidate) {
            $invitation = DB::transaction(function () use ($candidate): ?Invitation {
                /** @var Invitation|null $fraiche */
                $fraiche = Invitation::query()
                    ->whereKey($candidate->getKey())
                    ->expired()
                    ->lockForUpdate()
                    ->first();

                if ($fraiche === null) {
                    return null;
                }

                $fraiche->forceFill([
                    'status' => InvitationStatus::Expired->value,
                ])->save();
                $this->delierLesBiens($fraiche);

                activity('Invitation')
                    ->performedOn($fraiche)
                    ->event('invitation_expired')
                    ->log('invitation_expired');

                return $fraiche;
            });

            if ($invitation === null) {
                continue;
            }

            $expired->push($invitation);

            // P123.04 (TCK-1251) — l'échec d'un avis est rapporté par invitation, la boucle
            // continue : il arrêtait la tâche, qui n'expirait plus qu'une invitation par passage.
            // P275.01 (TCK-3317) — à qui peut encore la renvoyer, pas à un émetteur suspendu ou parti.
            foreach (app(InvitationRenewalRequests::class)->recipients($invitation) as $recipient) {
                try {
                    $recipient->notify(new InvitationExpiredNotification($invitation));
                } catch (Throwable $e) {
                    report($e);
                }
            }
        }

        return $expired;
    }

    /**
     * Send a J+2 reminder to invitees who haven't accepted yet. Idempotent
     * via `last_reminded_at` — the second pass is a no-op for any
     * invitation already reminded. P179.01 (TCK-2155) : un SMS de rappel
     * qu'aucun fournisseur n'a pu recevoir n'est pas tenu pour posé ; il se
     * retente un jour plus tard, `MAX_REMINDER_ATTEMPTS` essais au plus.
     *
     * @return Collection<int,Invitation>
     */
    public function remindPending(?Carbon $now = null): Collection
    {
        $now ??= now();
        $threshold = $now->copy()->subDays(self::REMINDER_OFFSET_DAYS);

        $due = Invitation::query()
            ->where('status', InvitationStatus::Sent->value)
            // P132.02 (TCK-1252) — le délai part de la DERNIÈRE émission, `expires_at` − TTL, que
            // `send` et `resend` posent tous deux : une relance repart pour J+2, comme le dit le
            // docblock de `resend`. `created_at` faisait partir le rappel dans l'heure de la relance.
            ->where('expires_at', '<=', $threshold->copy()->addDays(self::DEFAULT_TTL_DAYS))
            ->where('expires_at', '>', $now)
            // TCK-3225, TCK-3339, TCK-3609 — ni celle d'un émetteur bloqué, ni celle, d'équipe, d'un membre suspendu ou parti, ni
            // celle d'une agence suspendue, ni celle, hors équipe, d'une agence fermée sans personnel (TCK-3736).
            ->whereNotIn('id', Invitation::query()->suspendue()->select('invitations.id'))
            // TCK-2927 (ADR-0123 § 5) — la plateforme n'envoie rien d'une invitation partagée.
            ->where(fn ($q) => $q->whereNull('metadata->delivery')->orWhere('metadata->delivery', '!=', Invitation::DELIVERY_SHARE))
            // P179.01 (TCK-2155) — jamais rappelée, ou un essai refusé (compte entre 1 et le
            // plafond) daté de plus d'un jour. Un rappel posé épuise le compte ; une invitation
            // rappelée avant la colonne (compte 0, date posée) reste tenue pour rappelée.
            ->where(fn ($q) => $q->whereNull('last_reminded_at')->orWhere(fn ($q) => $q
                ->whereBetween('reminder_attempts', [1, self::MAX_REMINDER_ATTEMPTS - 1])
                ->where('last_reminded_at', '<=', $now->copy()->subDay())))
            ->get();

        $reminded = new Collection;

        foreach ($due as $invitation) {
            // P271.01 (TCK-3259), P271.04 (TCK-3315) — la cible est supprimée : rien ne part plus vers cette personne.
            if ($invitation->cibleDisparue()) {
                continue;
            }
            $recipient = $this->recipientAccount($invitation->email, $this->smsRecipient($invitation));
            // TCK-3223 (P263.03) — rien ne part vers un compte bloqué ; non marquée, l'invitation est
            // rappelée s'il est rétabli avant l'échéance.
            if ($recipient !== null && ! PrimaryPropertyContact::joignable($recipient)) {
                continue;
            }
            $reminded->push($invitation);

            // P123.04 (TCK-1251) — un rappel qui échoue est rapporté et n'arrête plus les suivants ;
            // non marqué, il est retenté au passage suivant.
            try {
                $outcome = $this->deliver($invitation, $recipient, isReminder: true);
            } catch (Throwable $e) {
                report($e);

                continue;
            }

            // P179.01 (TCK-2155) — le SMS du rappel part hors file et son sort se relit : posé s'il
            // a pu atteindre l'invité (accepté, échec ambigu, report de nuit), sinon un essai de
            // plus, retenté le lendemain. Le courriel, synchrone, lève sur un échec (ci-dessus).
            $pose = $outcome === null || ! $outcome->smsChosen || $outcome->mayHaveReached();
            $invitation->forceFill([
                'last_reminded_at' => $now,
                'reminder_attempts' => $pose
                    ? self::MAX_REMINDER_ATTEMPTS
                    : min(self::MAX_REMINDER_ATTEMPTS, (int) $invitation->reminder_attempts + 1),
            ])->save();
        }

        return $reminded;
    }

    /**
     * Look up by token + assert the invitation is still actionable
     * (status=sent + expires_at in the future). Returns 404 for unknown
     * tokens, 410 for expired/revoked/accepted ones — discriminated so
     * the frontend can show a specific message.
     */
    /**
     * TCK-2609 (ADR-0094 §3) — publique : l'aperçu et la demande de nouveau lien rendent le MÊME
     * état du jeton que l'acceptation, sans seconde lecture de ses règles.
     */
    public function lookupActiveInvitation(string $token): Invitation
    {
        /** @var Invitation|null $invitation */
        $invitation = Invitation::query()->where('token', $token)->first();
        if ($invitation === null) {
            abort_code(404, 'invitation.token_not_found');
        }

        // TCK-3609 (P295.08) — avant l'échéance : un lien échu n'invite pas à en demander un autre à une agence qui ne peut
        // pas répondre, et la borne de 24 h de cette demande n'est pas consommée. TCK-3736 — ni à une agence fermée.
        abort_code_if(
            in_array($invitation->status, [InvitationStatus::Sent, InvitationStatus::Expired], true)
                && (app(TempsDeSuspension::class)->estSuspendue($invitation->agency_id)
                    || Invitation::query()->whereKey($invitation->getKey())->agenceFermee()->exists()),
            410,
            'invitation.token_suspended',
        );

        if ($invitation->status !== InvitationStatus::Sent) {
            match ($invitation->status) {
                InvitationStatus::Accepted => abort_code(410, 'invitation.token_accepted'),
                InvitationStatus::Revoked => abort_code(410, 'invitation.token_revoked'),
                InvitationStatus::Expired => abort_code(410, 'invitation.token_expired'),
                InvitationStatus::Sent => abort_code(410, 'invitation.token_sent'),
            };
        }

        if ($invitation->terme()?->isPast() === true) {
            abort_code(410, 'invitation.token_expired');
        }

        // P129.03 (TCK-1339) — une agence supprimée n'ouvre plus de lien neuf,
        // même par une invitation restée ouverte (supprimée avant la révocation
        // de `revokeOpenForAgency`, ou hors de la route).
        if ($invitation->agency_id !== null && ! Agency::query()->whereKey($invitation->agency_id)->exists()) {
            abort_code(410, 'invitation.token_revoked');
        }

        // P271.01 (TCK-3259), P271.04 (TCK-3315) — fiche ou profil supprimé : l'aperçu le dit, l'invité ne remplit pas le formulaire pour rien.
        // P339.02 (TCK-4009) — ni pour une fiche déjà liée à un autre compte.
        abort_code_if($invitation->cibleDisparue() || $invitation->ficheDUnAutreCompte(), 410, 'invitation.token_revoked');

        // TCK-3225 (P263.04) — l'invitation d'un compte bloqué ne fait entrer personne ; ni celle d'un membre écarté (TCK-3339) ;
        // ni, tant qu'il n'est pas rétabli, celle d'un profil suspendu ou bloqué (P339.02).
        abort_code_if($invitation->estSuspendue() || $invitation->profilFerme(), 410, 'invitation.token_suspended');

        return $invitation;
    }

    /**
     * Branch A: create User + run the shared accept flow.
     *
     * @param  array<string,mixed>  $payload
     */
    protected function acceptAsNewUser(Invitation $invitation, array $payload): Invitation
    {
        // TCK-2927 (ADR-0123 § 4) — le lien d'une invitation partagée est passé par l'invitant : il ne
        // prouve pas le numéro, que la branche ci-dessous poserait vérifié. Le code SMS seul le prouve.
        abort_code_if($invitation->estPartagee(), 403, 'invitation.code_required');

        $adresseSaisie = $this->adresseExigeeDuNouveauCompte($invitation, $payload);

        return DB::transaction(function () use ($invitation, $payload, $adresseSaisie): Invitation {
            $user = User::query()->create([
                'first_name' => $payload['first_name'] ?? '',
                'last_name' => $payload['last_name'] ?? '',
                'email' => $invitation->email ?? $adresseSaisie,
                'phone' => $invitation->email === null ? $invitation->phone : null,
                'password' => isset($payload['password'])
                    ? bcrypt((string) $payload['password'])
                    // No password provided → mint a random one. The user
                    // either picks one in the post-accept wizard or via a
                    // password-reset email. Keeps the User row DB-valid
                    // without leaking auth-bypass semantics.
                    : bcrypt(Str::random(40)),
                'email_verified_at' => $invitation->email !== null ? now() : null,
                // TCK-1344 (P132.05) — la langue dans laquelle l'invitation est partie : les envois
                // suivants gardent celle du premier message, au lieu du défaut `fr` de la colonne.
                'preferred_language' => $this->preferredLocale(null, $invitation),
            ]);

            // TCK-589 — le lien est arrivé par SMS sur ce numéro : il est vérifié, par
            // le seul écrivain de `phone_verified_at` (409 s'il l'est déjà ailleurs).
            if ($invitation->email === null) {
                app(PhoneVerificationService::class)->markVerified($user, (string) $invitation->phone);
            }

            // TCK-3859 — l'adresse saisie n'est prouvée par rien : elle se vérifie comme à l'inscription.
            if ($adresseSaisie !== null) {
                DB::afterCommit(fn () => $user->sendEmailVerificationNotification());
            }

            // TCK-272 — n'estampiller que la branche où l'invité a CHOISI
            // son mot de passe. Sur la branche `Str::random(40)`, le champ
            // reste NULL : ces comptes ne pouvaient pas supprimer leur
            // compte (« Mot de passe incorrect. » quoi qu'ils tapent) et
            // passent désormais par le code e-mail.
            if (isset($payload['password'])) {
                $user->markPasswordAsSet();
            }

            return $this->finalizeAccept($invitation, $user);
        });
    }

    /**
     * TCK-3859 (P329.02, ADR-0033, amendement du 2026-12-26) — aucun compte ne naît sans voie d'entrée : invité par un
     * numéro que les codes ne servent pas, le compte exige une adresse. Rend celle à poser, ou `null` quand l'invitation
     * suffit (l'adresse envoyée est alors ignorée). Refuse AVANT toute écriture : l'invitation reste ouverte.
     *
     * @param  array<string,mixed>  $payload
     */
    private function adresseExigeeDuNouveauCompte(Invitation $invitation, array $payload): ?string
    {
        if ($invitation->email !== null || PhoneVerificationService::countryAllowed((string) $invitation->phone)) {
            return null;
        }

        $adresse = CaseInsensitive::fold(trim((string) ($payload['email'] ?? '')));
        if ($adresse === '') {
            throw self::refusSurLeChamp('email', new ApiError(422, 'invitation.email_required'));
        }
        // `withTrashed` : l'index unique voit aussi les comptes supprimés.
        if (User::withTrashed()->whereRaw(CaseInsensitive::sql('email').' = ?', [$adresse])->exists()) {
            throw self::refusSurLeChamp('email', new ApiError(422, 'invitation.email_taken'));
        }

        return $adresse;
    }

    /**
     * TCK-1000 (Q2) — l'invitation d'un bailleur est révoquée ou expirée : les biens saisis pour lui
     * perdent le lien et restent à l'agence ({@see TitulaireALaSaisie::delier()}).
     */
    private function delierLesBiens(Invitation $invitation): void
    {
        if ($invitation->invitable_type === OwnerProfile::class && $invitation->invitable_id !== null) {
            TitulaireALaSaisie::delier([(int) $invitation->invitable_id]);
        }
    }

    /**
     * TCK-2755 — l'ordre du dépôt, bien → visite → utilisateur (`takussan-api/CLAUDE.md`, piège 10) : les
     * biens saisis pour le bailleur invité, que `aLAcceptation` déliera et transférera, sont verrouillés EN
     * TÊTE de la transaction d'un compte existant, avant toute écriture de `users` — le prénom d'un compte
     * sans nom, l'e-mail d'un compte qui n'en a pas, et la clé étrangère `owner_profiles.user_id`, qui prend
     * un `KEY SHARE` sur `users`. Sans lui, contre la confirmation d'une visite d'un de ces biens (bien puis
     * utilisateur), 4 à 9 interblocages sur 20 courses. Par la requête même qui les écrira
     * ({@see TitulaireALaSaisie::biensLies()}), par identifiant croissant. Rien pour une autre invitation.
     *
     * TCK-3984 (P342.02) — avec eux, d'une seule requête pour garder l'ordre croissant, les biens de l'agence que le
     * compte tient déjà, puis ses baux : l'acceptation les marque ({@see PropertyOwnerTransfer::aLAcceptation()}).
     */
    private function verrouillerLesBiensLies(Invitation $invitation, User $user): void
    {
        if ($invitation->invitable_type === OwnerProfile::class && $invitation->invitable_id !== null) {
            TitulaireALaSaisie::biensLies([(int) $invitation->invitable_id])
                ->orWhere(fn ($q) => $q->where('agency_id', $invitation->agency_id)->where('user_id', $user->id))
                ->orderBy('id')->lockForUpdate()->pluck('id');
            PropertyOwnerTransfer::tenusPour((int) $invitation->agency_id, (int) $user->id)['baux']->orderBy('id')->lockForUpdate()->pluck('id');
        }
    }

    /**
     * Branch B: shared finalize when the User already exists.
     *
     * P220.07 (TCK-2281, décision du porteur du 2026-10-25) — un compte SANS NOM (créé par
     * téléphone, noms `''`) reçoit le prénom et le nom qu'il a confirmés à l'acceptation, que
     * l'écran lui a préremplis avec ceux de l'invitation ({@see self::prefillFor()}). Un compte
     * qui porte un nom le garde, quoi qu'on envoie. Dans la transaction : un refus de
     * `finalizeAccept` n'écrit rien.
     *
     * @param  array<string,mixed>  $payload
     */
    protected function acceptForUser(Invitation $invitation, User $user, array $payload = []): Invitation
    {
        return DB::transaction(function () use ($invitation, $user, $payload): Invitation {
            $this->verrouillerLesBiensLies($invitation, $user);
            $first = trim((string) ($payload['first_name'] ?? ''));
            $last = trim((string) ($payload['last_name'] ?? ''));
            if (self::isNameless($user) && ($first !== '' || $last !== '')) {
                $user->forceFill(['first_name' => $first, 'last_name' => $last])->save();
            }

            return $this->finalizeAccept($invitation, $user);
        });
    }

    /**
     * P220.07 (TCK-2281) — le prénom et le nom que l'agence a saisis à l'invitation, à préremplir
     * sur l'écran d'acceptation d'un compte connecté SANS NOM. `null` pour tout autre compte : un
     * compte qui porte un nom, ou qui n'est pas le destinataire (le même que l'acceptation exige,
     * {@see self::accept()}) — l'écran garde alors son seul bouton, et rien de l'invitation ne
     * sort. 404 et 410 comme l'acceptation.
     *
     * @return array{first_name: string, last_name: string}|null
     */
    public function prefillFor(string $token, User $user): ?array
    {
        $invitation = $this->lookupActiveInvitation($token);
        $recipient = $this->recipientAccount($invitation->email, $this->smsRecipient($invitation));

        if ($recipient === null || $recipient->id !== $user->id || ! self::isNameless($user)) {
            return null;
        }

        return [
            'first_name' => trim((string) data_get($invitation->metadata, 'first_name', '')),
            'last_name' => trim((string) data_get($invitation->metadata, 'last_name', '')),
        ];
    }

    /** P220.07 (TCK-2281) — « sans nom » : prénom ET nom vides. */
    protected static function isNameless(User $user): bool
    {
        return trim((string) $user->first_name) === '' && trim((string) $user->last_name) === '';
    }

    /**
     * Single source of truth for the "happy path" tail: attach the role
     * (scoped to agency_id), flip the polymorphic profile, flip the
     * invitation, log activity, notify the inviter. The whole tail is
     * called from inside an outer transaction so a failure of these
     * writes rolls the User creation back too. The inviter's notice is
     * not one of them: it is queued after the commit (TCK-1335), so a
     * mail outage never keeps the invitee out.
     */
    protected function finalizeAccept(Invitation $invitation, User $user): Invitation
    {
        // P208.02 (TCK-2192) — the targeted profile is judged BEFORE any write:
        // only a `draft` is activated, an `active` one is left as is, anything
        // else (suspended, inactive, blocked) refuses the acceptance and leaves
        // the invitation `sent`. The flip below used to lift the suspension of
        // another account's profile, in another agency, without a trace.
        //
        // P271.04 (TCK-3315) — relue sous verrou : supprimée depuis l'aperçu, elle ne rattacherait plus à
        // rien, et le compte créé dans cette transaction est défait. Une cooptation n'a pas de cible.
        $invitable = $invitation->invitable_type === null ? null : $invitation->invitable()->lockForUpdate()->first();
        $invitation->setRelation('invitable', $invitable);
        abort_code_if($invitation->cibleDisparue(), 410, 'invitation.token_revoked');

        // P275.01 (TCK-3317) — l'avis porte l'adresse de l'invité : il va à qui peut encore renvoyer l'invitation,
        // pas à un émetteur suspendu ou parti. Jugé AVANT toute écriture : ensuite, l'invité serait du personnel.
        $aPrevenir = app(InvitationRenewalRequests::class)->recipients($invitation);

        // P15.01 (TCK-2351) — une fiche client n'est pas un profil : son statut est celui du CRM,
        // et rien ne s'y active. Elle reçoit le compte, avant toute autre écriture.
        abort_code_if($invitation->role === 'tenant' && ! $invitable instanceof Customer, 410, 'invitation.token_revoked');
        if ($invitable instanceof Customer) {
            $this->lierLaFiche($invitable, $user);
            $invitable = null;
        }

        $invitableStatus = $invitable !== null && array_key_exists('status', $invitable->getAttributes())
            ? ($invitable->status instanceof \BackedEnum ? (string) $invitable->status->value : (string) $invitable->status)
            : null;
        abort_code_if(
            $invitableStatus !== null && ! in_array($invitableStatus, ['draft', 'active'], true),
            409,
            'invitation.profile_unavailable',
        );
        $this->assertDraftDoesNotDuplicateAProfile($invitation, $invitable, $user);
        // P382.01 (TCK-4082) — l'offre de l'agence, jugée avant toute écriture : l'invitation reste ouverte.
        if ($invitable instanceof AgentProfile && $invitableStatus === 'draft' && $invitable->agency_id !== null) {
            app(QuotaResolver::class)->assertCanAddAgent((int) $invitable->agency_id, parLInvite: true);
        }
        $invitable = $this->reprendreLeProfilRetire($invitation, $invitable, $user);

        // TCK-264 — super_admin cooptation: the spatie role is NOT
        // attached at acceptance time. The user must first enroll a
        // TOTP factor through the dedicated onboarding flow; only the
        // /api/auth/super-admin/2fa/confirm endpoint flips the role on.
        // We set `force_2fa_at_first_login = true` (re-uses the TCK-263
        // column) so the dashboard / router can detect the pending state
        // and gate every super-admin surface until the factor is
        // confirmed.
        //
        // P208.03 (TCK-2190) — only a cooptation WITHOUT agency: that is the
        // one `confirm` honours ({@see SuperAdminTwoFactorController}). A
        // `super_admin` row tied to an agency (the retired generic route
        // emitted some) set the flag, sent the account to an enrolment that
        // cut its 2FA and could never be confirmed.
        if ($invitation->role === 'super_admin' && $invitation->agency_id === null) {
            $user->forceFill([
                'force_2fa_at_first_login' => true,
                'email_verified_at' => $user->email_verified_at ?? now(),
            ])->save();

            activity('Invitation')
                ->performedOn($invitation)
                ->causedBy($user)
                ->withProperties([
                    'invitation_id' => $invitation->id,
                    'user_id' => $user->id,
                ])
                ->event('super_admin_role_pending')
                ->log('super_admin_role_pending');
        } else {
            // TCK-278 — Le rôle est matérialisé par le profil polymorphe
            // (cf. Règle 5). Le flip de profil ci-dessous (statut Draft →
            // Active sur l'invitable_type ciblé) suffit pour rendre le
            // user opérationnel ; plus de double-écriture spatie.
        }

        // Flip the polymorphic profile from `draft` to `active` if it exists
        // and exposes a `status` attribute (P208.02: only a draft).
        //
        // TCK-261 — for a draft ServiceProviderProfile (created sans User
        // by ServiceProviderInvitationService), we additionally attach
        // the freshly-known User so the post-acceptance wizard can write
        // to /api/me/profiles/{sp_profile}/* with a clean ownership check.
        // TCK-257 — same treatment for OwnerProfile drafts created by
        // OwnerInvitationService (user_id null until acceptance).
        if ($invitable !== null) {
            $patch = [];
            if ($invitableStatus === 'draft') {
                // Use a string literal rather than ProfileStatus::Active->value
                // so this stays decoupled from any specific profile enum —
                // every profile-status enum we ship uses the same `draft` and
                // `active` strings.
                $patch['status'] = 'active';
            }
            // TCK-259 — agent drafts (created sans User by
            // AgentInvitationService) get the freshly-known User attached
            // here so the post-acceptance wizard can write to
            // /api/me/profiles/{agent_profile}/* with a clean ownership
            // check (mirror Owner / SP).
            if (in_array($invitation->role, ['service_provider', 'owner', 'agent', 'agent_senior', 'agent_manager', 'agency_admin'], true)
                && array_key_exists('user_id', $invitable->getAttributes())
                && $invitable->user_id === null) {
                $patch['user_id'] = $user->id;
            }
            if ($patch !== []) {
                $invitable->forceFill($patch)->save();
            }

            // P242.01 (TCK-2365) — l'administrateur invité est aussi agent (comme le gérant que la
            // console crée) : son profil d'administrateur naît ici, à l'acceptation, jamais avant.
            if ($invitation->role === 'agency_admin' && $invitable instanceof AgentProfile && (int) $invitable->user_id === (int) $user->id) {
                ProfileMaterializer::materializeOrRestore(
                    AgencyAdminProfile::class,
                    ['user_id' => $user->id, 'agency_id' => $invitable->agency_id],
                    ['status' => AgencyAdminProfileStatus::Active->value],
                );
            }

            // TCK-1000 (P15.06, Q2 ; ADR-0036, amendement du 2026-10-19, voie 2) — les biens saisis
            // pour ce bailleur invité lui passent ici, dans la transaction qui active son profil.
            if ($invitable instanceof OwnerProfile && (int) $invitable->user_id === (int) $user->id) {
                app(PropertyOwnerTransfer::class)->aLAcceptation($invitable, $user, nouveau: $invitableStatus === 'draft');
            }
        }

        // TCK-262 — Multi-agency Service Provider attach. When the SP
        // already had a profile (re-used by ServiceProviderInvitationService
        // for an invitation from a *different* agency), no draft
        // collaboration was created at invite time. We create the active
        // collaboration here, atomically with the invitation acceptance.
        // 409 if the SP is already actively attached to this agency.
        if ($invitation->role === 'service_provider'
            && $invitable instanceof ServiceProviderProfile
            && $invitation->agency_id !== null
            && (int) $invitable->user_id === (int) $user->id) {
            $this->ensureServiceProviderCollaboration($invitable, $invitation, $user);
        }

        // TCK-4102 — relue sous verrou juste avant d'être consommée, pour tous les rôles : révoquée, expirée ou déjà
        // acceptée depuis l'ouverture du lien, elle redevenait « acceptée » et le rattachement retiré tenait.
        $statut = Invitation::query()->whereKey($invitation->getKey())->lockForUpdate()->value('status');
        abort_code_if($statut === InvitationStatus::Accepted, 410, 'invitation.token_accepted');
        abort_code_if($statut === InvitationStatus::Expired, 410, 'invitation.token_expired');
        abort_code_if($statut !== InvitationStatus::Sent, 410, 'invitation.token_revoked');

        $invitation->forceFill([
            'status' => InvitationStatus::Accepted->value,
            'accepted_at' => now(),
            'invited_user_id' => $user->id,
        ])->save();

        activity('Invitation')
            ->performedOn($invitation)
            ->causedBy($user)
            ->withProperties([
                'role' => $invitation->role,
                'agency_id' => $invitation->agency_id,
            ])
            ->event('invitation_accepted')
            ->log('invitation_accepted');

        // TCK-1335 (P123.02) — l'avis part après le commit, et
        // en file : un courriel en panne, ou refusé à l'adresse de
        // l'invitant, n'empêche plus l'invité d'entrer.
        $accepted = $invitation->fresh();
        foreach ($aPrevenir as $recipient) {
            DB::afterCommit(fn () => $recipient->notify(new InvitationAcceptedNotification($accepted)));
        }

        return $invitation->fresh();
    }

    /**
     * P15.01 (TCK-2351, décision du porteur du 2026-10-25) — « inviter le locataire à créer son
     * compte » : la fiche reçoit le compte qui accepte, par `linkUser()`. Relue sous verrou : une
     * fiche liée entre l'envoi et l'acceptation à un AUTRE compte refuse l'acceptation (409), et
     * l'invitation reste `sent` ; liée à ce compte-ci, rien ne change.
     */
    protected function lierLaFiche(Customer $fiche, User $user): void
    {
        /** @var Customer $fraiche */
        $fraiche = Customer::query()->whereKey($fiche->getKey())->lockForUpdate()->firstOrFail();

        if ($fraiche->user_id === null) {
            app(CustomerService::class)->linkUser($fraiche, $user);

            return;
        }

        abort_code_if((int) $fraiche->user_id !== (int) $user->id, 409, 'invitation.tenant_already_linked');
    }

    /**
     * P234.02 et P234.03 (TCK-2280) — un brouillon ne se lie pas à un compte qui porte déjà ce qu'il
     * créerait. Jugé avant toute écriture, l'invitation reste `sent` :
     *
     *  - un brouillon de bailleur ou d'agent, accepté par un compte déjà membre de l'agence sous ce
     *    profil, heurtait `unique(user_id, agency_id)` en 500 (`invitation.already_member`) ;
     *  - un brouillon de prestataire, accepté par un compte qui a déjà son profil de prestataire, lui
     *    en créait un second, que ses propres écrans ne voient pas (`HasProfiles::serviceProviderProfile`
     *    est un `HasOne`) : un seul profil par compte, N agences par ses collaborations (ADR-0016,
     *    amendement du 2026-10-25), que plus aucune contrainte ne tient depuis
     *    `2026_05_10_170000` (`invitation.service_provider_profile_exists`).
     *
     * ⚠ Le profil retiré (`SoftDeletes`) n'est pas compté : il n'est plus membre, mais
     * `unique(user_id, agency_id)` le compte encore.
     */
    protected function assertDraftDoesNotDuplicateAProfile(Invitation $invitation, mixed $invitable, User $user): void
    {
        if (! is_object($invitable) || ! array_key_exists('user_id', $invitable->getAttributes()) || $invitable->user_id !== null) {
            return;
        }

        if ($invitable instanceof OwnerProfile || $invitable instanceof AgentProfile) {
            abort_code_if(
                $invitable::query()->where('agency_id', $invitable->agency_id)->where('user_id', $user->id)->exists(),
                409,
                'invitation.already_member',
            );
        }

        if ($invitable instanceof ServiceProviderProfile) {
            abort_code_if(
                ServiceProviderProfile::query()->where('user_id', $user->id)->whereKeyNot($invitable->getKey())->exists(),
                409,
                'invitation.service_provider_profile_exists',
            );
        }
    }

    /**
     * P242.02 (TCK-2365, décision du porteur du 2026-10-25) — un agent retiré de l'agence puis
     * réinvité : sa ligne retirée tient encore `unique(user_id, agency_id)`, et lier le brouillon
     * à son compte rendait 500. La ligne retirée est reprise (historique, portefeuille d'avant),
     * au rôle SYSTÈME de l'agent ({@see ProfileMaterializer}), jamais à son ancien rôle
     * personnalisé ; le brouillon, qui n'a servi qu'à porter l'invitation, est retiré, et
     * l'invitation pointe la ligne reprise.
     */
    protected function reprendreLeProfilRetire(Invitation $invitation, mixed $invitable, User $user): mixed
    {
        if (! $invitable instanceof AgentProfile || $invitable->user_id !== null) {
            return $invitable;
        }

        $match = ['user_id' => $user->id, 'agency_id' => $invitable->agency_id];
        if (! AgentProfile::onlyTrashed()->where($match)->exists()) {
            return $invitable;
        }

        $repris = ProfileMaterializer::materializeOrRestore(
            AgentProfile::class,
            $match,
            ['status' => AgentProfileStatus::Active->value],
        );
        $invitable->delete();
        $invitation->forceFill(['invitable_id' => $repris->getKey()])->save();

        return $repris;
    }

    /**
     * TCK-262 — make sure the SP profile carries an active collaboration
     * with the invitation's agency. Idempotent on the (sp_profile, agency)
     * tuple:
     *   - no row → create active collab + log `sp_collaboration_added`.
     *   - existing active row → 409 (already attached, don't accept twice).
     *   - existing paused/ended row → reactivate (used by the standard
     *     TCK-260 flow: the draft collab is already paused, the wizard
     *     bumps it to active via ServiceProviderOnboardingService — but
     *     when the invitation is being accepted by an *existing* SP user
     *     we run this short-circuit instead).
     */
    protected function ensureServiceProviderCollaboration(
        ServiceProviderProfile $profile,
        Invitation $invitation,
        User $user,
    ): void {
        // TCK-1492 (P92.07) — le profil verrouillé avant de chercher la collaboration : deux
        // acceptations simultanées pour la même agence lisaient « aucune », et la seconde heurtait
        // `sp_agency_collab_unique` en 500 au lieu du 409 écrit. Appelé dans la transaction de
        // `acceptForUser`, le verrou tient jusqu'au commit.
        ServiceProviderProfile::query()->whereKey($profile->getKey())->lockForUpdate()->first();

        // TCK-3904 (P334.02) — la pause tient ce même verrou et révoque l'invitation : relue ici, elle n'est plus `sent`.
        abort_code_if(
            Invitation::query()->whereKey($invitation->getKey())->lockForUpdate()->value('status') === InvitationStatus::Revoked,
            410,
            'invitation.token_revoked',
        );

        $existing = ServiceProviderAgencyCollaboration::query()
            ->where('service_provider_profile_id', $profile->id)
            ->where('agency_id', $invitation->agency_id)
            ->first();

        if ($existing !== null && $existing->status === CollaborationStatus::Active) {
            throw new HttpException(
                409,
                __('service_providers.invite.errors.already_member', ['profile_id' => $profile->id]),
            );
        }

        if ($existing !== null) {
            $existing->forceFill([
                'status' => CollaborationStatus::Active->value,
                'started_at' => $existing->started_at ?? now()->toDateString(),
                'ended_at' => null,
                // TCK-3904 — l'agence l'a rappelé par cette invitation : sa pause est levée, et la ligne ne la dit plus.
                'metadata' => Arr::except($existing->metadata ?? [], ServiceProviderCollaborationService::TRACES_D_ARRET),
            ])->save();
            $collaboration = $existing;
        } else {
            $collaboration = ServiceProviderAgencyCollaboration::query()->create([
                'service_provider_profile_id' => $profile->id,
                'agency_id' => $invitation->agency_id,
                'status' => CollaborationStatus::Active->value,
                'started_at' => now()->toDateString(),
                'metadata' => [
                    'invited_by' => $invitation->invited_by,
                    'invitation_id' => $invitation->id,
                ],
            ]);
        }

        activity('ServiceProviderCollaboration')
            ->performedOn($collaboration)
            ->causedBy($user)
            ->withProperties([
                'service_provider_profile_id' => $profile->id,
                'agency_id' => $invitation->agency_id,
                'invitation_id' => $invitation->id,
            ])
            ->event('sp_collaboration_added')
            ->log('sp_collaboration_added');
    }

    /**
     * TCK-455 — « 201 puis un couloir sans issue » ou un refus : jamais les
     * deux. Voir {@see self::INVITABLE_TYPE_BY_ROLE} pour le pourquoi de la
     * table.
     *
     * 422 et non 403 : ce n'est pas une question d'autorisation — l'inviteur a
     * le droit d'inviter —, c'est un payload qui ne décrit pas une invitation
     * complète.
     *
     * @throws ValidationException
     */
    public static function assertInvitationAttachesToSomething(string $role, ?string $invitableType): void
    {
        $attendu = self::INVITABLE_TYPE_BY_ROLE[$role] ?? null;

        if (in_array($role, self::ROLES_WITHOUT_INVITABLE, true)) {
            return;
        }

        if ($attendu === null) {
            throw ValidationException::withMessages([
                'role' => [__('invitations.errors.role_has_no_invitable', ['role' => $role])],
            ])->status(422);
        }

        if ($invitableType === null || $invitableType === '') {
            throw ValidationException::withMessages([
                'invitable_type' => [__('invitations.errors.invitable_required')],
            ])->status(422);
        }

        if ($invitableType !== $attendu) {
            throw ValidationException::withMessages([
                'invitable_type' => [__('invitations.errors.invitable_mismatch', [
                    'role' => $role,
                    'expected' => $attendu,
                ])],
            ])->status(422);
        }
    }

    /**
     * Le couple est celui de `send()` : (email, invitable_type, agency_id).
     * `Builder::where($col, null)` se traduit en `IS NULL` — les créneaux
     * sans profil cible ni agence (cooptation) sont donc comparés
     * correctement, ce qu'un `= NULL` littéral n'aurait jamais fait.
     */
    protected function liveSlotOccupant(
        ?string $email,
        ?string $phone,
        ?string $invitableType,
        int|string|null $agencyId,
        ?int $exceptId = null,
    ): ?Invitation {
        // TCK-589 — le créneau d'une invitation par SMS est (numéro, type, agence).
        $query = Invitation::query()
            ->when(
                $email !== null,
                fn ($q) => $q->where('email', CaseInsensitive::fold($email)),
                fn ($q) => $q->whereNull('email')->where('phone', $phone),
            )
            ->where('status', InvitationStatus::Sent->value)
            ->where('invitable_type', $invitableType)
            ->where('agency_id', $agencyId);

        if ($exceptId !== null) {
            $query->whereKeyNot($exceptId);
        }

        return $query->first();
    }

    /**
     * TCK-368 — refuse de ressusciter une invitation SUPPLANTÉE.
     *
     * Appelée seulement sur la branche `expired → sent` de {@see self::resend()},
     * la seule qui augmente le nombre de lignes `sent` d'un destinataire.
     * Relancer une ligne déjà `sent` n'en crée aucune, même périmée : le
     * compte reste à un.
     *
     * Refuser vaut mieux que réutiliser silencieusement la ligne vivante :
     * l'opérateur a cliqué sur une ligne précise, et un 409 qui NOMME la
     * survivante lui dit laquelle relancer.
     *
     * ⚠ La garde ferme la séquence (l'opérateur ré-invite, puis relance la
     * vieille ligne), PAS la course : `send()` fait un INSERT, et aucun
     * verrou de ligne ne bloque un INSERT. La surface de cooptation ajoute
     * pour cela un verrou consultatif porté par l'e-mail
     * (`SuperAdminCooptationService::lockCooptationSlot()`) ; le généraliser
     * ici demande de le retirer de là-bas — un seul point de sérialisation,
     * pas deux — ce qui déborde de TCK-368. Ce reste est celui que `send()`
     * portait déjà avant ce ticket.
     *
     * @throws HttpException 409
     */
    protected function assertSlotIsFree(Invitation $invitation): void
    {
        $vivante = $this->liveSlotOccupant(
            $invitation->email,
            $invitation->phone,
            $invitation->invitable_type,
            $invitation->agency_id,
            (int) $invitation->getKey(),
        );

        if ($vivante !== null) {
            throw new HttpException(
                409,
                __('invitations.errors.duplicate_pending', ['id' => $vivante->id]),
            );
        }
    }

    /** P382.01 (TCK-4082) — rouvrir une invitation d'agent expirée, c'est inviter de nouveau : l'offre de l'agence la juge. */
    private function refuserUneEquipePleine(Invitation $invitation): void
    {
        if ($invitation->invitable_type === (new AgentProfile)->getMorphClass() && $invitation->agency_id !== null) {
            app(QuotaResolver::class)->assertCanInviteAgent((int) $invitation->agency_id);
        }
    }

    /**
     * TCK-589 — le compte déjà titulaire du destinataire : par e-mail, ou pour une
     * invitation par SMS, le compte qui a VÉRIFIÉ ce numéro — un numéro seulement
     * saisi ne prouve rien (ADR-0033, contrainte 2).
     *
     * P234.02 et P234.03 (TCK-2280) — public : les services par rôle jugent « déjà membre » et
     * « profil existant » sur ce même compte, avant d'émettre.
     */
    public function recipientAccount(?string $email, ?string $phone): ?User
    {
        if ($email !== null) {
            return User::query()->where('email', $email)->first();
        }

        return User::query()
            ->whereRaw(CanonicalPhone::sql('phone').' = ?', [CanonicalPhone::fold((string) $phone)])
            ->whereNotNull('phone_verified_at')
            ->first();
    }

    /**
     * TCK-3223 (P263.03) — un compte bloqué ou supprimé ne reçoit que les avis de son compte
     * (`docs/features.md` § 2.3), et `Mail::to()` comme un SMS au numéro échappent à l'écouteur
     * {@see RienPourUnCompteNonJoignable}. Qui invite ou relance lit un refus qui ne nomme pas le
     * blocage ; aucune ligne n'est écrite, aucun jeton n'est tourné.
     */
    private function assertRecipientReachable(?User $recipient): void
    {
        abort_code_if($recipient !== null && ! PrimaryPropertyContact::joignable($recipient), 422, 'invitation.recipient_unreachable');
    }

    /** Le numéro auquel part le lien : seulement quand l'invitation n'a pas d'e-mail. */
    protected function smsRecipient(Invitation $invitation): ?string
    {
        return $invitation->email === null ? $invitation->phone : null;
    }

    /**
     * TCK-589 — le seul point d'envoi d'une invitation (envoi, relance, rappel) :
     * le courriel quand il y a un e-mail, sinon un SMS adressé AU NUMÉRO, comme à un
     * contact sans compte (`ContactSansCompte`, TCK-588) — jamais au `User` qui le
     * porterait (son `phone_verified_at` peut être nul, et `SmsChannel` l'abandonnerait).
     * Le canal des contacts compte la limite PAR NUMÉRO, et n'écrit aucune ligne de cloche.
     *
     * Le SMS ne porte aucun texte de l'invitant — son nom, qu'il édite, faisait de
     * l'expéditeur Takussan un relais d'hameçonnage (vérification adverse m1) : le nom
     * de l'agence seul, filtré ({@see self::smsAgencyName()}) et tronqué au rendu.
     *
     * Hors transaction à l'envoi et pour tout SMS : un échec d'envoi ne défait pas
     * l'invitation, l'invitant peut relancer. Seul le courriel d'une RELANCE part
     * dans sa transaction ({@see self::resend()}, TCK-367).
     */
    protected function deliver(Invitation $invitation, ?User $existingUser, bool $isReminder = false): ?SmsOutcome
    {
        $locale = $this->preferredLocale($existingUser, $invitation);

        if ($invitation->email !== null) {
            Mail::to($invitation->email)->locale($locale)
                ->send(new InvitationMailable($invitation, isReminder: $isReminder));

            return null;
        }

        $contact = ContactSansCompte::fromInvitation($invitation, $locale);
        $params = [
            'agency' => self::smsAgencyName($invitation->agency?->name),
            // Même lien que le courriel (`InvitationMailable`).
            'url' => self::shareUrl($invitation->token),
        ];
        // TCK-1346 (P132.04) — reporté à la nuit, le SMS relit l'invitation avant de partir.
        $guard = DeferredSmsGuard::forInvitation($invitation);

        // P179.01 (TCK-2155) — le rappel part hors file : la tâche relit le sort du SMS.
        if ($isReminder) {
            return app(NotificationService::class)->sendToContactNow(
                $contact, NotificationCode::InvitationReminder, $params, deferredSmsGuard: $guard,
            );
        }

        app(NotificationService::class)->send($contact, NotificationCode::InvitationReceived, $params, deferredSmsGuard: $guard);

        return null;
    }

    /**
     * Le nom d'agence tel qu'un SMS peut le porter : lettres, chiffres, espaces et
     * ponctuation simple (`'` `-` `&` `,` `(` `)`). Ni `:`, ni `/`, ni `.` : un nom
     * ne doit pas pouvoir former un lien ni une adresse dans le message. La troncature
     * est celle de tout texte de SMS (`NotificationRenderer::SMS_TEXT_MAX`).
     */
    public static function smsAgencyName(?string $name): string
    {
        $filtered = preg_replace('/[^\p{L}\p{N} \'&,()-]+/u', ' ', strip_tags((string) $name)) ?? '';
        $filtered = trim((string) preg_replace('/\s+/u', ' ', $filtered));

        return $filtered !== '' ? $filtered : 'Takussan';
    }

    /**
     * Generate a random URL-safe token and ensure DB uniqueness. The
     * birthday probability of collision on a 64-char alnum token is
     * negligible, but the retry loop costs us a single SELECT in the
     * common case and saves us from leaking a UNIQUE-violation 500 on
     * the (vanishing) collision case.
     */
    protected function generateUniqueToken(): string
    {
        do {
            $token = Str::random(64);
        } while (Invitation::query()->where('token', $token)->exists());

        return $token;
    }

    /**
     * Resolve the locale to render the email/notifications in.
     *
     * Order:
     *  1. Existing User's `preferred_language` if we have one.
     *  2. `metadata.locale`, written once by {@see self::send()} (TCK-728).
     *  3. `fr` ({@see ContactSansCompte::DEFAULT_LOCALE}) for a row created before TCK-728 —
     *     never `config('app.locale')`, which `setLocale()` rewrites per request and worker.
     */
    protected function preferredLocale(?User $user, Invitation $invitation): string
    {
        return $user?->preferred_language
            ?? (string) (data_get($invitation->metadata, 'locale') ?? ContactSansCompte::DEFAULT_LOCALE);
    }
}
