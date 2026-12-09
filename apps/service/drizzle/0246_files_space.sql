CREATE TABLE "thread_files_space_mentions" (
	"thread_message_id" uuid,
	"decision_id" uuid,
	"files_space_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	CONSTRAINT "thread_files_space_mentions_one_owner" CHECK (num_nonnulls("thread_files_space_mentions"."thread_message_id", "thread_files_space_mentions"."decision_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "files_space_bin" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entry_id" uuid NOT NULL,
	"files_space_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"was_at" text NOT NULL,
	"bin_path" text NOT NULL,
	"size" bigint NOT NULL,
	"reason" text NOT NULL,
	"deleted_by" jsonb NOT NULL,
	"deleted_at" timestamp with time zone NOT NULL,
	"delete_for_good_at" timestamp with time zone NOT NULL,
	"deleted_for_good_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "files_space_copies" (
	"id" uuid PRIMARY KEY NOT NULL,
	"files_space_id" uuid NOT NULL,
	"to_storage" jsonb NOT NULL,
	"state" text NOT NULL,
	"files_done" integer DEFAULT 0 NOT NULL,
	"files_total" integer NOT NULL,
	"bytes_done" bigint DEFAULT 0 NOT NULL,
	"bytes_total" bigint NOT NULL,
	"error" text,
	"started_by" jsonb NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "files_space_credentials" (
	"files_space_id" uuid NOT NULL,
	"place" text NOT NULL,
	"field" text NOT NULL,
	"value" text NOT NULL,
	CONSTRAINT "files_space_credentials_files_space_id_place_field_pk" PRIMARY KEY("files_space_id","place","field")
);
--> statement-breakpoint
CREATE TABLE "files_space_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"files_space_id" uuid NOT NULL,
	"parent_id" uuid,
	"path" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"size" bigint NOT NULL,
	"modified_at" timestamp with time zone,
	"change_tag" text,
	"media_type" text,
	"text" boolean,
	"name_problems" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"path_key" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "files_space_history" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "files_space_history_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"files_space_id" uuid NOT NULL,
	"change" text NOT NULL,
	"entry_id" uuid,
	"path" text,
	"to_path" text,
	"detail" jsonb,
	"made_by" jsonb NOT NULL,
	"asked_by" jsonb,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "files_space_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"upload_size_limit" bigint DEFAULT 5000000000 NOT NULL,
	"bin_period_days" integer DEFAULT 30 NOT NULL,
	CONSTRAINT "files_space_settings_one_row" CHECK ("files_space_settings"."id" = 1),
	CONSTRAINT "files_space_settings_upload_size_limit" CHECK ("files_space_settings"."upload_size_limit" between 1000000 and 80000000000),
	CONSTRAINT "files_space_settings_bin_period_days" CHECK ("files_space_settings"."bin_period_days" between 1 and 365)
);
--> statement-breakpoint
CREATE TABLE "files_space_uploads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"files_space_id" uuid NOT NULL,
	"target_path" text NOT NULL,
	"size" bigint NOT NULL,
	"parts_received" integer DEFAULT 0 NOT NULL,
	"write_token" jsonb NOT NULL,
	"on_clash" text NOT NULL,
	"started_by" jsonb NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "files_spaces" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"storage_kind" text NOT NULL,
	"storage" jsonb NOT NULL,
	"root_folder" text,
	"unreachable_error" text,
	"unreachable_since" timestamp with time zone,
	"last_answered_at" timestamp with time zone,
	"added_by" jsonb NOT NULL,
	"added_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_spaces" (
	"project_id" text PRIMARY KEY NOT NULL,
	"files_space_id" uuid NOT NULL,
	"folder_entry_id" uuid NOT NULL,
	"set_by" jsonb NOT NULL,
	"set_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "files_space_changes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "files_space_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"record_kind" text NOT NULL,
	"record_id" uuid NOT NULL,
	"stage_run_id" uuid,
	"thread_id" uuid,
	"changes" jsonb NOT NULL,
	"made_by" jsonb NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "files_space_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"idea_id" uuid,
	"initiative_id" uuid,
	"task_id" uuid,
	"files_space_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"added_by" jsonb NOT NULL,
	"added_at" timestamp with time zone NOT NULL,
	CONSTRAINT "files_space_links_one_owner" CHECK (num_nonnulls("files_space_links"."idea_id", "files_space_links"."initiative_id", "files_space_links"."task_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "work_files_space_mentions" (
	"record_kind" text NOT NULL,
	"record_id" uuid NOT NULL,
	"stage_run_id" uuid,
	"files_space_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "thread_files_space_mentions" ADD CONSTRAINT "thread_files_space_mentions_thread_message_id_thread_messages_id_fk" FOREIGN KEY ("thread_message_id") REFERENCES "public"."thread_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_files_space_mentions" ADD CONSTRAINT "thread_files_space_mentions_decision_id_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files_space_bin" ADD CONSTRAINT "files_space_bin_files_space_id_files_spaces_id_fk" FOREIGN KEY ("files_space_id") REFERENCES "public"."files_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files_space_copies" ADD CONSTRAINT "files_space_copies_files_space_id_files_spaces_id_fk" FOREIGN KEY ("files_space_id") REFERENCES "public"."files_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files_space_credentials" ADD CONSTRAINT "files_space_credentials_files_space_id_files_spaces_id_fk" FOREIGN KEY ("files_space_id") REFERENCES "public"."files_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files_space_entries" ADD CONSTRAINT "files_space_entries_files_space_id_files_spaces_id_fk" FOREIGN KEY ("files_space_id") REFERENCES "public"."files_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files_space_history" ADD CONSTRAINT "files_space_history_files_space_id_files_spaces_id_fk" FOREIGN KEY ("files_space_id") REFERENCES "public"."files_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files_space_uploads" ADD CONSTRAINT "files_space_uploads_files_space_id_files_spaces_id_fk" FOREIGN KEY ("files_space_id") REFERENCES "public"."files_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_spaces" ADD CONSTRAINT "project_spaces_files_space_id_files_spaces_id_fk" FOREIGN KEY ("files_space_id") REFERENCES "public"."files_spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files_space_links" ADD CONSTRAINT "files_space_links_idea_id_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."ideas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files_space_links" ADD CONSTRAINT "files_space_links_initiative_id_initiatives_id_fk" FOREIGN KEY ("initiative_id") REFERENCES "public"."initiatives"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files_space_links" ADD CONSTRAINT "files_space_links_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "thread_files_space_mentions_message" ON "thread_files_space_mentions" USING btree ("thread_message_id");--> statement-breakpoint
CREATE INDEX "thread_files_space_mentions_decision" ON "thread_files_space_mentions" USING btree ("decision_id");--> statement-breakpoint
CREATE INDEX "thread_files_space_mentions_entry" ON "thread_files_space_mentions" USING btree ("files_space_id","entry_id");--> statement-breakpoint
CREATE INDEX "files_space_bin_entry" ON "files_space_bin" USING btree ("files_space_id","entry_id");--> statement-breakpoint
CREATE INDEX "files_space_bin_newest" ON "files_space_bin" USING btree ("files_space_id","deleted_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "files_space_bin_due" ON "files_space_bin" USING btree ("delete_for_good_at") WHERE "files_space_bin"."deleted_for_good_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "files_space_copies_one_running" ON "files_space_copies" USING btree ("files_space_id") WHERE "files_space_copies"."ended_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "files_space_entries_path" ON "files_space_entries" USING btree ("files_space_id","path_key");--> statement-breakpoint
CREATE INDEX "files_space_entries_folder" ON "files_space_entries" USING btree ("files_space_id","parent_id");--> statement-breakpoint
CREATE INDEX "files_space_entries_name_search" ON "files_space_entries" USING gin (to_tsvector('simple', regexp_replace("name", '[[:punct:][:space:]]+', ' ', 'g')));--> statement-breakpoint
CREATE INDEX "files_space_history_newest" ON "files_space_history" USING btree ("files_space_id","at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "files_space_history_entry" ON "files_space_history" USING btree ("files_space_id","entry_id");--> statement-breakpoint
CREATE INDEX "files_space_uploads_files_space" ON "files_space_uploads" USING btree ("files_space_id");--> statement-breakpoint
CREATE INDEX "files_space_uploads_expiry" ON "files_space_uploads" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "project_spaces_files_space" ON "project_spaces" USING btree ("files_space_id");--> statement-breakpoint
CREATE INDEX "files_space_changes_record" ON "files_space_changes" USING btree ("record_kind","record_id");--> statement-breakpoint
CREATE INDEX "files_space_links_idea" ON "files_space_links" USING btree ("idea_id");--> statement-breakpoint
CREATE INDEX "files_space_links_initiative" ON "files_space_links" USING btree ("initiative_id");--> statement-breakpoint
CREATE INDEX "files_space_links_task" ON "files_space_links" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "files_space_links_entry" ON "files_space_links" USING btree ("files_space_id","entry_id");--> statement-breakpoint
CREATE INDEX "work_files_space_mentions_record" ON "work_files_space_mentions" USING btree ("record_kind","record_id");--> statement-breakpoint
CREATE INDEX "work_files_space_mentions_entry" ON "work_files_space_mentions" USING btree ("files_space_id","entry_id");