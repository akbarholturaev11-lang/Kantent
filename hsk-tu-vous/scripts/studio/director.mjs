import { assertActive } from "../ai-operations.mjs";
import { inspectAdvertisedPrice } from "../shop-factory/shop-qa-gates.mjs";
import {
  check,
  existingTake,
  hash,
  norm,
  read,
  root,
  shopItem,
  shopTake,
} from "./source.mjs";
import { direct } from "./stage-plan.mjs";

export { direct, locate, shotSections } from "./stage-plan.mjs";
export async function prepare(story, options = {}) {
  const { direction, language, id } = story;
  check(
    ["hsk-ai", "professional", "shop"].includes(direction),
    "unknown direction",
  );
  assertActive(root, language);
  let take;
  if (direction === "shop") {
    const snapshot = options.snapshot ?? read("review/studio/catalog.json");
    const item = shopItem(snapshot, id, language);
    check(
      story.scriptHash === hash(item.narration),
      "review new script before requesting audio",
    );
    check(
      /ErichKrause/iu.test(snapshot.productPayload.product.title_ru),
      "product shown differs from storyboard",
    );
    check(
      story.set === "stage" &&
        story.location === "desk" &&
        item.formatId === "F07",
      "product treatment required",
    );
    check(
      inspectAdvertisedPrice(JSON.stringify(story.shots)).kind === "none",
      "evergreen cut contains a price",
    );
    check(
      story.cast.length === 1 &&
        story.cast[0] === "panda" &&
        story.shots.every((row) =>
          norm(item.narration).includes(norm(row.cue)),
        ),
      "review SHOP scene plan before speech",
    );
    const voice = await shopTake(item, options.freeVoice);
    take = {
      ...voice,
      image: snapshot.productImagePublicPath,
      imageSha256: item.imageSha256,
      liveEvents: { ...item.liveEvents, audioSha256: voice.audioSha256 },
      offer: item.offerBinding,
      targetDurationSec: item.targetDurationSec,
    };
  } else take = await existingTake(id, language, direction);
  if (direction !== "shop")
    check(
      take.canonicalSource === story.canonicalSource,
      "review updated product or lesson source",
    );
  return { plan: direct(story, take, options), take };
}
