<?php

namespace App\Services\Audit;

use App\Models\Activity;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\PlatformProfile;
use App\Models\Property;
use App\Models\User;
use App\Support\Audit\PropertyRedactor;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * TCK-4018 (ADR-0044, amendement « ce que l'agence lit au journal », points 1 et 2) — ce qu'une agence lit
 * d'une ligne de son journal, en un seul endroit pour la liste, l'historique d'un objet et l'export.
 *
 * D'un geste de la plateforme, elle lit la ligne, le nom de l'opérateur et le motif CODÉ ; ni son adresse, ni le texte
 * libre du motif. L'inverse se déclare : {@see self::MOTIFS_TRANSMIS} nomme les seuls motifs que l'écran de la
 * console annonce transmis à l'agence. La règle vaut à la lecture : aucune ligne n'est réécrite.
 *
 * Est un geste de la plateforme un événement de la console ({@see self::estUnEvenementDeLaConsole()}), ou toute ligne
 * dont l'auteur porte — ou a porté — un `PlatformProfile`. ⚠ La ligne ne dit pas de quelle surface elle vient :
 * l'opérateur qui est AUSSI membre de l'agence voit donc le motif de ses gestes de `/app` retenu. Le doute retient.
 *
 * La console ne passe jamais par ici : elle lit tout.
 */
final class LectureDeLAgence
{
    /**
     * Les motifs que l'écran annonce à l'opérateur comme lus par l'agence : événement → clés servies.
     *
     * @var array<string, list<string>>
     */
    public const MOTIFS_TRANSMIS = [
        'super_admin_agency_suspended' => ['reason'],   // « Motif (transmis aux admins de l'agence) »
        'super_admin_agency_reinstated' => ['reason'],  // idem
        'kyc_rejected' => ['reason'],                   // « L'agence recevra ce motif par e-mail et dans son espace »
        'kyc_reopened' => ['reason'],                   // « L'agence recevra ce motif et pourra corriger ses pièces »
        'property.rejected' => ['rejection_reason'],    // écrit pour l'auteur du bien (point 1)
    ];

    /** @var list<string> les gestes que seule la plateforme fait, sans le préfixe `super_admin_` */
    private const EVENEMENTS_DE_LA_CONSOLE = ['property.withdrawn', 'property.report_resolved', 'property.duplicate_resolved'];

    /** @var list<string> le dernier segment d'une clé de texte libre ; `reason_code` finit par `code` et reste servi */
    private const TEXTES_LIBRES = ['reason', 'reasons', 'motif', 'note', 'notes', 'comment', 'precision', 'justification'];

    /** @var array<int, true> */
    private array $operateurs;

    /** @var array<string, bool> */
    private array $membres = [];

    /** @param  Collection<int, Activity>  $lignes  les lignes à lire : leurs auteurs se jugent en une requête */
    public function __construct(Collection $lignes)
    {
        $auteurs = $lignes->filter(fn (Activity $l): bool => $l->causer_type === (new User)->getMorphClass())
            ->pluck('causer_id')->filter()->unique()->values();
        // `withTrashed` et sans filtre sur `revoked_at` : un opérateur parti reste l'opérateur de ses gestes.
        $this->operateurs = $auteurs->isEmpty() ? [] : PlatformProfile::withTrashed()
            ->whereIn('user_id', $auteurs)->pluck('user_id')
            ->mapWithKeys(fn ($id): array => [(int) $id => true])->all();
    }

    public function estUnGesteDeLaPlateforme(Activity $ligne): bool
    {
        return self::estUnEvenementDeLaConsole($ligne->event)
            || ($ligne->causer_type === (new User)->getMorphClass() && isset($this->operateurs[(int) $ligne->causer_id]));
    }

    public static function estUnEvenementDeLaConsole(?string $event): bool
    {
        return $event !== null && (str_starts_with($event, 'super_admin_') || in_array($event, self::EVENEMENTS_DE_LA_CONSOLE, true));
    }

    /** L'adresse de l'auteur : celle d'un opérateur se tait, sauf s'il est membre de l'agence de la ligne. */
    public function adresse(Activity $ligne): ?string
    {
        $auteur = $ligne->causer;

        return $auteur === null || ($this->estUnGesteDeLaPlateforme($ligne) && ! $this->estMembre($auteur, $ligne->agency_id))
            ? null
            : ($auteur->email ?? null);
    }

    /** `properties`, expurgé, sans le motif retenu. */
    public function properties(Activity $ligne): mixed
    {
        return $this->sansMotifRetenu($ligne, PropertyRedactor::redact($ligne->properties, $ligne->subject_type), self::MOTIFS_TRANSMIS[$ligne->event ?? ''] ?? []);
    }

    /** `attribute_changes`, expurgé, sans le motif retenu : un avant/après n'annonce jamais de motif transmis. */
    public function attributeChanges(Activity $ligne): mixed
    {
        return $this->sansMotifRetenu($ligne, PropertyRedactor::redact($ligne->attribute_changes, $ligne->subject_type), []);
    }

    /** @param  list<string>  $transmis */
    private function sansMotifRetenu(Activity $ligne, mixed $contenu, array $transmis): mixed
    {
        if (! is_array($contenu)) {
            return $contenu;
        }
        if ($this->estUnGesteDeLaPlateforme($ligne)) {
            return array_intersect_key($contenu, array_flip($transmis)) + self::retirer($contenu, self::estUnTexteLibre(...));
        }

        // TCK-4020 (P348.01) — l'avant/après d'un bien, écrit par un membre (renvoi pour validation, copie), porte la
        // précision d'un retrait. Le motif d'un refus se lit sur sa propre ligne, `property.rejected`.
        if ($ligne->subject_type === (new Property)->getMorphClass() && (isset($contenu['attributes']) || isset($contenu['old']))) {
            return self::retirer($contenu, fn (string $cle): bool => $cle === 'rejection_reason');
        }

        return $contenu;
    }

    /**
     * @param  array<mixed>  $contenu
     * @param  callable(string): bool  $aRetirer
     * @return array<mixed>
     */
    private static function retirer(array $contenu, callable $aRetirer): array
    {
        $reste = [];
        foreach ($contenu as $cle => $valeur) {
            if (is_string($cle) && $aRetirer($cle)) {
                continue;
            }
            $reste[$cle] = is_array($valeur) ? self::retirer($valeur, $aRetirer) : $valeur;
        }

        return $reste;
    }

    private static function estUnTexteLibre(string $cle): bool
    {
        return in_array(Str::afterLast(Str::snake($cle), '_'), self::TEXTES_LIBRES, true);
    }

    private function estMembre(mixed $auteur, ?int $agence): bool
    {
        if (! $auteur instanceof User || $agence === null) {
            return false;
        }

        return $this->membres[$auteur->id.':'.$agence] ??= $auteur->hasProfileAt($agence, AgencyAdminProfile::class)
            || $auteur->hasProfileAt($agence, AgentProfile::class)
            || $auteur->hasProfileAt($agence, OwnerProfile::class);
    }
}
