<?php

namespace Database\Factories;

use App\Models\AlertDelivery;
use App\Models\AlertTrigger;
use App\Support\AppKeyHmac;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<AlertDelivery>
 */
class AlertDeliveryFactory extends Factory
{
    protected $model = AlertDelivery::class;

    public function definition(): array
    {
        $adresse = $this->faker->unique()->safeEmail();

        return [
            'alert_trigger_id' => AlertTrigger::factory(),
            'alert_rule_id' => null,
            'channel' => 'email',
            'recipient_label' => $adresse,
            'recipient_hash' => AppKeyHmac::of($adresse),
            'status' => AlertDelivery::STATUS_PENDING,
            'attempts' => 0,
        ];
    }
}
