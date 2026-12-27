<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Rules\MotDePasseSansOctetNul;

/**
 * Ouvrir un lien de partage public, ou télécharger son document : le lien lui-même fait la preuve.
 *
 * TCK-3651 (P301.04) — seul l'octet nul du mot de passe se valide ici. Absent ou faux, il garde le refus codé du service.
 */
class OpenDocumentShareLinkRequest extends BaseFormRequest
{
    /**
     * TCK-587 §8 — une URL qui porte le mot de passe est refusée en 400 AVANT toute validation : l'accepter en l'ignorant
     * laisserait croire à l'appelant qu'elle fonctionne. Ici et non au contrôleur : la query d'une écriture y perd ses
     * clés réglées (TCK-612).
     */
    public function authorize(): bool
    {
        abort_code_if($this->query->has('password'), 400, 'share_link.password_in_query');

        return true;
    }

    /** Le mot de passe se compare tel que reçu : aucune normalisation. */
    protected function prepareForValidation(): void {}

    public function rules(): array
    {
        return ['password' => [new MotDePasseSansOctetNul]];
    }
}
