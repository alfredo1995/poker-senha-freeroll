import { DATE_FILTERS, ENTRY_FILTERS, type AgendaCounts, type DateFilter, type EntryFilter } from "@/lib/agenda";

const labels = {
  all: "all",
  today: "today",
  late_registration: "lateRegistration",
  upcoming: "upcoming",
  available: "withPassword",
  open: "openFreerolls",
  waiting: "awaitingPassword",
};

export function AgendaFilters({ date, entry, counts, onDate, onEntry, t }: {
  date: DateFilter;
  entry: EntryFilter | null;
  counts: AgendaCounts;
  onDate: (value: DateFilter) => void;
  onEntry: (value: EntryFilter | null) => void;
  t: (key: string) => string;
}) {
  return <>
    <div className="status-filters" role="group" aria-label="Filtrar por data">
      {DATE_FILTERS.map((value) => (
        <button
          key={value}
          aria-pressed={date === value}
          className={`status-filter${value === "late_registration" ? " status-filter-late" : ""}${date === value ? " active" : ""}`}
          onClick={() => {
            onDate(date === value ? "all" : value);
            if (value === "all") onEntry(null);
          }}
        >
          {value === "late_registration" && <span className="live-dot" aria-hidden="true" />}
          {t(labels[value])} <span>{counts[value]}</span>
        </button>
      ))}
    </div>
    <div className="status-filters password-filters" role="group" aria-label="Filtrar por entrada">
      {ENTRY_FILTERS.map((value) => (
        <button
          key={value}
          aria-pressed={entry === value}
          className={`status-filter${entry === value ? " active" : ""}`}
          onClick={() => onEntry(entry === value ? null : value)}
        >
          {t(labels[value])} <span>{counts[value]}</span>
        </button>
      ))}
    </div>
  </>;
}
