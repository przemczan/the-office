CREATE TABLE "check_yourself_statements" (
	"task_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"statement" text NOT NULL,
	"reason" text NOT NULL,
	"why" text,
	"ticked_at" timestamp with time zone,
	"ticked_by" jsonb,
	"bug_task_id" uuid,
	CONSTRAINT "check_yourself_statements_task_id_number_pk" PRIMARY KEY("task_id","number")
);
--> statement-breakpoint
ALTER TABLE "stage_runs" ADD COLUMN "passed_unasked" jsonb;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "ask_when_not_reported_met" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "check_yourself_statements" ADD CONSTRAINT "check_yourself_statements_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_yourself_statements" ADD CONSTRAINT "check_yourself_statements_bug_task_id_tasks_id_fk" FOREIGN KEY ("bug_task_id") REFERENCES "public"."tasks"("id") ON DELETE no action ON UPDATE no action;