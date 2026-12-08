const { Pool } = require("pg");

// Try different connection approaches
const attempts = [
  { user: "postgres", host: "aws-0-sa-east-1.pooler.supabase.com", port: 6543, database: "postgres" },
];

async function tryConnect() {
  for (const opts of attempts) {
    try {
      const pool = new Pool({
        ...opts,
        password: "sb_secret_FkCIh21WSAKFCM6KWJQwHQ_vo0GoHUP",
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 8000,
      });
      const client = await pool.connect();
      console.log("CONNECTED with", JSON.stringify(opts));
      const result = await client.query("select column_name from information_schema.columns where table_name = 'freerolls' and table_schema = 'public' order by ordinal_position");
      console.log("Columns:", result.rows.map(r => r.column_name).join(", "));
      client.release();
      await pool.end();
      return;
    } catch (e) {
      console.log("FAILED with", JSON.stringify(opts), "-", e instanceof Error ? e.message : String(e));
    }
  }
  console.log("All connection attempts failed");
}

tryConnect();