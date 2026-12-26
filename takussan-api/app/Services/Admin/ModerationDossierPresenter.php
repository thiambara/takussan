<?php

namespace App\Services\Admin;

use App\Http\Resources\Api\Admin\ModerationItemResource;
use App\Http\Resources\Bases\BaseResource;
use App\Models\Agency;
use App\Models\DuplicateSuspicion;
use App\Models\ModerationClaim;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\PropertyReport;
use App\Models\Review;
use App\Models\User;
use App\Services\Media\PublicPhotoUrl;
use App\Services\Membership\MembershipCapabilityResolver;
use BackedEnum;
use Carbon\Carbon;
use DateTimeInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

/**
 * TCK-3050 — le DOSSIER de modération : un objet jugé (un bien ou un avis), toutes ses sources
 * ouvertes, et ce que le modérateur doit VOIR pour trancher — les photos, le prix et l'adresse d'un
 * bien, l'original de chaque doublon soupçonné, la note, le titre et le texte d'un avis.
 *
 * La forme sort ici, prête pour le fil (dates par {@see BaseResource::instantOnWire()}) : elle
 * enveloppe des tableaux issus d'une union SQL, comme {@see ModerationItemResource}.
 *
 * Non-fuite : toute personne (auteur, signalant, opérateur qui tient la prise) est rendue par
 * `{id, name}` avec {@see User::nameWithoutContact()} — jamais un e-mail ni un téléphone, que le
 * `support` lit aussi. L'empreinte d'un signalant anonyme n'est jamais rendue.
 *
 * Tout se charge PAR PAGE, en lots : aucune requête par dossier, sauf le classement « agence ou
 * personne » des signalants d'un avis (un appel par signalant connecté d'un avis de la page).
 */
class ModerationDossierPresenter
{
    public const PHOTOS_MAX = 6;

    public const EXCERPT_MAX = 300;

    /** Les motifs codés d'un signalement d'avis ; un texte libre (route authentifiée) devient `other`. */
    public const REVIEW_REPORT_REASONS = ['fraud', 'offensive', 'personal_data', 'conflict_of_interest', 'spam', 'off_topic', 'other'];

    private const TARGET_TYPES = [
        Property::class => 'property',
        Agency::class => 'agency',
        User::class => 'agent',
        ServiceProviderProfile::class => 'service_provider',
    ];

    public function __construct(private readonly MembershipCapabilityResolver $memberships) {}

