CREATE TABLE "attachment_removals" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "attachment_removals_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"record_kind" text NOT NULL,
	"record_id" uuid NOT NULL,
	"attachment_name" text NOT NULL,
	"removed_at" timestamp with time zone NOT NULL,
	"removed_by" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX "attachment_removals_record" ON "attachment_removals" USING btree ("record_kind","record_id");