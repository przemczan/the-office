ALTER TABLE "shelf_tools" ALTER COLUMN "version_in_use" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "shelf_tool_versions" ADD COLUMN "waits_for" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "waiting_version" integer;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "projects" jsonb;