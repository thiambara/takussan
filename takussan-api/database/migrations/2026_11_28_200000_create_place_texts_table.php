<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3026 (ADR-0141 § 5) — le texte éditorial d'un lieu du référentiel, dans une langue.
 *
 * `place_type` porte `geo_city` ou `geo_neighborhood` : des alias propres à `PlaceText`, résolus par
 * le modèle, et NON une morph map globale — il n'en existe aucune dans le dépôt, et en déclarer une
 * changerait le `model_type` des photos de quartier déjà en base (ADR-0109). Lien polymorphe, donc
 * sans clé étrangère vers le lieu.
 *
 * La garde « publié ⇒ relu » vit à deux étages :
 *  - le modèle refuse `published_at` sans `reviewed_by_id` (`PlaceText::booted()`) ;
 *  - la base refuse `published_at` sans `reviewed_at` (`place_texts_published_reviewed_check`).
 * La contrainte SQL porte sur `reviewed_at` et non sur `reviewed_by_id` : celui-ci est
 * `nullOnDelete`, et une contrainte sur lui rendrait impossible la suppression définitive d'un
 * relecteur (purge RGPD) — la base refuserait la mise à `null` qu'elle a elle-même déclenchée.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('place_texts', function (Blueprint $table) {
            $table->id();
            $table->string('place_type', 40);
            $table->unsignedBigInteger('place_id');
            $table->string('locale', 5);
            $table->string('intro', 320);
            $table->text('body');
            $table->string('author_name', 120);
            $table->foreignId('reviewed_by_id')->nullable()
                ->constrained('users', 'id', 'place_texts_reviewed_by_fk')
                ->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamp('published_at')->nullable();
            $table->timestamps();

            $table->unique(['place_type', 'place_id', 'locale'], 'place_texts_place_locale_unique');
            $table->index('published_at', 'place_texts_published_idx');
            // CLAUDE.md, piège n°8 : une FK n'est pas indexée d'office sous PostgreSQL.
            $table->index('reviewed_by_id', 'place_texts_reviewed_by_idx');
        });

        DB::statement(
            'ALTER TABLE place_texts ADD CONSTRAINT place_texts_published_reviewed_check '
            .'CHECK (published_at IS NULL OR reviewed_at IS NOT NULL)'
        );
    }

    public function down(): void
    {
        Schema::dropIfExists('place_texts');
    }
};
