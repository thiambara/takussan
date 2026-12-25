<?php

namespace App\Services\Webhooks;

use App\Events\Webhooks\WebhookProcessingFailed;
use App\Exceptions\ApiError;
use App\Exceptions\HttpErrorCode;
use App\Models\Integration;
use App\Models\IntegrationWebhookLog;
use App\Services\Admin\MaintenanceService;
use App\Support\AppKeyHmac;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

/**
 * TCK-602 (ADR-0051 §4) — le journal du webhook EN COURS, à portée de requête.
 *
 * Le middleware `webhook.journal` l'ouvre avant tout traitement (`open`) et le ferme toujours
 * (`close`) ; entre les deux, le gestionnaire dit ce qu'il sait : la requête est authentifiée
 * (`authenticated`, et par quelle intégration), ce qu'elle désignait (`annotate`). Sans journal
 * ouvert (appel hors route, test unitaire), chaque méthode est sans effet.
 *
 * Ce qui n'est JAMAIS écrit : l'URL (ses segments secrets — le `{token}` SMS/WhatsApp, le jeton
 * d'intégration des paiements, ADR-0046), un en-tête hors de la liste blanche du canal, le message
 * d'une exception (il peut porter une valeur de la requête).
 *
 * VERIF-602 M4 — ni le corps, ni les en-têtes, ni la vue expurgée d'une requête NON authentifiée :
 * `open()` n'écrit que sa taille, et ils ne rejoignent la ligne qu'à `authenticated()`. Une ligne
 * `rejected` (jeton inconnu, signature fausse, IP refusée) reste de quelques centaines d'octets,
 * quel que soit le corps reçu — elle n'est de toute façon jamais rejouable.
 *
 * VERIF-602 m2 — `body_sha256` est un HMAC sous la clé de l'application, et l'API ne le rend pas :
 * un condensat nu du corps permettait de retrouver par force brute le numéro que la vue masque.
 */
class WebhookJournal
{
    /** Au-delà, le corps n'est pas gardé et la ligne n'est pas rejouable. */
    public const MAX_BODY_BYTES = 262144;

    /**
     * Les en-têtes gardés, par canal : signatures, type de contenu, identifiant de requête.
     * Jamais `Authorization` ni cookie.
     *
     * @var array<string, list<string>>
     */
    public const HEADER_WHITELIST = [
        IntegrationWebhookLog::CHANNEL_PAYMENT => ['content-type', 'x-request-id', 'wave-signature', 'x-om-signature', 'x-signature'],
        IntegrationWebhookLog::CHANNEL_SMS => ['content-type', 'x-request-id'],
        IntegrationWebhookLog::CHANNEL_WHATSAPP => ['content-type', 'x-request-id', 'x-hub-signature-256'],
    ];

    /** Paramètres de requête d'une URL signée par Laravel : ils n'ont rien à faire au journal. */
    private const SIGNED_URL_PARAMS = ['signature', 'expires'];

    /** Attribut de requête posé par le middleware de maintenance : à refuser, une fois authentifiée et écrite. */
    public const REFUSED_FOR_MAINTENANCE = 'webhook.refused_for_maintenance';

    private ?IntegrationWebhookLog $log = null;

    private bool $refusedForMaintenance = false;

    private bool $unmatchedResponse = false;

    /** TCK-3649 — le corps est annoncé en JSON et ne se décode pas ({@see CorpsDeWebhook}). */
    private bool $corpsIllisible = false;

    /**
     * Ce qui attend l'authentification pour rejoindre la ligne : corps, en-têtes, vue expurgée.
     *
     * @var array{body: ?string, headers: array<string, string>, payload: array<array-key, mixed>}|null
     */
    private ?array $pending = null;

    public function __construct(
        private readonly WebhookPayloadRedactor $redactor,
        private readonly MaintenanceService $maintenance,
    ) {}

