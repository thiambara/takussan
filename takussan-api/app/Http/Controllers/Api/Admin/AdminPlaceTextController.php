<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Admin\PublishPlaceTextRequest;
use App\Http\Requests\Admin\UpdatePlaceTextRequest;
use App\Http\Resources\Api\Admin\AdminPlaceTextResource;
use App\Jobs\Places\NotifierLaPageDuLieu;
use App\Models\Enums\ReferentialStatus;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\PlaceText;
use App\Models\User;
use App\Services\Places\BrouillonDeTexteDeLieu;
use App\Services\Places\SlugPublicDeLieu;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3027 (ADR-0141 § 5) — les textes d'un lieu dans la console super-admin : lire, enregistrer, faire
 * rédiger un brouillon par l'IA, publier en signant, dépublier. `super_admin` seul (`routes/api/admin-places.php`,
 * refus par défaut d'`EnsureSuperAdmin` : aucun `platform-can`), comme la photo du quartier (ADR-0109).
 *
 * **Publié ⇒ relu, et relu ⇒ ce texte-là.** Il n'y a qu'une ligne par (lieu, langue) : toute écriture du
 * CONTENU (`update`, `draft`) remet la ligne en brouillon — `published_at`, `reviewed_by_id` et
 * `reviewed_at` à nul — sans quoi un texte modifié serait servi sous la signature de qui a relu l'ancien.
 * Seul `publish` pose la publication, au nom de l'APPELANT, et c'est le seul chemin.
 *
 * Publier et dépublier s'écrivent au journal (`activity('Admin')`), comme le retour en brouillon d'un texte
 * publié ; chacun de ces changements visibles notifie IndexNow ({@see NotifierLaPageDuLieu}).
 *
 * Un quartier en attente, refusé ou fusionné n'a pas de page : 422 `place_text.place_not_eligible`.
 */
class AdminPlaceTextController extends Controller
{
    /** La signature d'un brouillon de l'IA tant que personne n'en a posé une autre. */
    public const SIGNATURE_PAR_DEFAUT = ['fr' => 'Rédaction Takussan', 'en' => 'Takussan editorial team'];

    /** Le segment `{type}` de la route => l'alias `place_type`. */
    public const TYPES = ['city' => PlaceText::TYPE_CITY, 'neighborhood' => PlaceText::TYPE_NEIGHBORHOOD];

    public function __construct(
        private readonly SlugPublicDeLieu $slugs,
        private readonly BrouillonDeTexteDeLieu $brouillons,
    ) {}

    public function show(string $type, string $id, string $locale): JsonResponse
    {
        $lieu = $this->lieu($type, $id);

        return $this->reponse($lieu, $locale, $this->texte($lieu, $locale));
    }

    public function update(UpdatePlaceTextRequest $request, string $type, string $id, string $locale): JsonResponse
    {
        $lieu = $this->lieu($type, $id);
        $texte = $this->ecrireLeContenu($lieu, $locale, $request->validated(), $request->user());

        return $this->reponse($lieu, $locale, $texte);
    }

    public function draft(Request $request, string $type, string $id, string $locale): JsonResponse
    {
        $lieu = $this->lieu($type, $id);
        // L'appel au modèle se fait HORS transaction : il dure, et une erreur SQL n'a rien à y défaire.
        $redige = $this->brouillons->rediger($lieu, $locale, $request->user());
        $signature = $this->texte($lieu, $locale)?->author_name ?: self::SIGNATURE_PAR_DEFAUT[$locale];

        $texte = $this->ecrireLeContenu($lieu, $locale, $redige + ['author_name' => $signature], $request->user());

        return $this->reponse($lieu, $locale, $texte);
    }

    public function publish(PublishPlaceTextRequest $request, string $type, string $id, string $locale): JsonResponse
    {
        $lieu = $this->lieu($type, $id);
        $par = $request->user();
        $vu = $this->versionLue((string) $request->validated('updated_at'));

        $texte = DB::transaction(function () use ($lieu, $locale, $par, $vu): PlaceText {
            $texte = $this->texteVerrouille($lieu, $locale);
            abort_code_if($texte === null, 404, 'place_text.not_found');
            abort_code_if($texte->published_at !== null, 422, 'place_text.already_published');
            // On ne signe que la version lue : un texte changé depuis l'écran du relecteur est refusé.
            abort_code_if($vu === null || $texte->updated_at === null || ! $texte->updated_at->equalTo($vu), 409, 'place_text.changed');

            $maintenant = now();
            $texte->forceFill([
                'reviewed_by_id' => $par->getKey(),
                'reviewed_at' => $maintenant,
                'published_at' => $maintenant,
            ])->save();
            $this->journal($par, $texte, 'place_text_published', 'Texte de lieu relu, signé et publié');
            NotifierLaPageDuLieu::dispatch($this->cheminPublic($lieu));

            return $texte;
        });

        return $this->reponse($lieu, $locale, $texte);
    }

