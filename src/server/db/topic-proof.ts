import type { ResearchedIdea } from "@/server/core/idea-research";
import { ideaPhrase, type RankLabel } from "@/server/core/rank-chance";
import { aboutTopic, TOPIC_MIN_VIEWS, TOPIC_SEARCHES_PER_RUN, withoutProof, withTopicProof } from "@/server/core/topic-proof";
import { searchPhrase, type RankDeps } from "./keyword-checks";

export interface ProvenTopic { idea: ResearchedIdea; phrase: string; /** null: not searched. */ label: RankLabel | null }
export interface ProvenTopics { ideas: ProvenTopic[]; /** No video about the topic has real views. */ dropped: number; unchecked: number; /** Why searching stopped early. */ problem: string | null }

/**
 * One search per topic, best ideas first, within the run's limit. The same search is the chance-to-rank check, on the topic's own words.
 * A refused or failed search ends the searching: the ideas are already paid for, so the rest are kept, shown without proof.
 */
export async function proveTopics(deps: RankDeps, ideas: readonly ResearchedIdea[]): Promise<ProvenTopics> {
  const out: ProvenTopics = { ideas: [], dropped: 0, unchecked: 0, problem: null };
  let searches = 0;
  for (const given of [...ideas].sort((a, b) => b.proofScore - a.proofScore)) {
    const phrase = given.search || ideaPhrase(given.topic, []);
    const idea = given.search ? given : { ...given, search: phrase };
    if (out.problem === null && searches < TOPIC_SEARCHES_PER_RUN) {
      searches++;
      const r = await searchPhrase(deps, phrase);
      if (r.ok) {
        const about = aboutTopic(r.hits, idea);
        const times = (about[0]?.views ?? 0) >= TOPIC_MIN_VIEWS ? await deps.usual?.(about) : undefined; // a dropped topic costs no more
        const proven = withTopicProof(idea, phrase, r.hits, times);
        if (proven) out.ideas.push({ idea: proven, phrase, label: r.check.label });
        else out.dropped++;
        continue;
      }
      out.problem = r.reason;
    }
    out.unchecked++;
    out.ideas.push({ idea: withoutProof(idea), phrase, label: null });
  }
  return out;
}
