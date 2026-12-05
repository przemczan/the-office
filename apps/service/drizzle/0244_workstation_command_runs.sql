CREATE TABLE "workstation_command_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"command_line" text NOT NULL,
	"why" text NOT NULL,
	"asked_by_role_key" text NOT NULL,
	"asked_by_name" text NOT NULL,
	"approved_by" text,
	"thread_id" text NOT NULL,
	"task_id" uuid,
	"started_at" timestamp with time zone NOT NULL,
	"duration_ms" integer NOT NULL,
	"outcome" text NOT NULL,
	"exit_code" integer,
	"output" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "workstation_command_runs_project_newest" ON "workstation_command_runs" USING btree ("project_id","started_at" DESC NULLS LAST);