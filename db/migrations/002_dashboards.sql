ALTER TABLE users ADD COLUMN password_hash TEXT;

CREATE TABLE auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX auth_sessions_user_expires_idx ON auth_sessions (user_id, expires_at);

ALTER TABLE sellers
  ADD COLUMN business_type TEXT,
  ADD COLUMN market_location TEXT,
  ADD COLUMN business_address TEXT,
  ADD COLUMN rejection_reason TEXT,
  ADD COLUMN application_submitted_at TIMESTAMPTZ;

ALTER TABLE products
  ADD COLUMN item_condition TEXT NOT NULL DEFAULT 'new'
    CHECK (item_condition IN ('new', 'like_new', 'good', 'fair')),
  ADD COLUMN image_keys JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(image_keys) = 'array'),
  ADD COLUMN delivery_options JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(delivery_options) = 'array'),
  ADD COLUMN location TEXT,
  ADD COLUMN brand TEXT,
  ADD COLUMN sku TEXT,
  ADD COLUMN lead_time_days INTEGER CHECK (lead_time_days IS NULL OR lead_time_days >= 0),
  ADD COLUMN returns_accepted BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE seller_verification_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL
    CHECK (document_type IN ('store_photo', 'cac', 'identity')),
  object_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  review_note TEXT,
  reviewed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX seller_documents_seller_type_created_idx
  ON seller_verification_documents (seller_id, document_type, created_at DESC);
CREATE INDEX seller_documents_status_created_idx
  ON seller_verification_documents (status, created_at DESC);

CREATE TABLE seller_product_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX seller_product_uploads_owner_created_idx
  ON seller_product_uploads (owner_user_id, created_at DESC);

CREATE TABLE admin_enrollment_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX admin_enrollment_one_pending_per_user_idx
  ON admin_enrollment_requests (user_id) WHERE status = 'pending';
CREATE INDEX admin_enrollment_status_created_idx
  ON admin_enrollment_requests (status, created_at DESC);

ALTER TABLE disputes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
