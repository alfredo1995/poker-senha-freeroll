import { SupabaseClient } from "@supabase/supabase-js";
export declare function getSupabase(): SupabaseClient;
export type TournamentRow = {
    id: string;
    room: string;
    name: string;
    start_at: string;
    guaranteed_usd: number | null;
    password: string | null;
    password_status: "available" | "pending" | "none" | "unknown";
    password_available_at: string | null;
    source_name: string;
    source_url: string;
    updated_at: string;
};
export type AlertDeliveryRow = {
    id: string;
    tournament_id: string;
    lead_minutes: number;
    status: "pending" | "sent";
    sent_at: string | null;
    telegram_message_id: number | null;
    created_at: string;
};
export interface UpsertTournamentInput {
    id: string;
    room: string;
    name: string;
    start_at: string;
    guaranteed_usd: number | null;
    password: string | null;
    password_status: "available" | "pending" | "none" | "unknown";
    password_available_at: string | null;
    source_name: string;
    source_url: string;
}
export declare function upsertTournaments(tournaments: UpsertTournamentInput[]): Promise<number>;
export declare function getUpcomingTournaments(horizonMinutes: number, now?: Date): Promise<TournamentRow[]>;
export declare function hasAlertBeenSent(tournamentId: string, leadMinutes: number): Promise<boolean>;
export declare function recordAlertSent(tournamentId: string, leadMinutes: number, messageId: number | null): Promise<void>;
export declare function cleanupOldTournaments(maxAgeHours?: number): Promise<number>;
//# sourceMappingURL=database.d.ts.map