import axios from "axios";
import { config } from "../shared/config.js";
import { logger } from "../shared/logger.js";
import { getFreerollsForPublishing, getSourceDocumentUrl, updateFreerollStatus, logPublication, getRoomById } from "../db/supabase.js";
import type { EntryType } from "../shared/types.js";

const publisherLogger = logger.child({ component: "publisher" });

const apiClient = axios.create({
  baseURL: config.publisher.apiUrl,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${config.publisher.apiKey}`,
  },
});

interface PublishedFreeroll {
  id: string;
  room_id: string | null;
  tournament_name: string | null;
  password: string | null;
  entry_type: EntryType;
  starts_at: string | null;
  timezone: string | null;
  prize_pool: number | null;
  currency: string | null;
  buy_in: number | null;
  registration_url: string | null;
  source_document_id: string;
  confidence: number;
  status: string;
  fingerprint: string;
  created_at: string;
  updated_at: string;
}

export async function publishFreerolls(): Promise<void> {
  publisherLogger.info("Starting publication cycle");

  const freerolls = await getFreerollsForPublishing(config.publisher.batchSize);
  publisherLogger.info({ count: freerolls.length }, "Freerolls to publish");

  if (freerolls.length === 0) {
    publisherLogger.info("No freerolls to publish");
    return;
  }

  let failed = 0;
  for (const freeroll of freerolls) {
    try {
      await publishSingleFreeroll(freeroll);
    } catch (error) {
      failed++;
      const message = axios.isAxiosError(error)
        ? `Publisher HTTP ${error.response?.status ?? error.code ?? "unavailable"}`
        : error instanceof Error ? error.message : "Unknown error";
      publisherLogger.error({ message, freerollId: freeroll.id }, "Failed to publish freeroll");
      await logPublication({
        freerollId: freeroll.id,
        destination: config.publisher.apiUrl,
        result: "failed",
        error: message,
      });
    }
  }

  publisherLogger.info({ published: freerolls.length - failed, failed }, "Publication cycle completed");
  if (failed > 0) throw new Error(`${failed} of ${freerolls.length} publication attempts failed`);
}

async function publishSingleFreeroll(freeroll: PublishedFreeroll): Promise<void> {
  // Transform to main site format
  let roomName: string | null = null;
  if (freeroll.room_id) {
    const room = await getRoomById(freeroll.room_id);
    if (room) {
      roomName = room.name;
    }
  }

  const payload = {
    room: roomName,
    name: freeroll.tournament_name,
    start_at: freeroll.starts_at,
    guaranteed_usd: freeroll.currency === "USD" ? freeroll.prize_pool : null,
    buy_in_usd: freeroll.buy_in === 0 || freeroll.currency === "USD" ? freeroll.buy_in : null,
    password: freeroll.entry_type === "password" ? freeroll.password : null,
    password_status:
      freeroll.entry_type !== "password"
        ? "none"
        : freeroll.password
          ? "available"
          : "unknown",
    password_available_at: null,
    entry_type: freeroll.entry_type,
    source_name: "Auto Discovery",
    source_url: await getSourceDocumentUrl(freeroll.source_document_id) ?? freeroll.registration_url ?? "",
  };

  if (!payload.room || !payload.name || !payload.start_at) {
    throw new Error("Freeroll is missing its room, name or start time");
  }

  try {
    const response = await apiClient.post("/api/tournaments", payload);

    if (response.status >= 200 && response.status < 300) {
      await updateFreerollStatus(freeroll.id, "published");
      await logPublication({
        freerollId: freeroll.id,
        destination: config.publisher.apiUrl,
        result: "success",
        error: null,
      });
      publisherLogger.info({ freerollId: freeroll.id }, "Freeroll published successfully");
    } else {
      throw new Error(`API returned ${response.status}`);
    }
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 409) {
      // Conflict - already exists, update status
      await updateFreerollStatus(freeroll.id, "published");
      await logPublication({
        freerollId: freeroll.id,
        destination: config.publisher.apiUrl,
        result: "skipped",
        error: "Already exists",
      });
      publisherLogger.info({ freerollId: freeroll.id }, "Freeroll already exists, skipped");
    } else {
      throw error;
    }
  }
}

export async function expireOldFreerolls(olderThanHours: number = 48): Promise<number> {
  publisherLogger.info({ olderThanHours }, "Starting expiration cycle");

  // This would be implemented with a direct database query
  // For now, return 0
  return 0;
}
