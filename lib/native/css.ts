/**
 * A small reader of app/globals.css for the native app's generators (lib/native/tokens.ts,
 * lib/native/motion.ts): the rules with their @media stack, and the @keyframes. Enough for this one
 * stylesheet's own syntax, not a general CSS parser: no selector matching, no cascade.
 */

export interface CssDeclaration {
  property: string;
  value: string;
}

export interface CssRule {
  selector: string;
  /** The conditions of the @media (or other block at-rules) around the rule, outermost first. */
  media: string[];
  declarations: CssDeclaration[];
  line: number;
}

export interface CssKeyframes {
  name: string;
  frames: { offsets: string[]; declarations: CssDeclaration[] }[];
  line: number;
}

export interface CssSheet {
  rules: CssRule[];
  keyframes: CssKeyframes[];
}

type Block =
  | { kind: 'group'; condition: string }
  | { kind: 'keyframes'; name: string; line: number; frames: CssKeyframes['frames'] }
  | { kind: 'rule'; selector: string; line: number; declarations: CssDeclaration[] }
  | { kind: 'frame'; offsets: string[]; declarations: CssDeclaration[] };

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim();

function declaration(text: string): CssDeclaration | null {
  const colon = text.indexOf(':');
  if (colon < 0) return null;
  const property = collapse(text.slice(0, colon));
  return property ? { property, value: collapse(text.slice(colon + 1)) } : null;
}

export function readCss(source: string): CssSheet {
  const sheet: CssSheet = { rules: [], keyframes: [] };
  const stack: Block[] = [];
  let buf = '';
  let bufLine = 0;
  let line = 1;
  let parens = 0;
  const push = (text: string) => {
    if (buf.trim() === '' && text.trim() !== '') bufLine = line;
    buf += text;
  };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]!;
    if (ch === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end < 0 ? source.length : end + 2;
      line += (source.slice(i, stop).match(/\n/g) ?? []).length;
      i = stop - 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < source.length && source[j] !== ch) j += source[j] === '\\' ? 2 : 1;
      push(source.slice(i, j + 1));
      i = j;
      continue;
    }
    if (ch === '\n') line++;
    if (ch === '(') parens++;
    if (ch === ')') parens = Math.max(0, parens - 1);
    const top = stack[stack.length - 1];
    if (parens === 0 && ch === '{') {
      const prelude = collapse(buf);
      const at = /^@(media|supports|container|layer)\b\s*(.*)$/.exec(prelude);
      const frames = /^@(?:-webkit-)?keyframes\s+(\S+)$/.exec(prelude);
      if (frames) stack.push({ kind: 'keyframes', name: frames[1]!, line: bufLine, frames: [] });
      else if (at) stack.push({ kind: 'group', condition: at[2]! });
      else if (top?.kind === 'keyframes') stack.push({ kind: 'frame', offsets: prelude.split(',').map(collapse), declarations: [] });
      else stack.push({ kind: 'rule', selector: prelude, line: bufLine, declarations: [] });
      buf = '';
      continue;
    }
    if (parens === 0 && (ch === ';' || ch === '}')) {
      if (top && (top.kind === 'rule' || top.kind === 'frame')) {
        const found = declaration(buf);
        if (found) top.declarations.push(found);
      }
      buf = '';
      if (ch === '}') {
        const done = stack.pop();
        const media = stack.flatMap((block) => (block.kind === 'group' ? [block.condition] : []));
        if (done?.kind === 'rule') sheet.rules.push({ selector: done.selector, media, declarations: done.declarations, line: done.line });
        if (done?.kind === 'frame') {
          const parent = stack[stack.length - 1];
          if (parent?.kind === 'keyframes') parent.frames.push({ offsets: done.offsets, declarations: done.declarations });
        }
        if (done?.kind === 'keyframes') sheet.keyframes.push({ name: done.name, frames: done.frames, line: done.line });
      }
      continue;
    }
    push(ch);
  }
  return sheet;
}
