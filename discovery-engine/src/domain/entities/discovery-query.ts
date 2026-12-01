export enum DiscoveryQueryCategory {
  Password = "password",
  Schedule = "schedule",
  Promotion = "promotion",
  RoomSpecific = "room_specific",
  Language = "language",
  Video = "video",
}

export interface DiscoveryQuery {
  id: string;
  query: string;
  language: string;
  category: DiscoveryQueryCategory;
  room?: string | null;
  lastRunAt: Date | null;
  nextRunAt: Date;
  successRate: number;
  consecutiveFailures: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
