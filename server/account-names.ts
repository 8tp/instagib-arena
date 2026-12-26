// What a player name may be. Used where one is chosen: signing up, a guest's own
// name, and when staff give somebody a new one.
import { containsProfanity, isReservedName } from './profanity';

// Usernames designated as admins via the ADMIN_USERNAMES env var (comma- or
// space-separated, case-insensitive). Only existing accounts are promoted at
// boot; configured names are reserved against public registration.
export function adminUsernamesFromEnv(): string[] {
  return (process.env.ADMIN_USERNAMES ?? '')
    .split(/[,\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

// Why a name can't be used, apart from being taken: no slurs (server/profanity.ts),
// nothing reserved for staff or the guest slot.
export function nameProblem(username: string): 'bad_username' | 'reserved' | 'profane' | null {
  if (!USERNAME_RE.test(username)) return 'bad_username';
  if (isReservedName(username) || adminUsernamesFromEnv().includes(username.toLowerCase())) return 'reserved';
  return containsProfanity(username) ? 'profane' : null;
}
