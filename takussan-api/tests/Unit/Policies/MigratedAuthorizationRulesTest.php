<?php

namespace Tests\Unit\Policies;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Document;
use App\Models\Guarantor;
use App\Models\Inventory;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MaintenanceRequest;
use App\Models\Payout;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\Task;
use App\Models\User;
use App\Policies\BookingPaymentPolicy;
use App\Policies\BookingPolicy;
use App\Policies\CustomerPolicy;
use App\Policies\DocumentPolicy;
use App\Policies\GuarantorPolicy;
use App\Policies\InventoryPolicy;
use App\Policies\InvoicePolicy;
use App\Policies\LeasePaymentPolicy;
use App\Policies\LeasePolicy;
use App\Policies\MaintenanceRequestPolicy;
use App\Policies\PayoutPolicy;
use App\Policies\PropertyPolicy;
use App\Policies\PropertyVisitPolicy;
use App\Policies\TaskPolicy;
use App\Support\Plateforme\ConsoleCourante;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\MaintenanceActors;
use Tests\TestCase;

/**
 * TCK-306 — les règles d'autorisation que 25 contrôleurs redéfinissaient chacun de leur côté.
 *
 * **Pourquoi ce fichier, et pourquoi maintenant.** Mesuré le 2026-08-17 : 25 contrôleurs
 * définissaient leurs propres `authorizeAccess()` / `authorizeManage()`, 88 appels, la même
 * logique copiée-collée. Le lot où une erreur n'ouvre pas un test rouge mais **une porte** : une
 * clause perdue en déplaçant une règle ne produit rien de visible — elle produit un accès.
 *
 * Chaque test ci-dessous couvre **une clause** d'une règle migrée, et affirme sa réciproque :
 * l'acteur que la clause désigne passe, et un acteur d'une autre agence ne passe pas. C'est la
 * réciproque qui porte la preuve — sans elle, une policy qui rendrait `true` sans regarder
 * personne serait verte partout.
 *
 * ⚠ **Ces tests précèdent le recâblage des contrôleurs, pas l'écriture des policies** — une
 * assertion ne peut pas s'écrire avant son sujet. Ce qu'ils gardent, c'est l'étape risquée :
 * remplacer 88 `$this->authorizeAccess(...)` par `$this->authorize(...)`. Leur non-vacuité est
 * prouvée par ablation, clause par clause, et la sortie de ces ablations est dans le rapport.
 */
class MigratedAuthorizationRulesTest extends TestCase
{
    use MaintenanceActors, RefreshDatabase;

    private Agency $agency;

    private Agency $autreAgence;

    /** Membre de l'agence propriétaire — la clause « périmètre d'agence ». */
    private User $membre;

    /** Membre d'une AUTRE agence — la réciproque de toutes les clauses. */
    private User $etranger;

    private User $superAdmin;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        $this->autreAgence = Agency::factory()->create();

        $this->membre = User::factory()->create();
        $this->materializeRoleProfile($this->membre, 'agent', $this->agency);

        $this->etranger = User::factory()->create();
        $this->materializeRoleProfile($this->etranger, 'agent', $this->autreAgence);

