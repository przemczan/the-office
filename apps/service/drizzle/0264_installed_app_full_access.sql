ALTER TABLE "installed_app_record_entries" ADD COLUMN "why" text;--> statement-breakpoint
ALTER TABLE "installed_apps" ADD COLUMN "full_access" jsonb;--> statement-breakpoint
ALTER TABLE "installed_apps" ADD COLUMN "had_full_access" boolean DEFAULT false NOT NULL;