ALTER TABLE "attendance_entries"
  ADD COLUMN IF NOT EXISTS "lop_is_explicit" boolean;
