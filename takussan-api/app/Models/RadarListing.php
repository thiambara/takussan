<?php

namespace App\Models;

use App\Http\Filters\ExactIdentifierFilter;
use App\Models\Bases\AbstractModel;
use App\Models\Enums\RadarListingStage;
use App\Models\Enums\RadarSourceKind;
use App\Models\Enums\RadarSourceSite;
use App\Services\Radar\Observatory\RadarGoneSources;
use App\Support\CaseInsensitive;
use App\Support\Http\ParametreUnique;
use App\Support\RadarPhone;
use App\Support\RadarSimilarityText;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\QueryBuilder\AllowedFilter;

/**
 * TCK-2386 (ADR-0077 §1, §9) — une annonce collectée hors du catalogue. Elle ne devient un bien que
 * sur l'accord prouvé de son annonceur (`property_id`). Les captures d'écran vivent dans la
 * collection `radar_captures`, sur le disque PRIVÉ par défaut (ADR-0029) : elles portent des
 * données personnelles et s'effacent avec l'annonce, à `purge_at`. La réserve de photos de la
 * publication (`radar_photos`, TCK-2389) est sur le même disque.
 */
class RadarListing extends AbstractModel implements HasMedia
{
    use HasFactory, InteractsWithMedia;

    protected $fillable = [
        'radar_advertiser_id', 'source_kind', 'source_site', 'source_url', 'raw_text', 'photo_urls',
        'content_fingerprint', 'extracted', 'matches', 'stage', 'stage_reason', 'extraction_attempts',
        'extracted_at', 'property_id', 'captured_by', 'purge_at',
        'source_photo_hashes', 'duplicate_of_listing_id', 'duplicate_of_property_id', 'photo_preparation',
        // TCK-2392 — la collecte et la fusion automatique.
        'discovered_by_run_id', 'merged_at', 'merge_checked_at', 'similarity_text',
        // TCK-2465 — ce que la page dit en clair, lu par l'adaptateur du site (ou ses seuls numéros, à défaut).
        'source_fields',
        // TCK-2467 — le `<lastmod>` du sitemap à la dernière lecture de la page (`RefreshRadarListing`).
        'source_lastmod',
    ];

    protected $casts = [
        'stage' => RadarListingStage::class,
        'source_kind' => RadarSourceKind::class,
        'source_site' => RadarSourceSite::class,
        'extracted' => 'array',
        'photo_urls' => 'array',
        'matches' => 'array',
        'source_photo_hashes' => 'array',
        'photo_preparation' => 'array',
        'source_fields' => 'array',
        'duplicate_of_listing_id' => 'integer',
        'duplicate_of_property_id' => 'integer',
        'extraction_attempts' => 'integer',
        'extracted_at' => 'datetime',
        'purge_at' => 'datetime',
        'discovered_by_run_id' => 'integer',
        'merged_at' => 'datetime',
        'merge_checked_at' => 'datetime',
        // TCK-2393 — la disparition constatée de la source (`RadarSourceWatch`).
        'source_gone_at' => 'datetime',
        'source_gone_run_id' => 'integer',
        // TCK-2467 — le `<lastmod>` du sitemap à la dernière lecture de la page.
        'source_lastmod' => 'datetime',
        // TCK-2432 — la question au titulaire du bien, et la proposition de retrait (`RadarAvailabilityCheck`).
        'availability_asked_at' => 'datetime',
        'availability_answered_at' => 'datetime',
        'availability_answered_by_id' => 'integer',
        'withdrawal_proposed_at' => 'datetime',
    ];

    // TCK-3064 — `discovered_by_run_id` : les annonces neuves d'un passage (identifiant : 400 sur une valeur non entière).
    protected static array $requestFilterable = ['stage', 'source_site', 'radar_advertiser_id', 'discovered_by_run_id'];

    // TCK-3064 — `source_gone_at` : l'ordre de la file des sources disparues.
    protected static array $requestSortable = ['created_at', 'stage', 'source_gone_at'];

