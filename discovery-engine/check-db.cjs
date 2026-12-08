const { Pool } = require("pg");

const pool = new Pool({
  connectionString: "postgresql://postgres.czbvwgiouykfmsdprazz:sb_secret_FkCIh21WSAKFCM6KWJQwHQ_vo0GoHUP@db.czbvwgiouykfmsdprazz.supabase.co:5432/postgres",
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 10000,
});

async function run() {
  let client;
  try {
    client = await pool.connect();
    console.log("Connected to Supabase directly");
    const result = await client.query("select column_name, data_type from information_schema.columns where table_name = 'freerolls' and table_schema = 'public' order by ordinal_position");
    console.log("Columns:", result.rows.map(r => r.column_name + ":" + r.data_type).join(", "));
  } catch (error) {
    console.error("Error:", error instanceof Error ? error.message : String(error));
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

run();