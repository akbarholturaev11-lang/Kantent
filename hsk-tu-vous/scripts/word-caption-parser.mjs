const parseTime = (value) => {
  const parts = value.trim().split(/[.:,]/).map(Number);
  if (
    ![3, 4].includes(parts.length) ||
    parts.some((part) => !Number.isInteger(part) || part < 0)
  ) {
    throw new Error("Subtitr vaqt formati noto‘g‘ri.");
  }
  const [hours, minutes, seconds, milliseconds] =
    parts.length === 4 ? parts : [0, ...parts];
  if (minutes > 59 || seconds > 59 || milliseconds > 999) {
    throw new Error("Subtitr vaqti noto‘g‘ri.");
  }
  return hours * 3_600_000 + minutes * 60_000 + seconds * 1000 + milliseconds;
};

export function parseWordCaptions(rawSrt) {
  return rawSrt
  .replace(/^\uFEFF/, "")
  .replace(/\r/g, "")
  .split(/\n\s*\n/)
  .map((block) => {
    if (
      /^(?:WEBVTT|NOTE(?:\s|$)|STYLE(?:\s|$)|REGION(?:\s|$))/i.test(
        block.trim(),
      )
    ) {
      return null;
    }
    const lines = block
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const timeIndex = lines.findIndex((line) => line.includes("-->"));
    if (timeIndex < 0) return null;
    const [startValue, endValue] = lines[timeIndex].split("-->");
    const start = parseTime(startValue);
    const end = parseTime(endValue.trim().split(/\s+/)[0]);
    const text = lines
      .slice(timeIndex + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .trim();
    if (!text || end <= start) return null;
    return {
      text,
      startMs: start,
      endMs: end,
      timestampMs: Math.round((start + end) / 2),
      confidence: 1,
    };
  })
  .filter(Boolean);
}