    public function open(Request $request, string $channel, string $provider): IntegrationWebhookLog
    {
        $raw = $this->rawBody($request);
        $truncated = strlen($raw) > self::MAX_BODY_BYTES;

        $this->log = IntegrationWebhookLog::create([
            'channel' => $channel,
            'route_name' => $request->route()?->getName(),
            'provider' => $provider,
            'direction' => 'incoming',
            'status' => IntegrationWebhookLog::STATUS_RECEIVED,
            'http_method' => $request->getMethod(),
            'body' => null,
            'body_sha256' => self::bodyDigest($raw),
            'body_truncated' => $truncated,
            'headers' => [],
            'payload' => ['body_bytes' => strlen($raw)],
            'attempts' => 0,
        ]);
        $this->pending = [
            'body' => $truncated ? null : $raw,
            'headers' => $this->headers($request, $channel),
            'payload' => ['body_bytes' => strlen($raw)] + ($truncated ? ['body_truncated' => true] : $this->redactor->redact($channel, $provider, $this->decode($request, $raw))),
        ];
        $this->unmatchedResponse = false;
        $this->corpsIllisible = CorpsDeWebhook::estIllisible($request);
        $this->refusedForMaintenance = $request->attributes->get(self::REFUSED_FOR_MAINTENANCE) === true;

        return $this->log;
    }

    /** ADR-0051 §5 — le rejeu reprend la ligne existante : ses annotations y retournent. */
    public function resume(IntegrationWebhookLog $log): void
    {
        $this->log = $log;
        $this->pending = null;
        $this->unmatchedResponse = false;
        $this->corpsIllisible = false;
        $this->refusedForMaintenance = false;
    }

    /** HMAC-SHA256 du corps sous la clé de l'application : il identifie, il ne se renverse pas. */
    public static function bodyDigest(string $raw): string
    {
        return AppKeyHmac::of($raw);
    }

    public function current(): ?IntegrationWebhookLog
    {
        return $this->log;
    }

    /**
     * Jeton, IP et signature ont passé. L'intégration qui a validé (ADR-0046) donne le rattachement
     * — plus jamais l'intégration globale du fournisseur.
     *
     * TCK-3320 (P276.05) — sous une maintenance en arrêt complet, l'appel s'arrête ICI : authentifié et gardé
     * entier, rien n'est encore traité. La ligne se ferme `failed`, 503, `maintenance.in_progress`, donc rejouable.
     *
     * TCK-3649 (P301.02) — un corps annoncé en JSON et illisible s'arrête ici aussi, pour tous les canaux : `failed`,
     * 500, `webhook.body_unreadable`.
     */
    public function authenticated(?Integration $integration = null): void
    {
        if ($this->log === null) {
            return;
        }

        $this->log->forceFill(array_filter([
            'authenticated_at' => $this->log->authenticated_at ?? now(),
            'integration_id' => $integration?->id,
            'agency_id' => $integration?->agency_id,
        ], fn ($value) => $value !== null));
        if ($this->pending !== null) {
            $this->log->forceFill($this->pending);
            $this->pending = null;
        }
        $this->enregistrer();

        if ($this->refusedForMaintenance) {
            throw $this->maintenance->refusal();
        }
        if ($this->corpsIllisible) {
            throw new CorpsDeWebhookIllisible;
        }
    }

    /**
     * @param  array{external_id?: ?string, event_type?: ?string, matched_count?: ?int}  $facts
     */
    public function annotate(array $facts): void
    {
        if ($this->log === null) {
            return;
        }

        $this->log->forceFill(array_filter([
            'external_id' => isset($facts['external_id']) ? mb_substr(WebhookPayloadRedactor::ecrivable((string) $facts['external_id']), 0, 191) : null,
            // P124.04 (TCK-1258) — lu dans le corps du fournisseur : borné à la colonne, comme `external_id`.
            'event_type' => isset($facts['event_type']) ? mb_substr(WebhookPayloadRedactor::ecrivable((string) $facts['event_type']), 0, 255) : null,
            'matched_count' => $facts['matched_count'] ?? null,
        ], fn ($value) => $value !== null))->save();
    }

    /**
     * Un accusé authentifié qui n'apparie rien et dont le fournisseur attend un 404 (Orange SMS) :
     * c'est un « non apparié », pas un rejet.
     */
    public function unmatched(): void
    {
        $this->annotate(['matched_count' => 0]);
        $this->unmatchedResponse = true;
    }

