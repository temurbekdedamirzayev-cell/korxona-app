DROP INDEX "stock_movements_product_idx";--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "seq" bigserial NOT NULL;--> statement-breakpoint
CREATE INDEX "stock_movements_product_idx" ON "stock_movements" USING btree ("product_id","seq");