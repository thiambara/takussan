<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Concerns\CiteUnObjet;
use App\Http\Requests\Public\ContactLeadPublicRequest;
use App\Models\Enums\VisitType;
use App\Models\Property;
use App\Models\PropertyContactLead;
use App\Rules\ClientDeLAgence;
use App\Rules\CreneauDeVisite;
use App\Rules\InstantIso;
use App\Rules\PersonnelDeLAgence;
use App\Rules\TelephoneJoignable;
use App\Services\Lecture\ClientCite;
use App\Support\InstantRecu;
use App\Support\TelephoneSaisi;
use Carbon\CarbonImmutable;
use Illuminate\Validation\Rule;

/**
 * TCK-305 — extrait de PropertyVisitController::store(), où les règles étaient écrites en ligne.
 *
 * Deux conventions coexistaient pour le même geste : 120 `$request->validate()` inline contre
 * 65 FormRequest. Une contrainte métier ne pouvait pas être revue sans d'abord chercher laquelle
 * des deux l'endpoint avait retenue. `scripts/check-inline-validation.mjs` (Repo CI) casse
 * désormais sur tout `validate()` rouvert dans un contrôleur.
 *
 * TCK-590 — les règles dépendent de QUI planifie :
 *
 *   · **le personnel de l'agence du bien** (ou un super-admin) planifie pour un client : `customer_id` est une fiche DE L'AGENCE DU BIEN
 *     qu'il lit (`ClientDeLAgence`), `agent_id` un membre de son personnel (`PersonnelDeLAgence`), et sans
 *     fiche le prospect se donne par nom + téléphone ;
 *   · **tout autre** réserve pour lui-même : `customer_id`, `agent_id` et `visitor_*` sont
 *     IGNORÉS — dérivés de lui par le contrôleur (contrainte 3) —, et l'heure tombe sur la grille.
 *
 * `exists:customers,id` et `exists:users,id` acceptaient la fiche et le compte d'une autre agence.
 */
class StorePropertyVisitRequest extends BaseFormRequest
{
    use CiteUnObjet;

    /**
     * Plafond de durée d'une visite, à la création comme à la modification (TCK-1836) : une
     * visite de 100 000 minutes, une fois confirmée, bloquait le bien.
     */
    public const MAX_DURATION_MINUTES = 240;

    private ?Property $property = null;

    private bool $propertyResolved = false;

    private ?PropertyContactLead $lead = null;

    private bool $leadResolved = false;

    /**
     * L'autorisation NE migre PAS ici : elle appartient au contrôleur puis aux policies
     * (principes non négociables 1 et 2, et TCK-306). `BaseFormRequest` refuse par défaut —
     * *fail-closed* — donc sans cette surcharge l'endpoint rendrait 403 pour tout le monde.
     *
     * TCK-2582 — sauf `contact_lead_id`, jugé ici, AVANT la validation (une demande d'une autre
     * agence rend 403, jamais un 422 qui renseignerait) : qui la porte doit pouvoir convertir la
     * demande (`PropertyContactLeadPolicy::convert`, la règle de `POST …/convert`), être du personnel
     * de l'agence du bien (`managesProperty`) et ce bien doit être de l'agence de la demande. Un
     * visiteur qui réserve pour lui-même ne cite jamais une demande. Sans bien (demande sur un
     * agent, sans `property_id`), la validation répond 422.
     */
    public function authorize(): bool
    {
        if (! $this->filled('contact_lead_id')) {
            return true;
        }

        $lead = $this->lead();
        if ($lead === null || $this->user()?->can('convert', $lead) !== true) {
            return false;
        }

        $property = $this->property();
        if ($property === null) {
            return true;
        }

        return $this->managesProperty()
            && $lead->agency_id !== null
            && (int) $property->agency_id === (int) $lead->agency_id;
    }

    /** TCK-2582 — la demande de contact d'où naît la visite, si `contact_lead_id` la cite. */
    public function lead(): ?PropertyContactLead
    {
        if (! $this->leadResolved) {
            $this->leadResolved = true;
            $id = $this->input('contact_lead_id');
            $this->lead = is_numeric($id) ? PropertyContactLead::query()->find((int) $id) : null;
        }

        return $this->lead;
    }

    public function property(): ?Property
    {
        if (! $this->propertyResolved) {
            $this->propertyResolved = true;
            $id = $this->input('property_id');
            $this->property = is_numeric($id) ? Property::query()->find((int) $id) : null;
        }

        return $this->property;
    }

