// What is out of the desktop game (github.com/8tp/instagib-native), as the server tells
// it at /api/app-release (server/app-release.ts). The front page and /download read the same.

/** The systems there is a program for, as its release tool names them. */
export const SYSTEMS = ['windows-x64', 'macos-arm64', 'linux-x64'] as const;
export type System = (typeof SYSTEMS)[number];
/** A setup program or a disk image, where there is one. The ZIP beside it is what the game updates itself with. */
export const INSTALLERS: Partial<Record<System, string>> = { 'windows-x64': 'windows-x64-setup', 'macos-arm64': 'macos-arm64-image' };
export const SYSTEM_NAMES: Record<System, string> = { 'windows-x64': 'Windows', 'macos-arm64': 'macOS', 'linux-x64': 'Linux' };

export type AppFile = { url: string; size: number };
export type AppRelease = { version: string; date: string; files: Record<string, AppFile | undefined> };

/** What a visitor of this system wants first. */
export const fileFor = (r: AppRelease, system: System): AppFile | undefined => r.files[INSTALLERS[system] ?? ''] ?? r.files[system];

/** In MB, as a file manager says it. */
export function megabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? Math.max(0.1, Math.round(mb * 10) / 10) : Math.round(mb)} MB`;
}

/** The visitor's system, or null where there is no program for it or nothing says.
 *  `hint` is Sec-CH-UA-Platform or navigator.userAgentData.platform, where the browser has it. */
export function systemOf(hint: string | undefined, agent: string | undefined): System | null {
  const said = (hint ?? '').replace(/"/g, '').toLowerCase();
  if (said) return said === 'windows' ? 'windows-x64' : said === 'macos' ? 'macos-arm64' : said === 'linux' ? 'linux-x64' : null;
  const ua = agent ?? '';
  if (/Android|iPhone|iPad|iPod|CrOS|Mobile/i.test(ua)) return null;
  if (/Windows/i.test(ua)) return 'windows-x64';
  if (/Macintosh/i.test(ua)) return 'macos-arm64';
  return /Linux|X11/i.test(ua) ? 'linux-x64' : null;
}
