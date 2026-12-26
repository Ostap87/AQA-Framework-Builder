/**
 * The three-way merge of the NuGet package lines of a C# project (plan 10i): `<PackageVersion>` in
 * `Directory.Packages.props` (Central Package Management) and `<PackageReference>` in `*.csproj`, one element per line.
 * The line merge of `diff3.ts` calls a package of yours next to a line the generation changes a conflict, and lists a
 * package twice when you had added it before an option did. Here a package is compared with itself, by its id (NuGet ids
 * are case-insensitive), wherever it stands: only a package both sides changed differently is a conflict. Every other
 * line of the file goes through the line merge. Whichever merge ran, `checked` marks a new package that ended up under
 * another condition, or a second time, as a conflict. Pure: no Node.js APIs.
 */
import { conflictMarkers, mergeLines } from './diff3.ts';
import type { MergeResult } from './diff3.ts';

/** Whether the upgrade merges the file at `path` with {@link mergePackageLines}. */
export const hasPackageLines = (path: string): boolean => /(^|\/)Directory\.Packages\.props$|\.csproj$/i.test(path);

/** A package element with an `Include`, wherever and however it is written. */
interface PackageElement {
  ids: string[];
  /** The conditions around it and its own: '' when it always applies. */
  context: string;
  /** GlobalPackageReference stands for a version and for a reference. */
  kinds: ('version' | 'reference')[];
  /** Its lines: the first and the last. */
  from: number;
  to: number;
}

const TAGS =
  /<(\/?)(ItemGroup|Choose|When|Otherwise|Target|PackageVersion|PackageReference|GlobalPackageReference)\b((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
const CONDITION = /\sCondition\s*=\s*(?:"([^"]*)"|'([^']*)')/;

/** The package elements of a project file, comments left out. */
function packageElements(lines: readonly string[]): PackageElement[] {
  const text = lines.join('\n').replace(/<!--[\s\S]*?(?:-->|$)/g, (comment) => comment.replace(/[^\n]/g, ' '));
  const starts: number[] = [0];
  for (const line of lines) starts.push(starts[starts.length - 1]! + line.length + 1);
  const lineAt = (offset: number): number => starts.findLastIndex((start) => start <= offset);
  const found: PackageElement[] = [];
  const around: { tag: string; condition: string }[] = [];
  let open: PackageElement | undefined;
  let choices = 0;
  for (const match of text.matchAll(TAGS)) {
    const [whole, slash, tag, attributes, selfClosing] = match as unknown as [string, string, string, string, string];
    const last = lineAt(match.index + whole.length - 1);
    const isPackageTag = tag.includes('Package');
    if (slash === '/') {
      if (isPackageTag) {
        if (open !== undefined) open.to = last;
        open = undefined;
      } else {
        const at = around.findLastIndex((a) => a.tag === tag);
        if (at >= 0) around.length = at;
      }
      continue;
    }
    const condition = CONDITION.exec(attributes);
    const own = (condition?.[1] ?? condition?.[2] ?? '').replace(/\s+/g, '').toLowerCase();
    if (!isPackageTag) {
      // Each `Otherwise` and `Target` is a condition of its own.
      const always = tag === 'ItemGroup' || tag === 'Choose';
      if (selfClosing !== '/') around.push({ tag, condition: always ? own : `${tag}#${own || ++choices}` });
      continue;
    }
    const include = INCLUDE.exec(attributes);
    if (include === null) continue;
    const ids = idOf(include).split(';').map((id) => id.trim()).filter((id) => id !== '');
    const context = [...around.map((a) => a.condition), own].filter((c) => c !== '').join(' and ');
    const element: PackageElement = {
      ids,
      context,
      kinds: tag === 'PackageVersion' ? ['version'] : tag === 'PackageReference' ? ['reference'] : ['version', 'reference'],
      from: lineAt(match.index),
      to: last,
    };
    found.push(element);
    if (selfClosing !== '/') open = element;
  }
  return found;
}

/** A package element on a line of its own, with the comment lines directly above it. */
interface PackageNode {
  id: string;
  comment: string[];
  line: string;
  /** The conditions it stands under ({@link PackageElement}). */
  context: string;
  /** Set once the package is merged: what the file gets instead of the comment and the line. */
  merged?: string[];
}
type Node = PackageNode | string;

interface Parsed {
  nodes: Node[];
  /** Ids (lower case) of elements that are not read: several lines, commented out, `Update`, or one id twice. */
  unread: Set<string>;
}

const ANY = /<\/?(?:PackageVersion|PackageReference)\b/g;
const ONE_LINE = /^\s*<(?:PackageVersion|PackageReference)\s[^<>]*\/>\s*$/;
const INCLUDE = /\sInclude\s*=\s*(?:"([^"]+)"|'([^']+)')/;
const NAMED = /\s(?:Include|Update|Remove)\s*=\s*(?:"([^"]+)"|'([^']+)')/g;

