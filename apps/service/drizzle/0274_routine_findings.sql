CREATE TABLE "routine_findings" (
	"routine_id" uuid NOT NULL,
	"run_number" integer NOT NULL,
	"key" text NOT NULL,
	"how" text NOT NULL,
	"task_id" uuid NOT NULL,
	"came_back_from_task_id" uuid,
	"found_at" timestamp with time zone NOT NULL,
	CONSTRAINT "routine_findings_routine_id_run_number_key_pk" PRIMARY KEY("routine_id","run_number","key")
);
--> statement-breakpoint
ALTER TABLE "routine_findings" ADD CONSTRAINT "routine_findings_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "routine_findings_task" ON "routine_findings" USING btree ("task_id");