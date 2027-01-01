CREATE TABLE "app"."contractors" (
	"license_no" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"other_names" text[] NOT NULL,
	"mailing_address" text,
	"city" text,
	"postcode" text,
	"county" text NOT NULL,
	"phone" text,
	"entity" text,
	"issued_on" date,
	"expires_on" date,
	"status" text NOT NULL,
	"classes" text[] NOT NULL,
	"workers_comp" text,
	"loaded_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."businesses" ADD COLUMN "website_known" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."businesses" ADD COLUMN "license_no" text;--> statement-breakpoint
CREATE INDEX "contractors_phone" ON "app"."contractors" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "contractors_postcode" ON "app"."contractors" USING btree ("postcode");--> statement-breakpoint
CREATE INDEX "businesses_license" ON "app"."businesses" USING btree ("license_no");