    /**
     * L'appelant planifie-t-il pour un tiers : super-admin, ou personnel ACTIF de l'agence du bien ?
     *
     * Le CRÉATEUR du bien n'y figure plus (vérification adverse, B1 et B2) : `property.user_id`
     * est aussi le bailleur propriétaire, et l'agent qui a créé le bien puis a quitté l'agence.
     * Classés gestionnaires, ils lisaient n'importe quelle fiche client de l'agence par
     * `customer_id` — la réponse en recopiait nom, téléphone et e-mail — et faisaient partir une
     * visite CONFIRMÉE, donc un SMS, vers un numéro libre, sur un bien même privé. La contrainte 4
     * ne laisse partir un SMS qu'après un geste de L'AGENCE. Le créateur non-personnel réserve
     * pour lui-même, comme tout visiteur.
     */
    public function managesProperty(): bool
    {
        $user = $this->user();
        $property = $this->property();

        return $user !== null && $property !== null && (
            $user->agitEnConsole()
            || PersonnelDeLAgence::personnelActifDe($user, $property->agency_id)
        );
    }

    protected function prepareForValidation(): void
    {
        parent::prepareForValidation();

        // TCK-2582 — depuis une demande, ce qui n'est pas donné vient d'elle : le bien, puis le nom,
        // le téléphone (ramené à E.164) et l'e-mail du demandeur. Rien n'en sort si l'appelant n'a
        // pas le droit de la citer : `authorize()` refuse avant la validation.
        $lead = $this->filled('contact_lead_id') ? $this->lead() : null;
        if ($lead !== null) {
            $fromLead = array_filter([
                'property_id' => $lead->property_id,
                'visitor_name' => $lead->name,
                'visitor_phone' => $lead->phone,
                'visitor_email' => $lead->email,
            ], fn ($value) => $value !== null && $value !== '');
            $this->merge(array_diff_key($fromLead, array_filter($this->all(), fn ($v) => $v !== null)));
        }

        if ($this->has('visitor_phone')) {
            $this->merge(['visitor_phone' => TelephoneSaisi::normaliser($this->input('visitor_phone'))]);
        }
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $manager = $this->managesProperty();
        $agencyId = $this->property()?->agency_id;
        // TCK-2582 — la fiche viendra de la demande (conversion, ou demande déjà rattachée) : le nom
        // et le téléphone du visiteur ne sont plus exigés.
        $lead = $this->filled('contact_lead_id') ? $this->lead() : null;
        $ficheDeLaDemande = $lead !== null && ($this->boolean('create_customer') || $lead->customer_id !== null);
        $visiteurExige = $manager && ! $ficheDeLaDemande;

        return [
            // TCK-1072 (P62.06) — pas d'`exists:properties,id` : le contrôleur rend à un bien absent le
            // refus d'un bien fermé aux visites.
            'property_id' => ['required', 'integer'],
            'customer_id' => $manager
                // TCK-3472 (P290.01) — la réponse rend les coordonnées de la fiche : l'appelant la lit, ou la demande la porte.
                ? ['nullable', 'integer', new ClientDeLAgence($agencyId, $this->user(), $lead?->customer_id, $this->only(ClientCite::CHAMPS))]
                : ['nullable'],
            'agent_id' => $manager
                ? ['nullable', 'integer', new PersonnelDeLAgence($agencyId)]
                : ['nullable'],
            'scheduled_at' => $manager
                ? ['required', 'date', new InstantIso, 'after:now']
                : ['required', 'date', new InstantIso, 'after:now', new CreneauDeVisite],
            'type' => ['nullable', Rule::enum(VisitType::class)],
            // Vérification adverse (m5) — le plafond de la route publique : une visite de 100 000
            // minutes, une fois confirmée, bloquait le bien.
            'duration_minutes' => ['nullable', 'integer', 'min:5', 'max:'.self::MAX_DURATION_MINUTES],
            'visitor_name' => $manager
                ? ['nullable', ...($visiteurExige ? ['required_without:customer_id'] : []), 'string', 'max:120']
                : ['nullable', 'string'],
            'visitor_phone' => $manager
                ? ['nullable', ...($visiteurExige ? ['required_without:customer_id'] : []), 'string', 'max:30', new TelephoneJoignable, new TelephoneSaisi]
                : ['nullable', 'string'],
            'visitor_email' => ['nullable', 'email'],
            'notes' => ['nullable', 'string'],
            'source' => ContactLeadPublicRequest::ATTRIBUTION,
            'medium' => ContactLeadPublicRequest::ATTRIBUTION,
            // TCK-2582 — la visite qui naît d'une demande (jugée dans `authorize()`).
            'contact_lead_id' => ['nullable', 'integer'],
            ...self::reglesDeLObjetCite(),
            'create_customer' => ['sometimes', 'boolean'],
            'allow_duplicate' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * TCK-2743 — l'heure reçue, ramenée à l'instant qu'elle désigne ({@see InstantRecu}) : la règle, la
     * comparaison et l'écriture lisent le même instant.
     */
    public function scheduledAt(): CarbonImmutable
    {
        return InstantRecu::utc((string) $this->validated('scheduled_at'));
    }
}
