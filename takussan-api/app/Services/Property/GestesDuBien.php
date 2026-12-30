<?php

namespace App\Services\Property;

use App\Http\Requests\Api\UpdateStatusPropertyRequest;
use App\Models\Booking;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Policies\PropertyPolicy;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Radar\MandatedProperty;
use Illuminate\Support\Collection;

/**
 * P257.03 (TCK-3129, ADR-0139) — les gestes d'un bien : pour chacun, « possible MAINTENANT pour ce
 * lecteur », policy ET état compris. `PropertyController` pose ce verdict sur la fiche et, demandé
 * (`include=abilities`, § 5), sur chaque ligne de la liste ; `publish` et `destroy` relisent les mêmes
 * prédicats d'état avant d'écrire.
 *
 * Deux refus restent dits par l'écran, après le geste, parce que l'appelant peut les lever sur place : le
 * quota d'annonces de l'agence et les conditions de {@see PublishReadiness} (coordonnées, engagements).
 */
final class GestesDuBien
{
    /** Les clés d'`abilities`, dans leur ordre de service. */
    public const GESTES = ['update', 'duplicate', 'change_status', 'make_available', 'archive', 'publish', 'unpublish', 'delete'];

    /** Le code du refus d'un bien sous bail ouvert : la suppression, et l'archivage s'il s'agit d'une location. */
    public const SOUS_BAIL = 'property.has_open_lease';

    /** Un bien loué ou vendu ne se publie pas : il repasse d'abord « Disponible ». */
    private const NON_PUBLIABLES = [PropertyStatus::Sold, PropertyStatus::Rented];

    public function __construct(private readonly PropertyPublication $publication) {}

    /** @return array<string, bool> une clé par {@see self::GESTES} */
    public function pour(User $lecteur, Property $bien): array
    {
        return $this->juger($lecteur, collect([$bien]))[(int) $bien->getKey()];
    }

    /**
     * Les gestes d'une page de biens. Les biens sont relus par leur clé : une ligne de liste réduite
     * (`fields[properties]=…`) ne porte pas forcément l'agence, le titulaire ni l'état que le verdict lit.
     *
     * @param  list<int>  $ids
     * @return array<int, array<string, bool>>
     */
    public function pourLaPage(User $lecteur, array $ids): array
    {
        return $this->juger($lecteur, Property::query()->withTrashed()->whereKey($ids)
            ->get(['id', 'agency_id', 'user_id', 'held_by_agency', 'status', 'visibility', 'metadata', 'platform_hold_at']));
    }

    /** Pourquoi ce bien ne se publie pas, hors droits — le code du 422, ou `null`. */
    public static function refusDeLaPublication(Property $bien): ?string
    {
        return self::refusDePublier($bien, MandatedProperty::optedOut([$bien]));
    }

    /** @param  list<int>  $retires  les biens dont l'annonceur a dit STOP ({@see MandatedProperty::optedOut()}) */
    private static function refusDePublier(Property $bien, array $retires): ?string
    {
        return match (true) {
            // TCK-4090 (P279.09) — retiré par la plateforme : elle seule le rend, et la fiche le dit.
            $bien->platform_hold_at !== null => 'moderation.platform_hold',
            in_array((int) $bien->getKey(), $retires, true) => MandatedProperty::OPTED_OUT,
            in_array($bien->status, self::NON_PUBLIABLES, true) => 'property.cannot_publish',
            default => null,
        };
    }

    /** Pourquoi ce bien ne se supprime pas, hors droits — le code du 422, ou `null`. */
    public static function refusDeLaSuppression(Property $bien): ?string
    {
        return self::refusDeSupprimer([(int) $bien->getKey()])[(int) $bien->getKey()] ?? null;
    }

    /**
     * TCK-3771 (P327.02) — ceux de ces biens qui ne s'archivent pas : une LOCATION y est en cours, en préavis ou en
     * signature. Archivé, le bien quittait les tuiles du portefeuille avec son loyer en retard. Une vente ne le retient
     * pas : signée, elle reste `active` pour toujours. Le retrait par le radar ne passe pas ici.
     *
     * @param  list<int>  $ids
     * @return list<int>
     */
    public static function sousLocation(array $ids): array
    {
        return self::locationsParmi(self::bauxOuverts($ids));
    }

    /** Archiver ce bien est-il refusé ({@see self::sousLocation()}) ? Un bien déjà archivé ne passe pas ici. */
    public static function refuserDArchiver(Property $bien): void
    {
        abort_code_if($bien->status !== PropertyStatus::Archived && self::sousLocation([(int) $bien->getKey()]) !== [], 422, self::SOUS_BAIL);
    }

    /**
     * @param  list<int>  $ids
     * @return Collection<int, Lease>
     */
    private static function bauxOuverts(array $ids): Collection
    {
        return Lease::query()->whereIn('property_id', $ids)->whereIn('status', Lease::OPEN_STATUSES)
            ->saufVentesConclues()
            ->distinct()->get(['property_id', 'type'])->toBase();
    }

    /**
     * @param  Collection<int, Lease>  $baux
     * @return list<int>
     */
    private static function locationsParmi(Collection $baux): array
    {
        return $baux->filter(fn (Lease $bail): bool => $bail->type !== LeaseType::Sale)
            ->map(fn (Lease $bail): int => (int) $bail->property_id)->unique()->values()->all();
    }

