import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { REACT_SHELL_RUNTIME, REACT_SHELL_TIMING } from "./csp-hashes";

const require = createRequire(import.meta.url);

// The React builds Next renders with. If an upgrade changes React's inline shell scripts, the
// hashes in lib/csp-hashes.ts stop matching and the nonce routes' shells would be blocked again.
const bundles = ["react-dom", "react-dom-experimental"].map((channel) => ({
  channel,
  source: readFileSync(
    require.resolve(`next/dist/compiled/${channel}/cjs/react-dom-server.node.production.js`),
    "utf8",
  ),
}));

describe("React shell scripts allowed by CSP hash", () => {
  it.each(bundles)("match the text in Next's bundled $channel", ({ source }) => {
    expect(source).toContain(REACT_SHELL_TIMING);
    // The runtime is stored in the bundle as two pieces: $RB/$RV, then $RC.
    const [revealPart, completePart] = REACT_SHELL_RUNTIME.split("\n");
    expect(source).toContain(revealPart);
    expect(source).toContain(completePart);
  });
});
