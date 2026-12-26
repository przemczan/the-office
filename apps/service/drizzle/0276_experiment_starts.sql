CREATE TABLE "experiment_scores" (
	"id" uuid PRIMARY KEY NOT NULL,
	"experiment_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"step" jsonb NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"exit_code" integer,
	"readings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"failed" boolean DEFAULT false NOT NULL,
	"output" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "start_plan" jsonb;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "start_commit" text;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "start_scored_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "start_failure" jsonb;--> statement-breakpoint
ALTER TABLE "experiment_scores" ADD CONSTRAINT "experiment_scores_experiment_id_experiments_id_fk" FOREIGN KEY ("experiment_id") REFERENCES "public"."experiments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "experiment_scores_experiment" ON "experiment_scores" USING btree ("experiment_id","position");