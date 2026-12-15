import { describe, expect, it } from "vitest";
import { channelWords, onSubject, parseRedditTop, parseSuggest, parseTrendsRss, popularCategories, subredditsFor } from "@/server/core/trend-signals";
import { collectEvidence, type EvidenceDeps } from "@/server/db/idea-evidence";
import { gatherTrends, suggestionsFor, trendEvidence, type TrendDeps } from "@/server/db/trend-signals";

const NOW = new Date("2026-12-15T12:00:00Z");
const vid = (id: string, views: number, durationS: number) => ({ videoId: id, channelId: "UCx", title: id, tags: [], publishedAt: new Date("2026-12-14T12:00:00Z"), views, durationS });
const trends = (over: Partial<TrendDeps> = {}): TrendDeps => ({
  popular: async () => ({ ok: true, videos: [vid("short1", 900, 30), vid("long1", 5000, 600)] }),
  trending: async () => [{ kind: "trending", title: "Voyager", snippet: "trending search in IN", url: "https://trends.google.com/trends/explore?q=Voyager&geo=IN" }],
  suggest: async () => ["how bridges work", "how bridges fail"],
  reddit: null,
  ...over,
});

describe("parsers", () => {
  it("reads_trends_rss_and_builds_its_own_links", () => {
    const xml = "<rss><channel><item><title><![CDATA[Moon <b>base</b>]]></title><ht:approx_traffic>200+</ht:approx_traffic><link>http://evil</link></item></channel></rss>";
    expect(parseTrendsRss(xml, "IN", 5)).toEqual([{ kind: "trending", title: "Moon base", snippet: "trending search in IN, 200+ searches", url: "https://trends.google.com/trends/explore?q=Moon%20base&geo=IN" }]);
  });
  it("reads_suggestions", () => expect(parseSuggest(["q", ["how a", "how a", "hi", 5]], 5)).toEqual(["how a"]));
  it("reddit_skips_adult_and_pinned_and_takes_only_comment_links", () => {
    const body = { data: { children: [
      { data: { title: "A", score: 5, permalink: "/r/x/comments/abc/a/" } },
      { data: { title: "B", score: 9, permalink: "/r/x/comments/abd/b/", over_18: true } },
      { data: { title: "C", score: 9, permalink: "https://evil.com/x" } },
      { data: { title: "D", score: 50, permalink: "/r/x/comments/abe/d/", stickied: true } },
    ] } };
    expect(parseRedditTop(body, "x", 5).map((s) => [s.title, s.url])).toEqual([["A", "https://www.reddit.com/r/x/comments/abc/a/"]]);
  });
  it("kids_get_nothing", () => {
    expect(popularCategories("Kids")).toEqual([]);
    expect(subredditsFor("Kids stories")).toEqual([]);
  });
});

describe("gatherTrends", () => {
  it("splits_shorts_from_long_videos_and_adds_the_other_sources", async () => {
    const g = await gatherTrends(trends(), "Cooking", ["bridges"], false, false);
    expect(g.shorts.map((s) => s.video.videoId)).toContain("short1");
    expect(g.signals.map((s) => s.kind)).toEqual(expect.arrayContaining(["popular", "trending", "suggest"]));
    expect(g.problems).toEqual([]);
  });
  it("one_source_failing_is_named_and_the_rest_go_on", async () => {
    const g = await gatherTrends(trends({ trending: async () => { throw new Error("down"); } }), "Cooking", [], false, false);
    expect(g.problems).toEqual(["Google Trends is not available (down)"]);
    expect(g.shorts.length).toBeGreaterThan(0);
  });
  it("kids_channels_call_no_source", async () => {
    const g = await gatherTrends(trends({ popular: async () => { throw new Error("no"); } }), "Kids", ["x"], true, false);
    expect(g).toEqual({ signals: [], shorts: [], problems: [] });
  });
  it("reddit_only_when_given", async () => {
    const g = await gatherTrends(trends({ reddit: async (sub) => [{ kind: "reddit", title: sub, snippet: "", url: `https://www.reddit.com/r/${sub}/comments/a/b/` }] }), "Cooking", [], false, false);
    expect(g.signals.filter((s) => s.kind === "reddit")).toHaveLength(2);
  });
  it("explainers_skip_the_chart_and_reddit_but_keep_trends_and_suggestions", async () => {
    const reddit = async () => { throw new Error("must not be called"); };
    const popular = async () => { throw new Error("must not be called"); };
    const g = await gatherTrends(trends({ reddit, popular }), "Explainer", ["bridges"], false, false);
    expect(g.problems).toEqual([]);
    expect(g.shorts).toEqual([]);
    expect(g.signals.map((s) => s.kind).sort()).toEqual(["suggest", "trending"]);
  });
});

describe("trend evidence in collectEvidence", () => {
  it("is_numbered_after_watched_breakouts_and_carries_real_views", async () => {
    const g = await gatherTrends(trends(), "Cooking", ["bridges"], false, false);
    const deps: EvidenceDeps = { youtube: async () => ({ ok: true, videos: [] }), web: async () => [], quotaLeft: async () => 10_000 };
    const r = await collectEvidence(deps, ["p"], [], NOW, "Cooking", trendEvidence(g, NOW));
    expect(r.evidence[0]).toMatchObject({ n: 1, kind: "video", url: "https://www.youtube.com/shorts/short1", views: 900, ageDays: 1 });
    expect(r.evidence.some((e) => e.kind === "web" && e.phrase === "trending now")).toBe(true);
  });
});

describe("relevance and phrase suggestions", () => {
  it("keeps_only_trends_that_share_a_word_with_the_channel", async () => {
    const own = channelWords("Explainer", "", "Why a pressure cooker works. How everyday things work");
    expect(onSubject("Pressure cooker physics", own)).toBe(true);
    expect(onSubject("Samsung Galaxy vs iPhone", own)).toBe(false);
    const g = await gatherTrends(trends({
      popular: async () => ({ ok: true, videos: [vid("Pressure cooker", 900, 30), vid("Samsung phone", 5000, 30)] }),
      trending: async () => [{ kind: "trending", title: "cricket", snippet: "", url: "https://trends.google.com/a" }],
    }), "Cooking", [], false, false, own);
    expect(g.shorts.map((s) => s.video.title)).toEqual(["Pressure cooker"]);
    expect(g.signals.filter((s) => s.kind === "trending")).toEqual([]);
  });
  it("asks_the_search_box_about_each_phrase_and_names_a_failure", async () => {
    const r = await suggestionsFor(trends(), ["how bridges work", "pressure cooker"]);
    expect(r.signals.map((s) => s.title)).toEqual(['People are typing these after "how bridges work" on YouTube', 'People are typing these after "pressure cooker" on YouTube']);
    const bad = await suggestionsFor(trends({ suggest: async () => { throw new Error("x"); } }), ["a b c"]);
    expect(bad.problems).toEqual(["YouTube search suggestions are not available"]);
  });
});

it("generic_words_alone_do_not_make_a_trend_on_subject", () => {
  expect(onSubject("How phones work", channelWords("How everyday things work"))).toBe(false);
});
