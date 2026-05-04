export enum Role {
  Admin = "admin",
  User = "user",
  Moderator = "moderator",
}

export interface Address {
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
}

export interface UserProfile {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  age: number;
  isActive: boolean;
  role: Role;
  bio?: string;
  tags: string[];
  address: Address;
  createdAt: Date;
}

// --- Record<K,V> patterns ---

export interface MetricEntry {
  value: number;
  change: number;
  label: string;
}

export interface DashboardData {
  title: string;
  metrics: Record<string, MetricEntry>;
  tags: Record<string, string>;
}

// --- Nullable union patterns ---

export interface Comment {
  id: number;
  text: string;
  author: string;
  parentId: number | null;
  editedAt: string | null;
  metadata: Address | null;
}

// --- Utility type patterns ---

export interface FullConfig {
  theme: string;
  language: string;
  notifications: boolean;
  timezone: string;
}

export type UserSettings = Partial<FullConfig>;
export type ThemeConfig = Pick<FullConfig, "theme" | "language">;
