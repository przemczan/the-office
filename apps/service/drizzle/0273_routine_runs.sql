CREATE TABLE "routine_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"routine_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"due_times" integer NOT NULL,
	"ran_by" jsonb,
	"start" text NOT NULL,
	"task_id" uuid,
	"open_task_id" uuid,
	"reasons" jsonb
);
--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "last_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "told_could_not_start" text;--> statement-breakpoint
ALTER TABLE "routine_runs" ADD CONSTRAINT "routine_runs_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "routine_runs_routine_number" ON "routine_runs" USING btree ("routine_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "routine_runs_task" ON "routine_runs" USING btree ("task_id");