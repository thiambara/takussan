<?php

namespace Tests\Feature\Pont;

use App\Jobs\SendDeferredSmsJob;
use App\Models\ActionLink;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\UserStatus;
use App\Models\Enums\VisitStatus;
use App\Models\MaintenanceRequest;
use App\Models\Message;
use App\Models\MessageRelay;
use App\Models\PropertyContactLead;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Models\WhatsappContact;
use App\Services\Messaging\EvenementsDuFil;
use App\Services\Pont\Canaux\SuiviDesSms;
use App\Services\Pont\JointsParLePont;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\ApiTestCase;
use Tests\Support\Pont\FauxCanal;
use Tests\Support\SceneDuPont;

/**
 * TCK-3173 (ADR-0132, amendement du 2026-12-23, § 2) — un compte bloqué est coupé du pont dans les deux sens jusqu'à son
 * rétablissement : rien n'entre (ni fil, ni prospect ; une trace sans texte), rien ne part (relais, SMS, lien). STOP et
 * START restent lus. Rétabli, tout reprend sans rejouer ce qui a été écarté. Le même compte, actif, est le témoin.
 */
class CompteBloqueAuPontTest extends ApiTestCase
{
    use RefreshDatabase;
    use SceneDuPont;

    protected function setUp(): void
    {
        parent::setUp();
        FauxCanal::remettreAZero();
        $this->monterLePont();
        $this->agence->update(['settings' => array_replace($this->agence->settings ?? [], ['owners_confirm_visits' => true])]);
    }

    /** Le faux canal en tête de l'ordre de repli, pour lire ce qui part. */
    private function parLeFauxCanal(): void
    {
        config()->set('messagerie.canaux.'.FauxCanal::NOM, ['actif' => true, 'pilote' => FauxCanal::class]);
        config()->set('messagerie.repli', [FauxCanal::NOM, 'sms']);
        FauxCanal::$numeros = ['FAUX-A' => $this->agence->id];
        FauxCanal::$boutons = true;
    }

    private function statut(UserStatus $statut): void
    {
        $this->bailleur->forceFill(['status' => $statut])->save();
        $this->travel(1)->minutes();
    }

    /** @param  array<string, string>  $corps */
    private function recevoirDuFaux(array $corps): void
    {
        $this->withHeaders(['X-Faux-Signature' => 'ok'])->postJson('/api/webhooks/messagerie/faux/'.FauxCanal::JETON, [
            'messages' => [['de' => self::TEL_BAILLEUR, 'vers' => 'FAUX-A', 'id' => 'faux-in-'.uniqid('', true)] + $corps],
        ])->assertOk();
    }

    /** @return list<string> */
    private function duBailleur(): array
    {
        return Message::query()->where('sender_id', $this->bailleur->id)->orderBy('id')->pluck('content')->all();
    }

    private function visiteReprogrammee(): void
    {
        $visite = PropertyVisit::factory()->create([
            'property_id' => $this->bien->id, 'visitor_id' => User::factory()->create()->id, 'agent_id' => $this->auteur->id,
            'status' => VisitStatus::Scheduled, 'scheduled_at' => now()->addDays(3), 'duration_minutes' => 30,
        ]);
        app(EvenementsDuFil::class)->ecrire($this->fil, $visite, 'visit.rescheduled', ['scheduled_at' => null], [$this->bailleur]);
    }

    public function test_son_message_n_entre_ni_dans_un_fil_ni_en_prospect_et_ne_laisse_qu_une_trace_sans_texte(): void
    {
        $this->recevoir([$this->texte('wamid.ACTIF', self::TEL_BAILLEUR, 'Actif.')])->assertOk();
        $this->assertSame(['Actif.'], $this->duBailleur());

        $this->statut(UserStatus::Blocked);
        $this->recevoir([$this->texte('wamid.BLOQUE', self::TEL_BAILLEUR, 'Je suis bloqué.')])->assertOk();
        // Sans fil où écrire, un compte actif deviendrait un prospect : pas lui.
        $this->fil->participants()->updateExistingPivot($this->bailleur->id, ['left_at' => now()]);
        $this->recevoir([$this->texte('wamid.BLOQUE-2', self::TEL_BAILLEUR, 'Encore moi.')])->assertOk();
        $this->fil->participants()->updateExistingPivot($this->bailleur->id, ['left_at' => null]);

        $this->assertSame(['Actif.'], $this->duBailleur());
        $this->assertSame(0, PropertyContactLead::query()->count());
        $traces = MessageRelay::query()->whereIn('provider_message_id', ['wamid.BLOQUE', 'wamid.BLOQUE-2'])->get();
        $this->assertCount(2, $traces);
        foreach ($traces as $trace) {
            $this->assertSame([$this->bailleur->id, null, null, null], [$trace->user_id, $trace->message_id, $trace->conversation_id, $trace->property_contact_lead_id]);
            $this->assertStringNotContainsString('moi', (string) json_encode($trace->getAttributes()));
        }

        $this->statut(UserStatus::Active);
        $this->recevoir([$this->texte('wamid.RETABLI', self::TEL_BAILLEUR, 'De retour.')])->assertOk();
        // Le fournisseur rejoue ses webhooks : ce qui a été écarté le reste.
        $this->recevoir([$this->texte('wamid.BLOQUE', self::TEL_BAILLEUR, 'Je suis bloqué.')])->assertOk();
        $this->assertSame(['Actif.', 'De retour.'], $this->duBailleur());
    }

