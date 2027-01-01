// Instagram Reels publishing (Meta Graph API). Every call goes through the injected `http` (production: safeFetch), so
// tests use fakes. The token is sent in a header, never in a URL, and is scrubbed from every error message.
import type { Readable } from "node:stream";
import { GRAPH_VERSION, defaultMetaHttp, type MetaHttp } from "@/server/net/meta-http";
import { parsePageReels, type PageReel } from "@/server/core/facebook-reels";
import { REEL_METRICS, insightValue, parseReelStats, type ReelStats } from "@/server/core/instagram-insights";

export { GRAPH_VERSION, defaultMetaHttp, type MetaHttp };
const HOST = { facebook: "https://graph.facebook.com", instagram: "https://graph.instagram.com" } as const;
const UPLOAD_PREFIX = "https://rupload.facebook.com/ig-api-upload/";
const UPLOAD_TIMEOUT_MS = 60 * 60_000;
const CREATE_TIMEOUT_MS = 90_000;


export interface AcctRef { igUserId: string; way: "facebook" | "instagram"; token: string }
export interface ReelInput { caption: string; coverUrl?: string; thumbOffsetMs?: number }
export type ContainerStatus = { status: "IN_PROGRESS" | "FINISHED" | "PUBLISHED" | "ERROR" | "EXPIRED"; message?: string };

export interface AccountStats { followers: number | null; reach: number | null; views: number | null }

export interface InstagramClient {
  publishLimitLeft(acct: AcctRef): Promise<number>;
  createContainer(acct: AcctRef, reel: ReelInput & ({ upload: "resumable" } | { videoUrl: string })): Promise<{ containerId: string; uploadUri?: string }>;
  uploadFile(acct: AcctRef, uploadUri: string, file: Readable, bytes: number, signal: AbortSignal): Promise<void>;
  containerStatus(acct: AcctRef, containerId: string): Promise<ContainerStatus>;
  publish(acct: AcctRef, containerId: string): Promise<{ mediaId: string }>;
  permalink(acct: AcctRef, mediaId: string): Promise<string>;
  /** Posts one comment on a published Reel as the account. The API cannot pin it. */
  postComment(acct: AcctRef, mediaId: string, message: string): Promise<{ commentId: string }>;
  reelStats(acct: AcctRef, mediaId: string): Promise<ReelStats>;
  /** Plays of this Reel on Facebook. Its own call: Meta refuses the whole request when the Reel is not shared to Facebook. */
  facebookViews(acct: AcctRef, mediaId: string): Promise<number | null>;
  /** The newest Reels on the linked Facebook Page, with their views. Facebook login only. */
  pageReels(acct: AcctRef, pageId: string): Promise<PageReel[]>;
  /** Average watch time of a Facebook Reel. Needs read_insights on the login. */
  pageReelWatchMs(acct: AcctRef, reelId: string): Promise<number | null>;
  /** Followers now, plus reach and views between two Unix times (seconds). */
  accountStats(acct: AcctRef, since: number, until: number): Promise<AccountStats>;
}

/** A refusal from Meta. code 190 (and 102) means the login is no longer valid: the account must be reconnected. */
export class InstagramApiError extends Error {
  constructor(message: string, readonly code: number | null, readonly subcode: number | null = null) {
    super(message);
    this.name = "InstagramApiError";
  }
  /** Instagram could not download the cover picture from our temporary public link. */
  get isMediaFetch(): boolean {
    return this.subcode === 2207052;
  }
  /** No answer at all (network): nothing can have been created or published by this call's failure alone. */
  get isNetwork(): boolean {
    return this.code === null && this.message.startsWith("Could not reach Instagram");
  }
  get isAuth(): boolean {
    return this.code === 190 || this.code === 102;
  }
  /** The login is fine but lacks a permission (10, or 200-299). */
  get isPermission(): boolean {
    return this.code === 10 || (this.code !== null && this.code >= 200 && this.code < 300);
  }
}

const scrub = (s: string, token: string) => (token ? s.split(token).join("[token]") : s).slice(0, 400);

