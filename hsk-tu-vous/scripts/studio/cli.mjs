import { verifyReview } from "./qa.mjs";
import { prepare } from "./director.mjs";
import { render } from "./renderer.mjs";
import { saveProposals } from "./editorial.mjs";
import { read, check, root } from "./source.mjs";

const [action, ...args] = process.argv.slice(2);
if (action === "learn" || action === "run") {
  const report = saveProposals(root);
  console.log(
    JSON.stringify(
      {
        sourcePosts: report.sourcePosts,
        holds: report.holds,
        proposals: report.proposals.length,
        changed: report.proposals.filter((p) => p.changed),
      },
      null,
      2,
    ),
  );
  process.exitCode = 0;
}
if (action !== "learn") {
  check(
    ["plan", "render", "frames", "run", "verify"].includes(action),
    "use plan, frames, render, verify or run",
  );
  const names = args.filter((a) => !a.startsWith("--"));
  const camera = Object.fromEntries(
    args
      .filter((a) => a.startsWith("--camera="))
      .map((a) => a.slice(9).split(":")),
  );
  const options = {
    framesOnly: action === "frames",
    freeVoice:
      ["render", "run"].includes(action) && args.includes("--free-voice"),
    camera,
  };
  for (const name of names.length
    ? names
    : ["notebook.ru", "cafe.ru", "speech.ru"]) {
    try {
      check(/^[a-z0-9-]+\.(ru|tg|uz)$/.test(name), "invalid story name");
      const story = read("content/studio/" + name + ".json");
      check(name.endsWith("." + story.language), "wrong language");
      const data = await prepare(story, options);
      if (action === "verify") {
        console.log(await verifyReview(name, data));
        continue;
      }
      if (action === "run")
        await render(name, data, { ...options, framesOnly: true });
      console.log(
        name,
        action === "plan" ? data.plan : await render(name, data, options),
      );
      if (action === "run") console.log(await verifyReview(name, data));
    } catch (e) {
      console.error(
        name,
        e.message.slice(0, 300),
        e.stack?.split("\n").slice(1, 3),
      );
      process.exitCode = 1;
    }
  }
}
