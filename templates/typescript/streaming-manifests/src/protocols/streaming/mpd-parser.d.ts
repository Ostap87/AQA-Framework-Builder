// mpd-parser ships no type declarations and there is no @types/mpd-parser: this declares the part the framework uses.
// The parsed DASH manifest is m3u8-parser's (VHS) manifest shape, so it reuses @types/m3u8-parser.
declare module 'mpd-parser' {
  import type { Manifest, PlaylistItem, Segment } from 'm3u8-parser';

  /** A segment of a DASH representation, with its URI resolved against the manifest URI. */
  export interface DashSegment extends Segment {
    resolvedUri: string;
    number: number;
    presentationTime: number;
    map?: Segment['map'] & { resolvedUri: string };
  }

  /** A DASH representation (video playlists in `playlists`, audio ones in `mediaGroups.AUDIO`). */
  export interface DashPlaylist extends PlaylistItem {
    resolvedUri: string;
    targetDuration: number;
    endList: boolean;
    segments: DashSegment[];
  }

  export interface DashManifest extends Omit<Manifest, 'playlists'> {
    duration?: number;
    playlists?: DashPlaylist[];
  }

  export interface ParseOptions {
    /** The URL the MPD was fetched from: relative segment URIs are resolved against it. */
    manifestUri?: string;
    /** The current time (ms since epoch), for live (dynamic) MPDs. */
    NOW?: number;
    clientOffset?: number;
  }

  export const VERSION: string;
  export function parse(manifestString: string, options?: ParseOptions): DashManifest;
}
