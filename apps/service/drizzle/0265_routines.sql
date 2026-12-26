CREATE TABLE "routines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"kind" text NOT NULL,
	"priority" text NOT NULL,
	"plan" text NOT NULL,
	"files_to_change" jsonb NOT NULL,
	"definition_of_done" jsonb NOT NULL,
	"pipeline_id" text NOT NULL,
	"schedule" jsonb NOT NULL,
	"usage_cap" jsonb NOT NULL,
	"publishing" text NOT NULL,
	"auto_mode" boolean NOT NULL,
	"on_since" timestamp with time zone,
	"confirmed_by" jsonb,
	"confirmed_at" timestamp with time zone,
	"confirmable_parts_saved_at" timestamp with time zone NOT NULL,
	"schedule_saved_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "routines_project_title" ON "routines" USING btree ("project_id",lower("title"));--> statement-breakpoint
CREATE INDEX "routines_pipeline" ON "routines" USING btree ("pipeline_id");