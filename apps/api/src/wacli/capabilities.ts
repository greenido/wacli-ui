import { checkWacliInstalled } from './commands.js';
import { parseVersion } from './update-check.js';
import type { WacliCapability } from '../types.js';

/**
 * The first wacli release that has each flag the console uses when it can.
 *
 * Asked of the version rather than learned by trying: an older wacli refuses an
 * unknown flag, but the commands these belong to are ones the operator is
 * waiting on, and a refusal first costs them a spawn and a retry.
 */
const SINCE = {
  /** `chats mark-read --through-message-id`. */
  readBoundary: [0, 22, 0],
  /** `media download --retry-on-phone`. */
  phoneMediaRecovery: [0, 22, 0],
  /** `messages changes`, the content-free change feed. */
  changeFeed: [0, 22, 0],
  /** `sync health`, a probe of the running daemon's WhatsApp connection. */
  syncHealth: [0, 28, 0],
  /** `messages edits`, the earlier versions of an edited message. */
  editHistory: [0, 28, 0],
  /** `history backfill --before`, which fills a gap before a stored message. */
  backfillBefore: [0, 28, 0],
  /** `media download --max-size-mb`, a download cap above the default 100 MiB. */
  largeMediaDownload: [0, 28, 0],
  /** `contacts resolve`, which names a LID: a group's @1234… mentions read as names. */
  mentionNames: [0, 20, 0],
  /** `messages edit --mention`, which keeps a message's mentions through an edit. */
  editMentions: [0, 28, 0],
  /** `send contact`, a native contact card. */
  sendContact: [0, 28, 0],
  /** `labels list` and `labels show`, the operator's WhatsApp Lists. */
  whatsappLists: [0, 28, 0],
  /** `messages show` lists each recipient's receipt on a message you sent. */
  receiptDetails: [0, 29, 0],
  /** `messages pin`, which pins a message in a chat for everyone. */
  pinMessage: [0, 29, 0],
  /** `send text --reply-to-chat`, a direct message quoting a group message. */
  privateReply: [0, 31, 0],
  /** `messages forward --caption`, which replaces a forwarded media caption. */
  forwardCaption: [0, 29, 0],
  /** `groups participants list`, the saved roster of a group with each member's role. */
  groupMembers: [0, 18, 0],
  /** `messages revoke` of another member's message, as a group admin. */
  adminDelete: [0, 30, 0],
  /** `messages delete --for-me` runs through the sync daemon instead of pausing it. */
  delegatedDeleteForMe: [0, 31, 0],
} as const satisfies Record<WacliCapability, readonly [number, number, number]>;

// The names live in types.ts, which the web app mirrors; `satisfies` above
// keeps this table and that list the same.
export type { WacliCapability };

/** Whether `version` (as `wacli --version` prints it) is at least `since`. */
export function versionAtLeast(
  version: string | null,
  since: readonly [number, number, number]
): boolean {
  const parsed = parseVersion(version);
  if (!parsed) return false;
  for (let i = 0; i < 3; i++) {
    if (parsed[i] !== since[i]) return parsed[i] > since[i];
  }
  return true;
}

/**
 * Whether the installed wacli has `capability`. A version that cannot be read
 * — a source build, a missing binary — has none of them, and the console does
 * what it did before they existed.
 *
 * The version is the one health already caches, so asking costs no spawn.
 */
export async function wacliSupports(capability: WacliCapability): Promise<boolean> {
  const installed = await checkWacliInstalled();
  return installed.installed && versionAtLeast(installed.version, SINCE[capability]);
}

/** Every capability, answered for one version: what the console reports to the web app. */
export function capabilitiesOf(version: string | null): Record<WacliCapability, boolean> {
  const out = {} as Record<WacliCapability, boolean>;
  for (const [name, since] of Object.entries(SINCE) as [WacliCapability, readonly [number, number, number]][]) {
    out[name] = versionAtLeast(version, since);
  }
  return out;
}
