CREATE TABLE "command_aliases" (
	"guild_id" bigint NOT NULL,
	"alias" text NOT NULL,
	"command" text NOT NULL,
	"preset_args" text DEFAULT '' NOT NULL,
	"disabled" boolean DEFAULT false NOT NULL,
	CONSTRAINT "command_aliases_guild_id_alias_pk" PRIMARY KEY("guild_id","alias")
);
--> statement-breakpoint
CREATE TABLE "command_rules" (
	"guild_id" bigint NOT NULL,
	"command" text NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" bigint NOT NULL,
	"effect" text NOT NULL,
	CONSTRAINT "command_rules_guild_id_command_subject_type_subject_id_pk" PRIMARY KEY("guild_id","command","subject_type","subject_id"),
	CONSTRAINT "command_rules_subject_type" CHECK ("command_rules"."subject_type" IN ('role', 'user', 'channel')),
	CONSTRAINT "command_rules_effect" CHECK ("command_rules"."effect" IN ('allow', 'deny'))
);
--> statement-breakpoint
CREATE TABLE "disabled_commands" (
	"guild_id" bigint NOT NULL,
	"command" text NOT NULL,
	CONSTRAINT "disabled_commands_guild_id_command_pk" PRIMARY KEY("guild_id","command")
);
--> statement-breakpoint
CREATE TABLE "guilds" (
	"id" bigint PRIMARY KEY NOT NULL,
	"locale" text DEFAULT 'ar' NOT NULL,
	"timezone" text DEFAULT 'Africa/Cairo' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	CONSTRAINT "guilds_locale" CHECK ("guilds"."locale" IN ('ar', 'en'))
);
--> statement-breakpoint
CREATE TABLE "log_ignores" (
	"guild_id" bigint NOT NULL,
	"kind" text NOT NULL,
	"subject_id" bigint NOT NULL,
	CONSTRAINT "log_ignores_guild_id_kind_subject_id_pk" PRIMARY KEY("guild_id","kind","subject_id"),
	CONSTRAINT "log_ignores_kind" CHECK ("log_ignores"."kind" IN ('channel', 'role', 'user'))
);
--> statement-breakpoint
CREATE TABLE "log_routes" (
	"guild_id" bigint NOT NULL,
	"scope" text NOT NULL,
	"mode" text NOT NULL,
	"channel_id" bigint,
	"stopped_at" timestamp with time zone,
	CONSTRAINT "log_routes_guild_id_scope_pk" PRIMARY KEY("guild_id","scope"),
	CONSTRAINT "log_routes_scope" CHECK ("log_routes"."scope" IN ('messages', 'members', 'moderation', 'server', 'voice', 'bot', 'message_delete', 'message_edit', 'message_bulk_delete', 'message_pin', 'clear', 'transcript_save', 'reaction', 'member_join', 'member_leave', 'member_roles', 'member_nick', 'case', 'ban', 'unban', 'kick', 'timeout', 'ban_transcript', 'role', 'channel', 'emoji', 'sticker', 'invite', 'webhook', 'thread', 'voice_join', 'voice_leave', 'voice_move', 'voice_server_mute', 'voice_video', 'voice_self', 'command_use', 'settings_change')),
	CONSTRAINT "log_routes_mode" CHECK ("log_routes"."mode" IN ('channel', 'group', 'off')),
	CONSTRAINT "log_routes_channel" CHECK (("log_routes"."mode" = 'channel') = ("log_routes"."channel_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "module_settings" (
	"guild_id" bigint NOT NULL,
	"module" text NOT NULL,
	"enabled" boolean NOT NULL,
	"config" jsonb NOT NULL,
	"config_version" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"updated_by" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "module_settings_guild_id_module_pk" PRIMARY KEY("guild_id","module")
);
--> statement-breakpoint
CREATE TABLE "settings_audit" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "settings_audit_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"guild_id" bigint NOT NULL,
	"actor_id" bigint NOT NULL,
	"subject" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "example_counts" (
	"guild_id" bigint PRIMARY KEY NOT NULL,
	"value" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "command_aliases" ADD CONSTRAINT "command_aliases_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "command_rules" ADD CONSTRAINT "command_rules_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disabled_commands" ADD CONSTRAINT "disabled_commands_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "log_ignores" ADD CONSTRAINT "log_ignores_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "log_routes" ADD CONSTRAINT "log_routes_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_settings" ADD CONSTRAINT "module_settings_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings_audit" ADD CONSTRAINT "settings_audit_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "example_counts" ADD CONSTRAINT "example_counts_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "settings_audit_guild_time" ON "settings_audit" USING btree ("guild_id","created_at");--> statement-breakpoint
CREATE INDEX "settings_audit_time" ON "settings_audit" USING btree ("created_at");