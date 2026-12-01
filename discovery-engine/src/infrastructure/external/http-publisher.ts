import axios from "axios";
import { config } from "../../../shared/config";
import { logger } from "../../../shared/logger";
import { IPublisher, PublicationLog } from "../../../domain";

const publisherLogger = logger.child({ component: "http-publisher" });

const apiClient = axios.create({
  baseURL: config.publisher.apiUrl,
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.publisher.apiKey}`,
  },
});

export class HttpPublisher implements IPublisher {
  async publish(limit = 10): Promise<void> {
    publisherLogger.info("Starting publication cycle");

    // Nota: Esta implementação depende do repositório de freerolls para buscar os itens.
    // Em uma arquitetura completa, o use case coordenaria a busca + publicação.
    publisherLogger.info({ count: 0 }, "No freerolls to publish (adapter only)");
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
