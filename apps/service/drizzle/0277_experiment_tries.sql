CREATE TABLE "experiment_tries" (
	"experiment_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"state" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"parent" text NOT NULL,
	"commit" text,
	"change" text NOT NULL,
	"reason" text NOT NULL,
	"sent_back" boolean NOT NULL,
	"restarts" integer NOT NULL,
	"finished_at" timestamp with time zone,
	"result" text,
	"why" text,
	"score" jsonb,
	"best" jsonb,
	"standing" double precision,
	"checks" jsonb NOT NULL,
	CONSTRAINT "experiment_tries_experiment_id_number_pk" PRIMARY KEY("experiment_id","number")
);
--> statement-breakpoint
ALTER TABLE "experiment_scores" ADD COLUMN "try_number" integer;--> statement-breakpoint
ALTER TABLE "experiment_scores" ADD COLUMN "of_best" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "varying" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "spread" double precision;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "stop_after_try" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "tokens_spent" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "session_full" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "held_reason" text;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "held_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "end_words" text;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "result" text;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "end_reason" text;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "ended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "experiment_tries" ADD CONSTRAINT "experiment_tries_experiment_id_experiments_id_fk" FOREIGN KEY ("experiment_id") REFERENCES "public"."experiments"("id") ON DELETE cascade ON UPDATE no action;