    // `raw_text` est lisible : la fiche de l'opérateur en a besoin. La liste du front ne le demande simplement pas.
    protected static array $queryFields = [
        'id', 'radar_advertiser_id', 'source_kind', 'source_site', 'source_url', 'raw_text', 'photo_urls',
        'content_fingerprint', 'extracted', 'matches', 'stage', 'stage_reason', 'extraction_attempts',
        'extracted_at', 'property_id', 'captured_by', 'purge_at', 'source_photo_hashes', 'duplicate_of_listing_id',
        'duplicate_of_property_id', 'photo_preparation', 'created_at', 'updated_at',
        // TCK-2392 — `similarity_text` n'est pas lisible : c'est une donnée de calcul, pas d'affichage.
        'discovered_by_run_id', 'merged_at',
        // TCK-2393 — la disparition constatée de la source.
        'source_gone_at', 'source_gone_run_id',
        // TCK-2465 — ce que la page dit en clair (fiche de l'opérateur).
        'source_fields',
        // TCK-2467 — la date de modification de la source, selon son sitemap.
        'source_lastmod',
    ];

    // Seul l'annonceur se charge par `include=` : la ressource ne rend que lui. Sous un sparse
    // fieldset, `fields[radar_listings]` doit alors lire `radar_advertiser_id`, sinon la relation
    // se résout à null.
    protected static array $requestLoadable = ['advertiser'];

    /**
     * `filter[advertiser_id]` : le nom que lit la console, alias de la colonne `radar_advertiser_id`.
     *
     * TCK-3064 — `filter[search]` : le titre lu, le quartier lu (repli de casse, piège n° 9), ou un numéro écrit comme on veut
     * (`RadarPhone::canonical()`) : égal à celui de l'annonceur ou à un numéro retenu par la lecture (`extracted.phones`).
     * Une annonce purgée n'a plus de numéro : elle ne se retrouve pas par celui de son annonceur. `filter[target_id]` : les
     * annonces liées à la cible ; `filter[source_gone]=1` : la file des sources disparues de biens encore publics.
     */
    protected static function customQueryFilters(): array
    {
        return [
            AllowedFilter::custom('advertiser_id', new ExactIdentifierFilter, 'radar_advertiser_id'),
            AllowedFilter::callback('search', function (Builder $query, mixed $value): void {
                $text = trim(ParametreUnique::valeur($value) ?? '');
                if ($text === '') {
                    return;
                }
                $e164 = RadarPhone::canonical($text);
                $motif = '%'.addcslashes(CaseInsensitive::fold($text), '\\%_').'%';
                // TCK-3066 — le numéro de l'annonce (« 1039 », « n° 1039 ») : le doublon se cherche par lui.
                $numero = preg_match('/^(?:n\s*[°o]\.?\s*)?(\d{1,9})$/iu', $text, $lu) === 1 ? (int) $lu[1] : null;

                $query->where(function (Builder $inner) use ($e164, $motif, $numero): void {
                    $inner->whereRaw(CaseInsensitive::sqlCheminJson('radar_listings.extracted', 'title', 'value').' like ?', [$motif])
                        ->orWhereRaw(CaseInsensitive::sqlCheminJson('radar_listings.extracted', 'neighborhood', 'value').' like ?', [$motif]);
                    if ($numero !== null) {
                        $inner->orWhere('radar_listings.id', $numero);
                    }
                    if ($e164 !== null) {
                        $inner->orWhere(fn (Builder $phone) => $phone
                            ->where('radar_listings.stage', '!=', RadarListingStage::Purged->value)
                            ->where(fn (Builder $either) => $either
                                ->whereIn('radar_listings.radar_advertiser_id', RadarAdvertiser::query()->select('id')->where('phone', $e164))
                                ->orWhereRaw("radar_listings.extracted->'phones' @> ?::jsonb", [json_encode([$e164])])));
                    }
                });
            })->delimiter(''),
            AllowedFilter::callback('target_id', function (Builder $query, mixed $value): void {
                ExactIdentifierFilter::exiger($value, 'target_id');
                $query->whereIn('radar_listings.id', DB::table('radar_listing_target')
                    ->select('radar_listing_id')
                    ->where('radar_target_id', (int) ParametreUnique::valeur($value)));
            })->delimiter(''),
            AllowedFilter::callback('source_gone', function (Builder $query, mixed $value): void {
                if (filter_var(ParametreUnique::valeur($value), FILTER_VALIDATE_BOOLEAN)) {
                    $query->sourceGoneOnline();
                }
            })->delimiter(''),
        ];
    }

