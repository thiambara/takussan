<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\StoreDocumentShareLinkRequest;
use App\Models\Document;
use App\Models\DocumentShareLink;
use App\Services\Documents\AuteurDuDocument;
use App\Services\Media\PrivateMediaAccess;
use App\Services\Model\DocumentShareLinkService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class DocumentShareLinkController extends Controller
{
    public function __construct(protected DocumentShareLinkService $shareLinks) {}

    /**
     * TCK-078 — list active share links for a given document (used by the
     * "share" tab in the document detail drawer so the user can revoke or
     * copy URLs without leaving the page).
     *
     * "Active" = not revoked, not expired, still under the max_downloads
     * ceiling when one is set. Expired/revoked links stay in the table for
     * audit but are hidden from this listing; admins can see the full
     * history via the audit-log endpoint.
     */
    public function index(Request $request, Document $document): JsonResponse
    {
        // TCK-2729 5a — qui partage voit tous les liens actifs ; le bailleur bloqué, les seuls qu'il a
        // créés (`DocumentPolicy::manageOwnShareLinks`), jamais les jetons des autres.
        // TCK-3202 — porteur supprimé compris (`DocumentPolicy::manageShareLinks`).
        $tousLesLiens = $request->user()?->can('manageShareLinks', $document) === true;
        if (! $tousLesLiens) {
            $this->authorize('manageOwnShareLinks', $document);
        }

        $links = $document->shareLinks()
            ->when(! $tousLesLiens, fn ($q) => $q->where('created_by_id', $request->user()->id))
            ->ouvert()
            ->orderByDesc('created_at')
            ->get();
        $juge = AuteurDuDocument::pour($document, $request->user());

        return $this->json([
            // TCK-2773 — le créateur de chaque lien, jugé selon le lecteur (`share` s'ouvre aussi au
            // bailleur du bien et au sujet d'une fiche client, pas au seul personnel).
            'data' => $links->map(fn (DocumentShareLink $l) => $this->format($l, $juge))->values(),
            'meta' => ['total' => $links->count()],
        ]);
    }

    public function store(StoreDocumentShareLinkRequest $request, Document $document): JsonResponse
    {

        $data = $request->validatedAvecInstants();

        $link = $this->shareLinks->create($document, $request->user(), $data);

        return $this->json(['data' => $this->format($link, AuteurDuDocument::pour($document, $request->user()))], 201);
    }

    public function show(Request $request, string $token): JsonResponse
    {
        $password = $this->passwordFromBody($request);
        $link = $this->shareLinks->validate($token, $password);
        $document = $link->document;

        return $this->json([
            'data' => [
                'token' => $link->token,
                'document' => [
                    'id' => $document->id,
                    'name' => $document->name,
                    'type' => $document->type?->value ?? $document->type,
                    // TCK-285 — la collection est `file` au singulier (Document.php:71,
                    // écrite par DocumentController.php:92). Ce contrôleur lisait `files` :
                    // la taille était donc TOUJOURS nulle, et le téléchargement toujours 404.
                    // TCK-2300 (P231.02) — la version active, sinon `file`.
                    'size' => $document->currentFile()?->size,
                ],
                'expires_at' => $this->instant($link->expires_at),
                'downloads_count' => $link->downloads_count,
                'max_downloads' => $link->max_downloads,
            ],
        ]);
    }

    public function download(Request $request, string $token, PrivateMediaAccess $access): StreamedResponse|JsonResponse
    {
        $password = $this->passwordFromBody($request);
        $link = $this->shareLinks->validate($token, $password);

        $media = $link->document->currentFile();
        abort_code_unless($media !== null, 404, 'document.file_missing');

        // TCK-539 — EN FLUX, jamais par redirection présignée : chaque téléchargement doit
        // repasser par `recordDownload`, sinon l'URL présignée se rejouerait 5 minutes hors du
        // plafond `max_downloads`.
        // TCK-3425 (P289.03) — préparée AVANT de prendre la place : la taille se lit ici, et un fichier perdu ou
        // un disque en panne ne coûte rien au lien. Une panne lève toujours, seule l'absence se dit.
        try {
            $reponse = $access->stream($media, 'attachment');
        } catch (Throwable $e) {
            if ($access->fichierPresent($media)) {
                throw $e;
            }
            report($e);
            abort_code(404, 'document.file_missing');
        }

        // TCK-3186 (P264.06) — `HEAD` ne reçoit pas le fichier : il ne prend pas de place.
        if (! $request->isMethod('HEAD')) {
            $this->shareLinks->recordDownload($link);
        }

        return $reponse;
    }

    public function destroy(Request $request, Document $document, DocumentShareLink $link): JsonResponse
    {
        $this->authorizeDocument($request, $document, $link);
        abort_unless($link->document_id === $document->id, 404);

        $this->shareLinks->revoke($link);

        return $this->json(null, 204);
    }

    /**
     * TCK-587 §8 — le mot de passe d'un lien protégé se lit dans le CORPS (formulaire ou JSON),
     * jamais dans l'URL.
     *
     * `input('password')` lisait aussi la query : le mot de passe voyageait dans
     * `GET /api/share/{t}?password=…`, donc dans l'historique, les journaux d'accès et l'en-tête
     * `Referer`. Une URL qui le porte est refusée en 400 AVANT toute validation — l'accepter en
     * l'ignorant laisserait croire à l'appelant qu'elle fonctionne.
     */
    private function passwordFromBody(Request $request): ?string
    {
        abort_code_if($request->query->has('password'), 400, 'share_link.password_in_query');

        $password = $request->post('password');

        return is_string($password) ? $password : null;
    }

    /**
     * TCK-1144 (P82.03) — lister les liens (donc lire leurs jetons, l'URL publique du document) et
     * en révoquer un se jugent par la règle de leur création, `DocumentPolicy::share`. La recopie
     * qui vivait ici n'avait pas `landlordWrites` : le bailleur suspendu, refusé à la création,
     * lisait encore les jetons et révoquait.
     *
     * Le helper reste un simple relais : `scripts/check-controller-authorization.mjs` porte une
     * exemption à son nom, qui rougit si la méthode disparaît, et une garde existante ne se
     * modifie pas dans ce ticket.
     */
    protected function authorizeDocument(Request $request, Document $document, ?DocumentShareLink $link = null): void
    {
        // TCK-2729 5a — révoquer un lien : la règle de sa création, ou le lien que le bailleur bloqué a
        // lui-même créé (`DocumentPolicy::revokeShareLink`). Toujours un relais.
        $link === null
            ? $this->authorize('manageShareLinks', $document)
            : $this->authorize('revokeShareLink', [$document, $link]);
    }

    /** TCK-2773 — `created_by_person` : le nom, un rôle ou rien, selon le lecteur ({@see AuteurDuDocument}). */
    private function format(DocumentShareLink $link, AuteurDuDocument $juge): array
    {
        return [
            'id' => $link->id,
            'document_id' => $link->document_id,
            'token' => $link->token,
            'expires_at' => $this->instant($link->expires_at),
            'max_downloads' => $link->max_downloads,
            'downloads_count' => $link->downloads_count,
            'has_password' => $link->password_hash !== null,
            'revoked_at' => $this->instant($link->revoked_at),
            'created_at' => $this->instant($link->created_at),
            'created_by_person' => $juge->de($link->created_by_id),
        ];
    }
}
