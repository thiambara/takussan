<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\ApiError;
use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Pont\GesteParLienRequest;
use App\Http\Resources\InventoryResource;
use App\Http\Resources\MaintenanceRequestResource;
use App\Http\Resources\PropertyVisitResource;
use App\Models\ActionLink;
use App\Models\Inventory;
use App\Models\MaintenanceRequest;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Notifications\LeaseSignatureCodeNotification;
use App\Services\Auth\OtpPreview;
use App\Services\Inventory\PhotosDeLEtatDesLieux;
use App\Services\Lease\LeaseSignatureService;
use App\Services\Messaging\SujetsDuFil;
use App\Services\Pont\GestesParLien;
use App\Services\Pont\LiensDAction;
use App\Services\Signature\SignatureOtpService;
use App\Support\Http\ParametreUnique;
use App\Support\VersionLue;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Throwable;

/**
 * TCK-2982 (ADR-0132 § 5) — le lien d'action, public et SANS session : le jeton est l'autorisation.
 *
 *  - `GET /api/a/{token}` : `{gesture, state, object}`, `object` étant la projection minimale du registre
 *    (`GestesParLien::projection`) ; pose `opened_at` à la première lecture. `state` vaut `open`, ou `not_expected` quand
 *    ce compte garde son droit mais que le geste n'est plus attendu (TCK-3289), ou `time_passed` quand l'heure de la visite
 *    est passée (TCK-3763) : le lien n'est pas consommé. Un compte
 *    qui a perdu le droit sur l'objet, ou dont le bien est supprimé, reçoit 410 `action_link.revoked` et ne lit rien de
 *    l'objet (TCK-3311) : le lien n'est pas révoqué, et se rouvre si le droit revient ;
 *  - `POST /api/a/{token}` : le geste, par le service de sa route, la politique rejugée MAINTENANT pour le
 *    compte du lien ; `used_at` est posé dans la MÊME transaction, sous verrou de la ligne du lien, après le
 *    geste réussi : un geste refusé (politique, machine d'état, validation) ne consomme pas le lien. La
 *    réponse porte ce que ce compte lit de l'objet APRÈS le geste, par la ressource de l'objet ;
 *  - l'agence de l'objet suspendue : 423 `agency.suspended` aux trois routes, le lien intact (TCK-3607) ;
 *  - un lien mort (utilisé, révoqué, expiré) : 410 et son seul code ; un jeton inconnu : 404. Un lien mort
 *    ne dit rien de l'objet, du geste ni de la personne.
 *
 * Aucune réponse ne pose de cookie ni ne rend de jeton d'API : le compte du lien est posé sur la seule
 * requête (`Auth::setUser`, sans `login`), pour les services qui lisent l'auteur du geste.
 */
class ActionLinkController extends Controller
{
    /** Le texte du SMS du code, dans `notifications.php` de chaque langue. */
    public const TEXTES_DU_CODE = 'action_link_signature_code';

    public function __construct(
        private readonly LiensDAction $liens,
        private readonly SignatureOtpService $otp,
        private readonly PhotosDeLEtatDesLieux $photos,
    ) {}

    public function show(Request $request, string $token): JsonResponse
    {
        $lien = $this->vivant($this->liens->trouver($token));
        $objet = $this->objetVivant($lien);
        // TCK-3311 — le droit perdu : le 410 d'un lien révoqué, sans le révoquer (il se rouvre si le droit revient).
        $compte = $lien->user;
        abort_code_unless(
            $compte instanceof User && GestesParLien::aLeDroit($lien->gesture, $objet, $compte),
            410,
            'action_link.'.ActionLink::ETAT_REVOQUE,
        );

        if ($lien->opened_at === null) {
            $lien->forceFill(['opened_at' => now()])->save();
        }

        return $this->json(['data' => [
            'gesture' => $lien->gesture,
            'state' => match (true) {
                GestesParLien::plusAttendu($lien->gesture, $objet, $compte) => ActionLink::ETAT_PLUS_ATTENDU,
                GestesParLien::heurePassee($lien->gesture, $objet) => ActionLink::ETAT_HEURE_PASSEE,
                default => ActionLink::ETAT_OUVERT,
            },
            'object' => GestesParLien::projection($lien->gesture, $objet),
        ]]);
    }

    public function act(GesteParLienRequest $request, string $token): JsonResponse
    {
        // Le lien est déjà jugé vivant par `GesteParLienRequest::authorize` (404/410 AVANT tout 422) ; il est
        // rejugé ici sous verrou de sa ligne.
        $trouve = $request->lien();

        [$acteur, $objet] = DB::transaction(function () use ($trouve, $request): array {
            /** @var ActionLink|null $lien */
            $lien = ActionLink::query()->whereKey($trouve->id)->lockForUpdate()->first();
            $lien = $this->vivant($lien);
            $objet = $this->objetVivant($lien);
            $acteur = $lien->user;
            abort_if(! $acteur instanceof User, 404);

            // Le compte du lien, pour la seule requête : les services qui lisent l'auteur du geste.
            Auth::setUser($acteur);
            $request->setUserResolver(fn () => $acteur);

            $objet = GestesParLien::executer($lien->gesture, $acteur, $objet, $request->validatedAvecInstants());
            $lien->forceFill(['used_at' => now()])->save();

            return [$acteur, $objet];
        });

        return $this->json(['data' => [
            'state' => ActionLink::ETAT_FAIT,
            'object' => $this->luApresLeGeste($acteur, $objet, $request),
            'sign_in' => self::voieDeConnexion($acteur),
        ]]);
    }

