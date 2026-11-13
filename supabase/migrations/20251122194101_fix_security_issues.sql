/* From the Bolt project: move pgvector into the extensions schema and pin the
   search_path of match_documents. */
CREATE SCHEMA IF NOT EXISTS extensions;
DROP EXTENSION IF EXISTS vector CASCADE;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
ALTER TABLE IF EXISTS document_embeddings DROP COLUMN IF EXISTS embedding;
ALTER TABLE document_embeddings ADD COLUMN embedding extensions.vector(1536);
DROP FUNCTION IF EXISTS match_documents(extensions.vector, float, int);
CREATE OR REPLACE FUNCTION match_documents(
  query_embedding extensions.vector(1536),
  match_threshold float DEFAULT 0.7,
  match_count int DEFAULT 10
)
RETURNS TABLE (id uuid, document_id uuid, content text, similarity float, metadata jsonb)
LANGUAGE plpgsql STABLE SET search_path = public, extensions
AS $$
BEGIN
  RETURN QUERY
  SELECT e.id, e.document_id, e.content, 1 - (e.embedding <=> query_embedding) AS similarity, e.metadata
  FROM document_embeddings e
  WHERE 1 - (e.embedding <=> query_embedding) > match_threshold
  ORDER BY e.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;
GRANT USAGE ON SCHEMA extensions TO authenticated;
GRANT USAGE ON SCHEMA extensions TO anon;
