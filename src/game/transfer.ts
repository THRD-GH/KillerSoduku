/**
 * Carrying your games from one copy of Killer Sudoku to another — ported from
 * Kakuro's transfer module, the house original, with the moving-day logic on
 * top.
 *
 * The game is served from more than one address, and what a browser keeps is
 * kept per address: the history, the settings and the unfinished games on
 * `thrd-gh.github.io` are not the ones on `dandoku.com`, and no page on either
 * can read the other's. Moving house therefore means taking the data with
 * you, and the file in Export is a poor way to do it on a phone, where it
 * means a download, a file picker and two trips through Settings.
 *
 * So the games travel in the link itself. Everything Export writes is
 * squeezed and written into the fragment, the part after the `#`, which the
 * browser never puts in a request: the host at the other end serves its page
 * without ever being sent what the link is carrying. The copy at that address
 * reads it as it starts, takes the games in, and clears the link.
 */
import type { Backup } from './storage.ts';
import { allSaves, exportBackup, loadHistory } from './storage.ts';

/** Where Killer Sudoku is served, newest home first. */
export interface Copy {
  /** As it reads on a button: the address, not a name for it. */
  name: string;
  url: string;
}

export const COPIES: Copy[] = [
  { name: 'dandoku.com', url: 'https://dandoku.com/killer/' },
  { name: 'thrd-gh.github.io', url: 'https://thrd-gh.github.io/KillerSoduku/' },
];

/**
 * The address this build walks away from. Exactly this hostname and no other:
 * the same build is served at dandoku.com, where a redirect would chase its
 * own tail, and on development servers, where it would make the game
 * untestable.
 */
const OLD_HOST = 'thrd-gh.github.io';

/** Where a visit to the old address is sent. */
const NEW_HOME = COPIES[0] as Copy;

/** The key the games travel under, and the format they are written in. */
const KEY = 'games';
const PLAIN = '1';
const SQUEEZED = '1z';

/**
 * A link long enough to be refused somewhere between the share sheet and the
 * address bar. Nothing a player can hold comes close: a full history and a
 * dozen part-finished grids squeeze to a few tens of thousands of characters.
 * It is here so that the day something does, it says so instead of opening an
 * address that was quietly cut in half.
 */
const MAX_LINK = 200_000;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  // In chunks: the argument list of one call is not a place for a whole save.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  // URL-safe, and unpadded, so that nothing on the way rewrites it.
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Gzip, where the browser has it. Everything since 2023 does. */
const canSqueeze = (): boolean =>
  typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function squeeze(bytes: Uint8Array): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

async function open(bytes: Uint8Array): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

/** Everything this device holds, as the text that travels in a link. */
export async function packGames(): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(exportBackup()));
  if (!canSqueeze()) return `${PLAIN}.${toBase64(json)}`;
  return `${SQUEEZED}.${toBase64(await squeeze(json))}`;
}

/** And back again. Anything that is not one of ours is refused by name. */
export async function unpackGames(payload: string): Promise<unknown> {
  const dot = payload.indexOf('.');
  const format = dot < 0 ? '' : payload.slice(0, dot);
  if (format !== PLAIN && format !== SQUEEZED) {
    throw new Error('That link does not carry Killer Sudoku games.');
  }

  let bytes: Uint8Array;
  try {
    bytes = fromBase64(payload.slice(dot + 1));
    if (format === SQUEEZED) bytes = await open(bytes);
  } catch {
    throw new Error('That link is damaged, so the games in it could not be read.');
  }

  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new Error('That link is damaged, so the games in it could not be read.');
  }
}

/** Whether the other copy is there to be moved to. */
export type Reception = 'ready' | 'missing' | 'unreachable';

/**
 * Asked before a move, because the address being right does not mean the game
 * is at it: a copy can be planned, or moved again, long before anyone edits
 * the list above. Both copies are served with `Access-Control-Allow-Origin`,
 * so the answer can be read from here, and a visit that would have landed on
 * somebody's 404 with a pocketful of games stays put instead.
 */
export async function receptionAt(copy: Copy): Promise<Reception> {
  try {
    const answer = await fetch(copy.url, { method: 'HEAD', cache: 'no-store' });
    return answer.ok ? 'ready' : 'missing';
  } catch {
    // Offline, or a host that will not say. Either way the page at the other
    // end could not load to take the games in.
    return 'unreachable';
  }
}

