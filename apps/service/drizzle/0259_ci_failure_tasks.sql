CREATE TABLE "ci_failures" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"run_id" bigint NOT NULL,
	"attempt" integer NOT NULL,
	"run_number" integer NOT NULL,
	"workflow_id" text NOT NULL,
	"workflow" text NOT NULL,
	"branch_group" text NOT NULL,
	"branch" text NOT NULL,
	"commit" text NOT NULL,
	"url" text NOT NULL,
	"jobs" jsonb,
	"outcome" text NOT NULL,
	"task_id" uuid,
	"not_the_codes_reason" text,
	"not_the_codes_to_do" text,
	"recorded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ci_failures_project_run_attempt_unique" UNIQUE("project_id","run_id","attempt")
);
--> statement-breakpoint
CREATE TABLE "ci_workflow_standings" (
	"project_id" text NOT NULL,
	"workflow_id" text NOT NULL,
	"branch_group" text NOT NULL,
	"passed_run_number" integer,
	"passed_attempt" integer,
	"passed_commit" text,
	"passed_at" timestamp with time zone,
	"failed_run_number" integer,
	"failed_attempt" integer,
	"tasks_since_pass" integer DEFAULT 0 NOT NULL,
	"limit_notified_at" timestamp with time zone,
	CONSTRAINT "ci_workflow_standings_project_id_workflow_id_branch_group_pk" PRIMARY KEY("project_id","workflow_id","branch_group")
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "ci_failures_create_tasks" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "ci_failures_auto_mode" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "ci_failures_create_tasks_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "ci_failures_set_by" jsonb;--> statement-breakpoint
CREATE INDEX "ci_failures_task_idx" ON "ci_failures" USING btree ("task_id");