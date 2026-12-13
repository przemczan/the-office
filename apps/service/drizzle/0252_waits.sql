CREATE TABLE "wait_changes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "wait_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"record_kind" text NOT NULL,
	"record_id" uuid NOT NULL,
	"change" text NOT NULL,
	"name" text NOT NULL,
	"idea_title" text,
	"changed_at" timestamp with time zone NOT NULL,
	"changed_by" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "waits" (
	"waiting_kind" text NOT NULL,
	"waiting_id" uuid NOT NULL,
	"waits_for_kind" text NOT NULL,
	"waits_for_id" uuid NOT NULL,
	"added_at" timestamp with time zone NOT NULL,
	"added_by" jsonb NOT NULL,
	CONSTRAINT "waits_waiting_id_waits_for_id_pk" PRIMARY KEY("waiting_id","waits_for_id")
);
--> statement-breakpoint
CREATE INDEX "wait_changes_record" ON "wait_changes" USING btree ("record_kind","record_id");--> statement-breakpoint
CREATE INDEX "waits_waits_for" ON "waits" USING btree ("waits_for_id");