export function createInstagramClient(http: MetaHttp = defaultMetaHttp): InstagramClient {
  const base = (a: AcctRef) => `${HOST[a.way]}/${GRAPH_VERSION}`;
  const bearer = (a: AcctRef) => ({ authorization: `Bearer ${a.token}` });

  async function call<T>(a: AcctRef, url: string, init: RequestInit, opts?: { timeoutMs?: number }): Promise<T> {
    let res: Response;
    try {
      res = await http(url, init, opts);
    } catch (e) {
      const cause = (e as { cause?: { code?: string; message?: string } })?.cause;
      const why = `${e instanceof Error ? e.message : String(e)}${cause ? ` (${cause.code ?? cause.message ?? "no detail"})` : ""}`;
      throw new InstagramApiError(`Could not reach Instagram: ${scrub(why, a.token)}`, null);
    }
    const raw = await res.text().catch(() => "");
    const json = (() => {
      try {
        return (JSON.parse(raw) ?? {}) as { error?: { message?: string; code?: number; error_subcode?: number; error_user_msg?: string } } & Record<string, unknown>;
      } catch {
        return {} as { error?: { message?: string; code?: number; error_subcode?: number; error_user_msg?: string } } & Record<string, unknown>;
      }
    })();
    if (!res.ok || json.error) {
      // With no message from Instagram, keep what it did send (a short, token-free piece of the body) so the cause can be read later.
      const body = raw.trim().replace(/\s+/g, " ").slice(0, 200);
      const why = json.error?.error_user_msg ?? json.error?.message ?? `HTTP ${res.status}${body ? `: ${body}` : ""}`;
      throw new InstagramApiError(`Instagram refused: ${scrub(why, a.token)}`, json.error?.code ?? null, json.error?.error_subcode ?? null);
    }
    return json as T;
  }
  const get = <T>(a: AcctRef, path: string) => call<T>(a, `${base(a)}/${path}`, { method: "GET", headers: bearer(a) });
  const post = <T>(a: AcctRef, path: string, form: Record<string, string>, opts?: { timeoutMs?: number }) =>
    call<T>(
      a,
      `${base(a)}/${path}`,
      { method: "POST", headers: { ...bearer(a), "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() },
      opts,
    );

  return {
    async publishLimitLeft(a) {
      const r = await get<{ data?: { quota_usage?: number; config?: { quota_total?: number } }[] }>(a, `${a.igUserId}/content_publishing_limit?fields=quota_usage,config`);
      const d = r.data?.[0];
      // An unknown limit does not block posting: Instagram itself refuses a post over its limit.
      if (typeof d?.config?.quota_total !== "number") return Number.POSITIVE_INFINITY;
      return Math.max(0, d.config.quota_total - (d.quota_usage ?? 0));
    },
    async createContainer(a, reel) {
      const form: Record<string, string> = { media_type: "REELS", caption: reel.caption, share_to_feed: "true" };
      if ("videoUrl" in reel) form.video_url = reel.videoUrl;
      else form.upload_type = "resumable";
      if (reel.coverUrl) form.cover_url = reel.coverUrl;
      if (reel.thumbOffsetMs !== undefined) form.thumb_offset = String(reel.thumbOffsetMs);
      // With a cover or video link, Instagram downloads it from this computer before it answers: allow far more than 10 s.
      const r = await post<{ id: string; uri?: string }>(a, `${a.igUserId}/media`, form, { timeoutMs: CREATE_TIMEOUT_MS });
      return r.uri ? { containerId: r.id, uploadUri: r.uri } : { containerId: r.id };
    },
    async uploadFile(a, uploadUri, file, bytes, signal) {
      if (!uploadUri.startsWith(UPLOAD_PREFIX)) throw new InstagramApiError("Instagram gave an unexpected upload address", null);
      await call(
        a,
        uploadUri,
        { method: "POST", headers: { authorization: `OAuth ${a.token}`, offset: "0", file_size: String(bytes), "content-length": String(bytes) }, body: file as unknown as BodyInit, signal, duplex: "half" } as RequestInit,
        { timeoutMs: UPLOAD_TIMEOUT_MS },
      );
    },
    async containerStatus(a, id) {
      const r = await get<{ status_code?: ContainerStatus["status"]; status?: string }>(a, `${id}?fields=status_code,status`);
      const status = r.status_code ?? "IN_PROGRESS";
      return status === "ERROR" || status === "EXPIRED" ? { status, message: scrub(r.status ?? "", a.token) } : { status };
    },
    async publish(a, id) {
      const r = await post<{ id: string }>(a, `${a.igUserId}/media_publish`, { creation_id: id }, { timeoutMs: 60_000 });
      return { mediaId: r.id };
    },
    async permalink(a, mediaId) {
      return (await get<{ permalink?: string }>(a, `${mediaId}?fields=permalink`)).permalink ?? "";
    },
    async postComment(a, mediaId, message) {
      return { commentId: (await post<{ id: string }>(a, `${mediaId}/comments`, { message })).id };
    },
    async reelStats(a, mediaId) {
      return parseReelStats(await get(a, `${mediaId}/insights?metric=${REEL_METRICS.join(",")}`));
    },
    async facebookViews(a, mediaId) {
      return insightValue(await get(a, `${mediaId}/insights?metric=facebook_views`), "facebook_views");
    },
    async pageReels(a, pageId) {
      // shortcut: the newest 100 only. An older Reel keeps its Facebook views (facebookViews) but gets no watch time; follow paging.next when that matters.
      return parsePageReels(await get(a, `${pageId}/video_reels?fields=id,created_time,description,views&limit=100`));
    },
    async pageReelWatchMs(a, reelId) {
      return insightValue(await get(a, `${reelId}/video_insights?metric=post_video_avg_time_watched`), "post_video_avg_time_watched");
    },
    async accountStats(a, since, until) {
      const me = await get<{ followers_count?: number }>(a, `${a.igUserId}?fields=followers_count`);
      const r = await get(a, `${a.igUserId}/insights?metric=reach,views&period=day&metric_type=total_value&since=${since}&until=${until}`);
      return { followers: typeof me.followers_count === "number" ? me.followers_count : null, reach: insightValue(r, "reach"), views: insightValue(r, "views") };
    },
  };
}
