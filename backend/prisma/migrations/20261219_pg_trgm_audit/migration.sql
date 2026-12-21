-- Enable pg_trgm for fast partial ILIKE search on 50,000+ records
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Trigram GIN indexes
CREATE INDEX IF NOT EXISTS idx_vehicles_car_number_trgm ON vehicles USING gin (car_number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_vehicles_make_trgm ON vehicles USING gin (make gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_vehicles_model_trgm ON vehicles USING gin (model gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_final_deals_buyer_name_trgm ON final_deals USING gin (buyer_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_crm_leads_name_trgm ON crm_leads USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_refurb_voucher_no_trgm ON refurbishment_entries USING gin (voucher_no gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_general_voucher_no_trgm ON general_expense_vouchers USING gin (voucher_no gin_trgm_ops);

-- Audit Logs table
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON audit_logs (user_id, created_at);
