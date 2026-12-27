<?php

namespace App\Support\Security;

use App\Http\Middleware\EnsureAgencyWritable;
use App\Http\Middleware\ResolveActiveProfile;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Conversation;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Agency\AgenceDeLObjet;
use App\Services\Booking\GestesDeLaReservation;
use App\Services\Visit\GestesDeLaVisite;
use Illuminate\Http\Request;
use Illuminate\Routing\Route;
use Illuminate\Support\Str;

/**
 * TCK-3314 (P276.02, P276.06 ; ADR-0004 et ADR-0048, amendements du 2026-12-23) — ce geste est-il à la PERSONNE, ou à
 * l'agence de son espace ? La seule liste, lue par {@see EnsureAgencyWritable} (agence suspendue, 423) et par
 * {@see ResolveActiveProfile} (profil perdu, 409) : deux listes répondaient différemment à la même question.
 *
 * Trois rangs ({@see self::rang()}) :
 *  - `personne` : passe toujours. Le geste n'écrit rien dans l'agence de l'espace actif ;
 *  - `objet` : passe quand l'appelant y est à titre personnel ({@see self::aTitrePersonnel()}) ;
 *  - `agence` : tout le reste, donc toute route neuve. Refusé sous une agence suspendue ou un profil perdu.
 *
 * Une route neuve se range dans `tests/fixtures/ecritures-rangees.txt`, que garde `GestesDeLaPersonneTest`.
 */
final class GestesDeLaPersonne
{
    public const PERSONNE = 'personne';

    public const OBJET = 'objet';

    public const AGENCE = 'agence';

    /** Les adresses des gestes de la personne. S'y ajoute toute route sans `auth:sanctum` : elle est publique. */
    private const ADRESSES = [
        // Son compte, ses exports, sa demande d'effacement.
        'api/auth/*', 'api/me', 'api/me/*',
        'api/notifications', 'api/notifications/*',
        'api/favorites', 'api/favorites/*',
        'api/saved-searches', 'api/saved-searches/*',
        'api/public/*',
        // Ouvrir ou terminer un AUTRE espace que celui de l'écran. Accepter une invitation est une route publique.
        'api/host/individual/*', 'api/*/onboard/complete',
    ];

    /** Les marques personnelles d'un fil : elles n'écrivent que la participation du lecteur (ADR-0048 § 3). */
    private const MARQUES_D_UN_FIL = [
        'conversations.read', 'conversations.unread', 'conversations.mute', 'conversations.archive', 'conversations.unarchive',
    ];

    private const PAIEMENTS = ['payments.gateway.initiate', 'payments.gateway.verify', 'bookings.payments.store'];

    private const PREAVIS = ['leases.early-termination.store', 'leases.early-termination.destroy'];

    private const MESSAGE = 'conversations.messages.store';

    public static function rang(Route $route): string
    {
        $nom = (string) $route->getName();

        return match (true) {
            ! in_array('auth:sanctum', $route->gatherMiddleware(), true),
            Str::is(self::ADRESSES, $route->uri()),
            in_array($nom, self::MARQUES_D_UN_FIL, true) => self::PERSONNE,
            in_array($nom, [...self::PAIEMENTS, ...self::PREAVIS, self::MESSAGE], true) => self::OBJET,
            default => self::AGENCE,
        };
    }

    /** Le geste passe-t-il quel que soit l'objet ? */
    public static function passeToujours(Request $request): bool
    {
        $route = $request->route();

        return $route instanceof Route && self::rang($route) === self::PERSONNE;
    }