    /** TCK-3064 (décision 6a) — la source a disparu et l'annonce représente un bien encore public ({@see RadarGoneSources}). */
    public function scopeSourceGoneOnline(Builder $query): Builder
    {
        return $query->whereIn($query->qualifyColumn('id'), RadarGoneSources::online()->select('l.id'));
    }

    /** ADR-0077 §9 — posé à la création : collecte + 90 jours, sauf date explicite. */
    protected static function booted(): void
    {
        static::creating(function (self $listing): void {
            $listing->purge_at ??= now()->addDays((int) config('radar.purge_after_days', 90));
        });
        // TCK-2392 — le texte du quatrième signal suit la lecture : recalculé quand elle change, vidé avec elle (purge).
        static::saving(function (self $listing): void {
            if ($listing->isDirty(['extracted', 'raw_text'])) {
                $listing->similarity_text = RadarSimilarityText::of($listing->extracted, $listing->raw_text);
            }
        });
    }

    public function registerMediaCollections(): void
    {
        // Aucun `useDisk()` : la collection tombe sur le disque par défaut, PRIVÉ (ADR-0029 §3).
        $this->addMediaCollection('radar_captures');
        // TCK-2389 — la réserve de photos de la publication : lues après l'accord ou déposées, réencodées.
        $this->addMediaCollection('radar_photos');
    }

    public function advertiser(): BelongsTo
    {
        return $this->belongsTo(RadarAdvertiser::class, 'radar_advertiser_id');
    }