        $this->superAdmin = User::factory()->create();
        $this->materializeRoleProfile($this->superAdmin, 'super_admin');
    }

    /** Un utilisateur sans aucun profil : `agency_id` vaut null, aucune clause ne le désigne. */
    private function quidam(): User
    {
        return User::factory()->create();
    }

    // -----------------------------------------------------------------
    // Property — la règle la plus copiée : DIX contrôleurs la portaient
    // -----------------------------------------------------------------

    public function test_property_view_admits_owner_agency_and_super_admin_only(): void
    {
        // TCK-1705 (P153.01) — sur un bien d'agence, `user_id` ne vaut titre que pour qui a un
        // profil dans l'agence : le propriétaire y est bailleur (l'auteur sans profil, l'agent
        // retiré, est refusé par `MembreRetireBiensSaisisTest`).
        $proprietaire = $this->quidam();
        $this->materializeRoleProfile($proprietaire, 'owner', $this->agency);
        $property = Property::factory()->create([
            'user_id' => $proprietaire->id,
            'agency_id' => $this->agency->id,
        ]);
        $policy = app(PropertyPolicy::class);

        $this->assertTrue($policy->view($proprietaire, $property), 'propriétaire');
        $this->assertTrue($policy->view($this->membre, $property), "périmètre d'agence");
        $this->assertTrue(ConsoleCourante::pendant(fn () => $policy->view($this->superAdmin, $property)), 'super-admin, dans la console');
        $this->assertFalse($policy->view($this->superAdmin, $property), 'super-admin hors de la console (ADR-0144) : un compte comme un autre');

        $this->assertFalse($policy->view($this->etranger, $property), 'agence tierce');
        $this->assertFalse($policy->view($this->quidam(), $property), 'sans profil');
    }

    // -----------------------------------------------------------------
    // Lease — la clause LOCATAIRE sépare view de update
    // -----------------------------------------------------------------

    public function test_lease_view_admits_the_tenant_but_update_does_not(): void
    {
        $bailleur = $this->quidam();
        // TCK-1722 (P160.03) — le bailleur d'un bail d'agence y a un profil de bailleur : sans lui,
        // `landlord_id` ne lui donne pas les gestes du bailleur.
        $this->materializeRoleProfile($bailleur, 'owner', $this->agency);
        $locataireUser = $this->quidam();
        $customer = Customer::factory()->create([
            'user_id' => $locataireUser->id,
            'agency_id' => $this->agency->id,
        ]);
        $lease = Lease::factory()->create([
            'landlord_id' => $bailleur->id,
            'agency_id' => $this->agency->id,
            'tenant_id' => $customer->id,
        ]);
        $policy = new LeasePolicy;

        $this->assertTrue($policy->view($bailleur, $lease), 'bailleur');
        $this->assertTrue($policy->view($this->membre, $lease), "périmètre d'agence");
        $this->assertTrue($policy->view($locataireUser, $lease), 'LOCATAIRE — la clause propre à view');
        $this->assertFalse($policy->view($this->etranger, $lease), 'agence tierce');

        $this->assertTrue($policy->update($bailleur, $lease), 'bailleur');
        $this->assertTrue($policy->update($this->membre, $lease), "périmètre d'agence");
        $this->assertFalse(
            $policy->update($locataireUser, $lease),
            'le locataire LIT son bail, il ne le modifie pas — la clause absente de update',
        );
    }

    // -----------------------------------------------------------------
    // Booking — le créateur et le client lisent, ils n'administrent pas
    // -----------------------------------------------------------------

    public function test_booking_view_admits_creator_and_customer_but_update_does_not(): void
    {
        $createur = $this->quidam();
        // P218.03 (TCK-2196) — la branche du créateur exige qu'il soit encore membre de l'agence
        // (ADR-0031, amendement du 2026-10-24) : un bailleur actif, qui n'est pas du personnel.
        $this->materializeRoleProfile($createur, 'owner', $this->agency);
        $clientUser = $this->quidam();
        $proprietaire = $this->quidam();
        // TCK-1707 (P153.02) — le propriétaire d'un bien d'agence y a un profil de bailleur.
        $this->materializeRoleProfile($proprietaire, 'owner', $this->agency);
        $customer = Customer::factory()->create([
            'user_id' => $clientUser->id,
            'agency_id' => $this->agency->id,
        ]);
        $property = Property::factory()->create([
            'user_id' => $proprietaire->id,
            'agency_id' => $this->agency->id,
        ]);
        $booking = Booking::factory()->create([
            'created_by_id' => $createur->id,
            'customer_id' => $customer->id,
            'property_id' => $property->id,
            'agency_id' => $this->agency->id,
        ]);
        $policy = new BookingPolicy;

        $this->assertTrue($policy->view($createur, $booking), 'créateur');
        $this->assertTrue($policy->view($clientUser, $booking), 'client');
        $this->assertTrue($policy->view($proprietaire, $booking), 'propriétaire du bien');
        $this->assertTrue($policy->view($this->membre, $booking), "périmètre d'agence");
        $this->assertFalse($policy->view($this->etranger, $booking), 'agence tierce');

        $this->assertFalse($policy->update($createur, $booking), 'le créateur seul n’administre pas');
        $this->assertFalse($policy->update($clientUser, $booking), 'le client n’administre pas');
        $this->assertTrue($policy->update($proprietaire, $booking), 'propriétaire du bien');
        $this->assertTrue($policy->update($this->membre, $booking), "périmètre d'agence");
    }

    // -----------------------------------------------------------------
    // Customer
    // -----------------------------------------------------------------

    public function test_customer_view_admits_the_creator_and_the_agency(): void
    {
        // TCK-591 (verif-591 M1, décision de la session) — l'auteur garde sa fiche tant qu'il est
        // MEMBRE actif de l'agence de la fiche (ici un bailleur) ; hors de l'agence, il la perd.
        $createur = $this->quidam();
        $this->materializeRoleProfile($createur, 'owner', $this->agency);
        $customer = Customer::factory()->create([
            'added_by_id' => $createur->id,
            'agency_id' => $this->agency->id,
        ]);
        $policy = new CustomerPolicy;

        $this->assertTrue($policy->view($createur, $customer), 'celui qui l’a ajouté, membre de l’agence');
        $parti = $this->quidam();
        $this->assertFalse(
            $policy->view($parti, Customer::factory()->create(['added_by_id' => $parti->id, 'agency_id' => $this->agency->id])),
            'l’auteur qui n’est plus de l’agence',
        );
        $this->assertTrue($policy->view($this->membre, $customer), "périmètre d'agence");
        $this->assertTrue(ConsoleCourante::pendant(fn () => $policy->view($this->superAdmin, $customer)), 'super-admin, dans la console');
        $this->assertFalse($policy->view($this->etranger, $customer), 'agence tierce');
    }

    // -----------------------------------------------------------------
    // Guarantor — l'agence passe par addedBy, pas par une colonne du modèle
    // -----------------------------------------------------------------

    public function test_guarantor_view_derives_the_agency_from_the_creator(): void
    {
        $guarantor = Guarantor::factory()->create(['added_by_id' => $this->membre->id]);
        $policy = new GuarantorPolicy;

        $this->assertTrue($policy->view($this->membre, $guarantor), 'celui qui l’a ajoutée');
        $this->assertTrue(ConsoleCourante::pendant(fn () => $policy->view($this->superAdmin, $guarantor)), 'super-admin, dans la console');
        $this->assertFalse($policy->view($this->etranger, $guarantor), 'agence tierce');
        $this->assertFalse($policy->view($this->quidam(), $guarantor), 'sans profil');
    }

    // -----------------------------------------------------------------
    // Inventory — le locataire lit, il ne modifie pas
    // -----------------------------------------------------------------

    public function test_inventory_view_admits_the_tenant_but_update_does_not(): void
    {
        $conducteur = $this->quidam();
        // P218.04 (TCK-2198) — le conducteur encore membre de l'agence du bien : un bailleur actif.
        $this->materializeRoleProfile($conducteur, 'owner', $this->agency);
        $locataireUser = $this->quidam();
        $customer = Customer::factory()->create([
            'user_id' => $locataireUser->id,
            'agency_id' => $this->agency->id,
        ]);
        $property = Property::factory()->create(['agency_id' => $this->agency->id]);
        $inventory = Inventory::factory()->create([
            'property_id' => $property->id,
            'conducted_by' => $conducteur->id,
            'tenant_id' => $customer->id,
        ]);
        $policy = new InventoryPolicy;

        $this->assertTrue($policy->view($conducteur, $inventory), 'celui qui l’a conduit');
        $this->assertTrue($policy->view($locataireUser, $inventory), 'LOCATAIRE — clause propre à view');
        $this->assertTrue($policy->view($this->membre, $inventory), "périmètre d'agence du bien");
        $this->assertFalse($policy->view($this->etranger, $inventory), 'agence tierce');

        $this->assertTrue($policy->update($conducteur, $inventory));
        $this->assertFalse(
            $policy->update($locataireUser, $inventory),
            'le locataire conteste son état des lieux, il ne le réécrit pas',
        );
    }

    // -----------------------------------------------------------------
    // Invoice — le client facturé lit, il n'administre pas
    // -----------------------------------------------------------------

    public function test_invoice_view_admits_the_billed_customer_but_update_does_not(): void
    {
        $emetteur = $this->quidam();
        // P218.03 (TCK-2196) — l'émetteur encore membre de l'agence (ADR-0031, amendement du
        // 2026-10-24) : un bailleur actif, qui n'est pas du personnel.
        $this->materializeRoleProfile($emetteur, 'owner', $this->agency);
        $clientUser = $this->quidam();
        $customer = Customer::factory()->create([
            'user_id' => $clientUser->id,
            'agency_id' => $this->agency->id,
        ]);
        $invoice = Invoice::factory()->create([
            'issued_by_id' => $emetteur->id,
            'agency_id' => $this->agency->id,
            'customer_id' => $customer->id,
        ]);
        $policy = new InvoicePolicy;

        $this->assertTrue($policy->view($emetteur, $invoice), 'émetteur');
        $this->assertTrue($policy->view($clientUser, $invoice), 'client facturé — clause propre à view');
        $this->assertTrue($policy->view($this->membre, $invoice), "périmètre d'agence");
        $this->assertFalse($policy->view($this->etranger, $invoice), 'agence tierce');

        $this->assertTrue($policy->update($emetteur, $invoice));
        $this->assertFalse($policy->update($clientUser, $invoice), 'le client ne modifie pas sa facture');
    }

    // -----------------------------------------------------------------
    // Payout — le bénéficiaire lit, il ne marque pas « payé »
    // -----------------------------------------------------------------

    public function test_payout_view_admits_the_beneficiary_but_update_does_not(): void
    {
        $beneficiaire = $this->quidam();
        // TCK-587 (ADR-0031 §2) — l'émetteur ne gère le versement que s'il est du PERSONNEL de
        // l'agence émettrice ; émettre exige `payouts.create`, un émetteur sans profil n'existe pas.
        $emetteur = User::factory()->withAgentProfile($this->agency)->create();
        $payout = Payout::factory()->create([
            'landlord_id' => $beneficiaire->id,
            'issued_by_id' => $emetteur->id,
            'agency_id' => $this->agency->id,
        ]);
        $policy = new PayoutPolicy;

        $this->assertTrue($policy->view($beneficiaire, $payout), 'bénéficiaire — clause propre à view');
        $this->assertTrue($policy->view($emetteur, $payout), 'émetteur');
        $this->assertTrue($policy->view($this->membre, $payout), "périmètre d'agence");
        $this->assertFalse($policy->view($this->etranger, $payout), 'agence tierce');

        $this->assertFalse(
            $policy->update($beneficiaire, $payout),
            'un bailleur voit son versement, il ne le déclare pas payé',
        );
        $this->assertTrue($policy->update($emetteur, $payout));
    }

    // -----------------------------------------------------------------
    // MaintenanceRequest — quatre rôles distincts, quatre règles distinctes
    // -----------------------------------------------------------------

    public function test_maintenance_request_separates_requester_provider_and_owner_side(): void
    {
        $demandeur = $this->quidam();
        // TCK-592 — un prestataire réel : profil actif, collaboration active avec l'agence du bien.
        $prestataire = $this->providerFor($this->agency);
        $proprietaire = $this->quidam();
        // TCK-1709 (P153.03) — le propriétaire d'un bien d'agence y a un profil de bailleur.
        $this->materializeRoleProfile($proprietaire, 'owner', $this->agency);
        $property = Property::factory()->create([
            'user_id' => $proprietaire->id,
            'agency_id' => $this->agency->id,
        ]);
        $mr = MaintenanceRequest::factory()->create([
            'property_id' => $property->id,
            'requester_id' => $demandeur->id,
            'assigned_to' => $prestataire->id,
        ]);
        $policy = new MaintenanceRequestPolicy;

        // view : demandeur + prestataire + propriétaire + agence
        $this->assertTrue($policy->view($demandeur, $mr), 'DEMANDEUR — clause propre à view');
        $this->assertTrue($policy->view($prestataire, $mr), 'prestataire assigné');
        $this->assertTrue($policy->view($proprietaire, $mr), 'propriétaire du bien');
        $this->assertTrue($policy->view($this->membre, $mr), "périmètre d'agence");
        $this->assertFalse($policy->view($this->etranger, $mr), 'agence tierce');

        // update : le demandeur sort
        $this->assertFalse(
            $policy->update($demandeur, $mr),
            'celui qui signale une panne ne décide pas de sa résolution',
        );
        $this->assertTrue($policy->update($prestataire, $mr));

        // manageQuotes : côté donneur d'ordre seulement
        $this->assertTrue($policy->manageQuotes($proprietaire, $mr));
        $this->assertTrue($policy->manageQuotes($this->membre, $mr));
        $this->assertFalse($policy->manageQuotes($prestataire, $mr), 'le prestataire n’accepte pas son propre devis');
        $this->assertFalse($policy->manageQuotes($demandeur, $mr));

        // actAsProvider : le prestataire assigné, et lui seul
        $this->assertTrue($policy->actAsProvider($prestataire, $mr));
        $this->assertFalse($policy->actAsProvider($proprietaire, $mr), 'le propriétaire ne soumet pas de devis');
        $this->assertFalse($policy->actAsProvider($this->membre, $mr), "l'agence non plus");
    }

    // -----------------------------------------------------------------
    // PropertyVisit — le visiteur et le client lisent, ils n'administrent pas
    // -----------------------------------------------------------------

    public function test_property_visit_view_admits_visitor_and_customer_but_update_does_not(): void
    {
        $visiteur = $this->quidam();
        // TCK-590 (passe 3, M7′) — sur un bien d'agence, l'agent assigné lit la visite tant qu'il
        // est du personnel de l'agence : un quidam assigné ne la lit plus.
        $agent = $this->quidam();
        $this->materializeRoleProfile($agent, 'agent', $this->agency);
        $agentParti = $this->quidam();
        $clientUser = $this->quidam();
        $customer = Customer::factory()->create([
            'user_id' => $clientUser->id,
            'agency_id' => $this->agency->id,
        ]);
        $property = Property::factory()->create(['agency_id' => $this->agency->id]);
        $visit = PropertyVisit::factory()->create([
            'property_id' => $property->id,
            'visitor_id' => $visiteur->id,
            'agent_id' => $agent->id,
            'customer_id' => $customer->id,
        ]);
        $policy = new PropertyVisitPolicy;
        $visiteDuParti = PropertyVisit::factory()->create(['property_id' => $property->id, 'agent_id' => $agentParti->id]);
        $this->assertFalse($policy->view($agentParti, $visiteDuParti), "assigné, mais hors du personnel de l'agence");

        $this->assertTrue($policy->view($visiteur, $visit), 'VISITEUR — clause propre à view');
        $this->assertTrue($policy->view($clientUser, $visit), 'CLIENT — clause propre à view');
        $this->assertTrue($policy->view($agent, $visit), 'agent');
        $this->assertTrue($policy->view($this->membre, $visit), "périmètre d'agence");
        $this->assertFalse($policy->view($this->etranger, $visit), 'agence tierce');

        $this->assertFalse($policy->update($visiteur, $visit), 'le visiteur ne réécrit pas la visite');
        $this->assertFalse($policy->update($clientUser, $visit));
        $this->assertTrue($policy->update($agent, $visit));
    }

    // -----------------------------------------------------------------
    // Task — la seule règle du lot SANS clause d'agence
    // -----------------------------------------------------------------

    public function test_task_view_is_personal_and_ignores_the_agency(): void
    {
        $createur = $this->quidam();
        $assigne = $this->quidam();
        $task = Task::factory()->create([
            'created_by_id' => $createur->id,
            'assigned_to_id' => $assigne->id,
        ]);
        $policy = new TaskPolicy;

        $this->assertTrue($policy->view($createur, $task), 'créateur');
        $this->assertTrue($policy->view($assigne, $task), 'assigné');
        $this->assertTrue(ConsoleCourante::pendant(fn () => $policy->view($this->superAdmin, $task)), 'super-admin, dans la console');
        $this->assertFalse(
            $policy->view($this->membre, $task),
            "une tâche est PERSONNELLE : l'agence ne la lit pas — seule règle du lot sans clause d'agence",
        );
    }

    public function test_task_attach_to_reads_two_different_ownership_columns(): void
    {
        $policy = new TaskPolicy;

        // Property porte la propriété par `user_id`
        // TCK-1705 (P153.01) — le propriétaire d'un bien d'agence y a un profil de bailleur.
        $proprietaire = $this->quidam();
        $this->materializeRoleProfile($proprietaire, 'owner', $this->autreAgence);
        $property = Property::factory()->create([
            'user_id' => $proprietaire->id,
            'agency_id' => $this->autreAgence->id,
        ]);
        $this->assertTrue($policy->attachTo($proprietaire, $property), 'Property → user_id');

        // Customer porte la propriété par `added_by_id`
        // TCK-591 (verif-591 M1) — l'auteur doit être membre de l'agence de la fiche.
        $ajouteur = $this->quidam();
        $this->materializeRoleProfile($ajouteur, 'owner', $this->autreAgence);
        $customer = Customer::factory()->create([
            'added_by_id' => $ajouteur->id,
            'agency_id' => $this->autreAgence->id,
        ]);
        $this->assertTrue($policy->attachTo($ajouteur, $customer), 'Customer → added_by_id');

        // et l'agence dans les deux cas
        $customerIci = Customer::factory()->create(['agency_id' => $this->agency->id]);
        $this->assertTrue($policy->attachTo($this->membre, $customerIci), "périmètre d'agence");
        $this->assertFalse($policy->attachTo($this->etranger, $customerIci), 'agence tierce');
    }

    // -----------------------------------------------------------------
    // Document — sept branches polymorphes, et update BIEN plus étroit que view
    // -----------------------------------------------------------------

    public function test_document_update_is_narrower_than_view(): void
    {
        // P218.06 (TCK-2295) — le téléverseur suit la règle d'auteur (ADR-0031, amendement du
        // 2026-10-25, D3) : il garde le document tant qu'il est membre de l'agence du porteur.
        $televerseur = $this->quidam();
        $this->materializeRoleProfile($televerseur, 'owner', $this->agency);
        $property = Property::factory()->create(['agency_id' => $this->agency->id]);
        $document = Document::factory()->create([
            'uploaded_by' => $televerseur->id,
            'documentable_type' => Property::class,
            'documentable_id' => $property->id,
        ]);
        $policy = new DocumentPolicy;

        $this->assertTrue($policy->view($televerseur, $document), 'celui qui l’a téléversé');
        $this->assertTrue($policy->view($this->membre, $document), 'agence du bien porteur — via attachTo');
        $this->assertFalse($policy->view($this->etranger, $document), 'agence tierce');

        $this->assertTrue($policy->update($televerseur, $document));
        $this->assertFalse(
            $policy->update($this->membre, $document),
            "update est réservé au téléverseur : l'agence lit le document, elle ne le remplace pas",
        );
    }

    public function test_document_attach_to_covers_each_polymorphic_branch(): void
    {
        $policy = new DocumentPolicy;
        $moi = $this->quidam();

        // Les modèles porteurs sont rattachés à `autreAgence` : `membre` (agence A) est donc le
        // tiers, et `etranger` (agence B) serait légitimement admis par la clause d'agence.
        // TCK-2027 (P190.05) — `user_id` et `landlord_id` ne valent bailleur que pour un
        // propriétaire de l'agence du porteur (`BailleurDuBien`) : `moi` en détient le profil.
        OwnerProfile::query()->create(['user_id' => $moi->id, 'agency_id' => $this->autreAgence->id]);
        $property = Property::factory()->create(['user_id' => $moi->id, 'agency_id' => $this->autreAgence->id]);
        $this->assertTrue($policy->attachTo($moi, $property), 'Property → user_id');
        $this->assertTrue($policy->attachTo($this->etranger, $property), 'Property → agency_id');
        $this->assertFalse($policy->attachTo($this->membre, $property), 'agence tierce');

        $lease = Lease::factory()->create(['landlord_id' => $moi->id, 'agency_id' => $this->autreAgence->id]);
        $this->assertTrue($policy->attachTo($moi, $lease), 'Lease → landlord_id');

        $booking = Booking::factory()->create(['created_by_id' => $moi->id, 'agency_id' => $this->autreAgence->id]);
        $this->assertTrue($policy->attachTo($moi, $booking), 'Booking → created_by_id');

        $customer = Customer::factory()->create(['added_by_id' => $moi->id, 'agency_id' => $this->autreAgence->id]);
        $this->assertTrue($policy->attachTo($moi, $customer), 'Customer → added_by_id');

        // User : soi-même, et personne d'autre
        $this->assertTrue($policy->attachTo($moi, $moi), 'User → soi-même');
        $this->assertFalse($policy->attachTo($moi, $this->membre), 'User → un autre compte');

        // Agency : l'agence est comparée à l'ID du modèle, pas à une colonne agency_id
        $this->assertTrue($policy->attachTo($this->membre, $this->agency), 'Agency → id');
        $this->assertFalse($policy->attachTo($this->membre, $this->autreAgence));

        // Un type non prévu est refusé — le `return false` final
        $this->assertFalse($policy->attachTo($moi, Payout::factory()->create()), 'type non prévu');
    }

    // -----------------------------------------------------------------
    // Paiements — le test polymorphe devient une policy par modèle
    // -----------------------------------------------------------------

    public function test_booking_payment_update_follows_the_booking(): void
    {
        $clientUser = $this->quidam();
        $customer = Customer::factory()->create(['user_id' => $clientUser->id, 'agency_id' => $this->agency->id]);
        $booking = Booking::factory()->create([
            'agency_id' => $this->agency->id,
            'customer_id' => $customer->id,
        ]);
        $payment = BookingPayment::factory()->create(['booking_id' => $booking->id]);
        $policy = new BookingPaymentPolicy;

        $this->assertTrue($policy->update($this->membre, $payment), "périmètre d'agence de la réservation");
        $this->assertTrue($policy->update($clientUser, $payment), 'client de la réservation');
        $this->assertTrue(ConsoleCourante::pendant(fn () => $policy->update($this->superAdmin, $payment)), 'super-admin, dans la console');
        $this->assertFalse($policy->update($this->etranger, $payment), 'agence tierce');
    }

    public function test_lease_payment_update_follows_the_lease(): void
    {
        // TCK-2183 (P217.04) — le bailleur au sens de `BailleurDuBien` : un profil propriétaire dans
        // l'agence du bail. Désigné sans en détenir aucun (l'agent créateur retiré), il n'est plus admis.
        $bailleur = $this->quidam();
        OwnerProfile::query()->create(['user_id' => $bailleur->id, 'agency_id' => $this->agency->id]);
        $designeSansProfil = $this->quidam();
        $lease = Lease::factory()->create([
            'landlord_id' => $bailleur->id,
            'agency_id' => $this->agency->id,
        ]);
        $payment = LeasePayment::factory()->create(['lease_id' => $lease->id]);
        $policy = new LeasePaymentPolicy;

        $this->assertTrue($policy->update($bailleur, $payment), 'bailleur');
        $lease->forceFill(['landlord_id' => $designeSansProfil->id])->save();
        $this->assertFalse($policy->update($designeSansProfil, $payment->fresh()), 'désigné sans profil propriétaire');
        $lease->forceFill(['landlord_id' => $bailleur->id])->save();
        $payment = $payment->fresh();
        $this->assertTrue($policy->update($this->membre, $payment), "périmètre d'agence du bail");
        $this->assertFalse($policy->update($this->etranger, $payment), 'agence tierce');
    }
}
