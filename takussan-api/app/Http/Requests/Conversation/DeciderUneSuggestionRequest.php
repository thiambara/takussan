<?php

namespace App\Http\Requests\Conversation;

use App\Ai\Usages\FilBrouillonUsage;
use App\Ai\Usages\FilPromessesUsage;
use App\Http\Requests\Api\SendMessageConversationRequest;
use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Commitment\StoreCommitmentRequest;
use App\Models\AiCall;
use App\Models\AiSuggestion;
use App\Models\Conversation;
use App\Rules\InstantIso;
use App\Services\Messaging\Copilote\GardeDuCopilote;
use App\Services\Messaging\Copilote\SortesDuCopilote;
use App\Support\ImpersonationContext;
use App\Support\InstantRecu;

/**
 * TCK-2975 (ADR-0131 § 3) — `PUT /api/copilote/suggestions/{suggestion}/decision`. `final` (pour `edited`) : le
 * texte envoyé (brouillon) ou les champs de l'engagement créé (promesse), et rien d'autre (TCK-3165). Un résumé et une
 * réponse se jugent, ils ne se corrigent pas (ADR-0131 § 5).
 *
 * Les règles dépendent de la sorte : la suggestion se résout donc ici, en 404 avant toute validation, sans dire
 * qu'elle existe. Seul le DEMANDEUR (`ai_calls.actor_id`), encore servi par la garde sur le fil, la décide.
 */
class DeciderUneSuggestionRequest extends BaseFormRequest
{
    private ?AiSuggestion $suggestion = null;

    public function authorize(): bool
    {
        $user = $this->user();
        $ligne = AiSuggestion::query()->whereKey((int) $this->route('suggestion'))->whereIn('usage_key', SortesDuCopilote::usages())->first();
        $fil = $ligne !== null && $ligne->subject_type === (new Conversation)->getMorphClass()
            ? Conversation::query()->find($ligne->subject_id) : null;
        $demandeur = $ligne !== null ? AiCall::query()->whereKey($ligne->ai_call_id)->value('actor_id') : null;

        abort_code_unless(
            $user !== null && $fil !== null && (int) $demandeur === (int) $user->id
                && ! app(ImpersonationContext::class)->active() && app(GardeDuCopilote::class)->autorise($user, $fil),
            404, 'copilote.suggestion_introuvable',
        );
        $this->suggestion = $ligne;

        return true;
    }

    public function suggestion(): AiSuggestion
    {
        return $this->suggestion;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $champs = match ($this->suggestion?->usage_key) {
            FilBrouillonUsage::KEY => [
                'texte' => ['required_if:decision,edited', 'string', 'max:'.SendMessageConversationRequest::CONTENU_MAX],
            ],
            FilPromessesUsage::KEY => [
                'holder_id' => ['required_if:decision,edited', 'integer', 'min:1'],
                'title' => ['required_if:decision,edited', 'string', 'max:'.StoreCommitmentRequest::TITRE_MAX],
                'due_at' => ['nullable', 'date', new InstantIso],
                'beneficiary_id' => ['nullable', 'integer', 'min:1'],
            ],
            default => [],
        };
        if ($champs === []) {
            return ['decision' => ['required', 'string', 'in:accepted,rejected']];
        }

        $regles = [
            'decision' => ['required', 'string', 'in:accepted,edited,rejected'],
            'final' => ['required_if:decision,edited', 'array:'.implode(',', array_keys($champs))],
        ];
        foreach ($champs as $champ => $regle) {
            $regles['final.'.$champ] = $regle;
        }

        return $regles;
    }

    /**
     * La valeur finale aux noms de la proposition, pour que le différentiel compare champ à champ. Le bénéficiaire, que
     * le modèle ne propose jamais, est une correction s'il est donné. Une échéance au même instant garde l'écriture de la
     * proposition : `…Z` et `…+00:00` ne sont pas une correction.
     *
     * @return array<string, mixed>
     */
    public function valeurFinale(): array
    {
        $final = (array) $this->validated('final');
        if ($this->suggestion->usage_key === FilBrouillonUsage::KEY) {
            return ['texte' => $final['texte']];
        }

        $echeance = InstantRecu::ouNul($final['due_at'] ?? null);
        $proposee = $this->suggestion->proposal['echeance'] ?? null;

        return [
            'porteur_id' => (int) $final['holder_id'],
            'libelle' => $final['title'],
            'echeance' => $echeance !== null && InstantRecu::ouNul($proposee)?->equalTo($echeance) ? $proposee : $echeance?->toAtomString(),
        ] + (isset($final['beneficiary_id']) ? ['beneficiaire_id' => (int) $final['beneficiary_id']] : []);
    }
}
