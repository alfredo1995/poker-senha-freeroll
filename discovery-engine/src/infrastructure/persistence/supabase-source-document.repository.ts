import { createClient, SupabaseClient } from "@supabase/supabase-js";
import {
  ISourceDocumentRepository,
  ISourceLinkRepository,
} from "../../../domain";
import { DomainError } from "../../../shared/errors";

export class SupabaseSourceDocumentRepository implements ISourceDocumentRepository {
  private readonly client: SupabaseClient;

  constructor(supabaseUrl: string, supabaseKey: string) {
    this.client = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
      db: { schema: "public" },
    });
  }

  async upsert(doc: {
    sourceId: string;
    canonicalUrl: string;
    title: string | null;
    contentHash: string;
    rawText: string;
    publishedAt: Date | null;
    metadata?: Record<string, unknown>;
  }): Promise<{ id: string; isNew: boolean }> {
    const now = new Date().toISOString();

    const { data: existing } = await this.client
      .from("source_documents")
      .select("id")
      .eq("content_hash", doc.contentHash)
      .maybeSingle();

    if (existing) {
      return { id: existing.id, isNew: false };
    }

    const { data, error } = await this.client
      .from("source_documents")
      .insert({
        source_id: doc.sourceId,
        canonical_url: doc.canonicalUrl,
        title: doc.title,
        content_hash: doc.contentHash,
        raw_text: doc.rawText,
        published_at: doc.publishedAt?.toISOString() ?? null,
        collected_at: now,
        metadata: doc.metadata ?? {},
      })
      .select("id")
      .single();

    if (error) throw new DomainError("DB_ERROR", error.message);
    return { id: data.id, isNew: true };
  }
}

export class SupabaseSourceLinkRepository implements ISourceLinkRepository {
  private readonly client: SupabaseClient;

  constructor(supabaseUrl: string, supabaseKey: string) {
    this.client = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
      db: { schema: "public" },
    });
  }

  async insert(link: {
    sourceDocumentId: string;
    discoveredUrl: string;
    classification: string | null;
  }): Promise<void> {
    const { error } = await this.client.from("source_links").insert({
      source_document_id: link.sourceDocumentId,
      discovered_url: link.discoveredUrl,
      classification: link.classification,
      processed: false,
      created_at: new Date().toISOString(),
    });
    if (error) throw new DomainError("DB_ERROR", error.message);
  }

  async getUnprocessed(limit = 50) {
    const { data, error } = await this.client
      .from("source_links")
      .select("id, source_document_id, discovered_url, classification")
      .eq("processed", false)
      .limit(limit);

    if (error) throw new DomainError("DB_ERROR", error.message);
    return (data ?? []).map((row) => ({
      id: row.id,
      sourceDocumentId: row.source_document_id,
      discoveredUrl: row.discovered_url,
      classification: row.classification,
    }));
  }

  async markProcessed(linkId: string): Promise<void> {
    const { error } = await this.client
      .from("source_links")
      .update({ processed: true })
      .eq("id", linkId);
    if (error) throw new DomainError("DB_ERROR", error.message);
  }
}
