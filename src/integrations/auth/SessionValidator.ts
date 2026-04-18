export interface SessionValidator {
  validateSession(token: string, userId: string, sessionIndex: string): Promise<boolean>;
}