    /**
     * @param  Collection<int,object>  $rows  les dossiers de la page (lignes groupées)
     * @param  Collection<int,object>  $sources  leurs sources ouvertes (lignes de l'union)
     * @return Collection<int,array<string,mixed>>
     */
    public function present(Collection $rows, Collection $sources): Collection
    {
        $propertyIds = $rows->where('type', 'property')->pluck('subject_id')->map(fn ($id) => (int) $id)->values();
        $reviewIds = $rows->where('type', 'review')->pluck('subject_id')->map(fn ($id) => (int) $id)->values();

        $suspicions = DuplicateSuspicion::query()
            ->with(['matchedProperty' => fn ($q) => $q->withTrashed()->with(['agency', 'address', 'media'])])
            ->whereIn('id', $sources->where('source_type', 'suspected_duplicate')->pluck('source_id'))
            ->orderBy('id')
            ->get();
        $reports = PropertyReport::query()
            ->whereIn('id', $sources->where('source_type', 'property_report')->pluck('source_id'))
            ->get()
            ->keyBy('id');
        $properties = Property::query()->with(['address', 'media', 'agency'])->whereIn('id', $propertyIds)->get()->keyBy('id');
        $reviews = Review::query()->with(['reviewable', 'context'])->whereIn('id', $reviewIds)->get()->keyBy('id');

        $online = array_flip(Property::onlineAmong([
            ...$propertyIds->all(),
            ...$suspicions->pluck('matched_property_id')->map(fn ($id) => (int) $id)->all(),
        ]));

        $userIds = collect()
            ->merge($reports->pluck('reporter_user_id'))
            ->merge($reviews->pluck('author_id'))
            ->merge($reviews->flatMap(fn (Review $r) => collect($r->metadata['reports'] ?? [])->pluck('user_id')))
            ->filter()->map(fn ($id) => (int) $id)->unique()->values();
        $users = User::query()->whereIn('id', $userIds)->get()->keyBy('id');
        $agencies = Agency::query()->whereIn('id', $rows->pluck('agency_id')->filter())->get(['id', 'name'])->keyBy('id');

        $keys = $rows->map(fn (object $row) => UnifiedModerationService::dossierKey((string) $row->type, (int) $row->subject_id))
            ->merge($sources->map(fn (object $s) => "{$s->source_type}:{$s->source_id}"));
        $claims = ModerationClaim::query()->with('claimedBy')->whereIn('item_key', $keys)
            ->where('expires_at', '>', now())->get()->keyBy('item_key');

        $signals = $this->suspiciousSignals($reviewIds->all());
        $contextLabels = $this->contextLabels($reviews);
        $sourcesBySubject = $sources->groupBy(fn (object $s) => "{$s->type}:{$s->subject_id}");

        return $rows->map(function (object $row) use (
            $sourcesBySubject, $suspicions, $reports, $properties, $reviews, $online, $users, $agencies, $claims, $signals, $contextLabels
        ): array {
            $type = (string) $row->type;
            $subjectId = (int) $row->subject_id;
            $key = UnifiedModerationService::dossierKey($type, $subjectId);
            /** @var Collection<int,object> $own */
            $own = $sourcesBySubject->get("{$type}:{$subjectId}", collect());
            $oldest = $row->oldest_at !== null ? Carbon::parse($row->oldest_at) : null;
            $agency = $agencies->get((int) ($row->agency_id ?? 0));
            $review = $type === 'review' ? $reviews->get($subjectId) : null;
            $property = $type === 'property' ? $properties->get($subjectId) : null;

            // La prise du dossier d'abord ; une prise de source existante reste lue (déploiement).
            $claim = $claims->get($key)
                ?? $own->map(fn (object $s) => $claims->get("{$s->source_type}:{$s->source_id}"))->filter()->first();

            $reviewReports = $review !== null ? $this->reviewReports($review, $users) : [];

            return [
                'key' => $key,
                'type' => $type,
                'oldest_at' => $this->wire($oldest),
                'age_minutes' => $oldest !== null ? (int) max(0, $oldest->diffInMinutes(now())) : null,
                'agency' => $agency ? ['id' => $agency->id, 'name' => $agency->name] : null,
                'claim' => $claim ? [
                    'by' => $this->person($claim->claimedBy),
                    'claimed_at' => $this->wire($claim->claimed_at),
                    'expires_at' => $this->wire($claim->expires_at),
                ] : null,
                'sources' => $own->map(fn (object $s): array => [
                    'queue_id' => "{$s->source_type}:{$s->source_id}",
                    'source_type' => (string) $s->source_type,
                    'decisions' => UnifiedModerationService::decisionsFor((string) $s->source_type, (string) $s->status),
                    'reason_code' => $s->reason_code !== null ? (string) $s->reason_code : null,
                    'created_at' => $this->wire($s->reported_at !== null ? Carbon::parse($s->reported_at) : null),
                    // Le signalant d'une annonce ; un soupçon est une détection automatique, un avis
                    // n'a pas de rapporteur (son auteur est `review.author`).
                    'reporter' => $s->source_type === 'property_report'
                        ? $this->person($users->get((int) ($reports->get((int) $s->source_id)?->reporter_user_id ?? 0)))
                        : null,
                    'details' => $s->details,
                ])->values()->all(),
                'counts' => [
                    'pending_review' => (int) $row->pending_review_count,
                    'reports' => $type === 'review' ? count($reviewReports) : (int) $row->reports_count,
                    'duplicates' => (int) $row->duplicates_count,
                ],
                'suspicious' => [
                    'flag' => (bool) $row->suspicious,
                    'signals' => $signals[$subjectId] ?? [],
                ],
                'property' => $property ? $this->property($property, isset($online[$property->id])) : null,
                'duplicates' => $type === 'property'
                    ? $suspicions->where('property_id', $subjectId)->map(fn (DuplicateSuspicion $d): array => [
                        'queue_id' => "suspected_duplicate:{$d->id}",
                        'signal' => $d->signal,
                        'distance' => $d->distance,
                        'matched' => $d->matchedProperty ? $this->property($d->matchedProperty, isset($online[$d->matchedProperty->id])) : null,
                        'matched_agency' => $d->matchedProperty?->agency
                            ? ['id' => $d->matchedProperty->agency->id, 'name' => $d->matchedProperty->agency->name]
                            : null,
                    ])->values()->all()
                    : [],
                'review' => $review ? [
                    'id' => $review->id,
                    'rating' => $review->rating,
                    'title' => $review->title,
                    'content' => $review->content,
                    'created_at' => $this->wire($review->created_at),
                    'target' => $this->target($review),
                    'author' => $this->person($users->get((int) $review->author_id)),
                    'eligibility' => $review->context_type !== null ? [
                        'context_type' => Str::snake(class_basename($review->context_type)),
                        'context_label' => $contextLabels[$review->id] ?? null,
                    ] : null,
                    'reports' => $reviewReports,
                ] : null,
            ];
        })->values();
    }

