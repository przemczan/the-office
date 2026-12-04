CREATE TABLE "auto_mode_changes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "auto_mode_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"record_kind" text NOT NULL,
	"record_id" uuid NOT NULL,
	"auto_mode" boolean,
	"changed_at" timestamp with time zone NOT NULL,
	"changed_by" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "initiatives" ADD COLUMN "auto_mode" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "own_auto_mode" boolean;--> statement-breakpoint
CREATE INDEX "auto_mode_changes_record" ON "auto_mode_changes" USING btree ("record_kind","record_id");--> statement-breakpoint
UPDATE "tasks" SET "own_auto_mode" = true WHERE "state" = 'planning' AND "auto_mode" = true;
