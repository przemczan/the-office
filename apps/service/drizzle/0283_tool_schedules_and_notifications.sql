CREATE TABLE "shelf_tool_notifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tool_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"opened_by" jsonb,
	"text" text NOT NULL,
	"opens" jsonb NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shelf_tool_events" ADD COLUMN "due_times" integer;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "schedule" jsonb;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "schedule_next_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shelf_tool_notifications" ADD CONSTRAINT "shelf_tool_notifications_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shelf_tool_notifications_tool" ON "shelf_tool_notifications" USING btree ("tool_id","at","id");--> statement-breakpoint
CREATE INDEX "shelf_tools_schedule_next_due_at" ON "shelf_tools" USING btree ("schedule_next_due_at") WHERE "shelf_tools"."schedule_next_due_at" is not null;