const isPackage = (node: Node): node is PackageNode => typeof node !== 'string';
const idOf = (match: RegExpMatchArray): string => (match[1] ?? match[2]!).trim().toLowerCase();

function parse(lines: readonly string[]): Parsed {
  const nodes: Node[] = [];
  const unread = new Set<string>();
  const seen = new Set<string>();
  const elements = packageElements(lines);
  const contexts = new Map(elements.map((e) => [e.from, e.context]));
  let inComment = false;
  /** The number of nodes since the start of the comment that ends directly above the current line; 0: none. */
  let above = 0;
  for (const [index, line] of lines.entries()) {
    const wasInComment: boolean = inComment;
    inComment = line.lastIndexOf('<!--') > line.lastIndexOf('-->') || (wasInComment && !line.includes('-->'));
    if (!wasInComment && ONE_LINE.test(line) && INCLUDE.test(line)) {
      const id = idOf(INCLUDE.exec(line)!);
      if (seen.has(id)) unread.add(id);
      seen.add(id);
      const comment = above === 0 ? [] : (nodes.splice(nodes.length - above) as string[]);
      nodes.push({ id, comment, line, context: contexts.get(index) ?? '' });
      above = 0;
      continue;
    }
    if (line.match(ANY) !== null) for (const match of line.matchAll(NAMED)) unread.add(idOf(match));
    nodes.push(line);
    const comment = wasInComment || /^\s*<!--/.test(line);
    above = comment && (inComment || /-->\s*$/.test(line)) ? above + 1 : 0;
  }
  // An element whose `Include` is on a line below its start.
  for (const id of elements.flatMap((e) => e.ids)) if (!seen.has(id)) unread.add(id);
  return { nodes, unread };
}

const packagesOf = (nodes: readonly Node[]): Map<string, PackageNode> => new Map(nodes.filter(isPackage).map((node) => [node.id, node]));
const linesOf = (nodes: readonly Node[]): string[] =>
  nodes.flatMap((node) => (isPackage(node) ? (node.merged ?? [...node.comment, node.line]) : [node]));

/** The element without the differences that mean nothing: spaces and the case of the id. */
const element = (line: string | undefined): string | undefined =>
  line?.trim().replace(/\s+/g, ' ').replace(/ ?\/>$/, '/>').replace(INCLUDE, (include) => include.toLowerCase());
const same = (x: readonly string[], y: readonly string[]): boolean => x.length === y.length && x.every((line, i) => line.trim() === y[i]!.trim());

/**
 * `target` with what changed between the packages of `base` and `theirs`; null when one of those packages is not on a
 * line of its own there, or there is no place for a new one.
 */
function withPackagesOf(base: Parsed, target: Parsed, theirs: Parsed): MergeResult | null {
  const [old, now] = [packagesOf(base.nodes), packagesOf(theirs.nodes)];
  const nodes = target.nodes.map((node) => (isPackage(node) ? { ...node } : node));
  const markers = conflictMarkers();
  let conflicts = 0;
  /** Yours when the generation has nothing else (`keep`), the generated lines when yours are `untouched`, else both. */
  const choose = (o: string[], t: string[], keep: boolean, untouched: boolean): string[] => {
    if (keep) return o;
    if (untouched) return t;
    conflicts++;
    return [markers.open, ...o, markers.separator, ...t, markers.close];
  };
  const order = [...now.keys()];
  /**
   * Puts a new package where the generation has it: after the package before it there, else before the next one. A package
   * you moved under another condition is no neighbour: the new one would only count under that condition.
   */
  const insert = (node: PackageNode): boolean => {
    const at = order.indexOf(node.id);
    const find = (id: string) => nodes.findIndex((n) => isPackage(n) && n.id === id && n.context === node.context);
    for (let i = at - 1; i >= 0; i--) {
      const index = find(order[i]!);
      if (index >= 0) return nodes.splice(index + 1, 0, node).length === 0;
    }
    for (let i = at + 1; i < order.length; i++) {
      const index = find(order[i]!);
      if (index >= 0) return nodes.splice(index, 0, node).length === 0;
    }
    return false;
  };

  for (const id of new Set([...now.keys(), ...old.keys()])) {
    const [b, t] = [old.get(id), now.get(id)];
    if (element(b?.line) === element(t?.line) && same(b?.comment ?? [], t?.comment ?? [])) continue;
    if (target.unread.has(id)) return null;
    const index = nodes.findIndex((node) => isPackage(node) && node.id === id);
    const o = index < 0 ? undefined : (nodes[index] as PackageNode);
    if (o === undefined) {
      // Removed by you, too, or only its comment changed: it stays removed.
      if (t === undefined || (b !== undefined && element(b.line) === element(t.line))) continue;
      const node: PackageNode = { ...t };
      if (b !== undefined) node.merged = choose([], [...t.comment, t.line], false, false);
      if (!insert(node)) return null;
      continue;
    }
    // You have the new package only under a condition: that is not the package the generation adds.
    if (b === undefined && t !== undefined && o.context !== t.context) return null;
    if (t === undefined) {
      const untouched = element(o.line) === element(b!.line);
      const line = choose([o.line], [], false, untouched);
      // A comment you wrote is not deleted with the package.
      const comment = same(o.comment, b!.comment) && untouched ? [] : o.comment;
      if (comment.length + line.length === 0) nodes.splice(index, 1);
      else o.merged = [...comment, ...line];
      continue;
    }
    const comment = choose(
      o.comment,
      t.comment,
      same(o.comment, t.comment) || same(b?.comment ?? [], t.comment),
      same(o.comment, b?.comment ?? []),
    );
    const indent = /^\s*/.exec(o.line)![0];
    const line = choose(
      [o.line],
      [`${indent}${t.line.trim()}`],
      element(o.line) === element(t.line) || element(b?.line) === element(t.line),
      element(o.line) === element(b?.line),
    );
    o.merged = [...comment, ...line];
  }
  return { lines: linesOf(nodes), conflicts };
}