    /**
     * P130.04 (TCK-1708) — un bien qui porte une réservation confirmée ou une visite à venir ne se
     * supprime pas : elles resteraient ouvertes sur un bien que plus personne ne voit, sans que le client ni
     * le visiteur en soient prévenus. TCK-3255 (P267.05) — un bail en cours, en préavis ou en signature le
     * retient aussi ({@see Lease::OPEN_STATUSES}), hors vente conclue (TCK-3782). Trois requêtes, quel que soit le nombre de biens.
     *
     * @param  list<int>  $ids
     * @param  Collection<int, Lease>|null  $baux  leurs baux ouverts, déjà lus
     * @return array<int, string> le code du refus, par bien retenu
     */
    private static function refusDeSupprimer(array $ids, ?Collection $baux = null): array
    {
        $visites = PropertyVisit::query()->whereIn('property_id', $ids)
            ->whereIn('status', [VisitStatus::Scheduled->value, VisitStatus::Confirmed->value])
            ->where('scheduled_at', '>=', now())
            ->distinct()->pluck('property_id');
        $reservations = Booking::query()->whereIn('property_id', $ids)
            ->where('status', BookingStatus::Confirmed->value)
            ->distinct()->pluck('property_id');
        $baux ??= self::bauxOuverts($ids);

        // Le premier refus prime : la réservation, puis la visite, puis le bail.
        return $reservations->mapWithKeys(fn ($id): array => [(int) $id => 'property.has_confirmed_booking'])->all()
            + $visites->mapWithKeys(fn ($id): array => [(int) $id => 'property.has_upcoming_visit'])->all()
            + $baux->mapWithKeys(fn (Lease $bail): array => [(int) $bail->property_id => self::SOUS_BAIL])->all();
    }

    /**
     * {@see PropertyPolicy} ne juge `update`, `publish` et `delete` que sur l'agence du bien et sur « le
     * lecteur en est-il le titulaire, pour lui ou pour l'agence » : un verdict par couple suffit à toute une page.
     *
     * @param  Collection<int, Property>  $biens
     * @return array<int, array<string, bool>>
     */
    private function juger(User $lecteur, Collection $biens): array
    {
        $droits = [];
        $droitsSur = function (Property $bien) use ($lecteur, &$droits): array {
            // TCK-3982 — gardé par l'agence, le bien du lecteur se juge au titre du personnel, pas du bailleur.
            $cle = ($bien->agency_id ?? '-').':'.((int) $bien->user_id === (int) $lecteur->id ? (BailleurDuBien::gardeParLAgence($bien) ? 2 : 1) : 0);

            return $droits[$cle] ??= [
                'update' => $lecteur->can('update', $bien),
                'duplicate' => $lecteur->can('duplicate', $bien),
                'publish' => $lecteur->can('publish', $bien),
                'delete' => $lecteur->can('delete', $bien),
            ];
        };

        // Une amorce pour toute la page : les profils du lecteur se lisent une fois, pas une fois par policy.
        MembershipCapabilityResolver::primed([$lecteur->id], $biens->pluck('agency_id'), fn () => $biens->each($droitsSur));

        // Seuls les biens que le lecteur a le droit de supprimer ou d'archiver valent la lecture de leurs engagements.
        $supprimables = $biens->filter(fn (Property $b): bool => $droitsSur($b)['delete'])->map(fn (Property $b): int => (int) $b->getKey())->values()->all();
        $archivables = $biens->filter(fn (Property $b): bool => $droitsSur($b)['update'] && $b->status !== PropertyStatus::Archived)->map(fn (Property $b): int => (int) $b->getKey())->values()->all();
        $concernes = array_values(array_unique([...$supprimables, ...$archivables]));
        $baux = $concernes === [] ? collect() : self::bauxOuverts($concernes);
        $retenus = $supprimables === [] ? [] : self::refusDeSupprimer($supprimables, $baux);
        $loues = self::locationsParmi($baux);
        $retires = MandatedProperty::optedOut($biens);

        return $biens->mapWithKeys(function (Property $bien) use ($droitsSur, $retenus, $loues, $retires): array {
            $droit = $droitsSur($bien);

            return [(int) $bien->getKey() => [
                'update' => $droit['update'],
                'duplicate' => $droit['duplicate'] && ! MandatedProperty::is($bien),
                // Tout statut posable à la main ; `available` et `published` sont le geste suivant.
                'change_status' => $droit['update'],
                // {@see UpdateStatusPropertyRequest} : passer au catalogue, c'est modifier ET publier.
                'make_available' => $droit['update'] && $droit['publish'] && $bien->platform_hold_at === null && ! in_array((int) $bien->getKey(), $retires, true),
                'archive' => $droit['update'] && $bien->status !== PropertyStatus::Archived && ! in_array((int) $bien->getKey(), $loues, true),
                'publish' => $droit['publish'] && self::refusDePublier($bien, $retires) === null,
                'unpublish' => $droit['publish'] && $this->publication->canUnpublish($bien),
                'delete' => $droit['delete'] && ! isset($retenus[(int) $bien->getKey()]),
            ]];
        })->all();
    }
}
