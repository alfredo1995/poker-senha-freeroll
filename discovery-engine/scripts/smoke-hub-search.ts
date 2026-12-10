/**
 * Real-network smoke test for the FREE SEARCH HUB integration.
 * Runs an actual search through the vendored Hub (free providers only).
 *
 * Usage: npx tsx scripts/smoke-hub-search.ts [query]
 */
process.env.SUPABASE_URL ??= "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "smoke-test-key";
process.env.LLM_API_KEY ??= "smoke-test-key";
process.env.LLM_BASE_URL ??= "https://api.openai.com/v1";
process.env.PUBLISHER_API_URL ??= "https://example.com";
process.env.PUBLISHER_API_KEY ??= "smoke-test-key";
process.env.SEARCH_PROVIDER ??= "hub";
process.env.LOG_LEVEL ??= "warn";

async function main(): Promise<void> {
  const query = process.argv[2] ?? "freeroll password poker";

  const { searchWeb, shutdownSearch } = await import(
    "../src/infrastructure/external/free-search-hub.provider.js"
  );

  try {
    const results = await searchWeb(query, 5);
    console.log(`\nQuery: "${query}"`);
    console.log(`Results: ${results.length}\n`);
    for (const r of results) {
      console.log(`- ${r.title}\n  ${r.url}\n  ${r.description?.slice(0, 120)}\n`);
    }
    if (results.length === 0) {
      console.log("WARNING: zero results returned");
      process.exitCode = 2;
    }
  } catch (error) {
    console.error("SEARCH FAILED:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await shutdownSearch();
  }
}

main();
