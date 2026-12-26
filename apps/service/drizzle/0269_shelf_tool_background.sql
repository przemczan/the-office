CREATE TABLE "shelf_tool_events" (
	"tool_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"place" bigint GENERATED ALWAYS AS IDENTITY (sequence name "shelf_tool_events_place_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"record" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"from" text,
	"to" text,
	"created" text,
	"project_ids" jsonb NOT NULL,
	"causes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"run_id" uuid,
	CONSTRAINT "shelf_tool_events_tool_id_id_pk" PRIMARY KEY("tool_id","id")
);
--> statement-breakpoint
CREATE TABLE "shelf_tool_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tool_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"state" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"events" jsonb NOT NULL,
	"error" jsonb,
	"log" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"log_lines" integer DEFAULT 0 NOT NULL,
	"log_lines_left_out" integer DEFAULT 0 NOT NULL,
	"reads" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"requests" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"events_skipped" integer DEFAULT 0 NOT NULL,
	"events_dropped" integer DEFAULT 0 NOT NULL,
	"events_left_out" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shelf_tool_creates" ALTER COLUMN "opened_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "shelf_tool_creates" ADD COLUMN "causes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "background_stopped_why" text;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "background_stopped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "background_resumed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "events_dropped" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "events_left_out" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "shelf_tool_events" ADD CONSTRAINT "shelf_tool_events_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_tool_events" ADD CONSTRAINT "shelf_tool_events_run_id_shelf_tool_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."shelf_tool_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_tool_runs" ADD CONSTRAINT "shelf_tool_runs_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shelf_tool_events_place" ON "shelf_tool_events" USING btree ("tool_id","place");--> statement-breakpoint
CREATE INDEX "shelf_tool_runs_tool" ON "shelf_tool_runs" USING btree ("tool_id","started_at","id");--> statement-breakpoint
CREATE INDEX "shelf_tool_runs_running" ON "shelf_tool_runs" USING btree ("started_at") WHERE "shelf_tool_runs"."state" = 'running';--> statement-breakpoint
CREATE INDEX "shelf_tool_creates_record" ON "shelf_tool_creates" USING btree ("record_id");