    /** Nommée `capturer` et non `capturedBy` : la colonne `captured_by` ferait écraser l'identifiant à la sérialisation. */
    public function capturer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'captured_by');
    }

    /** TCK-2388 — les messages de démarchage qui couvrent cette annonce. */
    public function outreaches(): BelongsToMany
    {
        return $this->belongsToMany(RadarOutreach::class, 'radar_outreach_listing');
    }

    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    /** TCK-2392 — les instantanés datés de cette annonce, du plus ancien au plus récent. */
    public function snapshots(): HasMany
    {
        return $this->hasMany(RadarListingSnapshot::class)->orderBy('first_seen_at')->orderBy('id');
    }

    /** TCK-2392 — le passage de collecte qui l'a trouvée ; null pour une saisie d'opérateur. */
    public function discoveredBy(): BelongsTo
    {
        return $this->belongsTo(RadarCrawlRun::class, 'discovered_by_run_id');
    }

    /** TCK-2468 (ADR-0087 §5) — les cibles dont elle remplit les critères, posées après l'extraction ou la relecture. */
    public function targets(): BelongsToMany
    {
        return $this->belongsToMany(RadarTarget::class, 'radar_listing_target')->withPivot('matched_at');
    }

    /** TCK-2392 — les annonces marquées doublon de celle-ci : avec elle, les provenances de la fiche. */
    public function duplicates(): HasMany
    {
        return $this->hasMany(self::class, 'duplicate_of_listing_id');
    }

    /** TCK-2387 — l'annonce collectée dont celle-ci est le doublon. */
    public function duplicateOfListing(): BelongsTo
    {
        return $this->belongsTo(self::class, 'duplicate_of_listing_id');
    }

    /** TCK-2387 — le bien du catalogue dont cette annonce est le doublon. */
    public function duplicateOfProperty(): BelongsTo
    {
        return $this->belongsTo(Property::class, 'duplicate_of_property_id');
    }

    /**
     * TCK-2387 — le calcul des empreintes des photos source a-t-il lieu d'être : une annonce-URL lue
     * (`extracted` ou `reviewed`). Le job la teste, et tout ce qui le met en file : un job refusé rend
     * son verrou d'unicité sans rien écrire, et chaque ouverture de la fiche en remettrait un autre.
     */
    public function fingerprintable(): bool
    {
        return $this->source_kind === RadarSourceKind::Url
            && in_array($this->stage, [RadarListingStage::Extracted, RadarListingStage::Reviewed], true);
    }

    /**
     * TCK-2387 — où en est le calcul des empreintes des photos source. `none` : rien à calculer (pas une
     * URL, ou pas de photo), ou rien qui se calculera jamais (voir ci-dessous) ; `pending` : une URL de
     * moins que prévu a été tentée (`null` : jamais calculé) ; `done` : toutes tentées, réussies ou non.
     * Le total est borné par `max_per_listing`.
     *
     * Un compte incomplet n'est `pending` que si le travail peut encore se faire : une annonce `captured`
     * (l'extraction, qui le met en file, n'a pas fini) ou une annonce lue ({@see fingerprintable()}).
     * Échec d'extraction, STOP, écart, doublon, démarchage : plus personne n'achèvera le compte, et `pending`
     * ferait rappeler la route des rapprochements toutes les 10 s (le matcher à chaque fois) sous un compteur
     * qui promet un travail qui n'aura pas lieu. Un compte COMPLET reste `done`, quelle que soit l'étape.
     *
     * @return array{status: 'none'|'pending'|'done', total: int, done: int}
     */
    public function photoFingerprintStatus(): array
    {
        if ($this->source_kind !== RadarSourceKind::Url || ($this->photo_urls ?? []) === []) {
            return ['status' => 'none', 'total' => 0, 'done' => 0];
        }
        $total = min(count($this->photo_urls), (int) config('radar.photos.max_per_listing'));
        $done = count($this->source_photo_hashes ?? []);

        if ($done < $total && $this->stage !== RadarListingStage::Captured && ! $this->fingerprintable()) {
            return ['status' => 'none', 'total' => 0, 'done' => 0];
        }

        return ['status' => $done >= $total ? 'done' : 'pending', 'total' => $total, 'done' => min($done, $total)];
    }

    /**
     * TCK-2389 — la préparation de la réserve de photos a-t-elle lieu d'être : une annonce-URL dont l'accord
     * est confirmé (`consented`). Le job la teste, et tout ce qui le met en file.
     */
    public function photoPreparable(): bool
    {
        return $this->source_kind === RadarSourceKind::Url && $this->stage === RadarListingStage::Consented;
    }

    /**
     * TCK-2389 — les URL de photo à tenter : celles de `photo_urls`, sans doublon, les
     * `radar.photos.max_per_listing` premières. Le total de {@see photoPreparationStatus()} et ce que le job lit.
     *
     * @return list<string>
     */
    public function preparableUrls(): array
    {
        $urls = array_values(array_unique(array_filter((array) ($this->photo_urls ?? []), 'is_string')));

        return array_slice($urls, 0, (int) config('radar.photos.max_per_listing'));
    }

    /**
     * TCK-2389 — les éléments de `photo_preparation` dans l'ordre de {@see preparableUrls()} (celui de `photo_urls`, la première
     * photo de la source en tête), à chaque écriture : une URL retentée après une relance reprend sa place. Un élément dont
     * l'URL n'y est plus passe en dernier, dans son ordre d'arrivée.
     *
     * @param  list<array<string, mixed>>  $elements
     * @return list<array<string, mixed>>
     */
    public function inSourceOrder(array $elements): array
    {
        $rank = array_flip($this->preparableUrls());
        $indexed = array_map(null, array_keys($elements), $elements);
        usort($indexed, fn (array $a, array $b) => [$rank[$a[1]['url'] ?? null] ?? PHP_INT_MAX, $a[0]] <=> [$rank[$b[1]['url'] ?? null] ?? PHP_INT_MAX, $b[0]]);

        return array_values(array_column($indexed, 1));
    }

    /**
     * TCK-2389 — où en est la préparation de la réserve. `none` : rien à préparer (pas une URL, pas de photo), ou
     * rien qui se préparera (l'annonce n'est pas — ou plus — `consented` et le compte est incomplet) ; `pending` :
     * annonce `consented` et il reste des URL à tenter ; `done` : toutes tentées, réussies ou non. Un compte COMPLET
     * reste `done`, quelle que soit l'étape. Seules comptent les URL encore dans {@see preparableUrls()}.
     *
     * @return array{status: 'none'|'pending'|'done', total: int, done: int}
     */
    public function photoPreparationStatus(): array
    {
        $urls = $this->preparableUrls();
        if ($this->source_kind !== RadarSourceKind::Url || $urls === []) {
            return ['status' => 'none', 'total' => 0, 'done' => 0];
        }
        $total = count($urls);
        $done = count(array_intersect($urls, array_column((array) ($this->photo_preparation ?? []), 'url')));

        if ($done < $total && ! $this->photoPreparable()) {
            return ['status' => 'none', 'total' => 0, 'done' => 0];
        }

        return ['status' => $done >= $total ? 'done' : 'pending', 'total' => $total, 'done' => $done];
    }
}