/** Packages of yours and the generated package they stand next to (`id`, lower case). */
interface Lifted {
  id: string;
  after: boolean;
  lines: string[];
}

/** Takes the packages that are not `generated` out of `nodes`, where a generated one is directly above or below them. */
function liftOwn(nodes: readonly Node[], generated: ReadonlySet<string>): { nodes: Node[]; lifted: Lifted[] } {
  const isOwn = (node: Node | undefined) => node !== undefined && isPackage(node) && !generated.has(node.id);
  const rest: Node[] = [];
  const lifted: Lifted[] = [];
  for (let i = 0; i < nodes.length; ) {
    if (!isOwn(nodes[i])) {
      rest.push(nodes[i++]!);
      continue;
    }
    let end = i;
    while (isOwn(nodes[end])) end++;
    const run = nodes.slice(i, end);
    const [above, below] = [nodes[i - 1], nodes[end]];
    if (above !== undefined && isPackage(above)) lifted.push({ id: above.id, after: true, lines: linesOf(run) });
    else if (below !== undefined && isPackage(below)) lifted.push({ id: below.id, after: false, lines: linesOf(run) });
    else rest.push(...run);
    i = end;
  }
  return { nodes: rest, lifted };
}

/** Puts them back next to their neighbour; null when it is not there exactly once. */
function putBack(lines: readonly string[], lifted: readonly Lifted[]): string[] | null {
  if (lifted.length === 0) return [...lines];
  const { nodes, unread } = parse(lines);
  const packages = packagesOf(nodes);
  for (const { id, after, lines: own } of lifted) {
    const node = packages.get(id);
    if (node === undefined || unread.has(id)) return null;
    const current = node.merged ?? [...node.comment, node.line];
    node.merged = after ? [...current, ...own] : [...own, ...current];
  }
  return linesOf(nodes);
}

/** Merges `ours` and `theirs` as {@link mergeLines} does, the package lines by package. */
export function mergePackageLines(base: readonly string[], ours: readonly string[], theirs: readonly string[]): MergeResult {
  return checked(base, ours, theirs, byPackage(base, ours, theirs) ?? mergeLines(base, ours, theirs));
}

/**
 * The merge with a conflict for every package that is new in `theirs` and that the merge has only under other conditions than
 * the generation (its own line, or one you had there), or that it lists next to yours; and for every package the generation
 * removed and the merge still has. The elements are compared in every form (several lines, `a;b`, a trailing
 * comment, GlobalPackageReference), which the merge by package does not read.
 */
