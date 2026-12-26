ALTER TABLE "tasks" ADD COLUMN "from_experiment_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "from_experiment_title" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "from_try_number" integer;--> statement-breakpoint
CREATE INDEX "tasks_from_experiment_idx" ON "tasks" USING btree ("from_experiment_id") WHERE "tasks"."from_experiment_id" IS NOT NULL;