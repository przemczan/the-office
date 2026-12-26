ALTER TABLE "experiment_final_checks" ADD COLUMN "at_start" jsonb;--> statement-breakpoint
ALTER TABLE "experiment_final_checks" ADD COLUMN "at_end" jsonb;--> statement-breakpoint
ALTER TABLE "experiment_final_checks" ADD COLUMN "asked_at" timestamp with time zone;