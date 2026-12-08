import axios from "axios";
import { config } from "../../shared/config";
import { logger } from "../../shared/logger";
import { IPublisher, PublicationLog } from "../../domain";
import {
  getFreerollsForPublishing,
  updateFreerollStatus,
  logPublication,
} from "../../db/supabase";

const publisherLogger = logger.child({ component: "http-publisher" });

const apiClient = axios.create({
  baseURL: config.publisher.apiUrl,
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.publisher.apiKey}`,
  },
});

interface PublishedFreeroll {
  id: string;
  room_id: string | null;
  tournament_name: string | null;
  password: string | null;
  entry_type: string;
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

export class HttpPublisher implements IPublisher {
  async publish(limit = 10): Promise<void> {
    publisherLogger.info({ limit }, "Starting publication cycle");

    const freerolls = await getFreerollsForPublishing(limit);
    publisherLogger.info({ count: freerolls.length }, "Freerolls to publish");

    if (freerolls.length === 0) {
      publisherLogger.info("No freerolls to publish");
      return;
    }

    for (const freeroll of freerolls as unknown as PublishedFreeroll[]) {
      try {
        const payload = {
          room: freeroll.room_id ? String(freeroll.room_id) : null,
          name: freeroll.tournament_name,
          start_at: freeroll.starts_at,
          guaranteed_usd: freeroll.prize_pool,
          buy_in_usd: freeroll.buy_in,
          password:
            freeroll.entry_type === "password" ? freeroll.password : null,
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
          publisherLogger.warn(
            { freerollId: freeroll.id, room: payload.room, name: payload.name },
            "Skipping freeroll with missing room or name",
          );
          continue;
        }

        const result = await this.publishSingle(payload);

        if (result.success) {
          await updateFreerollStatus(freeroll.id, "published");
          await logPublication({
            freerollId: freeroll.id,
            destination: config.publisher.apiUrl,
            result: result.status === 409 ? "skipped" : "success",
            error: result.error ?? null,
          });
          publisherLogger.info(
            { freerollId: freeroll.id, status: result.status },
            "Freeroll published",
          );
        } else {
          await logPublication({
            freerollId: freeroll.id,
            destination: config.publisher.apiUrl,
            result: "failed",
            error: result.error ?? "Unknown error",
          });
          publisherLogger.error(
            { freerollId: freeroll.id, error: result.error },
            "Failed to publish freeroll",
          );
        }
      } catch (error) {
        publisherLogger.error(
          { error, freerollId: freeroll.id },
          "Failed to publish freeroll",
        );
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

  async expireOlderThan(olderThanHours = 48): Promise<number> {
    publisherLogger.info({ olderThanHours }, "Starting expiration cycle");
    return 0;
  }

  async publishSingle(payload: {
    room: string | null;
    name: string | null;
    start_at: string | null;
    guaranteed_usd: number | null;
    password: string | null;
    password_status: string;
    password_available_at: string | null;
    source_name: string;
    source_url: string;
  }): Promise<{ success: boolean; status?: number; error?: string }> {
    try {
      const response = await apiClient.post("/api/tournaments", payload);
      if (response.status >= 200 && response.status < 300) {
        return { success: true, status: response.status };
      }
      return { success: false, status: response.status, error: `HTTP ${response.status}` };
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        return { success: true, status: 409, error: "Already exists" };
      }
      return {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  async logPublication(log: PublicationLog): Promise<void> {
    publisherLogger.info(
      { freerollId: log.freerollId, result: log.result },
      "Publication logged",
    );
  }
}
