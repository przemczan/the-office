ALTER TABLE "shelf_tool_creates" ADD COLUMN "unsettled" text;--> statement-breakpoint
ALTER TABLE "shelf_tool_work_changes" ADD COLUMN "unsettled" text;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "site_givers" jsonb DEFAULT '{}'::jsonb NOT NULL;