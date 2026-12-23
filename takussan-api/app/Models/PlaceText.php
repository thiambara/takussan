<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use LogicException;

/**
 * TCK-3026 (ADR-0141 § 5) — le texte éditorial d'un lieu (ville ou quartier du référentiel), dans
 * une langue. Rédigé par l'IA, publié seulement après relecture par une personne nommée.
 *
 * ⚠ **Les alias `geo_city` / `geo_neighborhood` sont PROPRES à ce modèle**, pas une morph map
 * globale : le dépôt n'en déclare aucune, et en déclarer une changerait le `getMorphClass()` de
 * `GeoNeighborhood` partout — `media.model_type` de ses photos (ADR-0109) et le journal compris —,
 * rendant introuvables les lignes déjà écrites sous le nom de classe. La résolution passe par
 * {@see self::getActualClassNameForMorph()} (chargement paresseux de `place`) ; le chargement
 * anticipé (`with('place')`) n'est PAS pris en charge, Laravel l'y résolvant par `Model::`.
 *
 * **Publié ⇒ relu** : {@see self::booted()} refuse toute écriture qui porte `published_at` sans
 * `reviewed_by_id` ; la base refuse `published_at` sans `reviewed_at` (cf. la migration).
 */
class PlaceText extends AbstractModel
{
    use HasFactory;

    public const TYPE_CITY = 'geo_city';

    public const TYPE_NEIGHBORHOOD = 'geo_neighborhood';

    /** @var array<string, class-string<Model>> */
    public const TYPES = [
        self::TYPE_CITY => GeoCity::class,
        self::TYPE_NEIGHBORHOOD => GeoNeighborhood::class,
    ];

    /** Les langues écrites. Pas de `wo` tant que le wolof est en pause (décision du 2026-10-16). */
    public const LOCALES = ['fr', 'en'];

    /** La langue de repli : `wo`, et toute langue sans texte, reçoivent le texte `fr`. */
    public const LOCALE_REPLI = 'fr';

    /** La signature de la rédaction, par langue : celle d'un brouillon de l'IA tant que personne n'en pose une autre. */
    public const SIGNATURE_DE_LA_REDACTION = ['fr' => 'Rédaction Takussan', 'en' => 'Takussan editorial team'];

    protected $fillable = [
        'place_type', 'place_id', 'locale', 'intro', 'body', 'author_name',
        'reviewed_by_id', 'reviewed_at', 'published_at',
    ];

    protected $casts = [
        'reviewed_at' => 'datetime',
        'published_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::saving(function (self $texte) {
            if ($texte->published_at !== null && $texte->reviewed_by_id === null) {
                throw new LogicException('place_text.publication_requires_reviewer');
            }
            if (! array_key_exists((string) $texte->place_type, self::TYPES)) {
                throw new LogicException('place_text.unknown_place_type');
            }
        });
    }

    /** L'alias de `place_type` d'un lieu du référentiel. */
    public static function typeDe(GeoCity|GeoNeighborhood $lieu): string
    {
        return $lieu instanceof GeoCity ? self::TYPE_CITY : self::TYPE_NEIGHBORHOOD;
    }

    /** @param  string  $class */
    public static function getActualClassNameForMorph($class)
    {
        return self::TYPES[$class] ?? parent::getActualClassNameForMorph($class);
    }

    public function place(): MorphTo
    {
        return $this->morphTo();
    }

    public function reviewedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by_id');
    }

    /**
     * LE prédicat « servi au public » : un texte publié. Un brouillon (`published_at` nul) n'est
     * jamais servi — ni rendu, ni compté pour l'indexation, ni daté dans le sitemap.
     *
     * @param  Builder<PlaceText>  $query
     * @return Builder<PlaceText>
     */
    public function scopePublie(Builder $query): Builder
    {
        return $query->whereNotNull($query->qualifyColumn('published_at'));
    }

    /**
     * @param  Builder<PlaceText>  $query
     * @return Builder<PlaceText>
     */
    public function scopeDuLieu(Builder $query, GeoCity|GeoNeighborhood $lieu): Builder
    {
        return $query->where('place_type', self::typeDe($lieu))->where('place_id', $lieu->getKey());
    }

    /** TCK-3132 — la rédaction signe-t-elle ce texte (une organisation), plutôt qu'une personne nommée ? */
    public function signeParLaRedaction(): bool
    {
        return in_array($this->author_name, self::SIGNATURE_DE_LA_REDACTION, true);
    }

    /** La langue d'écriture servie pour une langue d'interface : `wo` → `fr`. */
    public static function localeEcrite(string $locale): string
    {
        return in_array($locale, self::LOCALES, true) ? $locale : self::LOCALE_REPLI;
    }

    /**
     * Les langues d'écriture qui servent une langue d'interface, dans l'ordre : la sienne, puis le `fr`. LA règle
     * par langue, pour la page ({@see self::serviPour()}), le sitemap et les tuiles de la ville (TCK-3124).
     *
     * @return list<string>
     */
    public static function localesServant(string $locale): array
    {
        return array_values(array_unique([self::localeEcrite($locale), self::LOCALE_REPLI]));
    }

    /**
     * Le texte publié servi pour ce lieu dans cette langue : la langue elle-même, puis le `fr`.
     * `null` si aucun texte publié ne convient.
     */
    public static function serviPour(GeoCity|GeoNeighborhood $lieu, string $locale): ?self
    {
        $servant = self::localesServant($locale);
        $textes = self::query()->publie()->duLieu($lieu)
            ->whereIn('locale', $servant)
            ->with('reviewedBy:id,first_name,last_name')
            ->get()
            ->keyBy('locale');

        return $textes->get($servant[0]) ?? $textes->get(self::LOCALE_REPLI);
    }
}
