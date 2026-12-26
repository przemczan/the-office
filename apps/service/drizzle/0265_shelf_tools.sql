CREATE TABLE "shelf_tool_file_contents" (
	"hash" text PRIMARY KEY NOT NULL,
	"content" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shelf_tool_files" (
	"tool_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"path" text NOT NULL,
	"hash" text NOT NULL,
	"bytes" integer NOT NULL,
	CONSTRAINT "shelf_tool_files_tool_id_version_path_pk" PRIMARY KEY("tool_id","version","path")
);
--> statement-breakpoint
CREATE TABLE "shelf_tool_versions" (
	"tool_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"changed" text NOT NULL,
	"files_changed" integer NOT NULL,
	"author" jsonb NOT NULL,
	"thread_id" uuid,
	"made_at" timestamp with time zone NOT NULL,
	"made_from" integer,
	"declaration" jsonb NOT NULL,
	CONSTRAINT "shelf_tool_versions_tool_id_number_pk" PRIMARY KEY("tool_id","number")
);
--> statement-breakpoint
CREATE TABLE "shelf_tools" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"what_it_does" text NOT NULL,
	"icon" text NOT NULL,
	"colour" text NOT NULL,
	"version_in_use" integer NOT NULL,
	"last_version" integer NOT NULL,
	"switched_off_by" jsonb,
	"switched_off_at" timestamp with time zone,
	"removed_by" jsonb,
	"removed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "shelf_tool_files" ADD CONSTRAINT "shelf_tool_files_hash_shelf_tool_file_contents_hash_fk" FOREIGN KEY ("hash") REFERENCES "public"."shelf_tool_file_contents"("hash") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_tool_files" ADD CONSTRAINT "shelf_tool_files_version" FOREIGN KEY ("tool_id","version") REFERENCES "public"."shelf_tool_versions"("tool_id","number") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_tool_versions" ADD CONSTRAINT "shelf_tool_versions_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shelf_tool_files_hash" ON "shelf_tool_files" USING btree ("hash");--> statement-breakpoint
CREATE INDEX "shelf_tools_removed_at" ON "shelf_tools" USING btree ("removed_at") WHERE "shelf_tools"."removed_at" is not null;