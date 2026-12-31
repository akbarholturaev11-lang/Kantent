import fs from "node:fs";
import path from "node:path";
import { WEEKDAYS, addCalendarDays, calendarWeekday, contentTypeOf, expectedContentSlot } from "./content-schedule.mjs";

const CLOSED_STATUSES = new Set(["published", "cancelled"]);

function localDateInTimezone(now, timezone) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function tryReadJsonSync(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

function isEligiblePrimary(item, confirmedPublishedEpisodeIds) {
  return Boolean(
    item &&
      !CLOSED_STATUSES.has(item.status) &&
      item.status !== "draft" &&
      !confirmedPublishedEpisodeIds.has(item.id),
  );
}

function isPublishedPrimary(item, confirmedPublishedEpisodeIds) {
  return Boolean(item && (item.status === "published" || confirmedPublishedEpisodeIds.has(item.id)));
}

function resolvePrimaryTypedSlot({
  calendar,
  type,
  startDate,
  endDate,
  nextWeekStart,
  confirmedPublishedEpisodeIds,
}) {
  const items = [...(calendar?.items ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const eligible = items.find(
    (item) =>
      contentTypeOf(item) === type &&
      item.date >= startDate &&
      item.date <= endDate &&
      isEligiblePrimary(item, confirmedPublishedEpisodeIds),
  );
  if (eligible) {
    return {
      format: type,
      contentType: type,
      status: "ready-to-prepare",
      date: eligible.date,
      dates: [eligible.date],
      episodeId: eligible.id,
      episodeIds: [eligible.id],
      items: [eligible],
      selection: eligible.date === startDate ? "today" : "current-week",
    };
  }

  const candidateDates = [];
  for (let d = startDate; d <= endDate; d = addCalendarDays(d, 1)) candidateDates.push(d);
  for (let i = 0; i < 7; i++) candidateDates.push(addCalendarDays(nextWeekStart, i));

  for (const date of candidateDates) {
    const slot = expectedContentSlot(calendar, date);
    if (slot?.contentType !== type) continue;
    const occupying = items.find((item) => item.date === date);
    if (occupying && isEligiblePrimary(occupying, confirmedPublishedEpisodeIds)) {
      return {
        format: type,
        contentType: type,
        status: "ready-to-prepare",
        date: occupying.date,
        dates: [occupying.date],
        episodeId: occupying.id,
        episodeIds: [occupying.id],
        items: [occupying],
        selection: date <= endDate ? "current-week" : "next-week",
      };
    }
    if (occupying && occupying.status === "draft") {
      return {
        format: type,
        contentType: type,
        status: "authoring-required",
        reason: `Calendar slot ${date} (${type}) is still a draft (${occupying.id}).`,
        date,
        dates: [date],
        draftEpisodeId: occupying.id,
        authoring: [{ date, slot }],
      };
    }
    if (!occupying) {
      return {
        format: type,
        contentType: type,
        status: "authoring-required",
        reason: `No ${type} authored for ${date} (${slot.weekday}).`,
        date,
        dates: [date],
        authoring: [{ date, slot }],
      };
    }
  }

  return {
    format: type,
    contentType: type,
    status: "authoring-required",
    reason: `No eligible ${type} slot found from ${startDate}.`,
    date: startDate,
    dates: [startDate],
    authoring: [],
  };
}

function resolveSeriesPairSlot({ calendar, requestedDate, weekStart, confirmedPublishedEpisodeIds }) {
  const items = calendar?.items ?? [];
  const candidates = [
    [addCalendarDays(weekStart, 5), addCalendarDays(weekStart, 6)],
    [addCalendarDays(weekStart, 12), addCalendarDays(weekStart, 13)],
  ];

  for (const [satDate, sunDate] of candidates) {
    const satItem = items.find((item) => item.date === satDate);
    const sunItem = items.find((item) => item.date === sunDate);

    // Sunday cannot invent a missing past Saturday part 1; advance to next week's Sat+Sun pair.
    if (requestedDate > satDate && !satItem) continue;

    const satDone = !satItem ? false : (isPublishedPrimary(satItem, confirmedPublishedEpisodeIds) || satItem.status === "cancelled");
    const sunDone = !sunItem ? false : (isPublishedPrimary(sunItem, confirmedPublishedEpisodeIds) || sunItem.status === "cancelled");
    if (satDone && sunDone) continue;

    const missingDates = [];
    const readyItems = [];
    for (const [date, item] of [
      [satDate, satItem],
      [sunDate, sunItem],
    ]) {
      if (!item) {
        if (date >= requestedDate) missingDates.push(date);
      } else if (item.status === "draft") {
        missingDates.push(date);
      } else if (isEligiblePrimary(item, confirmedPublishedEpisodeIds)) {
        readyItems.push(item);
      }
    }

    if (missingDates.length > 0) {
      return {
        format: "series-part",
        contentType: "series-part",
        status: "authoring-required",
        reason: `Serial pair ${satDate}/${sunDate} is missing complete authored parts for: ${missingDates.join(", ")}.`,
        dates: [satDate, sunDate],
        missingDates,
        authoring: missingDates.map((date) => ({ date, slot: expectedContentSlot(calendar, date) })),
      };
    }

    if (readyItems.length > 0) {
      return {
        format: "series-part",
        contentType: "series-part",
        status: "ready-to-prepare",
        date: readyItems[0].date,
        dates: readyItems.map((item) => item.date),
        episodeId: readyItems[0].id,
        episodeIds: readyItems.map((item) => item.id),
        items: readyItems,
        selection: satDate <= addCalendarDays(weekStart, 6) ? "current-week" : "next-week",
      };
    }
  }

  const nextSat = addCalendarDays(weekStart, 12);
  const nextSun = addCalendarDays(weekStart, 13);
  return {
    format: "series-part",
    contentType: "series-part",
    status: "authoring-required",
    dates: [nextSat, nextSun],
    missingDates: [nextSat, nextSun],
    authoring: [nextSat, nextSun].map((date) => ({ date, slot: expectedContentSlot(calendar, date) })),
  };
}

function resolveExpertQueueSlot({ calendar, confirmedPublishedEpisodeIds }) {
  const queue = [...(calendar?.expertQueue?.items ?? [])].sort(
    (a, b) => Number(a?.order ?? Number.MAX_SAFE_INTEGER) - Number(b?.order ?? Number.MAX_SAFE_INTEGER),
  );
  const nextItem = queue.find(
    (item) =>
      item?.id &&
      !CLOSED_STATUSES.has(item.status) &&
      item.status !== "completed" &&
      !confirmedPublishedEpisodeIds.has(item.id),
  );
  if (!nextItem) {
    return {
      format: "expert",
      contentType: "expert",
      status: "queue-empty",
      contentId: null,
      order: null,
    };
  }
  return {
    format: "expert",
    contentType: "expert",
    status: "ready-to-prepare",
    contentId: nextItem.id,
    episodeId: nextItem.id,
    order: nextItem.order ?? null,
    item: nextItem,
  };
}

/**
 * Resolve all 4 creative formats sequentially for the current Monday–Sunday week
 * (`lesson` -> `advertisement` -> `series-part` pair -> `expert`).
 */
export function resolveTodayAllFormats(
  calendar,
  now = new Date(),
  { confirmedPublishedEpisodeIds = new Set() } = {},
) {
  const timezone = calendar?.timezone || "Asia/Shanghai";
  const requestedDate = localDateInTimezone(now, timezone);
  const weekday = calendarWeekday(requestedDate);
  const weekdayIdx = WEEKDAYS.indexOf(weekday);
  const weekStart = addCalendarDays(requestedDate, -weekdayIdx);
  const weekEnd = addCalendarDays(weekStart, 6);
  const nextWeekStart = addCalendarDays(weekStart, 7);

  const slots = [
    resolvePrimaryTypedSlot({
      calendar,
      type: "lesson",
      startDate: requestedDate,
      endDate: weekEnd,
      nextWeekStart,
      confirmedPublishedEpisodeIds,
    }),
    resolvePrimaryTypedSlot({
      calendar,
      type: "advertisement",
      startDate: requestedDate,
      endDate: weekEnd,
      nextWeekStart,
      confirmedPublishedEpisodeIds,
    }),
    resolveSeriesPairSlot({
      calendar,
      requestedDate,
      weekStart,
      confirmedPublishedEpisodeIds,
    }),
    resolveExpertQueueSlot({
      calendar,
      confirmedPublishedEpisodeIds,
    }),
  ];

  return {
    mode: "sequential-4-formats",
    requestedDate,
    weekStart,
    weekEnd,
    timezone,
    slots,
  };
}

/**
 * Inspect Hafta Rejachisi 4th-format (`expert`) readiness: RU runs with approved
 * Fish Audio (`openrouter-fish-audio`) and live-events + minimalist cover in
 * the configured weekly scope, while TJ remains paused when `unselected`.
 */
export function inspectExpertWeeklyReadiness({ root, calendar, autopilot, confirmedPublishedEpisodeIds = new Set() }) {
  const next = resolveExpertQueueSlot({ calendar, confirmedPublishedEpisodeIds });
  const ruProfile = tryReadJsonSync(path.join(root, "content", "expert-voice-profile.json"));
  const tgProfile = tryReadJsonSync(path.join(root, "content", "locales", "tg", "expert-voice-profile.json"));
  const uzProfile = tryReadJsonSync(path.join(root, "content", "locales", "uz", "expert-voice-profile.json"));
  const nextId = next.contentId;
  const ruPlan = nextId ? tryReadJsonSync(path.join(root, "content", "live-events", `${nextId}.ru.json`)) : null;
  const ruStatus = nextId ? tryReadJsonSync(path.join(root, "review", nextId, "status.json")) : null;
  const tgVoiceStatus = tgProfile?.status ?? "unselected";
  const uzVoiceStatus = uzProfile?.status ?? "unselected";

  return {
    contentType: "expert",
    queue: "calendar.json#expertQueue",
    approvalMode: autopilot?.fourthFormat?.approvalMode ?? "preview-required",
    // Recorded owner intent and executable permission are independent checks.
    dispatchGate: autopilot?.fourthFormat?.standingOwnerApproval===true?"weekly-expert-checklist":"exact-expert-package",
    weeklyPrimaryBatchAllowed: false,
    prepareDuringWeeklyRun: autopilot?.fourthFormat?.prepareDuringWeeklyRun ?? true,
    nextItemId: nextId,
    ru: {
      active: (ruProfile?.status ?? "unselected") === "approved",
      voiceStatus: ruProfile?.status ?? "unselected",
      provider: ruProfile?.provider ?? null,
      liveEventAuthored: Boolean(ruPlan),
      coverAuthored: Boolean(ruPlan?.cover?.title),
      reviewStage: ruStatus?.stage ?? null,
    },
    tg: {
      active: tgVoiceStatus === "approved",
      voiceStatus: tgVoiceStatus,
      paused: tgVoiceStatus !== "approved",
    },
    uz: {
      active: uzVoiceStatus === "approved",
      voiceStatus: uzVoiceStatus,
      paused: uzVoiceStatus !== "approved",
    },
  };
}

/**
 * Filter languages for today's Expert run: unapproved locales (including
 * `unselected` and `pending-owner-approval` auditions) stay paused and are
 * reported separately instead of blocking approved locales like RU/UZ.
 */
export function splitExpertLanguages(root, languages) {
  const active = [];
  const paused = [];
  for (const lang of languages) {
    const profilePath = lang === "ru"
      ? path.join(root, "content", "expert-voice-profile.json")
      : path.join(root, "content", "locales", lang, "expert-voice-profile.json");
    const profile = tryReadJsonSync(profilePath);
    const status = profile?.status ?? "unselected";
    if (status !== "approved") {
      paused.push({
        language: lang,
        status,
        reason: `Paused pending owner ${lang.toUpperCase()} Expert voice approval (${status}; ${path.relative(root, profilePath)}).`,
      });
    } else {
      active.push(lang);
    }
  }
  return { active, paused };
}
