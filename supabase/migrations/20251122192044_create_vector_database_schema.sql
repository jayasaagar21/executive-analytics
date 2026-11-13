/* Original schema from the Bolt project (Nov 2025): documents, parsed rows and
   pgvector embeddings. Policies here were wide open; 20261112120000 replaces them. */
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "vector";

CREATE TABLE IF NOT EXISTS documents (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  file_name text NOT NULL,
  file_type text NOT NULL,
  document_type text NOT NULL,
  file_size bigint NOT NULL,
  storage_path text NOT NULL,
  status text NOT NULL DEFAULT 'processing',
  uploaded_at timestamptz DEFAULT now(),
  processed_at timestamptz,
  row_count integer DEFAULT 0,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS document_embeddings (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  content text NOT NULL,
  embedding vector(1536),
  chunk_index integer NOT NULL DEFAULT 0,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS document_data (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  row_data jsonb NOT NULL,
  row_index integer NOT NULL,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_data ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view all documents" ON documents FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can insert documents" ON documents FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Users can update own documents" ON documents FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Users can delete own documents" ON documents FOR DELETE TO authenticated USING (true);
CREATE POLICY "Users can view all embeddings" ON document_embeddings FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can insert embeddings" ON document_embeddings FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Users can view all document data" ON document_data FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can insert document data" ON document_data FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Users can delete document data" ON document_data FOR DELETE TO authenticated USING (true);
