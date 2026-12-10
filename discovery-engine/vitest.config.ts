import { defineConfig } from "vitest/config";

// Minimal env so src/shared/config.ts validates in unit tests.
// Real credentials are never needed for mocked tests.
export default defineConfig({
  test: {
    exclude: ["vendor/**", "dist/**", "**/node_modules/**"],
    env: {
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
      LLM_API_KEY: "test-llm-key",
      LLM_BASE_URL: "https://api.openai.com/v1",
      PUBLISHER_API_URL: "https://example.com",
      PUBLISHER_API_KEY: "test-publisher-key",
      SEARCH_PROVIDER: "hub",
      LOG_LEVEL: "error",
    },
  },
});
