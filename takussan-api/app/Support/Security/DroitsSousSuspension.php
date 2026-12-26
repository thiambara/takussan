<?php

namespace App\Support\Security;

use App\Exceptions\ApiError;
use App\Http\Middleware\EnforceImpersonationReadOnly;
use App\Http\Middleware\EnsureAgencyWritable;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\AgencyStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MaintenanceRequest;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Admin\PlatformSettingService;
use App\Services\Agency\AgenceDeLObjet;
use App\Services\Booking\GestesDeLaReservation;
use App\Services\Visit\GestesDeLaVisite;
use App\Support\ImpersonationContext;
use Illuminate\Database\Eloquent\Model;

/**
 * TCK-3617 (P295.05 ; ADR-0048, amendement du 2026-12-25) — les droits RENDUS disent ce que {@see EnsureAgencyWritable}
 * accepterait. Les policies ne connaissent pas la suspension : tout droit rendu passe par ici, qui rend faux ce que le
 * verrou refuse. Même agence jugée que le verrou (celle de l'objet, sinon celle du profil actif), mêmes gestes ouverts
 * ({@see GestesDeLaPersonne::resteOuvertSousSuspension()}).
 *
 * TCK-3925 (P317.06 ; ADR-0055, amendement du 2026-12-25) — même point commun pour une session d'impersonation, que
 * {@see EnforceImpersonationReadOnly} borne à la lecture : tout droit d'écriture y est faux, quelle que soit l'agence.
 *
 * Aucun effet hors d'une requête d'un tiers ou de l'agence : la console (`api/admin/*`) modère une agence suspendue.
 */
final class DroitsSousSuspension
{
    private const MEMO = 'agences_suspendues';

    /**
     * Ce qui reste vrai sous impersonation : des lectures, et des faits que l'écran lit (qui gère, qui a demandé). Jamais
     * la liste de la suspension, qui laisse des gestes au client et au locataire.
     */
    private const LECTURES_SOUS_IMPERSONATION = [
        'download_contract', 'can_view_quote_pdf', 'can_view_journal', 'manage', 'feedback_customer',
    ];

    public function __construct(
        private readonly AgenceDeLObjet $agenceDeLObjet,
        private readonly ImpersonationContext $impersonation,
    ) {}

    /**
     * Les droits de `$lecteur` sur `$objet` : un booléen refusé devient faux, une liste de cibles devient vide.
     *
     * @template T of array<string, mixed>
     *
     * @param  T  $droits
     * @return T
     */
    public function rendus(?User $lecteur, ?Model $objet, array $droits): array
    {
        // Rien d'ouvert, rien à fermer : ni requête, ni jugement.
        if (! array_any($droits, fn (mixed $v): bool => $v === true || (is_array($v) && $v !== []))) {
            return $droits;
        }
        if ($this->impersonation->active()) {
            $ouverts = self::LECTURES_SOUS_IMPERSONATION;
        } elseif ($this->verrouille($objet)) {
            $ouverts = $lecteur === null || $objet === null ? [] : self::ouverts($lecteur, $objet);
        } else {
            return $droits;
        }

        foreach ($droits as $cle => $valeur) {
            if (! in_array($cle, $ouverts, true)) {
                $droits[$cle] = match (true) {
                    is_bool($valeur) => false,
                    is_array($valeur) => [],
                    default => $valeur,
                };
            }
        }

        return $droits;
    }

    /** Un droit d'écriture seul, rendu hors d'un bloc : jamais ouvert sous une suspension, ni sous impersonation. */
    public function rendu(?Model $objet, bool $droit): bool
    {
        return $droit && ! $this->impersonation->active() && ! $this->verrouille($objet);
    }

    /** La même, quand l'appelant connaît déjà l'agence de l'objet. */
    public function renduDansLAgence(?int $agence, bool $droit): bool
    {
        return $droit && ! $this->impersonation->active() && ! in_array($agence, self::suspendues(), true);
    }

    /**
     * Ce que l'écran dit au TIERS à la place des boutons retirés : `null` si l'agence n'est pas suspendue, ou s'il est
     * de cette agence (son espace porte déjà le bandeau). Le contact est celui de l'assistance, `null` tant que le
     * réglage est vide.
     *
     * @return array{phone: ?string, email: ?string}|null
     */
    public function avis(?User $lecteur, ?Model $objet): ?array
    {
        return $this->verrouille($objet) && ! self::estDeLAgence($lecteur, $this->agence($objet)) ? self::contact() : null;
    }