/** What a link is carrying, if it is carrying anything. */
export function payloadInHash(hash: string): string | null {
  return new URLSearchParams(hash.replace(/^#/, '')).get(KEY);
}

export function gamesInLink(): string | null {
  return payloadInHash(window.location.hash);
}

/**
 * Taken out of the address before anything is done with it, so that a refresh
 * cannot bring the same games in twice and the games are not left sitting in
 * the address bar afterwards.
 */
export function clearGamesLink(): void {
  const url = new URL(window.location.href);
  const rest = new URLSearchParams(url.hash.replace(/^#/, ''));
  if (!rest.has(KEY)) return;
  rest.delete(KEY);
  const left = rest.toString();
  url.hash = left ? `#${left}` : '';
  window.history.replaceState(null, '', url.toString());
}

// ---------------------------------------------------------------- moving day

/*
 * The address as the visit arrived, taken as this module loads — before the
 * app is built, and so before anything tidies the address. The app reads
 * `?p=` and then clears it with replaceState as it starts; Variants built its
 * onward link from the live location, after exactly that tidying, and sent
 * `?v=XJ` to dandoku.com as nothing at all. The guard costs two strings.
 */
const ARRIVAL =
  typeof window === 'undefined'
    ? { search: '', hash: '' }
    : { search: window.location.search, hash: window.location.hash };

/** The arriving address, reassembled. Exported for the tests. */
export function arrivalUrl(): URL {
  const url = new URL(window.location.href);
  url.search = ARRIVAL.search;
  url.hash = ARRIVAL.hash;
  return url;
}

/**
 * Where a visit to the old address goes: the new home, keeping the visit's
 * query — `?p=` opens a shared puzzle — and whatever else its fragment held,
 * with the games added to the fragment when there are games to carry. Pure,
 * and exported, so the address arithmetic can be tested without being on the
 * old host.
 */
export function destinationFor(current: URL, payload: string | null): string {
  const url = new URL(NEW_HOME.url);
  url.search = current.search;
  const hash = new URLSearchParams(current.hash.replace(/^#/, ''));
  if (payload !== null) hash.set(KEY, payload);
  const carried = hash.toString();
  url.hash = carried ? `#${carried}` : '';
  return url.toString();
}

/**
 * The old address hands its visitors to the new home — but only when there is
 * a new home to hand them to. The answer is raced against a short clock: a
 * check that hangs is a visitor staring at a blank page, and the game they
 * came for is right here.
 */
const RECEPTION_TIMEOUT_MS = 3500;

/**
 * Leave the old address for dandoku.com, games and all. True means the page
 * is being replaced and nothing further should start; false means the game
 * runs here — because this is not the old address, because the new home did
 * not answer, or because what this device holds could not travel.
 *
 * The saves themselves are left untouched: this only reads. If the move is
 * interrupted the next visit simply carries them again, and the fingerprint
 * on the receiving side keeps a repeated delivery from becoming a repeated
 * question.
 */
export async function leaveForNewHome(): Promise<boolean> {
  if (window.location.hostname !== OLD_HOST) return false;

  const reception = await Promise.race([
    receptionAt(NEW_HOME),
    new Promise<Reception>((answer) => {
      window.setTimeout(() => answer('unreachable'), RECEPTION_TIMEOUT_MS);
    }),
  ]);
  if (reception !== 'ready') return false;

  let payload: string | null = null;
  if (anythingHere()) {
    try {
      payload = await packGames();
    } catch {
      // A device whose games cannot be packed keeps them, and the game, here.
      return false;
    }
  }

  const link = destinationFor(arrivalUrl(), payload);
  if (link.length > MAX_LINK) {
    // Too much to carry in a link. Stay rather than strand what is here;
    // Export in Settings still moves it by hand.
    return false;
  }

  // replace, not assign: the old address must not be in the Back button's
  // history, or Back from the new home bounces straight forward again.
  window.location.replace(link);
  return true;
}

/** Whether this device holds anything worth carrying. */
function anythingHere(): boolean {
  try {
    return Object.keys(loadHistory()).length > 0 || allSaves().length > 0;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------- the reception

/**
 * The redirect packs afresh on every visit, and `exportedAt` is stamped at
 * packing time — so the same games arrive under a new timestamp each time
 * someone opens an old bookmark. What marks a delivery as "already taken" is
 * therefore a fingerprint of its contents, not its clock: the same snapshot
 * again is dropped without a word, while genuinely new progress — a device
 * that kept playing at the old address offline — still gets its question.
 */
const TAKEN_KEY = 'ks:v1:taken';

function fingerprint(backup: unknown): string {
  const data = backup as Partial<Backup> | null;
  const json = JSON.stringify({
    history: data?.history ?? null,
    saves: data?.saves ?? null,
    settings: data?.settings ?? null,
  });
  // FNV-1a: cheap, stable, and plenty to tell one snapshot from another.
  let hash = 0x811c9dc5;
  for (let i = 0; i < json.length; i += 1) {
    hash ^= json.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

export function alreadyTaken(backup: unknown): boolean {
  try {
    return localStorage.getItem(TAKEN_KEY) === fingerprint(backup);
  } catch {
    return false;
  }
}

export function recordTaken(backup: unknown): void {
  try {
    localStorage.setItem(TAKEN_KEY, fingerprint(backup));
  } catch {
    // A browser that will not remember simply asks again next time.
  }
}
