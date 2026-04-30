import { UserProfileAdapter, UserProfile } from "./UserProfileAdapter.js";

export class UserProfileAdapterStub implements UserProfileAdapter {
  async getProfiles(userIds: string[]): Promise<UserProfile[]> {
    // TODO: Replace with your user directory or profile source.
    return userIds.map((id) => ({
      id,
      userId: id,
      login: `user_${id}`,
      displayName: `User ${id}`
    }));
  }
}
