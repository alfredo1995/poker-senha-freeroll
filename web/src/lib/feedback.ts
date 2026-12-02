import { getSupabase } from "./supabase";

/**
 * Returns true at most once per calendar day (Brazil time) for the Telegram
 * donation request. Best-effort: if the table is missing, returns false so we
 * never spam.
 */
export async function shouldSendDonationToday(): Promise<boolean> {
  const supabase = getSupabase();
  try {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const { data, error } = await supabase
      .from("donation_requests")
      .insert({ request_date: today })
      .select("id")
      .maybeSingle();

    if (error?.code === "23505") return false; // already sent today
    if (error || !data) return false;
    return true;
  } catch {
    return false;
  }
}