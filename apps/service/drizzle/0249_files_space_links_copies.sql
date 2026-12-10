ALTER TABLE "work_files_space_mentions" ADD COLUMN "mentioned_by" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "work_files_space_mentions" ADD COLUMN "mentioned_at" timestamp with time zone NOT NULL;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "copied_from" jsonb;