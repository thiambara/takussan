<?php

namespace App\Http\Requests\Accounting;

use App\Http\Requests\BaseFormRequest;
use App\Models\BankStatement;
use App\Models\Enums\BankStatementSourceFormat;
use App\Models\Enums\BankStatementStatus;
use App\Rules\ReleveLisible;
use Illuminate\Validation\Rules\Enum;

class StoreBankStatementRequest extends BaseFormRequest
{
    /** TCK-818 (P22.04) — la policy que le contrôleur juge, invoquée avant la validation. */
    public function authorize(): bool
    {
        return $this->user()?->can('create', [BankStatement::class, $this->route('agency')]) === true;
    }

    public function rules(): array
    {
        return self::bodyRules($this->input('source_format'));
    }

    /**
     * TCK-2932 — le corps de l'import, partagé avec l'aperçu (`PreviewBankStatementRequest`) : le
     * relevé lu en aperçu est celui que l'import recevra.
     *
     * @return array<string, mixed>
     */
    public static function bodyRules(mixed $sourceFormat): array
    {
        $extensions = $sourceFormat === 'ofx' ? ['csv', 'txt', 'ofx', 'xml'] : ['csv', 'txt', 'ofx'];

        return [
            // P157.05 (TCK-1445) — un OFX 2 commence par une déclaration XML : `finfo` y lit
            // `text/xml`. Admis pour le seul format `ofx`, que le pilote lit en 1.x comme en 2.x.
            'file' => ['bail', 'required', 'file', 'max:10240', new ReleveLisible($extensions), 'mimes:'.implode(',', $extensions)],
            // TCK-979 (P54.04) — colonne NOT NULL sans défaut : le format est déduit plus bas quand
            // il n'est pas fourni, il est donc toujours présent ici.
            'source_format' => ['required', new Enum(BankStatementSourceFormat::class)],
            'bank_name' => ['nullable', 'string', 'max:120'],
            'account_iban' => ['nullable', 'string', 'max:34', 'regex:/^[A-Z0-9]+$/'],
        ];
    }

    protected function prepareForValidation(): void
    {
        // Auto-detect source_format from file extension if not provided.
        // TCK-979 (P54.04) — une valeur vide (`null`, ou `""` changé en `null` par le middleware) est
        // une valeur non fournie : `has()` la laissait passer, et l'écriture rendait 500.
        if (! $this->filled('source_format') && $this->hasFile('file')) {
            $ext = strtolower($this->file('file')->getClientOriginalExtension());
            $this->merge([
                'source_format' => $ext === 'ofx' ? 'ofx' : 'csv',
            ]);
        }
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            if ($this->hasFile('file')) {
                // TCK-593 (vérification adverse, R6) — un CSV qui n'est pas de l'UTF-8 valide
                // (export latin-1) faisait échouer l'insertion (`SQLSTATE[22021]`) : relevé `failed`,
                // zéro ligne sautée, rien ne disait « encodage ». Refusé à l'import, avec la raison.
                // L'OFX déclare son jeu de caractères dans son en-tête : il n'est pas jugé ici.
                if ($this->input('source_format') === 'csv'
                    && ! mb_check_encoding((string) file_get_contents($this->file('file')->getRealPath()), 'UTF-8')) {
                    $validator->errors()->add('file', __('reconciliation.validation.file_not_utf8'));

                    return;
                }

                $hash = hash_file('sha256', $this->file('file')->getRealPath());
                $this->merge(['file_hash' => $hash]);

                $agency = $this->route('agency');
                // TCK-593 — un relevé `failed` ne bloque pas le ré-import du même fichier, une fois le
                // mapping corrigé : le contrôleur le remplace.
                if ($agency && BankStatement::where('agency_id', $agency->id)->where('file_hash', $hash)
                    ->where('status', '!=', BankStatementStatus::Failed)->exists()) {
                    $validator->errors()->add('file', __('reconciliation.validation.duplicate_file'));
                }
            }
        });
    }
}
