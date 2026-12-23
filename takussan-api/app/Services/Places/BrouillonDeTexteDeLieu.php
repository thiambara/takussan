<?php

namespace App\Services\Places;

use App\Ai\Usages\PlaceTextDraftUsage;
use App\Http\Requests\Admin\UpdatePlaceTextRequest;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\MarketIndexSnapshot;
use App\Models\PlaceText;
use App\Models\User;
use App\Rules\MarkdownRestreint;
use App\Services\Ai\AiGateway;
use App\Services\Ai\AiRequest;
use App\Services\Ai\Exceptions\AiRefused;
use App\Services\Ai\Exceptions\AiUnavailable;

/**
 * TCK-3027 (ADR-0141 § 5) — le brouillon du texte d'un lieu, rédigé par le socle IA (usage `places.texte`).
 *
 * **Il ne publie rien et n'écrit rien** : il rend `{intro, body}` ou lève une `ApiError`. C'est le contrôleur
 * qui l'enregistre, en BROUILLON (`published_at` nul). Un texte n'est servi qu'après `POST …/publish`.
 *
 * **L'entrée ne porte que des données du dépôt** ({@see self::entree()}) : le nom du lieu, sa ville, sa
 * région, et les compteurs d'annonces EN LIGNE
 * ({@see CompteursDuLieu}). Le prompt interdit d'écrire un fait qui n'y est pas.
 *
 * **Les prix** ({@see self::prixPublies()}, TCK-3032) : les cases PUBLIÉES du lieu dans le dernier instantané
 * servi de l'indice (`MarketIndexSnapshot::scopeServie()`, TCK-3031), jamais un calcul fait ici, jamais une case
 * sous le seuil. `null` quand le lieu n'a aucune case publiée ce mois-là. Le prompt v1 lit `prix` nul ou fourni.
 *
 * **La sortie du modèle est relue** avec les règles de la saisie (`UpdatePlaceTextRequest::regles()`) : le
 * mode strict n'est attesté sur aucun pilote pour cet agent. Une sortie qui ne passe pas n'est pas écrite
 * (422 `place_text.draft_invalid`) ; l'appel reste journalisé et compté par le socle.
 */
final class BrouillonDeTexteDeLieu
{
    public function __construct(
        private readonly AiGateway $passerelle,
        private readonly CompteursDuLieu $compteurs,
    ) {}

    /** @return array{intro: string, body: string} */
    public function rediger(GeoCity|GeoNeighborhood $lieu, string $locale, User $par): array
    {
        try {
            $resultat = $this->passerelle->run(new AiRequest(
                PlaceTextDraftUsage::KEY,
                (string) json_encode($this->entree($lieu, $locale), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
                actor: $par,
                subject: $lieu,
            ));
        } catch (AiRefused) {
            abort_code(503, 'place_text.draft_refused');
        } catch (AiUnavailable) {
            abort_code(503, 'place_text.draft_unavailable');
        }

        $sortie = $resultat->structured ?? [];
        $intro = is_string($sortie['intro'] ?? null) ? trim($sortie['intro']) : '';
        $body = is_string($sortie['body'] ?? null) ? trim($sortie['body']) : '';

        abort_code_if(! self::sortieAdmise($intro, $body), 422, 'place_text.draft_invalid');

        return ['intro' => $intro, 'body' => $body];
    }

    /** Les règles de `UpdatePlaceTextRequest`, rejouées sans validateur sur la sortie du modèle. */
    public static function sortieAdmise(string $intro, string $body): bool
    {
        return $intro !== ''
            && mb_strlen($intro) <= UpdatePlaceTextRequest::INTRO_MAX
            && $body !== ''
            && mb_strlen($body) <= UpdatePlaceTextRequest::BODY_MAX
            && MarkdownRestreint::motifDeRefus($body) === null;
    }

    /**
     * Ce que le modèle reçoit — et RIEN d'autre (épinglé par `AdminPlaceTextTest`).
     *
     * @return array<string, mixed>
     */
    public function entree(GeoCity|GeoNeighborhood $lieu, string $locale): array
    {
        $estVille = $lieu instanceof GeoCity;
        $ville = $estVille ? $lieu : $lieu->city;
        $ville->loadMissing('region');
        $compteurs = $this->compteurs->du($lieu);

        return [
            'langue' => $locale,
            'lieu' => [
                'type' => $estVille ? 'city' : 'neighborhood',
                'nom' => $lieu->name,
                'ville' => $estVille ? null : $ville->name,
                'region' => $ville->region?->name,
            ],
            'annonces_en_ligne' => [
                'total' => $compteurs['total'],
                'par_contrat' => $compteurs['contracts'],
            ],
            'prix' => $this->prixPublies($lieu),
        ];
    }

    /**
     * TCK-3032 — les prix médians PUBLIÉS de l'indice (TCK-3031, ADR-0141 § 3) pour ce lieu.
     *
     * Le mois est celui que sert `GET /api/public/market-index` (`PublicMarketIndexController::index`) :
     * la dernière période SERVIE de l'indice, toutes places confondues, et sa version de méthode. Le
     * brouillon ne cite donc jamais un chiffre que le bloc de l'indice de la page ne montre pas : un lieu
     * passé sous le seuil ce mois-ci n'a pas de prix, jamais celui d'un mois plus ancien présenté comme
     * courant. Seules les cases servies au public entrent ({@see MarketIndexSnapshot::scopeServie()}) —
     * jamais le chiffre ni la taille d'échantillon d'une case sous le seuil.
     *
     * @return array<string, mixed>|null
     */
    private function prixPublies(GeoCity|GeoNeighborhood $lieu): ?array
    {
        $periode = MarketIndexSnapshot::query()->servie()->max('period');
        if ($periode === null) {
            return null;
        }
        $version = MarketIndexSnapshot::query()->servie()->whereDate('period', $periode)->max('method_version');

        $cases = MarketIndexSnapshot::query()->servie()
            ->where('place_type', PlaceText::typeDe($lieu))
            ->where('place_id', $lieu->getKey())
            ->whereDate('period', $periode)
            ->where('method_version', $version)
            ->orderBy('contract')->orderBy('type_group')->orderByRaw('bedrooms NULLS FIRST')->orderBy('metric')
            ->get();
        if ($cases->isEmpty()) {
            return null;
        }

        return [
            'source' => 'Indice Takussan — prix demandés médians, pas des prix de transaction',
            'periode' => substr((string) $periode, 0, 7),
            'devise' => 'XOF',
            'cases' => $cases->map(fn (MarketIndexSnapshot $c) => [
                'contrat' => $c->contract,
                'type' => $c->type_group,
                'chambres' => $c->bedrooms,
                'mesure' => $c->metric,
                'mediane' => (int) round((float) $c->median),
                'annonces' => $c->sample_size,
            ])->values()->all(),
        ];
    }
}
