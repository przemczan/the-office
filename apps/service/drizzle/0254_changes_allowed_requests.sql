CREATE TABLE "changes_allowed_requests" (
	"thread_id" uuid PRIMARY KEY NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"requested_by" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "changes_allowed_requests" ADD CONSTRAINT "changes_allowed_requests_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;