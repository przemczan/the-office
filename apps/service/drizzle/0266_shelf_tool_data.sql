CREATE TABLE "shelf_tool_copy_values" (
	"copy_id" uuid NOT NULL,
	"name" text NOT NULL,
	"json" text NOT NULL,
	"bytes" integer NOT NULL,
	CONSTRAINT "shelf_tool_copy_values_copy_id_name_pk" PRIMARY KEY("copy_id","name")
);
--> statement-breakpoint
CREATE TABLE "shelf_tool_data_copies" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tool_id" uuid NOT NULL,
	"before" jsonb NOT NULL,
	"taken_at" timestamp with time zone NOT NULL,
	"data_format" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shelf_tool_values" (
	"tool_id" uuid NOT NULL,
	"name" text NOT NULL,
	"json" text NOT NULL,
	"bytes" integer NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "shelf_tool_values_tool_id_name_pk" PRIMARY KEY("tool_id","name")
);
--> statement-breakpoint
ALTER TABLE "shelf_tool_files" ADD COLUMN "fetched_from" text;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "access" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "data_format" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "data_revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "data_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shelf_tool_copy_values" ADD CONSTRAINT "shelf_tool_copy_values_copy_id_shelf_tool_data_copies_id_fk" FOREIGN KEY ("copy_id") REFERENCES "public"."shelf_tool_data_copies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_tool_data_copies" ADD CONSTRAINT "shelf_tool_data_copies_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_tool_values" ADD CONSTRAINT "shelf_tool_values_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shelf_tool_data_copies_tool" ON "shelf_tool_data_copies" USING btree ("tool_id","taken_at");--> statement-breakpoint
CREATE INDEX "shelf_tool_data_copies_taken_at" ON "shelf_tool_data_copies" USING btree ("taken_at");