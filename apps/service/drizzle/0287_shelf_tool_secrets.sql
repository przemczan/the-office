CREATE TABLE "shelf_tool_secret_uses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tool_id" uuid NOT NULL,
	"name" text NOT NULL,
	"site" text NOT NULL,
	"version" integer NOT NULL,
	"opened_by" jsonb NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"first_at" timestamp with time zone NOT NULL,
	"times" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shelf_tool_secrets" (
	"tool_id" uuid NOT NULL,
	"name" text NOT NULL,
	"site" text NOT NULL,
	"header" text NOT NULL,
	"before" text NOT NULL,
	"value" text NOT NULL,
	"set_by" jsonb NOT NULL,
	"set_at" timestamp with time zone NOT NULL,
	CONSTRAINT "shelf_tool_secrets_tool_id_name_pk" PRIMARY KEY("tool_id","name")
);
--> statement-breakpoint
ALTER TABLE "shelf_tool_runs" ADD COLUMN "secrets" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "shelf_tool_secret_uses" ADD CONSTRAINT "shelf_tool_secret_uses_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shelf_tool_secrets" ADD CONSTRAINT "shelf_tool_secrets_tool_id_shelf_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."shelf_tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shelf_tool_secret_uses_tool" ON "shelf_tool_secret_uses" USING btree ("tool_id","at","id");