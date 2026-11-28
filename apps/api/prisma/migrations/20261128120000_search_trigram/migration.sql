-- Spelling-tolerant search: trigram similarity over the normalized search text.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS listings_search_text_trgm ON listings USING gin (search_text gin_trgm_ops);
