CREATE TABLE "experiment_final_checks" (
	"experiment_id" uuid PRIMARY KEY NOT NULL,
	"command_line" text NOT NULL,
	"better" text NOT NULL,
	"label" text NOT NULL,
	"time_limit_minutes" integer NOT NULL,
	"data_folder" text
);
--> statement-breakpoint
CREATE TABLE "experiments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"state" text NOT NULL,
	"set_up_by" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"title" text NOT NULL,
	"goal" text NOT NULL,
	"score_command" text,
	"commands_before" jsonb NOT NULL,
	"score_label" text NOT NULL,
	"better" text NOT NULL,
	"runs_per_try" integer NOT NULL,
	"time_limit_minutes" integer NOT NULL,
	"smallest_improvement" double precision NOT NULL,
	"checks" jsonb NOT NULL,
	"files_that_may_change" jsonb NOT NULL,
	"locked_files" jsonb NOT NULL,
	"tries" integer,
	"tokens" double precision,
	"end_after_nothing_better" integer,
	"role_key" text,
	"engine_id" text,
	"usage_cap" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "experiment_final_checks" ADD CONSTRAINT "experiment_final_checks_experiment_id_experiments_id_fk" FOREIGN KEY ("experiment_id") REFERENCES "public"."experiments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "experiments_project" ON "experiments" USING btree ("project_id");