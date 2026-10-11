-- ============================================================
-- Adds a "next term begins" date to terms, shown on the report
-- card. Safe to run more than once.
-- ============================================================

alter table terms add column if not exists next_term_begins date;
