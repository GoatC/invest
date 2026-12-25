/**
 * Keys whose strings never show on screen: VoiceOver names and identifiers, exactly the spec's list (docs/prd/12-native-app.md,
 * "Part 1") with `chart`, the key of a chart the page hands over, `color` and `direction`. ios/tests/fidelity.sh holds the same set (parity.test.ts checks).
 */
export const NOT_SHOWN: ReadonlySet<string> = new Set(['a11y', 'id', 'key', 'href', 'symbol', 'tone', 'kind', 'line', 'chart', 'direction', 'color']);

/**
 * Every word a screen model puts on screen, once each, in order: the parity check (gate F4) finds
 * each of them in the web page's own text in shell mode.
 */
export function displayStrings(value: unknown): string[] {
  const found = new Set<string>();
  const walk = (node: unknown) => {
    if (typeof node === 'string') found.add(node);
    else if (Array.isArray(node)) node.forEach(walk);
    // Only a string under a skipped key is skipped: an object there (a handed-over chart) is still walked.
    else if (node && typeof node === 'object') for (const [key, child] of Object.entries(node)) if (!(NOT_SHOWN.has(key) && typeof child === 'string')) walk(child);
  };
  walk(value);
  return [...found];
}
