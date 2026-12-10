CREATE INDEX "thread_files_space_mentions_entry_id" ON "thread_files_space_mentions" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "files_space_links_entry_id" ON "files_space_links" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "work_files_space_mentions_entry_id" ON "work_files_space_mentions" USING btree ("entry_id");