    /**
     * Ferme la ligne sur `processed`, `rejected` ou `failed` — jamais `received`. Un `failed` émet
     * {@see WebhookProcessingFailed}.
     */
    public function close(?Response $response, ?Throwable $error = null): void
    {
        if ($this->log === null) {
            return;
        }

        $error ??= $response !== null && property_exists($response, 'exception') ? $response->exception : null;
        $status = $response?->getStatusCode() ?? ($error instanceof HttpExceptionInterface ? $error->getStatusCode() : 500);
        $authenticated = $this->log->authenticated_at !== null;

        $outcome = match (true) {
            $status < 400 => IntegrationWebhookLog::STATUS_PROCESSED,
            ! $authenticated => IntegrationWebhookLog::STATUS_REJECTED,
            $this->unmatchedResponse && $status === 404 => IntegrationWebhookLog::STATUS_PROCESSED,
            $status < 500 => IntegrationWebhookLog::STATUS_REJECTED,
            default => IntegrationWebhookLog::STATUS_FAILED,
        };

        $this->log->forceFill([
            'status' => $outcome,
            'http_status' => $status,
            'error_code' => $status >= 400 ? $this->errorCode($status, $error) : null,
            'error_message' => $status >= 400 && $error !== null ? class_basename($error) : null,
            'processed_at' => now(),
        ] + (in_array($this->log->provider, IntegrationWebhookLog::BODY_DROPPED_AT_CLOSE, true) ? ['body' => null] : []));
        try {
            $this->enregistrer();
        } catch (Throwable $e) {
            // TCK-3549 (P301.03) — la ligne se ferme toujours : une vue jamais écrite, que la base refuse, est abandonnée.
            if (! $this->log->isDirty('payload')) {
                throw $e;
            }
            $this->log->payload = $this->log->getOriginal('payload');
            $this->enregistrer();
        }
        $this->pending = null;

        if ($outcome === IntegrationWebhookLog::STATUS_FAILED) {
            WebhookProcessingFailed::dispatch(
                (int) $this->log->getKey(),
                (string) $this->log->channel,
                (string) $this->log->provider,
                $this->log->agency_id !== null ? (int) $this->log->agency_id : null,
                $this->log->error_code,
            );
        }

        $this->log = null;
    }

    /**
     * Sous un point de sauvegarde quand une transaction est ouverte (le rejeu) : un refus de la base n'y condamne pas
     * l'écriture suivante (PostgreSQL, 25P02).
     */
    private function enregistrer(): void
    {
        DB::transaction(fn () => $this->log?->save());
    }

    private function errorCode(int $status, ?Throwable $error): string
    {
        if ($error instanceof ApiError) {
            return $error->errorCode;
        }
        if ($error === null || $error instanceof HttpExceptionInterface) {
            return HttpErrorCode::for($status);
        }

        return 'exception';
    }

    /**
     * Les octets reçus. Pour un accusé en `GET` (LAfricaMobile), ce sont les paramètres de requête,
     * sans ceux de la signature d'URL Laravel.
     */
    private function rawBody(Request $request): string
    {
        if ($request->isMethod('GET')) {
            return http_build_query(array_diff_key($request->query->all(), array_flip(self::SIGNED_URL_PARAMS)));
        }

        return $request->getContent();
    }

    /** @return array<string, string> */
    private function headers(Request $request, string $channel): array
    {
        $kept = [];
        foreach (self::HEADER_WHITELIST[$channel] ?? [] as $name) {
            $value = $request->headers->get($name);
            if (is_string($value) && $value !== '') {
                $kept[$name] = mb_substr($value, 0, 1024);
            }
        }

        return $kept;
    }

    /** @return array<array-key, mixed> */
    private function decode(Request $request, string $raw): array
    {
        if ($request->isMethod('GET')) {
            parse_str($raw, $query);

            return $query;
        }

        $json = json_decode($raw, true);
        if (is_array($json)) {
            return $json;
        }

        parse_str($raw, $form);

        return $form;
    }
}
