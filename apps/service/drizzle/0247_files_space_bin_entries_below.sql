ALTER TABLE "files_space_bin" ADD COLUMN "entries_below" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "files_space_history" ADD COLUMN "thread_id" text;