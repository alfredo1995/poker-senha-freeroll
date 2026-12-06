import axios from "axios";
import { config } from "../shared/config.js";
import { logger } from "../shared/logger.js";
import { getFreerollsForPublishing, updateFreerollStatus, logPublication, getRoomById } from "../db/supabase.js";
import type { EntryType } from "../shared/types.js";

const publisherLogger = logger.child({ component: "publisher" });

const apiClient = axios.create({
  baseURL: config.publisher.apiUrl,
  timeout: 30000,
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

  for (const freeroll of freerolls) {
    try {
      await publishSingleFreeroll(freeroll);
    } catch (error) {
      publisherLogger.error({ error, freerollId: freeroll.id }, "Failed to publish freeroll");
      await logPublication({
        freerollId: freeroll.id,
        destination: config.publisher.apiUrl,
        result: "failed",
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  publisherLogger.info("Publication cycle completed");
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
    guaranteed_usd: freeroll.prize_pool,
    buy_in_usd: freeroll.buy_in,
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
    source_url: freeroll.registration_url ?? "",
  };

  if (!payload.room || !payload.name) {
    publisherLogger.warn({ freerollId: freeroll.id, room: payload.room, name: payload.name }, "Skipping freeroll with missing room or name");
    return;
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