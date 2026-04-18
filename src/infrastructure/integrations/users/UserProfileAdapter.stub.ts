import { UserProfileAdapter, UserProfile } from "./UserProfileAdapter.js";

export class UserProfileAdapterStub implements UserProfileAdapter {
  async getProfiles(userIds: string[]): Promise<UserProfile[]> {
    // TODO: Replace with compact profile fetch from legacy GraphQL/REST source of truth.
    return userIds.map((id) => ({
      id,
      userId: id,
      login: `user_${id}`,
      displayName: `User ${id}`
    }));
  }
}
