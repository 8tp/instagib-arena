// What is out of the desktop game (github.com/8tp/instagib-native), as server/app-release.ts
// reads it, and which of it a visitor wants. The front page and /download go by the same.

/** The systems there is a program for, as its release tool names them. */
export const SYSTEMS = ['windows-x64', 'macos-arm64', 'linux-x64'] as const;
export type System = (typeof SYSTEMS)[number];
/** A setup program or a disk image, where there is one. The ZIP beside it is what the game updates itself with. */
export const INSTALLERS: Partial<Record<System, string>> = { 'windows-x64': 'windows-x64-setup', 'macos-arm64': 'macos-arm64-image' };
export const SYSTEM_NAMES: Record<System, string> = { 'windows-x64': 'Windows', 'macos-arm64': 'macOS', 'linux-x64': 'Linux' };
/** Which computers of that system, for it runs on no others. */
export const CHIPS: Record<System, string> = { 'windows-x64': '64-bit', 'macos-arm64': 'Apple silicon', 'linux-x64': 'x86-64' };

export type AppFile = { url: string; size: number; sha256: string };
export type AppRelease = { version: string; date: string; files: Record<string, AppFile | undefined> };
/** How many bytes a visitor of each system would load. */
export type AppSizes = Partial<Record<System, number>>;

/** What a visitor of this system wants first. */
export const fileFor = (r: AppRelease, system: System): AppFile | undefined => r.files[INSTALLERS[system] ?? ''] ?? r.files[system];

/** In MB, as a file manager says it. */
export function megabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? Math.max(0.1, Math.round(mb * 10) / 10) : Math.round(mb)} MB`;
}

/** What a browser says of its computer. The first four only some have: Sec-CH-UA-Platform, -Arch,
 *  -Bitness and -Mobile, without their quotes, or the same of navigator.userAgentData. */
export type Visitor = { platform?: string; chip?: string; bits?: string; mobile?: boolean; agent?: string; fingers?: number };
/** The visitor's system, or null where there is no program for it or nothing says so. `sure`: the
 *  program runs on this very computer. A Mac seldom tells which chip it has, and every one of them,
 *  like an iPad, calls itself an Intel Mac. A browser that speaks of its platform writes the same
 *  name for every chip, and has to be asked for that. */
export type Mine = { system: System | null; sure: boolean };

const NOBODY: Mine = { system: null, sure: false };
export function systemOf({ platform, chip, bits, mobile, agent = '', fingers = 0 }: Visitor): Mine {
  if (mobile || /Android|iPhone|iPad|iPod|CrOS|Mobile|Tablet/i.test(agent)) return NOBODY;
  const said = platform?.toLowerCase() || (/Windows NT/i.test(agent) ? 'windows' : /Macintosh/i.test(agent) ? 'macos' : /Linux/i.test(agent) ? 'linux' : '');
  const other = (wanted: string) => (!!chip && chip !== wanted) || bits === '32';
  if (said === 'macos') return other('arm') || fingers > 1 ? NOBODY : { system: 'macos-arm64', sure: chip === 'arm' };
  const system = said === 'windows' ? 'windows-x64' : said === 'linux' ? 'linux-x64' : null;
  // Without a word of its own about the chip, it stands in the name: "Win64; x64", "WOW64", "Linux x86_64".
  return system && !other('x86') && (chip || /x64|WOW64|x86_64/i.test(agent)) ? { system, sure: !!chip || !platform } : NOBODY;
}
