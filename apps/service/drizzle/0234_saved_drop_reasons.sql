CREATE TABLE "saved_drop_reasons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"words" text NOT NULL,
	"added_at" timestamp with time zone NOT NULL,
	"last_used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "saved_drop_reasons_words" ON "saved_drop_reasons" USING btree (lower("words"));