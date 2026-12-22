import { describe, expect, it } from "vitest";
import type { Evidence } from "@/server/core/idea-score";
import { cleanPhrase, ideaPhrase, phraseKey, rankChance, rankSearchParams } from "@/server/core/rank-chance";

const hit = (subs: number | null, ageDays = 30) => ({ videoId: "v", views: 1000, ageDays, subs });
const big = (n: number) => Array.from({ length: n }, () => hit(9_000_000));
const cite = (phrase: string, n = 1): Evidence => ({ n, kind: "video", phrase, url: `https://www.youtube.com/shorts/${phrase.length}${n}`, title: "t", views: 1, subs: 1, xMedian: null, ageDays: 1 });

describe("rankChance", () => {
  it("easy_when_four_of_ten_are_small_channels", () => {
    const r = rankChance([...Array.from({ length: 4 }, () => hit(2_000)), ...Array.from({ length: 6 }, () => hit(5_000_000))], 1_000);
    expect(r).toMatchObject({ label: "easy", beatable: 4, results: 10 });
    expect(r.reason).toBe("4 of the top 10 are from channels near your size or are over a year old");
  });
  it("medium_at_two_or_three", () => {
    expect(rankChance([hit(10), hit(10), ...big(8)], 1_000).label).toBe("medium");
    expect(rankChance([hit(10), hit(10), hit(10), ...big(7)], 1_000).label).toBe("medium");
  });
  it("hard_at_one", () => {
    const r = rankChance([hit(10), ...big(9)], 1_000);
    expect(r).toMatchObject({ label: "hard", beatable: 1 });
    expect(r.reason).toBe("Only 1 of the top 10 is from a channel near your size or over a year old");
  });
  it("hard_at_none", () => {
    expect(rankChance(big(10), 1_000)).toEqual({ label: "hard", beatable: 0, results: 10, reason: "None of the top 10 are from channels near your size or over a year old" });
  });
  it("old_video_counts_even_with_hidden_subs", () => {
    expect(rankChance([hit(null, 400), ...Array.from({ length: 9 }, () => hit(null))], 1_000).beatable).toBe(1);
  });
  it("hidden_subs_on_a_new_video_is_not_beatable", () => {
    expect(rankChance(Array.from({ length: 10 }, () => hit(null)), 1_000).beatable).toBe(0);
  });
  it("own_subs_hidden_or_zero_uses_the_1000_floor", () => {
    const hits = [hit(1_000), ...Array.from({ length: 9 }, () => hit(1_001))];
    expect(rankChance(hits, null).beatable).toBe(1);
    expect(rankChance(hits, 0).beatable).toBe(1);
  });
  it("few_results_is_easy_with_its_own_reason", () => {
    expect(rankChance([hit(9e6), hit(9e6)], 1_000)).toEqual({ label: "easy", beatable: 0, results: 2, reason: "Few videos on this yet" });
  });
  it("only_the_first_ten_count", () => {
    expect(rankChance([...big(10), hit(10), hit(10), hit(10), hit(10)], 1_000)).toMatchObject({ results: 10, beatable: 0 });
  });
});

describe("ideaPhrase", () => {
  it("phrase_is_the_most_cited_search_phrase", () => {
    expect(ideaPhrase("How a microwave heats food", [cite("how microwaves work", 1), cite("microwave heats", 2), cite("microwave heats", 3)])).toBe("microwave heats");
  });
  it("phrase_ignores_label_phrases", () => {
    expect(ideaPhrase("How a microwave heats food", [cite("watched channel", 1), cite("watched channel", 2), cite("trending on YouTube", 3)])).toBe("microwave heats food");
  });
  it("phrase_ignores_web_evidence", () => {
    const web: Evidence = { n: 1, kind: "web", phrase: "web only", url: "https://example.com", title: "t", snippet: "", ageDays: 1 };
    expect(ideaPhrase("How a microwave heats food", [web])).toBe("microwave heats food");
  });
  it("phrase_keeps_tamil_words", () => {
    expect(ideaPhrase("மைக்ரோவேவ் உணவை எப்படி சூடாக்குகிறது", [])).toBe("மைக்ரோவேவ் உணவை எப்படி");
  });
  it("phrase_is_never_longer_than_80_characters", () => {
    const long = "a".repeat(40);
    expect([...ideaPhrase(`${long} ${long}b ${long}c`, [])].length).toBeLessThanOrEqual(80);
    expect(ideaPhrase(`${long} ${long}b ${long}c`, []).trim()).toBe(ideaPhrase(`${long} ${long}b ${long}c`, []));
  });
  it("phrase_key_folds_case_and_spaces", () => {
    expect(phraseKey("  Microwave   Heats ")).toBe("microwave heats");
  });
});

describe("rankSearchParams", () => {
  it("search_params_are_a_viewer_search", () => {
    expect(rankSearchParams("microwave heats", "ta", true)).toEqual({ part: "snippet", type: "video", order: "relevance", maxResults: "10", q: "microwave heats", relevanceLanguage: "ta", safeSearch: "strict" });
  });
  it("no_language_or_safe_search_when_not_asked", () => {
    expect(rankSearchParams("microwave heats", "fr", false)).toEqual({ part: "snippet", type: "video", order: "relevance", maxResults: "10", q: "microwave heats" });
  });
});

describe("cleanPhrase", () => {
  it("keeps_a_typed_phrase_with_single_spaces", () => {
    expect(cleanPhrase("  kolkata   underwater metro ")).toEqual({ ok: true, phrase: "kolkata underwater metro" });
  });
  it("empty_means_use_the_saved_phrase", () => {
    expect(cleanPhrase("   ")).toEqual({ ok: true, phrase: null });
    expect(cleanPhrase(null)).toEqual({ ok: true, phrase: null });
  });
  it("refuses_too_short_or_too_long", () => {
    expect(cleanPhrase("ab")).toEqual({ ok: false, message: "Type a search phrase of 3 to 80 characters." });
    expect(cleanPhrase("a".repeat(81))).toEqual({ ok: false, message: "Type a search phrase of 3 to 80 characters." });
  });
  it("strips_markup_and_control_characters", () => {
    expect(cleanPhrase("kolkata <b>metro</b>\u0000")).toMatchObject({ ok: true });
    expect((cleanPhrase("kolkata <b>metro</b>") as { phrase: string }).phrase).not.toContain("<");
  });
  it("keeps_tamil", () => {
    expect(cleanPhrase("கொல்கத்தா மெட்ரோ")).toEqual({ ok: true, phrase: "கொல்கத்தா மெட்ரோ" });
  });
});
