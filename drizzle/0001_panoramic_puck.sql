CREATE TABLE "color_state" (
	"guild_id" bigint PRIMARY KEY NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"stage" text DEFAULT 'idle' NOT NULL,
	"roles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"plan" jsonb,
	"stop" boolean DEFAULT false NOT NULL,
	"failure" text,
	CONSTRAINT "color_stage" CHECK ("color_state"."stage" IN ('idle', 'preview', 'running', 'paused')),
	CONSTRAINT "color_has_plan" CHECK (("color_state"."stage"='idle') = ("color_state"."plan" IS NULL)),
	CONSTRAINT "color_limit" CHECK (jsonb_array_length("color_state"."roles") <= 249 AND jsonb_array_length("color_state"."plan"->'targets') <= 249),
	CONSTRAINT "color_set" CHECK ("color_state"."plan"->>'set' IN ('soft','vivid','earth','cool')),
	CONSTRAINT "color_pending" CHECK (char_length("color_state"."plan"->'pending'->>'name') <= 100 AND ("color_state"."plan"->'pending'->>'hex') ~ '^#[0-9A-F]{6}$')
);
--> statement-breakpoint
ALTER TABLE "color_state" ADD CONSTRAINT "color_state_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;