/**
 * Foundation for future audio/video support.
 *
 * AnyMD never fakes a transcript from a file name or metadata. A file can only
 * be converted when a TranscriptionProvider is available. No provider ships
 * with the app, no paid key is needed for normal use, and nothing is sent
 * anywhere unless the user configures a provider and agrees to it.
 */

export const AUDIO_EXTENSIONS = ["mp3", "wav", "m4a", "flac", "ogg"] as const;
export const VIDEO_EXTENSIONS = ["mp4", "mov", "mkv", "webm"] as const;

export interface TranscriptSegment {
  start: number; // seconds
  end: number;
  text: string;
  speaker?: string;
}

export interface ProviderRequirements {
  /** Extra download (model, runtime) the user must accept first. */
  download?: { label: string; sizeMb: number };
  /** True when audio leaves the device. Requires explicit consent. */
  sendsDataOffDevice: boolean;
  /** True when the user must enter their own key/endpoint. */
  needsUserConfiguration: boolean;
}

export interface TranscriptionProvider {
  id: string;
  name: string;
  kind: "local" | "api";
  requirements: ProviderRequirements;
  isAvailable(): Promise<boolean>;
  transcribe(audio: Uint8Array, options: { language?: string; signal?: AbortSignal }): Promise<TranscriptSegment[]>;
}

const providers: TranscriptionProvider[] = [];

export function registerProvider(p: TranscriptionProvider) {
  if (!providers.some((x) => x.id === p.id)) providers.push(p);
}

export function listProviders(): readonly TranscriptionProvider[] {
  return providers;
}

export function isMediaExtension(ext: string): boolean {
  return ([...AUDIO_EXTENSIONS, ...VIDEO_EXTENSIONS] as string[]).includes(ext);
}

/** Message shown for audio/video files today. */
export function transcriptionUnavailableMessage(): string {
  return "Audio and video files need speech-to-text to become Markdown. No transcription engine is set up in AnyMD yet, and AnyMD will not create a transcript from the file name or metadata.";
}

/** Turns segments into Markdown once a provider exists. */
export function segmentsToMarkdown(title: string, segments: TranscriptSegment[]): string {
  const t = (s: number) => new Date(s * 1000).toISOString().slice(11, 19);
  return [`# ${title}`, ...segments.map((s) => `**[${t(s.start)}]**${s.speaker ? ` **${s.speaker}:**` : ""} ${s.text}`)].join("\n\n") + "\n";
}