    /**
     * TCK-3177 — la voie que la page offre après le geste : `password` (créer son mot de passe, qui exige une adresse
     * électronique), `phone` si la connexion par numéro est ouverte, sinon rien.
     */
    private static function voieDeConnexion(User $acteur): ?string
    {
        return match (true) {
            (string) $acteur->email !== '' => 'password',
            (bool) config('auth.phone_login.enabled') => 'phone',
            default => null,
        };
    }

    /**
     * `POST /api/a/{token}/code` — le code de signature, envoyé par SMS au numéro du lien (ADR-0098 : une
     * signature hors de la session du signataire). Seulement pour un lien `inventory.sign` vivant, à une
     * partie qui doit encore signer. 423 sous verrou, 429 avant le délai de renvoi ou au-delà de la borne horaire des SMS
     * (`sms_limit_reached`, P339.07), 503 si le SMS n'est
     * pas parti. P339.04 (TCK-4011) — les photos se lisent avant : 422 `inventory.photo_missing`, sans nommer la pièce, ou
     * 503 `inventory.photos_unavailable`, et aucun code ne part. Le succès, le 423 et le 429 portent `retry_after`, les secondes à attendre (TCK-3785).
     */
    public function sendCode(Request $request, string $token): JsonResponse
    {
        $lien = $this->vivant($this->liens->trouver($token));
        abort_if($lien->gesture !== 'inventory.sign', 404);
        $inventaire = $this->objetVivant($lien);
        $signataire = $lien->user;
        abort_if(! $inventaire instanceof Inventory || ! $signataire instanceof User, 404);

        $role = GestesParLien::roleASigner($inventaire, $signataire);
        abort_code_if($role === null, 409, 'action_link.nothing_to_sign');
        // P367.01 — le code atteste le contenu de l'instant : il ne part pas si l'état des lieux a changé depuis la page.
        VersionLue::exiger(ParametreUnique::chaine($request, 'expected_version'), $this->otp->fingerprint($inventaire));
        $portee = GestesParLien::PORTEE_DU_CODE.$role;
        GestesParLien::refuserSousVerrou($this->otp, $inventaire, $signataire, $portee);
        $attente = $this->otp->resendableIn($inventaire, $signataire, $portee);
        if ($attente > 0) {
            throw (new ApiError(429, 'action_link.resend_too_soon', [], ['Retry-After' => (string) $attente]))->with(['retry_after' => $attente]);
        }

        $numero = is_string($lien->phone) && $lien->phone !== '' ? $lien->phone : null;
        abort_code_if($numero === null && ($signataire->phone_verified_at === null || ! is_string($signataire->phone) || $signataire->phone === ''), 422, 'action_link.no_phone');
        LeaseSignatureService::refuserAuDelaDeLaBorneSms($numero ?? $signataire, 'action_link.sms_limit_reached');
        $destination = LeaseSignatureService::maskPhone((string) ($numero ?? $signataire->phone));
        $this->photos->exigerSansNommerLaPiece($inventaire);
        $code = $this->otp->issue($inventaire, $signataire, $portee, LeaseSignatureCodeNotification::CHANNEL_SMS, $destination);
        app(OtpPreview::class)->record($code);

        $notification = new LeaseSignatureCodeNotification(
            $code,
            (string) ($inventaire->lease?->reference_number ?? $inventaire->lease_id),
            (int) (SignatureOtpService::CODE_TTL_SECONDS / 60),
            LeaseSignatureCodeNotification::CHANNEL_SMS,
            $this->otp->resendKey($inventaire, $signataire, $portee),
            self::TEXTES_DU_CODE,
        );
        try {
            $numero !== null
                ? Notification::route('sms', $numero)->notify($notification)
                : $signataire->notify($notification);
        } catch (Throwable $e) {
            $this->otp->releaseResend($inventaire, $signataire, $portee);

            throw $e;
        }
        if ($notification->smsLeft() === false) {
            $this->otp->releaseResend($inventaire, $signataire, $portee);
            LeaseSignatureService::refuserAuDelaDeLaBorneSms($numero ?? $signataire, 'action_link.sms_limit_reached');
            abort_code(503, 'action_link.sms_not_sent');
        }

        return $this->json(['data' => [
            'channel' => LeaseSignatureCodeNotification::CHANNEL_SMS,
            'destination' => $destination,
            'retry_after' => SignatureOtpService::RESEND_COOLDOWN_SECONDS,
        ]]);
    }

    /** Le lien vivant, ou 404 (inconnu) / 410 avec son seul code (mort). */
    private function vivant(?ActionLink $lien): ActionLink
    {
        return $this->liens->lienVivant($lien);
    }

    private function objetVivant(ActionLink $lien): Model
    {
        return $this->liens->objetVivant($lien);
    }

    /**
     * Ce que le compte du lien lit de l'objet après le geste, par la ressource de l'objet (pour le
     * prestataire qui accepte : ce qu'ADR-0122 lui ouvre à l'acceptation). Rien s'il ne le lit pas.
     *
     * @return array<string, mixed>|null
     */
    private function luApresLeGeste(User $acteur, Model $objet, Request $request): ?array
    {
        $objet->refresh();
        if (! SujetsDuFil::peutLire($acteur, $objet)) {
            return null;
        }

        return match (true) {
            $objet instanceof PropertyVisit => PropertyVisitResource::make($objet->load('property', 'visitor'))->resolve($request),
            $objet instanceof MaintenanceRequest => MaintenanceRequestResource::make($objet->load('property.address', 'requester'))->avecAcces()->resolve($request),
            $objet instanceof Inventory => InventoryResource::make($objet)->resolve($request),
            default => null,
        };
    }
}
