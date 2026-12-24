import { getCollection, getEntry } from "astro:content";
import { compareConcertsNewestFirst, formatConcertDate } from "./concerts";
import type { Concert, Podcast, ResumeList, SkillGroup } from "./types";
import type { Lang } from "@i18n/ui";

const bySortOrder = (
  a: { data: { sortOrder: number } },
  b: { data: { sortOrder: number } },
) => a.data.sortOrder - b.data.sortOrder;

// Entry ids in localized collections look like "en/01-microsoft". Strip the
// leading locale segment to get the shared key.
const stripLocale = (id: string) => id.slice(id.indexOf("/") + 1);

const byNumericPrefix = (a: { id: string }, b: { id: string }) =>
  Number(stripLocale(a.id).split("-")[0]) -
  Number(stripLocale(b.id).split("-")[0]);

// Pick entries for `lang` from a per-locale-subdir collection, falling back to
// the English entry whenever a Polish counterpart is missing. The parity check
// (scripts/check-i18n-parity.mjs) ensures this fallback is empty in CI, but it
// keeps the site whole during incremental translation.
function pickLocale<T extends { id: string }>(entries: T[], lang: Lang): T[] {
  const of = (l: Lang) => entries.filter((e) => e.id.startsWith(l + "/"));
  const en = of("en");
  if (lang === "en") return en;
  const localized = of(lang);
  const haveKeys = new Set(localized.map((e) => stripLocale(e.id)));
  const filled = en.filter((e) => !haveKeys.has(stripLocale(e.id)));
  return [...localized, ...filled];
}

export const getData = async (lang: Lang) => {
  const [
    aboutLocalized,
    aboutFallback,
    socialMediaEntries,
    experienceEntries,
    educationEntries,
    researchEntries,
    allProjectEntries,
    achievementsLocalized,
    achievementsFallback,
    skillEntries,
    concertEntries,
    podcastEntries,
  ] = await Promise.all([
    getEntry("about", lang),
    lang === "en" ? Promise.resolve(undefined) : getEntry("about", "en"),
    getCollection("social-media"),
    getCollection("experience"),
    getCollection("education"),
    getCollection("research"),
    getCollection("projects"),
    getEntry("achievements", lang),
    lang === "en" ? Promise.resolve(undefined) : getEntry("achievements", "en"),
    getCollection("skills"),
    getCollection("concerts"),
    getCollection("podcasts"),
  ]);

  const aboutEntry = aboutLocalized ?? aboutFallback;
  if (!aboutEntry) throw new Error("About data not found");
  const about = aboutEntry.data;

  const achievementsEntry = achievementsLocalized ?? achievementsFallback;
  if (!achievementsEntry) throw new Error("Achievements data not found");
  const achievementResumeList: ResumeList = achievementsEntry.data;

  // social-media / concerts / podcasts are language-neutral single files.
  const socialMedias = socialMediaEntries.map((entry) => ({
    id: entry.id,
    ...entry.data,
  }));

  const experienceResumeItems = pickLocale(experienceEntries, lang).sort(
    bySortOrder,
  );
  const educationResumeItems = pickLocale(educationEntries, lang).sort(
    bySortOrder,
  );
  const researchResumeItems = pickLocale(researchEntries, lang).sort(
    bySortOrder,
  );
  const projectEntries = pickLocale(allProjectEntries, lang).sort(bySortOrder);

  const skillsResumeLists: SkillGroup[] = pickLocale(skillEntries, lang)
    .sort(byNumericPrefix)
    .map((entry) => entry.data);

  const concerts: Concert[] = [...concertEntries]
    .sort(compareConcertsNewestFirst)
    .map((entry) => ({
      id: Number(entry.id),
      date: formatConcertDate(entry.data.startDate, entry.data.endDate, lang),
      title: entry.data.title,
      location: entry.data.location,
      description: entry.data.description,
    }));

  const podcasts: Podcast[] = [...podcastEntries]
    .sort(bySortOrder)
    .map((entry) => entry.data);

  return {
    about,
    socialMedias,
    experienceResumeItems,
    educationResumeItems,
    researchResumeItems,
    projectEntries,
    achievementResumeList,
    skillsResumeLists,
    concerts,
    podcasts,
  };
};

export type SiteData = Awaited<ReturnType<typeof getData>>;
