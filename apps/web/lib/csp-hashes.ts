/**
 * React's fixed inline scripts in prerendered page shells, allowed by hash next to the per-request
 * nonce (see proxy.ts).
 *
 * With Cache Components, routes such as /admin, /me and /sell are partly prerendered at build time.
 * Their shell HTML carries a few inline scripts that React writes then, without the nonce a request
 * later gets, so a nonce-only policy blocks them. They never contain user data: only a timing
 * marker, the code that reveals streamed Suspense boundaries, and one call per boundary that was
 * already complete at build time. Their text changes only with the React version, which
 * csp-hashes.test.ts checks against the React that Next bundles.
 */

export const REACT_SHELL_TIMING = "requestAnimationFrame(function(){$RT=performance.now()});";

/** Defines $RB, $RV and $RC; React appends the first boundary's $RC call to it. */
export const REACT_SHELL_RUNTIME = "$RB=[];$RV=function(a){$RT=performance.now();for(var b=0;b<a.length;b+=2){var c=a[b],e=a[b+1];null!==e.parentNode&&e.parentNode.removeChild(e);var f=c.parentNode;if(f){var g=c.previousSibling,h=0;do{if(c&&8===c.nodeType){var d=c.data;if(\"/$\"===d||\"/&\"===d)if(0===h)break;else h--;else\"$\"!==d&&\"$?\"!==d&&\"$~\"!==d&&\"$!\"!==d&&\"&\"!==d||h++}d=c.nextSibling;f.removeChild(c);c=d}while(c);for(;e.firstChild;)f.insertBefore(e.firstChild,c);g.data=\"$\";g._reactRetry&&requestAnimationFrame(g._reactRetry)}}a.length=0};\n$RC=function(a,b){if(b=document.getElementById(b))(a=document.getElementById(a))?(a.previousSibling.data=\"$~\",$RB.push(a,b),2===$RB.length&&(\"number\"!==typeof $RT?requestAnimationFrame($RV.bind(null,$RB)):(a=performance.now(),setTimeout($RV.bind(null,$RB),2300>a&&2E3<a?2300-a:$RT+300-a)))):b.parentNode.removeChild(b)};";

/** Shells with more complete boundaries than this fall back to the client revealing them. */
export const MAX_SHELL_BOUNDARIES = 32;

export function reactShellScripts(): string[] {
  const scripts = [REACT_SHELL_TIMING];
  for (let n = 0; n < MAX_SHELL_BOUNDARIES; n++) {
    const complete = `$RC("B:${n}","S:${n}")`;
    scripts.push(REACT_SHELL_RUNTIME + complete, complete);
  }
  return scripts;
}

let cached: Promise<string[]> | null = null;

/** CSP source expressions (`'sha256-…'`) for every script in reactShellScripts(), computed once. */
export function reactShellScriptHashes(): Promise<string[]> {
  cached ??= Promise.all(
    reactShellScripts().map(async (script) => {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(script));
      return `'sha256-${Buffer.from(digest).toString("base64")}'`;
    }),
  );
  return cached;
}