    /**
     * L'appelant est-il le payeur, le locataire qui donne ou retire son préavis, ou un participant à titre personnel ?
     * Ne dit pas que le geste est permis : la règle d'accès de la route juge ensuite.
     */
    public static function aTitrePersonnel(Request $request, User $user): bool
    {
        $route = $request->route();
        if (! $route instanceof Route || self::rang($route) !== self::OBJET) {
            return false;
        }

        return self::paieCommePayeur($request, $user) || match (true) {
            in_array($route->getName(), self::PREAVIS, true) => self::estLocataire($user, $route->parameter('lease')),
            $route->getName() === self::MESSAGE => self::participeATitrePersonnel($user, $route->parameter('conversation')),
            default => false,
        };
    }

    /**
     * TCK-3601, TCK-3603, TCK-3605 (P295.06, P295.07, P295.04 ; ADR-0048, amendement du 2026-12-25, points 2 et 3) — ce qui reste ouvert DANS une agence
     * suspendue, et rien de plus : payer ce qui est dû — pas le premier paiement d'une demande que l'agence ne peut plus
     * accepter —, et se désengager.
     */
    public static function resteOuvertSousSuspension(Request $request, User $user): bool
    {
        return (self::paieCommePayeur($request, $user) && ! self::engageUneDemande($request)) || self::seDesengage($request, $user);
    }

    private static function engageUneDemande(Request $request): bool
    {
        $objet = $request->route('booking') ?? AgenceDeLObjet::paiementVise($request);

        return match (true) {
            $objet instanceof Booking => GestesDeLaReservation::engageUneDemande($objet),
            $objet instanceof BookingPayment => $objet->booking !== null && GestesDeLaReservation::engageUneDemande($objet->booking, $objet),
            default => false,
        };
    }

    /** Le locataire donne ou retire son préavis, le demandeur annule sa visite, le client sa réservation : la sanction de l'agence ne les retient pas. */
    private static function seDesengage(Request $request, User $user): bool
    {
        $route = $request->route();

        return $route instanceof Route && match (true) {
            in_array($route->getName(), self::PREAVIS, true) => self::estLocataire($user, $route->parameter('lease')),
            $route->getName() === 'property-visits.cancel' => $route->parameter('visit') instanceof PropertyVisit
                && GestesDeLaVisite::estLeDemandeur($user, $route->parameter('visit')),
            $route->getName() === 'bookings.cancel' => $route->parameter('booking') instanceof Booking
                && GestesDeLaReservation::estLeClient($user, $route->parameter('booking')),
            default => false,
        };
    }

    /** Payer ou vérifier son paiement, en payeur. */
    public static function paieCommePayeur(Request $request, User $user): bool
    {
        $route = $request->route();
        if (! $route instanceof Route || ! in_array($route->getName(), self::PAIEMENTS, true)) {
            return false;
        }

        $objet = $route->parameter('booking') ?? AgenceDeLObjet::paiementVise($request);

        return match (true) {
            $objet instanceof Booking => GestesDeLaReservation::estLePayeurClient($user, $objet),
            // `LeasePaymentPolicy::pay` admet aussi le bailleur et le personnel : ici, le locataire seul.
            $objet instanceof LeasePayment => self::estLocataire($user, $objet->lease),
            $objet instanceof BookingPayment, $objet instanceof Invoice => $user->can('pay', $objet),
            default => false,
        };
    }

    private static function estLocataire(User $user, mixed $bail): bool
    {
        return $bail instanceof Lease && $bail->tenant?->user_id !== null && (int) $bail->tenant->user_id === (int) $user->id;
    }

    /**
     * Un fil sans agence, le fil de son propre bail, ou celui d'une agence où il n'a aucun profil. Le membre d'une
     * agence, même écarté, n'est pas dans les fils de celle-ci à titre personnel.
     */
    private static function participeATitrePersonnel(User $user, mixed $fil): bool
    {
        if (! $fil instanceof Conversation) {
            return false;
        }
        $agence = app(AgenceDeLObjet::class)->pour($fil);

        return $agence === null
            || self::estLocataire($user, $fil->lease)
            || ! $user->profiles()->contains(fn ($profil) => (int) ($profil->agency_id ?? 0) === $agence);
    }
}
