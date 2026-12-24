ALTER TABLE "installed_app_record_entries" ADD COLUMN "backup_run_id" uuid;--> statement-breakpoint
ALTER TABLE "installed_app_record_entries" ADD COLUMN "update_run_id" uuid;--> statement-breakpoint
ALTER TABLE "installed_apps" ADD COLUMN "running_change" jsonb;