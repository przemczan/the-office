CREATE TABLE "servers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"address" text NOT NULL,
	"port" integer NOT NULL,
	"confirmed_host_key" jsonb,
	"host_key_to_confirm" jsonb,
	"unreachable_reason" text,
	"tested_at" timestamp with time zone NOT NULL,
	"added_by" jsonb NOT NULL,
	"added_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "servers_name" ON "servers" USING btree (lower("name"));