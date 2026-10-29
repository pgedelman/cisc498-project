/** Recorded model replies (fixtures/model) and fake models for the report tests. */

import type { ModelCall, SectionModel, SectionOutput, SectionRequest } from "../_shared/analyze.ts";

interface Recorded {
  section: SectionRequest["section"];
  retry: boolean;
  output: SectionOutput | null;
  raw: string;
  call: ModelCall;
}

export async function loadRecording(name: string): Promise<Recorded[]> {
  const text = await Deno.readTextFile(new URL(`./fixtures/model/${name}.json`, import.meta.url));
  return (JSON.parse(text) as { responses: Recorded[] }).responses;
}

/** Answers each request with the recorded reply for its section (first call, or the retry). */
export class ReplayModel implements SectionModel {
  readonly requests: SectionRequest[] = [];
  constructor(private readonly recorded: Recorded[]) {}

  run(request: SectionRequest) {
    this.requests.push(request);
    const hit = this.recorded.find((r) => r.section === request.section && r.retry === !!request.retry) ??
      this.recorded.find((r) => r.section === request.section);
    if (!hit) throw new Error(`no recorded reply for ${request.section}`);
    return Promise.resolve({ output: hit.output, raw: hit.raw, call: hit.call });
  }
}

/** Replies from a function; counts calls. */
export class ScriptedModel implements SectionModel {
  readonly requests: SectionRequest[] = [];
  constructor(private readonly reply: (request: SectionRequest, n: number) => SectionOutput | null) {}

  run(request: SectionRequest) {
    this.requests.push(request);
    const output = this.reply(request, this.requests.length);
    const call: ModelCall = {
      model: "claude-haiku-5-5",
      inputTokens: 1000,
      outputTokens: 100,
      costUsd: 0.00015,
      ok: output !== null,
      error: output ? null : "HTTP 529: Overloaded",
    };
    return Promise.resolve({ output, raw: output ? JSON.stringify(output.data) : "", call });
  }
}