    /**
     * Signaler une panne, que juge l'agence du logement du locataire, sinon celle du profil actif : refusé quand toutes
     * celles par lesquelles il pourrait passer sont suspendues. Sous impersonation, le geste est faux et l'avis suit la
     * seule suspension.
     *
     * @return array{can_create: bool, agency_suspension: array{phone: ?string, email: ?string}|null}
     */
    public function signalement(User $lecteur, bool $droit): array
    {
        $suspendues = self::suspendues();
        if (! $droit || $suspendues === []) {
            return ['can_create' => $droit && ! $this->impersonation->active(), 'agency_suspension' => null];
        }
        $duProfil = request()->activeProfile()?->agency_id;
        $agences = Property::query()
            ->whereHas('leases', fn ($bail) => $bail
                ->locationsEnCours()
                ->whereHas('tenant', fn ($locataire) => $locataire->where('user_id', $lecteur->id)))
            ->pluck('agency_id')->push($duProfil)->filter()->map(fn ($id): int => (int) $id)->unique();
        $refuse = $agences->isNotEmpty() && $agences->diff($suspendues)->isEmpty();

        return [
            'can_create' => ! $refuse && ! $this->impersonation->active(),
            'agency_suspension' => $refuse && ! $agences->contains(fn (int $id): bool => self::estDeLAgence($lecteur, $id)) ? self::contact() : null,
        ];
    }

    /** @return array{phone: ?string, email: ?string} */
    public static function contact(): array
    {
        $reglages = app(PlatformSettingService::class);

        return [
            'phone' => self::texte($reglages->getValue('support.phone')),
            'email' => self::texte($reglages->getValue('support.email')),
        ];
    }

    /** Le refus du verrou : même statut, même code ; au tiers, un texte qui lui dit ce qu'il peut encore faire. */
    public static function refus(?User $lecteur, ?int $agence): ApiError
    {
        $refus = new ApiError(423, 'agency.suspended');

        return self::estDeLAgence($lecteur, $agence) ? $refus : $refus->avecLeTexte('agency.suspended_tiers');
    }

    public static function estDeLAgence(?User $lecteur, ?int $agence): bool
    {
        return $lecteur !== null && $agence !== null
            && $lecteur->profiles()->contains(fn ($profil): bool => (int) ($profil->agency_id ?? 0) === $agence);
    }

    private function verrouille(?Model $objet): bool
    {
        $suspendues = self::suspendues();
        if ($suspendues === []) {
            return false;
        }
        $agence = $this->agence($objet) ?? request()->activeProfile()?->agency_id;

        return $agence !== null && in_array((int) $agence, $suspendues, true);
    }

    /** L'agence de l'objet, sur la relation déjà chargée quand elle la porte : une liste ne relit pas un bail par ligne. */
    private function agence(?Model $objet): ?int
    {
        if ($objet === null) {
            return null;
        }
        if (($objet->getAttributes()['agency_id'] ?? null) === null) {
            foreach (['lease', 'property'] as $relation) {
                $porteur = $objet->relationLoaded($relation) ? $objet->getRelation($relation) : null;
                if ($porteur instanceof Model && ($porteur->getAttributes()['agency_id'] ?? null) !== null) {
                    return (int) $porteur->getAttributes()['agency_id'];
                }
            }
        }

        return $this->agenceDeLObjet->pour($objet);
    }

    /** @return list<int> lues une fois par requête HTTP : sans agence suspendue, aucune ligne ne coûte rien */
    private static function suspendues(): array
    {
        $requete = request();
        if ($requete->is('api/admin/*')) {
            return [];
        }
        if (! $requete->attributes->has(self::MEMO)) {
            $requete->attributes->set(self::MEMO, Agency::query()->where('status', AgencyStatus::Suspended)
                ->pluck('id')->map(fn ($id): int => (int) $id)->all());
        }

        return $requete->attributes->get(self::MEMO);
    }

    /**
     * Les clés qui restent vraies : une lecture, ou un geste que le verrou laisse à CETTE personne.
     *
     * @return list<string>
     */
    private static function ouverts(User $lecteur, Model $objet): array
    {
        return match (true) {
            $objet instanceof Lease => [
                'download_contract',
                ...($objet->tenant?->user_id !== null && (int) $objet->tenant->user_id === (int) $lecteur->id
                    ? ['give_notice', 'request_early_termination', 'cancel_early_termination'] : []),
            ],
            $objet instanceof Booking => GestesDeLaReservation::estLeClient($lecteur, $objet) ? ['cancel', 'pay'] : [],
            $objet instanceof PropertyVisit => [
                // Des faits que l'écran lit (qui gère, qui a demandé), jamais des boutons.
                'manage', 'feedback_customer',
                ...(GestesDeLaVisite::estLeDemandeur($lecteur, $objet) ? ['cancel'] : []),
            ],
            $objet instanceof MaintenanceRequest => ['can_view_quote_pdf', 'can_view_journal'],
            $objet instanceof LeasePayment, $objet instanceof BookingPayment, $objet instanceof Invoice => ['pay'],
            default => [],
        };
    }

    private static function texte(mixed $valeur): ?string
    {
        return is_string($valeur) && trim($valeur) !== '' ? trim($valeur) : null;
    }
}
