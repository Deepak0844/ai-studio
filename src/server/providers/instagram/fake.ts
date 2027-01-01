// An in-memory Instagram for tests and dry runs. Records every call by name; never reaches the network.
import type { ContainerStatus, InstagramClient } from "./client";
import { InstagramApiError } from "./client";

export interface FakeInstagram extends InstagramClient {
  calls: string[];
}

export function createFakeInstagram(
  opts: { statusSequence?: ContainerStatus["status"][]; failOn?: keyof InstagramClient; failCode?: number; limitLeft?: number; errorMessage?: string } = {},
): FakeInstagram {
  const calls: string[] = [];
  const seq = [...(opts.statusSequence ?? ["FINISHED"])];
  let n = 0;
  const step = (name: keyof InstagramClient) => {
    calls.push(name);
    if (opts.failOn === name) throw new InstagramApiError(`Instagram refused: fake ${name} failure`, opts.failCode ?? null);
  };
  return {
    calls,
    async publishLimitLeft() {
      step("publishLimitLeft");
      return opts.limitLeft ?? 100;
    },
    async createContainer(_a, reel) {
      step("createContainer");
      n += 1;
      return "videoUrl" in reel ? { containerId: `C${n}` } : { containerId: `C${n}`, uploadUri: `https://rupload.facebook.com/ig-api-upload/v27.0/C${n}` };
    },
    async uploadFile(_a, _uri, file) {
      step("uploadFile");
      for await (const chunk of file) void chunk; // drain like a real upload, so hash-checking streams finish
    },
    async containerStatus() {
      step("containerStatus");
      const s = seq.length > 1 ? seq.shift()! : seq[0]!;
      return s === "ERROR" ? { status: s, message: opts.errorMessage ?? "fake processing error" } : { status: s };
    },
    async publish(_a, id) {
      step("publish");
      return { mediaId: `M-${id}` };
    },
    async postComment() {
      step("postComment");
      return { commentId: "IGC1" };
    },
    async permalink(_a, mediaId) {
      step("permalink");
      return `https://www.instagram.com/reel/${mediaId}/`;
    },
    async reelStats() {
      step("reelStats");
      return { views: 500, reach: 400, likes: 30, comments: 4, shares: 6, saved: 8, interactions: 48, avgWatchMs: 7400, totalWatchMs: 3_700_000 };
    },
    async facebookViews() {
      step("facebookViews");
      return 2500;
    },
    async pageReels() {
      step("pageReels");
      return [{ id: "F1", createdAt: 0, text: "c", views: 2600 }];
    },
    async pageReelWatchMs() {
      step("pageReelWatchMs");
      return 12_800;
    },
    async accountStats() {
      step("accountStats");
      return { followers: 1200, reach: 900, views: 1500 };
    },
  };
}
