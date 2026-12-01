import { createClient, SupabaseClient } from "@supabase/supabase-js";
import {
  IFreerollRepository,
  ITournamentPasswordRepository,
  Freeroll,
} from "../../../domain";
import { DomainError } from "../../../shared/errors";

export class SupabaseFreerollRepository implements IFreerollRepository, ITournamentPasswordRepository {
  private readonly client: SupabaseClient;

  constructor(supabaseUrl: string, supabaseKey: string) {
    this.client = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
      db: { schema: "public" },
    });
  }

  async upsert(freeroll: {
    roomId: string | null;
    tournamentName: string | null;
    password: string | null;
    startsAt: Date | null;
    timezone: string | null;
    prizePool: number | null;
    currency: string | null;
    buyIn: number | null;
    registrationUrl: string | null;
    sourceDocumentId: string;
    confidence: number;
    fingerprint: string;
  }): Promise<{ id: string; isNew: boolean }> {
    const now = new Date().toISOString();

    const { data: existing } = await this.client
      .from("freerolls")
      .select("id, password, confidence")
      .eq("fingerprint", freeroll.fingerprint)
      .maybeSingle();

    if (existing) {
      const shouldUpdate =
        freeroll.confidence > (existing.confidence ?? 0) ||
        (freeroll.password && !existing.password);

      if (shouldUpdate) {
        await this.client
          .from("freerolls")
          .update({
            room_id: freeroll.roomId,
            tournament_name: freeroll.tournamentName,
            password: freeroll.password,
            starts_at: freeroll.startsAt?.toISOString() ?? null,
            timezone: freeroll.timezone,
            prize_pool: freeroll.prizePool,
            currency: freeroll.currency,
            buy_in: freeroll.buyIn,
            registration_url: freeroll.registrationUrl,
            source_document_id: freeroll.sourceDocumentId,
            confidence: freeroll.confidence,
            status: "upcoming",
            updated_at: now,
          })
          .eq("id", existing.id);
      }

      return { id: existing.id, isNew: false };
    }

    const { data, error } = await this.client
      .from("freerolls")
      .insert({
        room_id: freeroll.roomId,
        tournament_name: freeroll.tournamentName,
        password: freeroll.password,
        starts_at: freeroll.startsAt?.toISOString() ?? null,
        timezone: freeroll.timezone,
        prize_pool: freeroll.prizePool,
        currency: freeroll.currency,
        buy_in: freeroll.buyIn,
        registration_url: freeroll.registrationUrl,
        source_document_id: freeroll.sourceDocumentId,
        confidence: freeroll.confidence,
        status: "upcoming",
        fingerprint: freeroll.fingerprint,
        created_at: now,
        updated_at: now,
      })
      .select("id")
      .single();

    if (error) throw new DomainError("DB_ERROR", error.message);
    return { id: data.id, isNew: true };
  }

  async findByFingerprint(fingerprint: string) {
    const { data } = await this.client
      .from("freerolls")
      .select("id, password, confidence")
      .eq("fingerprint", fingerprint)
      .maybeSingle();
    return data;
  }

  async updateStatus(id: string, status: string): Promise<void> {
    const now = new Date().toISOString();
    await this.client
      .from("freerolls")
      .update({ status, updated_at: now })
      .eq("id", id);
  }

  async getForPublishing(limit = 50): Promise<Freeroll[]> {
    const now = new Date().toISOString();
    const { data } = await this.client
      .from("freerolls")
      .select("*")
      .eq("status", "upcoming")
      .gte("starts_at", now)
      .order("starts_at", { ascending: true })
      .limit(limit);
    return (data ?? []) as Freeroll[];
  }

  async insert(password: {
    freerollId: string;
    password: string;
    sourceId: string;
    confidence: number;
  }): Promise<void> {
    const now = new Date().toISOString();

    await this.client
      .from("tournament_passwords")
      .update({ is_current: false })
      .eq("freeroll_id", password.freerollId);

    const { error } = await this.client.from("tournament_passwords").insert({
      freeroll_id: password.freerollId,
      password: password.password,
      source_id: password.sourceId,
      observed_at: now,
      confidence: password.confidence,
      is_current: true,
    });

    if (error) throw new DomainError("DB_ERROR", error.message);
  }
}