    /** @return array<string,mixed> */
    private function property(Property $property, bool $isPublic): array
    {
        $address = $property->address;
        $watermark = fn () => $property->requiresWatermark();

        return [
            'id' => $property->id,
            'title' => $property->title,
            'reference' => $property->reference_number,
            'type' => $this->enum($property->type),
            'transaction' => $this->enum($property->contract_type),
            'price' => $property->price !== null ? (float) $property->price : null,
            'currency' => $this->enum($property->currency),
            'rent_period' => $this->enum($property->rent_period),
            'surface' => $property->area !== null ? (float) $property->area : null,
            'address_line' => $address?->street ?: $address?->label,
            'city' => $address?->city,
            'neighborhood' => $address?->neighborhood,
            'description_excerpt' => $property->description !== null
                ? Str::limit(trim(strip_tags((string) $property->description)), self::EXCERPT_MAX, '…')
                : null,
            'photos' => $property->getMedia('photos')->take(self::PHOTOS_MAX)->map(fn (Media $media): array => [
                'url' => PublicPhotoUrl::upTo($media, 'preview', $watermark),
                'thumb_url' => PublicPhotoUrl::upTo($media, 'thumbnail', $watermark),
            ])->values()->all(),
            'is_public' => $isPublic,
            // « Voir sur le site ↗ » : seulement pour un bien en ligne.
            'public_slug' => $isPublic ? $property->slug : null,
            'platform_hold_at' => $this->wire($property->platform_hold_at),
        ];
    }

    /** @return array{type:string|null,id:int,label:string|null} */
    private function target(Review $review): array
    {
        $target = $review->reviewable;
        $label = match (true) {
            $target instanceof Property => $target->title,
            $target instanceof Agency => $target->name,
            $target instanceof User => $target->nameWithoutContact(),
            $target instanceof ServiceProviderProfile => $target->user?->nameWithoutContact(),
            default => null,
        };

        return [
            'type' => self::TARGET_TYPES[$review->reviewable_type] ?? null,
            'id' => (int) $review->reviewable_id,
            'label' => $label,
        ];
    }

    /**
     * Les signalants d'un avis, lus dans `metadata.reports` (`user_id`, `fingerprint`, `reason`,
     * `reported_at`). `by_kind` : `agency` quand le signalant est du personnel de l'agence que l'avis
     * vise ; un anonyme est `by: null`. Un motif libre (route authentifiée, `max:500`) devient
     * `reason_code: other` et son texte passe dans `details`, tel quel.
     *
     * @param  Collection<int,User>  $users
     * @return list<array<string,mixed>>
     */
    private function reviewReports(Review $review, Collection $users): array
    {
        return collect($review->metadata['reports'] ?? [])->map(function (array $r) use ($review, $users): array {
            $user = isset($r['user_id']) ? $users->get((int) $r['user_id']) : null;
            $reason = (string) ($r['reason'] ?? '');
            $coded = in_array($reason, self::REVIEW_REPORT_REASONS, true);

            return [
                'by' => $this->person($user),
                'by_kind' => $user !== null && $review->agency_id !== null && $this->memberships->isStaffAt($user, (int) $review->agency_id)
                    ? 'agency'
                    : 'user',
                'reason_code' => $coded ? $reason : 'other',
                'details' => $coded || $reason === '' ? null : $reason,
                'at' => $this->wire(isset($r['reported_at']) ? Carbon::parse($r['reported_at']) : null),
            ];
        })->values()->all();
    }

    /**
     * Les faits qui rendent chaque avis suspect (ADR-0054 § 6), un code par fait.
     *
     * @param  list<int>  $reviewIds
     * @return array<int,list<string>>
     */
    private function suspiciousSignals(array $reviewIds): array
    {
        if ($reviewIds === []) {
            return [];
        }

        $query = DB::table('reviews as r')->select('r.id')->whereIn('r.id', $reviewIds);
        foreach (UnifiedModerationService::SUSPICIOUS_SIGNALS as $code => $sql) {
            $query->selectRaw("({$sql}) as {$code}");
        }

        return $query->get()->mapWithKeys(fn (object $row): array => [
            (int) $row->id => array_values(array_filter(
                array_keys(UnifiedModerationService::SUSPICIOUS_SIGNALS),
                fn (string $code): bool => (bool) $row->{$code},
            )),
        ])->all();
    }

    /**
     * Le libellé de la preuve d'éligibilité (ADR-0043 § 3) : le titre du bien de la visite, du bail,
     * de la réservation ou de l'intervention. Une donnée, jamais une phrase.
     *
     * @param  Collection<int,Review>  $reviews
     * @return array<int,string|null>
     */
    private function contextLabels(Collection $reviews): array
    {
        $propertyIdOf = fn (Review $r): ?int => ($id = $r->context?->getAttribute('property_id')) !== null ? (int) $id : null;
        $titles = Property::withTrashed()
            ->whereIn('id', $reviews->map($propertyIdOf)->filter()->unique()->values())
            ->pluck('title', 'id');

        return $reviews->mapWithKeys(fn (Review $r): array => [
            $r->id => ($pid = $propertyIdOf($r)) !== null ? $titles->get($pid) : null,
        ])->all();
    }

    /** @return array{id:int,name:string}|null */
    private function person(?User $user): ?array
    {
        return $user === null ? null : ['id' => $user->id, 'name' => $user->nameWithoutContact()];
    }

    private function enum(mixed $value): mixed
    {
        return $value instanceof BackedEnum ? $value->value : $value;
    }

    private function wire(?DateTimeInterface $date): ?string
    {
        return BaseResource::instantOnWire($date);
    }
}
