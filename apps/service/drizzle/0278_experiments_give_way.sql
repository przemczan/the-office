ALTER TABLE "experiments" ADD COLUMN "held_for" text;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "gave_way" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "experiments" ADD COLUMN "cap_lifted_until" timestamp with time zone;