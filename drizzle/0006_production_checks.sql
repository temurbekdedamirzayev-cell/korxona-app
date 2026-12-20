ALTER TYPE "public"."movement_reason" ADD VALUE 'production_check';--> statement-breakpoint
CREATE TABLE "product_recipes" (
	"company_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"material_id" uuid NOT NULL,
	"quantity" numeric(18, 6) NOT NULL,
	CONSTRAINT "product_recipes_product_id_material_id_pk" PRIMARY KEY("product_id","material_id")
);
--> statement-breakpoint
CREATE TABLE "production_check_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"check_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"opening" numeric(18, 3) NOT NULL,
	"received" numeric(18, 3) NOT NULL,
	"consumed" numeric(18, 3) NOT NULL,
	"norm" numeric(18, 3) NOT NULL,
	"other_out" numeric(18, 3) NOT NULL,
	"book" numeric(18, 3) NOT NULL,
	"counted" numeric(18, 3) NOT NULL,
	"difference" numeric(18, 3) NOT NULL,
	"unit_cost" numeric(18, 4) NOT NULL,
	"variance_cost" numeric(18, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "production_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"date" date NOT NULL,
	"branch_id" uuid NOT NULL,
	"variance_cost" numeric(18, 2) NOT NULL,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_recipes" ADD CONSTRAINT "product_recipes_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_recipes" ADD CONSTRAINT "product_recipes_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_recipes" ADD CONSTRAINT "product_recipes_material_id_products_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_check_items" ADD CONSTRAINT "production_check_items_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_check_items" ADD CONSTRAINT "production_check_items_check_id_production_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."production_checks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_check_items" ADD CONSTRAINT "production_check_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_checks" ADD CONSTRAINT "production_checks_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_checks" ADD CONSTRAINT "production_checks_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_checks" ADD CONSTRAINT "production_checks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "production_checks_branch_date_uq" ON "production_checks" USING btree ("branch_id","date");--> statement-breakpoint
CREATE INDEX "production_checks_company_date_idx" ON "production_checks" USING btree ("company_id","date");