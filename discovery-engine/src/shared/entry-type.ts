import { EntryType } from "./types.js";

export function inferEntryType(
  name: string | null,
  evidence: string,
  explicit?: EntryType,
  hasPassword = false,
): EntryType {
  const text = `${name ?? ""} ${evidence}`.toLowerCase();
  if (/\b(ticket|bilhete|microfestival|thanksgg|flipout)\b/i.test(text)) {
    return EntryType.Ticket;
  }
  if (/\b(invite|convite|invitation only|entrada via)\b/i.test(text)) {
    return EntryType.Invite;
  }
  if (explicit) return explicit;
  if (hasPassword) return EntryType.Password;
  if (/\b(open|aberto|sem senha|no password|password not required)\b/i.test(text)) {
    return EntryType.None;
  }
  return EntryType.Password;
}
