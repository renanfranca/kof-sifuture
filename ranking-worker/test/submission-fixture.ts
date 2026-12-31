import { exports } from 'cloudflare:workers';

export interface SeedTicket {
  seed: number;
  token: string;
}

export interface SubmissionPayload {
  name: string;
  score: number;
  token: string;
  replay: { steps: number; events: number[] };
}

export async function requestSeeds(): Promise<SeedTicket[]> {
  const response = await exports.default.fetch('http://worker/ranking/seeds', { method: 'POST' });
  if (response.status !== 200) throw new Error(`unexpected seeds status ${response.status}`);
  return response.json<SeedTicket[]>();
}

export async function requestSeed(): Promise<SeedTicket> {
  const [ticket] = await requestSeeds();
  return ticket!;
}

export function validReplay(steps = 10, events: number[] = []): { steps: number; events: number[] } {
  return { steps, events };
}

export function postRanking(body: string, headers?: HeadersInit): Promise<Response> {
  return exports.default.fetch('http://worker/ranking', { method: 'POST', headers, body });
}

export function postSubmission(payload: SubmissionPayload, headers?: HeadersInit): Promise<Response> {
  return postRanking(JSON.stringify(payload), headers);
}