    public function test_ni_relais_ni_lien_ne_part_vers_lui_et_rien_n_est_rejoue(): void
    {
        $this->parLeFauxCanal();
        $this->recevoirDuFaux(['texte' => 'Bonjour.']);
        $this->ecrireUnMessage('Témoin.');
        $this->visiteReprogrammee();
        $this->assertCount(2, FauxCanal::$envois);
        $this->assertSame(1, ActionLink::query()->count());
        FauxCanal::$envois = [];

        $this->statut(UserStatus::Blocked);
        $this->ecrireUnMessage('Pendant le blocage.');
        $this->visiteReprogrammee();
        $this->assertSame([], FauxCanal::$envois);
        $this->assertSame(1, ActionLink::query()->count());

        $this->statut(UserStatus::Active);
        $this->ecrireUnMessage('Après.');
        $this->visiteReprogrammee();
        $this->assertCount(2, FauxCanal::$envois);
        $this->assertStringEndsWith('Après.', (string) FauxCanal::$envois[0]['texte']);
        $this->assertSame(2, ActionLink::query()->count());
    }

    /** La politique d'une intervention ne lit pas l'état du compte : c'est l'émission du lien qui l'écarte. */
    public function test_un_prestataire_bloque_ne_recoit_pas_le_lien_de_son_intervention(): void
    {
        $this->parLeFauxCanal();
        $prestataire = User::factory()->create(['phone' => '+221775556677', 'phone_verified_at' => now()]);
        $this->fil->participants()->attach($prestataire->id, ['role' => 'member', 'joined_at' => now()]);
        MessageRelay::query()->create([
            'purpose' => MessageRelay::PURPOSE_INVITATION, 'direction' => MessageRelay::DIRECTION_OUT, 'conversation_id' => $this->fil->id,
            'user_id' => $prestataire->id, 'channel' => FauxCanal::NOM, 'phone' => $prestataire->phone, 'status' => MessageRelay::STATUS_ACCEPTE,
        ]);
        $mr = MaintenanceRequest::factory()->create([
            'property_id' => $this->bien->id, 'requester_id' => $this->locataire->id, 'assigned_to' => $prestataire->id, 'status' => MaintenanceStatus::Assigned,
        ]);

        $prestataire->forceFill(['status' => UserStatus::Blocked])->save();
        app(EvenementsDuFil::class)->ecrire($this->fil, $mr, 'maintenance.assigned');
        $this->assertSame([0, []], [ActionLink::query()->count(), FauxCanal::$envois]);

        $prestataire->forceFill(['status' => UserStatus::Active])->save();
        app(EvenementsDuFil::class)->ecrire($this->fil, $mr, 'maintenance.assigned');
        $this->assertSame(1, ActionLink::query()->count());
    }

    /** TCK-3223 (P263.03) — l'agence lit qu'il ne peut pas être joint, sans que le blocage soit nommé ; rien n'est tracé. */
    public function test_l_inviter_au_pont_est_refuse_sans_nommer_le_blocage(): void
    {
        $this->parLeFauxCanal();
        Sanctum::actingAs($this->auteur);
        $inviter = fn () => $this->postJson('/api/conversations/'.$this->fil->id.'/pont/invitations', ['user_id' => $this->bailleur->id], ['Accept-Language' => 'fr']);
        $invitations = fn (): int => MessageRelay::query()->where('purpose', MessageRelay::PURPOSE_INVITATION)->count();

        foreach ([UserStatus::Blocked, UserStatus::Deleted] as $statut) {
            $this->statut($statut);
            $inviter()->assertStatus(422)
                ->assertJsonPath('code', 'pont.unreachable')
                ->assertJsonPath('message', 'Cette personne ne peut pas être jointe pour le moment.');
        }
        $this->assertSame([[], 0], [FauxCanal::$envois, $invitations()]);

        $this->statut(UserStatus::Active);
        $inviter()->assertCreated();
        $this->assertSame([1, 1], [count(FauxCanal::$envois), $invitations()]);
    }

