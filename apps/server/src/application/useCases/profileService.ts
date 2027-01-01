import type { UserProfileFacts } from '../../domain/index.js';
import type { UserProfileRecord } from '../models.js';
import type { UserProfileRepositoryPort } from '../ports/index.js';

export function toProfileFacts(profile: UserProfileRecord | null): UserProfileFacts | null {
  if (!profile) return null;
  return {
    gradYear: profile.gradYear,
    degree: profile.degree,
    branch: profile.branch,
    cgpa: profile.cgpa,
    cgpaScale: profile.cgpaScale,
    preferredLocations: profile.preferredLocations,
    targetRoles: profile.targetRoles,
    openToUnpaid: profile.openToUnpaid,
  };
}

function normalizeList(items: readonly string[] | undefined): string[] {
  if (!items) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export class ProfileService {
  constructor(private readonly profiles: UserProfileRepositoryPort) {}

  async getProfile(userId: string): Promise<UserProfileRecord | null> {
    return this.profiles.findByUserId(userId);
  }

  async upsertProfile(input: {
    readonly userId: string;
    readonly gradYear?: number | null;
    readonly degree?: string | null;
    readonly branch?: string | null;
    readonly cgpa?: number | null;
    readonly cgpaScale?: number | null;
    readonly preferredLocations?: readonly string[];
    readonly targetRoles?: readonly string[];
    readonly openToUnpaid?: boolean;
  }): Promise<UserProfileRecord> {
    const cgpa = input.cgpa ?? null;
    const cgpaScale = cgpa === null ? null : (input.cgpaScale ?? (cgpa > 4.2 ? 10 : 4));

    return this.profiles.upsert({
      userId: input.userId,
      gradYear: input.gradYear ?? null,
      degree: input.degree?.trim() || null,
      branch: input.branch?.trim() || null,
      cgpa,
      cgpaScale,
      preferredLocations: normalizeList(input.preferredLocations),
      targetRoles: normalizeList(input.targetRoles),
      openToUnpaid: input.openToUnpaid ?? false,
    });
  }
}
