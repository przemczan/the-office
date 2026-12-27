CREATE TABLE "shelf_tool_work_changes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tool_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"opened_by" jsonb,
	"causes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"record" text NOT NULL,
	"of" text NOT NULL,
	"record_id" text NOT NULL,
	"title" text,
	"project_id" text,
	"change" jsonb,
	"state" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"first_at" timestamp with time zone NOT NULL,
	"times" integer DEFAULT 1 NOT NULL,
	"answered_by" jsonb,
	"answered_at" timestamp with time zone,
	"refusal_code" text,
	"refusal" text
);
--> statement-breakpoint
ALTER TABLE "shelf_tool_events" ADD COLUMN "request" text;--> statement-breakpoint
ALTER TABLE "shelf_tool_events" ADD COLUMN "about" text;--> statement-breakpoint
ALTER TABLE "shelf_tool_work_changes" ADD CONSTRAINT "shelf_tool_work_changes_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shelf_tool_work_changes_tool" ON "shelf_tool_work_changes" USING btree ("tool_id","at","id");