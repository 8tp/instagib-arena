import { wavedashInviteLink, copyWavedashLink } from '../wavedash';

// Links that bring somebody into a match, for the menu and the match.

export const CHAT_CLIENT_MAX_LEN = 240;

// The address of a match, by its code.
export function inviteLink(roomId: string): string {
  const platformLink = wavedashInviteLink(roomId);
  if (platformLink) return platformLink;
  if (typeof window === 'undefined') return `?join=${encodeURIComponent(roomId)}`;
  return `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(roomId)}`;
}

export async function copyInviteLink(link: string): Promise<void> {
  if (await copyWavedashLink(link)) return;
  await navigator.clipboard.writeText(link);
}

