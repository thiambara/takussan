<?php

namespace App\Http\Requests;

use App\Support\VersionLue;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/**
 * TCK-076 — sign an inventory as either the tenant or the landlord.
 *
 * Payload (both fields required):
 *   - `role`       : "tenant" | "landlord"
 *   - `signature`  : PNG data URL, e.g. "data:image/png;base64,iVBORw0KGgo...".
 *                    Strict validation (see `SignatureDataUrlRule`):
 *                    - MUST begin with "data:image/png;base64," (the browser
 *                      canvas API always emits this prefix).
 *                    - MUST carry a non-empty, well-formed base64 payload.
 *                    - MUST stay under `MAX_SIGNATURE_BYTES`.
 *
 * Rejecting arbitrary strings is essential: the raw payload is later embedded
 * as `<img src="{{ $signature }}">` in the dompdf template. Accepting e.g.
 * `signature = "file:///etc/passwd"` or `"http://attacker/x.png"` would turn
 * the PDF pipeline into an LFI / SSRF / tracking vector. `is_remote_enabled=false`
 * blocks the remote URLs, and dompdf only reads a local path under `Options::chroot`
 * — its own install directory, `vendor/dompdf/dompdf`, while no `LARAVEL_PDF_DOMPDF_CHROOT`
 * is declared (measured: `/tmp/x.png` and
 * `file:///tmp/x.png` are refused, TCK-1239). That boundary belongs to the engine and
 * its configuration; this rule does not rely on it.
 *
 * TCK-2646 (ADR-0098) — `code` : le code reçu par SMS par le locataire, exigé (par le service) quand
 * un membre du personnel recueille sa signature sur son appareil ; ignoré quand le locataire signe
 * depuis son compte. `tenant_onsite` n'est PAS un rôle de cette requête : c'est `role=tenant` + `code`.
 *
 * Authorisation (tenant vs landlord link) is enforced downstream in
 * `InventorySignatureService::sign()` — it needs the inventory context that is
 * not available here.
 */
class InventorySignRequest extends BaseFormRequest
{
    public const ROLE_TENANT = 'tenant';

    public const ROLE_LANDLORD = 'landlord';

    public const ROLES = [self::ROLE_TENANT, self::ROLE_LANDLORD];

    /**
     * Hard cap on the raw signature payload (2 MB) — covers a generous
     * base64-encoded PNG canvas while blocking obvious abuse.
     */
    public const MAX_SIGNATURE_BYTES = 2 * 1024 * 1024;

    /**
     * The only data URL prefix we accept. `canvas.toDataURL('image/png')`
     * always emits this exact string; anything else is either a forged client
     * or a malicious payload attempting to embed a non-image resource.
     */
    public const SIGNATURE_PREFIX = 'data:image/png;base64,';

    /**
     * Minimum decoded bytes for a valid PNG. The smallest possible PNG (a 1×1
     * pixel, IHDR + IDAT + IEND) is ~67 bytes. Anything below that cannot be
     * a legitimate signature image. Empty-canvas detection beyond this is a
     * client-side concern (the frontend `SignaturePad` gates confirm on
     * `hasInk`) — server-side we only guarantee the bytes are a PNG.
     */
    public const MIN_DECODED_BYTES = 67;

    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    public function rules(): array
    {
        return [
            'role' => ['required', Rule::in(self::ROLES)],
            'signature' => [
                'required',
                'string',
                'max:'.self::MAX_SIGNATURE_BYTES,
                new SignatureDataUrlRule,
            ],
            // TCK-2646 — six chiffres, comme le code du bail (`SignLeaseRequest`).
            'code' => ['nullable', 'string', 'regex:/^\d{6}$/'],
            // P367.01 — l'empreinte de l'état des lieux lu (`content_version` de la fiche).
            'expected_version' => VersionLue::REGLES,
        ];
    }
}

/**
 * Validates a PNG data URL carrying a non-trivial base64 payload.
 *
 * Kept as a local class (PSR-4 tolerates multiple classes per file since PHP
 * doesn't enforce one-class-per-file and the Laravel autoloader pins the
 * request class to the filename). This rule is only ever used by
 * `InventorySignRequest` — no need to pollute `App\Rules\`.
 */
class SignatureDataUrlRule implements ValidationRule
{
    public function validate(string $attribute, mixed $value, \Closure $fail): void
    {
        if (! is_string($value) || $value === '') {
            $fail(__('inventories.signature.invalid'));

            return;
        }

        if (! str_starts_with($value, InventorySignRequest::SIGNATURE_PREFIX)) {
            $fail(__('inventories.signature.prefix'));

            return;
        }

        $base64 = substr($value, strlen(InventorySignRequest::SIGNATURE_PREFIX));

        // strict base64 — rejects `file://`, `http://`, control characters,
        // and anything that isn't a legitimate canvas.toDataURL() payload.
        if ($base64 === '' || preg_match('/^[A-Za-z0-9+\/]+={0,2}$/', $base64) !== 1) {
            $fail(__('inventories.signature.base64'));

            return;
        }

        $decoded = base64_decode($base64, true);
        if ($decoded === false || strlen($decoded) < InventorySignRequest::MIN_DECODED_BYTES) {
            $fail(__('inventories.signature.too_small'));

            return;
        }

        // Verify the PNG magic bytes so an attacker cannot smuggle another
        // binary format (SVG with <script>, HTML, JS) behind the PNG label.
        $magic = substr($decoded, 0, 8);
        if ($magic !== "\x89PNG\r\n\x1a\n") {
            $fail(__('inventories.signature.not_png'));
        }
    }
}
