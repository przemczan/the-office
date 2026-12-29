CREATE TABLE "android_emulator_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"emulators_at_once" integer DEFAULT 1 NOT NULL,
	"idle_minutes" integer DEFAULT 15 NOT NULL,
	CONSTRAINT "android_emulator_settings_one_row" CHECK ("android_emulator_settings"."id" = 1),
	CONSTRAINT "android_emulator_settings_at_once" CHECK ("android_emulator_settings"."emulators_at_once" between 1 and 4),
	CONSTRAINT "android_emulator_settings_idle" CHECK ("android_emulator_settings"."idle_minutes" between 5 and 120)
);
--> statement-breakpoint
ALTER TABLE "android_emulators" ADD COLUMN "booted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "android_emulators" ADD COLUMN "used_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "android_emulators" ADD COLUMN "state_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "android_version" text;