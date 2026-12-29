CREATE TABLE "queue_stays" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "queue_stays_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"task_id" uuid NOT NULL,
	"joined_at" timestamp with time zone NOT NULL,
	"left_at" timestamp with time zone,
	"waits" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stage_runs" ADD COLUMN "run_environment_waits" jsonb;--> statement-breakpoint
ALTER TABLE "stage_runs" ADD COLUMN "engine_retries" jsonb;--> statement-breakpoint
ALTER TABLE "queue_stays" ADD CONSTRAINT "queue_stays_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "queue_stays_task" ON "queue_stays" USING btree ("task_id");--> statement-breakpoint
INSERT INTO "queue_stays" ("task_id", "joined_at", "waits")
SELECT "task_id", "queued_at", jsonb_build_array(jsonb_build_object(
  'from', to_char("queued_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'reasons', to_jsonb("reasons"),
  'shortReasons', to_jsonb("short_reasons")
)) FROM "queue";
