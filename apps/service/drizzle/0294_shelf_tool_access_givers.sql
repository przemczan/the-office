CREATE TABLE "shelf_tool_access_given" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tool_id" uuid NOT NULL,
	"by" jsonb NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"version" integer NOT NULL,
	"allowed_version" boolean NOT NULL,
	"rows" jsonb NOT NULL,
	"sites" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shelf_tool_versions" ADD COLUMN "allowed_by" jsonb;--> statement-breakpoint
ALTER TABLE "shelf_tool_versions" ADD COLUMN "allowed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "access_givers" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "shelf_tool_access_given" ADD CONSTRAINT "shelf_tool_access_given_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shelf_tool_access_given_tool" ON "shelf_tool_access_given" USING btree ("tool_id","at","id");