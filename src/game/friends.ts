// The friends list as the server sends it (server/friends.ts). Players are named
// by their account name; no ids. The routes are at the end of that file.
import type { Loadout } from './items/types';

export const FRIEND_LIMITS = { friends: 100, sent: 30, received: 50, blocked: 200, asksPerMinute: 10, actionsPerMinute: 60 } as const;

export type FriendPerson = { name: string; looks: Loadout; admin: boolean; verified: boolean };
// `join`: the room, only while a friend could walk in: public, not ranked, not full.
// `inHub`: in the Plaza (hub/protocol.ts); `hub-enter` with their name lands beside them.
export type FriendStatus = { online: boolean; inMatch: boolean; join: string | null; inHub?: boolean };
export type Friend = FriendPerson & FriendStatus;
export type FriendSettings = { refuseRequests: boolean; appearOffline: boolean };
export type FriendsList = {
  friends: Friend[]; // online first, then by name
  incoming: FriendPerson[]; // they asked you, newest first
  outgoing: FriendPerson[]; // you asked them. Never says that they declined or blocked
  blocked: { name: string }[]; // by you
  settings: FriendSettings;
};
export const FRIEND_ACTIONS = ['add', 'accept', 'decline', 'cancel', 'remove', 'block', 'unblock'] as const;
export type FriendAction = (typeof FRIEND_ACTIONS)[number];
export type FriendError =
  | 'guest' | 'rate_limited' | 'bad_request' | 'not_found' | 'self' | 'refuses' | 'their_inbox_full' | 'too_many_requests'
  | 'friends_full' | 'their_list_full' | 'you_blocked' | 'blocked_full' | 'no_request';
export type FriendReply =
  | { ok: true; result?: 'sent' | 'friends'; list: FriendsList }
  | { ok: false; error: FriendError };

// Over the menu's socket.
export type FriendsNews = { type: 'friends'; requests: number; event?: 'request' | 'accepted'; name?: string };
export type FriendNews = { type: 'friend'; name: string } & FriendStatus;
