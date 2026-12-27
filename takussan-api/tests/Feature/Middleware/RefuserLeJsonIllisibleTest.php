<?php

namespace Tests\Feature\Middleware;

use App\Http\Middleware\RetirerLOctetNul;
use App\Models\Property;
use App\Models\PropertyContactLead;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * TCK-3655 (P301.07) — un corps annoncé en JSON qui ne se décode pas rend 400 et son code. Laravel en fait une entrée
 * vide : la réponse disait « le nom, le téléphone et le message sont requis », alors qu'ils y étaient.
 *
 * Les webhooks ont leur propre refus, après la signature : `WebhookAuCorpsIllisibleTest`.
 */
class RefuserLeJsonIllisibleTest extends TestCase
{
    use RefreshDatabase;

    private function envoyer(string $methode, string $chemin, string $corps, string $type = 'application/json'): TestResponse
    {
        return $this->call($methode, $chemin, [], [], [], ['CONTENT_TYPE' => $type, 'HTTP_ACCEPT' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'fr'], $corps);
    }

    public function test_un_corps_json_illisible_rend_400_et_son_code(): void
    {
        $chemin = '/api/public/properties/'.Property::factory()->published()->create()->slug.'/contact-lead';
        $corps = '{"name":"Awa","phone":"+221771234567","message":"Bonjour, ce bien est-il libre ? %s"}';

        foreach ([sprintf($corps, '\ud83d'), sprintf($corps, "\xE9"), '{"name":'] as $illisible) {
            $this->envoyer('POST', $chemin, $illisible)
                ->assertStatus(400)
                ->assertExactJson(['code' => 'request.body_unreadable', 'message' => trans('errors.request.body_unreadable', [], 'fr')]);
        }
        $this->assertSame(0, PropertyContactLead::query()->count());

        $this->envoyer('POST', $chemin, sprintf($corps, '\ud83d\ude00'))->assertCreated();
    }

    /** Sans corps, en lecture ou sous un autre type, il n'y a rien à refuser. */
    public function test_un_corps_absent_ou_d_un_autre_type_n_est_pas_illisible(): void
    {
        $chemin = '/api/public/properties/'.Property::factory()->published()->create()->slug;

        $this->envoyer('POST', "{$chemin}/contact-lead", '')->assertStatus(422);
        $this->envoyer('POST', "{$chemin}/contact-lead", 'name=Awa', 'application/x-www-form-urlencoded')->assertStatus(422);
        $this->envoyer('GET', $chemin, '{"nom":')->assertOk();
    }

    /** Un webhook inconnu ou mal signé garde sa réponse : ce refus ne passe pas devant la sienne. */
    public function test_un_webhook_n_est_pas_juge_ici(): void
    {
        $this->assertTrue(RetirerLOctetNul::estUnWebhook(Request::create('/api/webhooks/payments/wave/inconnu', 'POST')));
        $this->envoyer('POST', '/api/webhooks/payments/wave/inconnu', '{"nom":')->assertNotFound();
    }
}