function checked(base: readonly string[], ours: readonly string[], theirs: readonly string[], merged: MergeResult): MergeResult {
  const markers = conflictMarkers();
  const inConflict = new Set<number>();
  let open = false;
  for (const [i, line] of merged.lines.entries()) {
    if (line === markers.open) open = true;
    if (open) inConflict.add(i);
    if (line === markers.close) open = false;
  }
  const [before, yours, generated, after] = [base, ours, theirs, merged.lines].map((lines) => packageElements(lines)) as [PackageElement[], PackageElement[], PackageElement[], PackageElement[]];
  const of = (elements: PackageElement[], id: string, kind: 'version' | 'reference') => elements.filter((e) => e.ids.includes(id) && e.kinds.includes(kind));
  /** Pairs that apply together: under the same conditions, or one of them always. */
  const doubled = (elements: PackageElement[]): number =>
    elements.flatMap((x, i) => elements.slice(i + 1).filter((y) => x.context === y.context || x.context === '' || y.context === '')).length;
  /** The first line to mark as generated and its last one; the lines to add after a line. */
  const wrong = new Map<number, number>();
  const missing = new Map<number, string[]>();
  /** The first line of a package that is no longer generated and its last one. */
  const kept = new Map<number, number>();
  for (const kind of ['version', 'reference'] as const) {
    for (const id of new Set(generated.filter((e) => e.kinds.includes(kind)).flatMap((e) => e.ids))) {
      const result = of(after, id, kind);
      if (result.some((e) => inConflict.has(e.from))) continue;
      const wanted = of(generated, id, kind);
      const isNew = of(before, id, kind).length === 0;
      const own = of(yours, id, kind).length > 0;
      // New in the generation, not in yours and not in the result: nothing the merge could have put anywhere.
      const misplaced = isNew && result.length > 0 && !result.some((e) => wanted.some((g) => g.context === e.context));
      if (!misplaced && doubled(result) <= doubled(of(yours, id, kind))) continue;
      if (misplaced && own) {
        // Only your conditional line is there: it stays, and the generated one is offered where its conditions hold.
        const place = after.findLast((e) => e.context === wanted[0]!.context && !inConflict.has(e.from)) ?? result[result.length - 1]!;
        missing.set(place.to, [...(missing.get(place.to) ?? []), theirs[wanted[0]!.from]!]);
        continue;
      }
      const text = new Set(wanted.map((g) => theirs[g.from]!.trim()));
      const generatedLines = result.filter((e) => text.has(merged.lines[e.from]!.trim()));
      const line = generatedLines.find((e) => wanted.some((g) => g.context === e.context)) ?? generatedLines[generatedLines.length - 1] ?? result[result.length - 1];
      if (line !== undefined) wrong.set(line.from, line.to);
    }
  }
  for (const kind of ['version', 'reference'] as const) {
    for (const id of new Set(before.filter((e) => e.kinds.includes(kind)).flatMap((e) => e.ids))) {
      const result = of(after, id, kind);
      if (of(generated, id, kind).length > 0 || result.some((e) => inConflict.has(e.from))) continue;
      for (const e of result) kept.set(e.from, e.to);
    }
  }
  if (wrong.size + missing.size + kept.size === 0) return merged;
  const lines: string[] = [];
  for (let i = 0; i < merged.lines.length; i++) {
    const to = wrong.get(i);
    const keptTo = kept.get(i);
    if (keptTo !== undefined) {
      lines.push(markers.open, ...merged.lines.slice(i, keptTo + 1), markers.separator, markers.close);
      i = keptTo;
    } else if (to === undefined) lines.push(merged.lines[i]!);
    else {
      lines.push(markers.open, markers.separator, ...merged.lines.slice(i, to + 1), markers.close);
      i = to;
    }
    const added = missing.get(i);
    if (added !== undefined) lines.push(markers.open, markers.separator, ...added, markers.close);
  }
  return { lines, conflicts: merged.conflicts + wrong.size + missing.size + kept.size };
}

/** The merge by package, or null when the files are not laid out as the generator writes them. */
function byPackage(base: readonly string[], ours: readonly string[], theirs: readonly string[]): MergeResult | null {
  const [b, o, t] = [parse(base), parse(ours), parse(theirs)];
  if (b.unread.size > 0 || t.unread.size > 0) return null;
  // Both get the new packages first; what is left between them and `theirs` are the other lines.
  const nextBase = withPackagesOf(b, b, t);
  const nextOurs = withPackagesOf(b, o, t);
  if (nextBase === null || nextOurs === null) return null;
  // Packages only you have are set aside, so that they are not in the way of a change next to them.
  const own = liftOwn(parse(nextOurs.lines).nodes, new Set([...packagesOf(b.nodes).keys(), ...packagesOf(t.nodes).keys()]));
  const merged = mergeLines(nextBase.lines, linesOf(own.nodes), theirs);
  const lines = putBack(merged.lines, own.lifted);
  if (lines === null) return null;
  const rest = { lines, conflicts: merged.conflicts };
  if (rest.conflicts > 0 && nextOurs.conflicts > 0) return null;
  // No package may be lost or doubled by the merge of the other lines (a package that moved to another group).
  if (rest.conflicts === 0) {
    const ids = (lines: readonly string[]) => parse(lines).nodes.filter(isPackage).map((node) => node.id).sort().join('\n');
    if (ids(rest.lines) !== ids(nextOurs.lines)) return null;
  }
  return { lines: rest.lines, conflicts: rest.conflicts + nextOurs.conflicts };
}
