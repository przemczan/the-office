CREATE TABLE "shelf_tool_day_use" (
	"tool_id" uuid NOT NULL,
	"day" text NOT NULL,
	"source" text NOT NULL,
	"source_id" uuid NOT NULL,
	"used" bigint NOT NULL,
	CONSTRAINT "shelf_tool_day_use_tool_id_day_source_id_pk" PRIMARY KEY("tool_id","day","source_id")
);
--> statement-breakpoint
CREATE TABLE "shelf_tool_questions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tool_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"opened_by" jsonb,
	"causes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"role_key" text NOT NULL,
	"person_name" text NOT NULL,
	"question" text NOT NULL,
	"material" text,
	"state" text NOT NULL,
	"thread_id" uuid,
	"at" timestamp with time zone NOT NULL,
	"first_at" timestamp with time zone NOT NULL,
	"times" integer DEFAULT 1 NOT NULL,
	"allowed_by" jsonb,
	"allowed_at" timestamp with time zone,
	"refusal_code" text,
	"refusal" text,
	"untold_outcome" text,
	"untold_answer" text,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "shelf_tool_started_tasks" (
	"tool_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"queued" boolean NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "shelf_tool_started_tasks_tool_id_task_id_pk" PRIMARY KEY("tool_id","task_id")
);
--> statement-breakpoint
CREATE TABLE "shelf_tool_thread_counts" (
	"thread_id" uuid PRIMARY KEY NOT NULL,
	"tool_id" uuid NOT NULL,
	"source" text NOT NULL,
	"source_id" uuid NOT NULL,
	"ended_turns" bigint NOT NULL,
	"so_far" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shelf_tool_events" ADD COLUMN "outcome" text;--> statement-breakpoint
ALTER TABLE "shelf_tool_events" ADD COLUMN "answer" text;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "limit_told_on" text;--> statement-breakpoint
ALTER TABLE "shelf_tool_day_use" ADD CONSTRAINT "shelf_tool_day_use_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_tool_questions" ADD CONSTRAINT "shelf_tool_questions_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_tool_started_tasks" ADD CONSTRAINT "shelf_tool_started_tasks_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_tool_thread_counts" ADD CONSTRAINT "shelf_tool_thread_counts_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shelf_tool_day_use_source" ON "shelf_tool_day_use" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "shelf_tool_questions_tool" ON "shelf_tool_questions" USING btree ("tool_id","at","id");--> statement-breakpoint
CREATE INDEX "shelf_tool_started_tasks_task" ON "shelf_tool_started_tasks" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "shelf_tool_thread_counts_source" ON "shelf_tool_thread_counts" USING btree ("source_id");