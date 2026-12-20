CREATE TYPE "public"."charge_reason" AS ENUM('shortage', 'defect', 'other');--> statement-breakpoint
ALTER TYPE "public"."movement_reason" ADD VALUE 'defect';--> statement-breakpoint
CREATE TABLE "employee_charge_deductions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"charge_id" uuid NOT NULL,
	"payroll_item_id" uuid NOT NULL,
	"amount" numeric(18, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employee_charges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"employee_id" uuid NOT NULL,
	"branch_id" uuid,
	"date" date NOT NULL,
	"reason" charge_reason NOT NULL,
	"amount" numeric(18, 2) NOT NULL,
	"deducted" numeric(18, 2) DEFAULT '0' NOT NULL,
	"cancelled" numeric(18, 2) DEFAULT '0' NOT NULL,
	"consent" boolean DEFAULT false NOT NULL,
	"check_id" uuid,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "production_defects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"check_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"unit_cost" numeric(18, 4) NOT NULL,
	"total_cost" numeric(18, 2) NOT NULL,
	"employee_id" uuid,
	"charge_id" uuid,
	"note" text
);
--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "full_liability" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD COLUMN "charges_deducted" numeric(18, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD COLUMN "total_charges" numeric(18, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "production_check_items" ADD COLUMN "defect" numeric(18, 3) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "production_checks" ADD COLUMN "defect_cost" numeric(18, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "production_checks" ADD COLUMN "responsible_id" uuid;--> statement-breakpoint
ALTER TABLE "employee_charge_deductions" ADD CONSTRAINT "employee_charge_deductions_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_charge_deductions" ADD CONSTRAINT "employee_charge_deductions_charge_id_employee_charges_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."employee_charges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_charge_deductions" ADD CONSTRAINT "employee_charge_deductions_payroll_item_id_payroll_items_id_fk" FOREIGN KEY ("payroll_item_id") REFERENCES "public"."payroll_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_charges" ADD CONSTRAINT "employee_charges_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_charges" ADD CONSTRAINT "employee_charges_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_charges" ADD CONSTRAINT "employee_charges_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_charges" ADD CONSTRAINT "employee_charges_check_id_production_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."production_checks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_charges" ADD CONSTRAINT "employee_charges_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_defects" ADD CONSTRAINT "production_defects_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_defects" ADD CONSTRAINT "production_defects_check_id_production_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."production_checks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_defects" ADD CONSTRAINT "production_defects_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_defects" ADD CONSTRAINT "production_defects_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "employee_charges_employee_idx" ON "employee_charges" USING btree ("employee_id","date");--> statement-breakpoint
CREATE INDEX "employee_charges_company_date_idx" ON "employee_charges" USING btree ("company_id","date");--> statement-breakpoint
ALTER TABLE "production_checks" ADD CONSTRAINT "production_checks_responsible_id_employees_id_fk" FOREIGN KEY ("responsible_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;