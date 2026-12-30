import { store } from "./factory-store.mjs";
import { recordLesson } from "./long-input.mjs";
await recordLesson(store("hsk-ai"), process.argv[2]);
