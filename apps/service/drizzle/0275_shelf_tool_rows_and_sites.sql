CREATE TABLE "shelf_tool_refused_sites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tool_id" uuid NOT NULL,
	"site" text NOT NULL,
	"version" integer NOT NULL,
	"opened_by" jsonb NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"first_at" timestamp with time zone NOT NULL,
	"times" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "row_projects" jsonb;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "sites" jsonb;--> statement-breakpoint
ALTER TABLE "shelf_tool_refused_sites" ADD CONSTRAINT "shelf_tool_refused_sites_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shelf_tool_refused_sites_tool" ON "shelf_tool_refused_sites" USING btree ("tool_id","at","id");