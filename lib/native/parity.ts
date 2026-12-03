/** Keys whose strings never show on screen: VoiceOver names and identifiers (lib/native/contract.ts). */
const NOT_SHOWN = new Set(['a11y', 'id', 'key', 'href', 'symbol', 'tone', 'kind', 'line']);

/**
 * Every word a screen model puts on screen, once each, in order: the parity check (gate F4) finds
 * each of them in the web page's own text in shell mode.
 */
export function displayStrings(value: unknown): string[] {
  const found = new Set<string>();
  const walk = (node: unknown) => {
    if (typeof node === 'string') found.add(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object') for (const [key, child] of Object.entries(node)) if (!NOT_SHOWN.has(key)) walk(child);
  };
  walk(value);
  return [...found];
}