    /** Bloqué entre l’envoi et son échec tardif : le canal suivant n’est pas tenté. */
    public function test_le_repli_tardif_ne_part_pas_non_plus(): void
    {
        $this->parLeFauxCanal();
        $this->recevoirDuFaux(['texte' => 'Bonjour.']);
        $m = $this->ecrireUnMessage('Tardif.');
        $id = (string) MessageRelay::query()->where('message_id', $m->id)->where('direction', 'out')->value('provider_message_id');

        $this->statut(UserStatus::Blocked);
        $this->withHeaders(['X-Faux-Signature' => 'ok'])->postJson('/api/webhooks/messagerie/faux/'.FauxCanal::JETON, ['accuses' => [['id' => $id, 'statut' => 'failed']]])->assertOk();

        $this->assertSame(['echec'], MessageRelay::query()->where('message_id', $m->id)->where('direction', 'out')->pluck('status')->all());
    }

    public function test_un_sms_du_pont_retenu_pour_la_nuit_ne_part_pas_vers_lui(): void
    {
        $suivi = app(SuiviDesSms::class);
        $programme = fn (string $reference): MessageRelay => MessageRelay::query()->create([
            'purpose' => MessageRelay::PURPOSE_MESSAGE, 'direction' => MessageRelay::DIRECTION_OUT, 'conversation_id' => $this->fil->id,
            'user_id' => $this->bailleur->id, 'channel' => 'sms', 'phone' => self::TEL_BAILLEUR, 'provider_message_id' => $reference,
            'status' => MessageRelay::STATUS_PROGRAMME,
        ]);
        $temoin = $programme('differe:temoin');
        $this->assertTrue($suivi->peutPartir('differe:temoin'));
        $this->assertSame(MessageRelay::STATUS_PROGRAMME, $temoin->fresh()->status);

        $retenu = $programme('differe:retenu');
        $this->statut(UserStatus::Blocked);
        SendDeferredSmsJob::dispatchSync([self::TEL_BAILLEUR], 'Bonjour', [SuiviDesSms::CLE => 'differe:retenu']);

        $this->assertSame(MessageRelay::STATUS_NON_ENVOYE, $retenu->fresh()->status);
    }

    public function test_stop_et_start_restent_lus(): void
    {
        $this->statut(UserStatus::Blocked);
        $contact = fn (): ?WhatsappContact => WhatsappContact::query()->where('phone', self::TEL_BAILLEUR)->first();

        $this->recevoir([$this->texte('wamid.STOP', self::TEL_BAILLEUR, 'STOP')])->assertOk();
        $this->assertTrue($contact()?->isOptedOut());

        $this->recevoir([$this->texte('wamid.START', self::TEL_BAILLEUR, 'START')])->assertOk();
        $this->assertFalse($contact()?->isOptedOut());
    }

    /** Le bouton d'une invitation est un message entrant comme un autre : écarté, il ne joint personne. */
    public function test_son_accord_a_une_invitation_est_ecarte(): void
    {
        $this->parLeFauxCanal();
        Sanctum::actingAs($this->auteur);
        $this->postJson('/api/conversations/'.$this->fil->id.'/pont/invitations', ['user_id' => $this->bailleur->id])->assertCreated();
        $bouton = ['bouton' => 'pont-invitation:'.MessageRelay::query()->where('purpose', MessageRelay::PURPOSE_INVITATION)->value('id')];
        $etat = fn (): ?string => app(JointsParLePont::class)->etat($this->fil, $this->bailleur->id);

        $this->statut(UserStatus::Blocked);
        $this->recevoirDuFaux($bouton);
        $this->assertSame(JointsParLePont::EN_ATTENTE, $etat());
        $this->assertSame([], FauxCanal::$accords);

        $this->statut(UserStatus::Active);
        $this->recevoirDuFaux($bouton);
        $this->assertSame(JointsParLePont::JOINT, $etat());
    }
}
