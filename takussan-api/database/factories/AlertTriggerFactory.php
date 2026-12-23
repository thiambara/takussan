<?php

namespace Database\Factories;

use App\Models\AlertTrigger;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<AlertTrigger>
 */
class AlertTriggerFactory extends Factory
{
    protected $model = AlertTrigger::class;

    public function definition(): array
    {
        return [
            'event' => 'ops_failed_jobs_spike',
            'activity_id' => null,
            'subject_type' => null,
            'subject_id' => null,
            'detail' => ['failed_jobs_1h' => 25, 'threshold' => 20],
            'triggered_at' => now(),
        ];
    }

    public function event(string $event, array $detail = []): static
    {
        return $this->state(['event' => $event, 'detail' => $detail]);
    }
}
