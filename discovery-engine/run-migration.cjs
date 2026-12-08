const { Pool } = require("pg");

const pool = new Pool({
  connectionString: "postgresql://postgres.czbvwgiouykfmsdprazz:sb_secret_FkCIh21WSAKFCM6KWJQwHQ_vo0GoHUP@aws-0-sa-east-1.pooler.supabase.com:6543/postgres",
  ssl: { rejectUnauthorized: false },
});

async function run() {
  let client;
  try {
    client = await pool.connect();
    const sql = `
      alter table public.freerolls
        add column if not exists entry_type text not null default 'password';

      alter table public.freerolls
        drop constraint if exists freerolls_entry_type_check;

      alter table public.freerolls
        add constraint freerolls_entry_type_check
        check (entry_type in ('password', 'none', 'ticket', 'invite'));

      update public.freerolls
      set entry_type = 'ticket'
      where lower(coalesce(tournament_name, '')) ~ '(ticket|bilhete|microfestival|thanksgg|flipout)';

      update public.freerolls
      set entry_type = 'invite'
      where lower(coalesce(tournament_name, '')) ~ '(invite|convite|invitation only)'
        and entry_type = 'password';

      update public.freerolls
      set entry_type = 'none'
      where lower(coalesce(tournament_name, '')) ~ '(open|aberto|sem senha|no password|free entry)'
        and entry_type = 'password';

      create index if not exists freerolls_entry_type_idx
      on public.freerolls (entry_type);

      select column_name, data_type from information_schema.columns 
      where table_name = 'freerolls' and table_schema = 'public'
      order by ordinal_position;
    `;
    const result = await client.query(sql);
    console.log("Migration result columns:", result.rows.length > 0 ? result.rows.map(r => r.column_name + ":" + r.data_type).join(", ") : "OK");
  } catch (error) {
    console.error("Migration error:", error instanceof Error ? error.message : String(error));
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

run();