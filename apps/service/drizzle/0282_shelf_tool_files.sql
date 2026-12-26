CREATE TABLE "files_tools_folder" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"files_space_id" uuid NOT NULL,
	"folder_entry_id" uuid NOT NULL,
	"set_by" jsonb NOT NULL,
	"set_at" timestamp with time zone NOT NULL,
	CONSTRAINT "files_tools_folder_one_row" CHECK ("files_tools_folder"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "shelf_tool_file_changes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tool_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"opened_by" jsonb NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"first_at" timestamp with time zone NOT NULL,
	"files" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shelf_tool_folder_leftovers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tool_name" text NOT NULL,
	"files_space_id" uuid NOT NULL,
	"path" text NOT NULL,
	"error" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shelf_tool_folders" (
	"tool_id" uuid PRIMARY KEY NOT NULL,
	"files_space_id" uuid NOT NULL,
	"folder_id" uuid NOT NULL,
	"named_after" text NOT NULL,
	"move_state" text,
	"move_why" text,
	"move_landing" jsonb
);
--> statement-breakpoint
ALTER TABLE "shelf_tool_runs" ADD COLUMN "files" jsonb DEFAULT '{"written":0,"moved":0,"deleted":0}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "files_tools_folder" ADD CONSTRAINT "files_tools_folder_files_space_id_files_spaces_id_fk" FOREIGN KEY ("files_space_id") REFERENCES "public"."files_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_tool_file_changes" ADD CONSTRAINT "shelf_tool_file_changes_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_tool_folders" ADD CONSTRAINT "shelf_tool_folders_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shelf_tool_file_changes_tool" ON "shelf_tool_file_changes" USING btree ("tool_id","at","id");--> statement-breakpoint
CREATE INDEX "shelf_tool_folders_files_space" ON "shelf_tool_folders" USING btree ("files_space_id");