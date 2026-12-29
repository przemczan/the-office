CREATE TABLE "android_emulators" (
	"id" uuid PRIMARY KEY NOT NULL,
	"task_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"android_version" text NOT NULL,
	"state" text NOT NULL,
	"disconnected_because" text,
	"disconnected_by" jsonb,
	"problem" text,
	"endpoint" text,
	"started_by" jsonb NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"disconnected_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "android_emulators_task" ON "android_emulators" USING btree ("task_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "android_emulators_open_of_task" ON "android_emulators" USING btree ("task_id") WHERE "android_emulators"."state" <> 'disconnected';