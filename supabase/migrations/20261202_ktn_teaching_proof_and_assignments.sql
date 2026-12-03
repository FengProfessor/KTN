-- =============================================================================
-- KTN Teaching Completion Proof Photo + Dispatch Assignments Support
-- =============================================================================
-- Safe & idempotent: adds nullable `proof_image_url` on `ktn_class_sessions`.
-- Worker layer continues to mirror extended metadata in `CLASS_SESSION_META` and
-- stores substitute/trial dispatch assignments in `CLASS_TEACHING_ASSIGNMENT`
-- for zero-downtime compatibility across schema versions.

ALTER TABLE public.ktn_class_sessions
  ADD COLUMN IF NOT EXISTS proof_image_url TEXT;
