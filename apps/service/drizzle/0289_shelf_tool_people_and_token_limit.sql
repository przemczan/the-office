ALTER TABLE "shelf_tools" ADD COLUMN "people" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "shelf_tools" ADD COLUMN "token_limit" integer;