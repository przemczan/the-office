CREATE TABLE "shared_caches" (
	"project_id" text PRIMARY KEY NOT NULL,
	"contents" jsonb,
	"attempted_digest" text,
	"fill_asked" boolean DEFAULT false NOT NULL,
	"last_failure" jsonb
);
