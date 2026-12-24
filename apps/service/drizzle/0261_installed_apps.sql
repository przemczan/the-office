CREATE TABLE "installed_app_command_chats" (
	"thread_id" text PRIMARY KEY NOT NULL,
	"installed_app_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "installed_app_record_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"installed_app_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"by" jsonb NOT NULL,
	"operation" text,
	"command_line" text,
	"run_as" text,
	"ended_at" timestamp with time zone,
	"ending" text,
	"reason" text,
	"exit_code" integer,
	"approved_by" jsonb,
	"backup_skipped_by" jsonb,
	"version_before" text,
	"version_after" text,
	"output" text,
	"cut_bytes" bigint DEFAULT 0 NOT NULL,
	"what" text,
	"from_value" text,
	"to_value" text,
	"proposed_by" text
);
--> statement-breakpoint
CREATE TABLE "installed_apps" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"server_id" uuid,
	"name" text NOT NULL,
	"mark" text NOT NULL,
	"commands" jsonb NOT NULL,
	"status_fields" jsonb NOT NULL,
	"notes" text NOT NULL,
	"notes_changed_at" timestamp with time zone,
	"notes_changed_by" jsonb,
	"texts_to_hide" jsonb NOT NULL,
	"account" text NOT NULL,
	"key" jsonb NOT NULL,
	"setup_check" jsonb,
	"status" jsonb,
	"status_failure" jsonb,
	"added_at" timestamp with time zone NOT NULL,
	"added_by" jsonb NOT NULL,
	"server_name" text,
	"removed_at" timestamp with time zone,
	"removed_by" jsonb,
	CONSTRAINT "installed_apps_on_a_server_until_removed" CHECK (("installed_apps"."server_id" is null) = ("installed_apps"."removed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "installed_app_command_chats" ADD CONSTRAINT "installed_app_command_chats_installed_app_id_installed_apps_id_fk" FOREIGN KEY ("installed_app_id") REFERENCES "public"."installed_apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installed_app_record_entries" ADD CONSTRAINT "installed_app_record_entries_installed_app_id_installed_apps_id_fk" FOREIGN KEY ("installed_app_id") REFERENCES "public"."installed_apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installed_apps" ADD CONSTRAINT "installed_apps_server_id_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."servers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "installed_app_record_entries_newest" ON "installed_app_record_entries" USING btree ("installed_app_id","at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "installed_apps_name" ON "installed_apps" USING btree ("project_id",lower("name")) WHERE "installed_apps"."removed_at" is null;--> statement-breakpoint
CREATE INDEX "installed_apps_server" ON "installed_apps" USING btree ("server_id");