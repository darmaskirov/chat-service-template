export interface UserProfile {
  id: string;
  userId: string;
  login: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface UserProfileAdapter {
  getProfiles(userIds: string[]): Promise<UserProfile[]>;
}
