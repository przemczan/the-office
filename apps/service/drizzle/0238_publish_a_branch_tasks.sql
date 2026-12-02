ALTER TABLE "tasks" ADD COLUMN "source_branch" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "publish_branch" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_open_publish_branch_per_source" ON "tasks" USING btree ("project_id","source_branch") WHERE "tasks"."made_for" = 'publish-branch' AND "tasks"."state" NOT IN ('done', 'dropped');