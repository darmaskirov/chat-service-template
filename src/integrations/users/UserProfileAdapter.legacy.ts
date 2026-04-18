import { UserProfile, UserProfileAdapter } from "./UserProfileAdapter.js";
import { LegacyCoreClient } from "../legacy/LegacyCoreClient.js";

import { UserProfileNotFoundError } from "#shared/errors/UserProfileNotFoundError.js";

export class LegacyUserProfileAdapter implements UserProfileAdapter {
  constructor(private readonly legacyCoreClient: LegacyCoreClient) {}

  async getProfiles(userIds: string[]): Promise<UserProfile[]> {
    const profiles = await this.legacyCoreClient.getCompactProfiles(userIds);

    return profiles.map((profile) => ({
      id: profile.userId,
      userId: profile.userId,
      login: profile.login,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl ?? null
    }));
  }

  async getRequiredProfile(userId: string): Promise<UserProfile> {
    const profiles = await this.getProfiles([userId]);
    const profile = profiles.find((item) => item.userId === userId);
    if (!profile) {
      throw new UserProfileNotFoundError(`User profile not found for user ${userId}`);
    }

    return profile;
  }
}
