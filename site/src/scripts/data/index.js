// The ONE data-source switch. Every component gets cluster data from `source`;
// nothing else in the site talks to the API or reads recordings.
//   PUBLIC_MODE=replay (default): GitHub Pages, plays a recorded run (mock until F23–F24).
//   PUBLIC_MODE=live: local k3d, talks to the Go API at PUBLIC_API_URL (same origin if empty).
import { replaySource } from "./replay.js";
import { createLiveSource } from "./live.js";

export const mode = import.meta.env.PUBLIC_MODE === "live" ? "live" : "replay";
export const source = mode === "live" ? createLiveSource(import.meta.env.PUBLIC_API_URL || "") : replaySource;
