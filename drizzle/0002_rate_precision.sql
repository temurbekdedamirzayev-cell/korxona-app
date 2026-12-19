ALTER TABLE "exchange_rates" ALTER COLUMN "rate" SET DATA TYPE numeric(24, 12);--> statement-breakpoint
ALTER TABLE "purchases" ALTER COLUMN "rate" SET DATA TYPE numeric(24, 12);--> statement-breakpoint
ALTER TABLE "purchases" ALTER COLUMN "rate" SET DEFAULT '1';--> statement-breakpoint
ALTER TABLE "sales" ALTER COLUMN "rate" SET DATA TYPE numeric(24, 12);--> statement-breakpoint
ALTER TABLE "sales" ALTER COLUMN "rate" SET DEFAULT '1';--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "rate" SET DATA TYPE numeric(24, 12);--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "rate" SET DEFAULT '1';