    public function unpublish(Request $request, string $type, string $id, string $locale): JsonResponse
    {
        $lieu = $this->lieu($type, $id);
        $par = $request->user();

        $texte = DB::transaction(function () use ($lieu, $locale, $par): PlaceText {
            $texte = $this->texteVerrouille($lieu, $locale);
            abort_code_if($texte === null, 404, 'place_text.not_found');
            abort_code_if($texte->published_at === null, 422, 'place_text.not_published');

            $texte->forceFill(['published_at' => null, 'reviewed_by_id' => null, 'reviewed_at' => null])->save();
            $this->journal($par, $texte, 'place_text_unpublished', 'Texte de lieu dépublié');
            NotifierLaPageDuLieu::dispatch($this->cheminPublic($lieu));

            return $texte;
        });

        return $this->reponse($lieu, $locale, $texte);
    }

    /**
     * Écrit `intro`, `body`, `author_name` et remet la ligne en BROUILLON (cf. l'en-tête). Un texte qui était
     * publié quitte le site : c'est journalisé et notifié.
     *
     * @param  array{intro: string, body: string, author_name: string}  $contenu
     */
    private function ecrireLeContenu(GeoCity|GeoNeighborhood $lieu, string $locale, array $contenu, User $par): PlaceText
    {
        return DB::transaction(function () use ($lieu, $locale, $contenu, $par): PlaceText {
            $texte = $this->texteVerrouille($lieu, $locale) ?? new PlaceText([
                'place_type' => PlaceText::typeDe($lieu),
                'place_id' => $lieu->getKey(),
                'locale' => $locale,
            ]);
            $etaitPublie = $texte->published_at !== null;

            $texte->fill([
                'intro' => $contenu['intro'],
                'body' => $contenu['body'],
                'author_name' => $contenu['author_name'],
            ])->forceFill(['published_at' => null, 'reviewed_by_id' => null, 'reviewed_at' => null])->save();

            if ($etaitPublie) {
                $this->journal($par, $texte, 'place_text_returned_to_draft', 'Texte de lieu publié modifié : repassé en brouillon');
                NotifierLaPageDuLieu::dispatch($this->cheminPublic($lieu));
            }

            return $texte;
        });
    }

    private function versionLue(string $valeur): ?CarbonImmutable
    {
        try {
            return CarbonImmutable::parse($valeur);
        } catch (\Throwable) {
            return null;
        }
    }

    private function journal(User $par, PlaceText $texte, string $evenement, string $libelle): void
    {
        activity('Admin')
            ->causedBy($par)
            ->performedOn($texte)
            ->withProperties([
                'place_type' => $texte->place_type,
                'place_id' => (int) $texte->place_id,
                'locale' => $texte->locale,
            ])
            ->event($evenement)
            ->log($libelle);
    }

    /** Le lieu de la route, ou 404 ; un quartier sans page publique (en attente, refusé, fusionné) : 422. */
    private function lieu(string $type, string $id): GeoCity|GeoNeighborhood
    {
        $lieu = $type === 'city'
            ? GeoCity::query()->find($id)
            : GeoNeighborhood::query()->with('city')->find($id);
        abort_if($lieu === null, 404);

        if ($lieu instanceof GeoNeighborhood) {
            abort_code_if(
                $lieu->status !== ReferentialStatus::Approved || $lieu->merged_into_id !== null,
                422,
                'place_text.place_not_eligible',
            );
        }

        return $lieu;
    }

    private function texte(GeoCity|GeoNeighborhood $lieu, string $locale): ?PlaceText
    {
        return PlaceText::query()->duLieu($lieu)->where('locale', $locale)->first();
    }

    private function texteVerrouille(GeoCity|GeoNeighborhood $lieu, string $locale): ?PlaceText
    {
        return PlaceText::query()->duLieu($lieu)->where('locale', $locale)->lockForUpdate()->first();
    }

    /** Le chemin SANS langue de la page du lieu (`/places/{ville}[/{quartier}]`, ADR-0141 § 1). */
    private function cheminPublic(GeoCity|GeoNeighborhood $lieu): string
    {
        if ($lieu instanceof GeoCity) {
            return '/places/'.$this->slugs->deLaVille($lieu);
        }

        return '/places/'.$this->slugs->deLaVille($lieu->city).'/'.$this->slugs->duQuartier($lieu);
    }

    private function reponse(GeoCity|GeoNeighborhood $lieu, string $locale, ?PlaceText $texte): JsonResponse
    {
        $texte?->loadMissing('reviewedBy:id,first_name,last_name');
        $estVille = $lieu instanceof GeoCity;

        return $this->json(['data' => [
            'place' => [
                'type' => $estVille ? 'city' : 'neighborhood',
                'id' => $lieu->getKey(),
                'name' => $lieu->name,
                'city' => $estVille ? null : $lieu->city->name,
                'public_path' => $this->cheminPublic($lieu),
            ],
            'locale' => $locale,
            'text' => $texte !== null ? (new AdminPlaceTextResource($texte))->resolve() : null,
        ]]);
    }
}
