const { Pool } = require("pg");

async function tryConnect() {
  try {
    const pool = new Pool({
      connectionString: "postgresql://postgres.czbvwgiouykfmsdprazz:sb_secret_FkCIh21WSAKFCM6KWJQwHQ_vo0GoHUP@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?sslmode=disable",
      connectionTimeoutMillis: 8000,
    });
    const client = await pool.connect();
    console.log("CONNECTED with sslmode=disable");
    const result = await client.query("select column_name from information_schema.columns where table_name = 'freerolls' and table_schema = 'public' order by ordinal_position");
    console.log("Columns:", result.rows.map(r => r.column_name).join(", "));
    client.release();
    await pool.end();
    return;
  } catch (e) {
    console.log("FAILED sslmode=disable:", e instanceof Error ? e.message : String(e));
  }

  try {
    const pool = new Pool({
      connectionString: "postgresql://postgres.czbvwgiouykfmsdprazz:sb_secret_FkCIh21WSAKFCM6KWJQwHQ_vo0GoHUP@aws-0-sa-east-1.pooler.supabase.com:6543/postgres",
      connectionTimeoutMillis: 8000,
    });
    const client = await pool.connect();
    console.log("CONNECTED with default ssl");
    const result = await client.query("select column_name from information_schema.columns where table_name = 'freerolls' and table_schema = 'public' order by ordinal_position");
    console.log("Columns:", result.rows.map(r => r.column_name).join(", "));
    client.release();
    await pool.end();
    return;
  } catch (e) {
    console.log("FAILED default ssl:", e instanceof Error ? e.message : String(e));
  }

  console.log("All connection attempts failed");
}

tryConnect();