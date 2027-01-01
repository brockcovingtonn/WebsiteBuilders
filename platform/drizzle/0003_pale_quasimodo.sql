CREATE TABLE "app"."launch_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"text" text NOT NULL,
	"for_client" boolean NOT NULL,
	"done_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"body" text NOT NULL,
	"photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"reply" text,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."businesses" ADD COLUMN "domain" text;--> statement-breakpoint
ALTER TABLE "app"."businesses" ADD COLUMN "domain_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."businesses" ADD COLUMN "domain_renews_on" date;--> statement-breakpoint
ALTER TABLE "app"."businesses" ADD COLUMN "client_token" text;--> statement-breakpoint
ALTER TABLE "app"."sites" ADD COLUMN "live_doc" jsonb;--> statement-breakpoint
ALTER TABLE "app"."sites" ADD COLUMN "live_revision" integer;--> statement-breakpoint
ALTER TABLE "app"."sites" ADD COLUMN "live_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."launch_steps" ADD CONSTRAINT "launch_steps_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "app"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."requests" ADD CONSTRAINT "requests_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "app"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "launch_steps_order" ON "app"."launch_steps" USING btree ("business_id","position");--> statement-breakpoint
CREATE INDEX "requests_business" ON "app"."requests" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE INDEX "requests_status" ON "app"."requests" USING btree ("status");--> statement-breakpoint
ALTER TABLE "app"."businesses" ADD CONSTRAINT "businesses_domain_unique" UNIQUE("domain");--> statement-breakpoint
ALTER TABLE "app"."businesses" ADD CONSTRAINT "businesses_client_token_unique" UNIQUE("client_token");