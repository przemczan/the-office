CREATE TABLE "git_state_operations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"task_id" uuid,
	"operation" text NOT NULL,
	"folder" text,
	"branch" text,
	"why" text NOT NULL,
	"made_by" jsonb NOT NULL,
	"asked_by" text,
	"allowed_by" text,
	"before" jsonb NOT NULL,
	"after" jsonb,
	"outcome" text NOT NULL,
	"detail" text,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "git_state_operations_project_newest" ON "git_state_operations" USING btree ("project_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "git_state_operations_task" ON "git_state_operations" USING btree ("task_id","started_at");