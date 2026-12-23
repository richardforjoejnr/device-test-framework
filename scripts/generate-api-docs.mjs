// Writes docs/API.md: every export of the framework's entry points, with its signature and the first paragraph of its
// doc comment, read from the TypeScript source. Run after changing a helper: npm run docs:api
// CI (checks.yml) fails when docs/API.md is out of date.
import { writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entries = [
  { name: 'helpers', file: join(root, 'src/helpers/index.ts') },
  { name: 'support', file: join(root, 'src/support/index.ts') },
  { name: 'constants', file: join(root, 'src/constants/index.ts') },
];

const program = ts.createProgram(entries.map((e) => e.file), { module: ts.ModuleKind.ES2022, moduleResolution: ts.ModuleResolutionKind.Node10, target: ts.ScriptTarget.ES2022, strict: true, skipLibCheck: true });
const checker = program.getTypeChecker();
const FLAGS = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseSingleQuotesForStringLiteralType;

const oneLine = (text) => text.replace(/\s+/g, ' ').trim();
/** First paragraph of the doc comment */
const doc = (symbol) => oneLine(ts.displayPartsToString(symbol.getDocumentationComment(checker)).split(/\n\s*\n/)[0] ?? '');
/** Table cell text: pipes escaped, and angle brackets so they aren't read as HTML (code spans only need the pipes) */
const cell = (text) => text.replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const code = (text) => `\`${text.replace(/\|/g, '\\|')}\``;
const resolve = (symbol) => (symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);
const declOf = (symbol) => symbol.valueDeclaration ?? symbol.declarations?.[0];

function signatures(symbol, location) {
  const type = checker.getTypeOfSymbolAtLocation(symbol, location);
  return type.getCallSignatures().map((sig) => checker.signatureToString(sig, location, FLAGS));
}

function sourceLink(decl) {
  const file = decl.getSourceFile();
  const line = file.getLineAndCharacterOfPosition(decl.getStart()).line + 1;
  return `${relative(root, file.fileName)}#L${line}`;
}

function describeMembers(symbol, decl) {
  const rows = [];
  const add = (member, isStatic) => {
    const d = declOf(member);
    if (!d || member.getName().startsWith('_') || member.getName() === 'prototype') return;
    const mods = ts.getCombinedModifierFlags(d);
    if (mods & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) return;
    if (d.name && ts.isPrivateIdentifier(d.name)) return;
    const sigs = signatures(member, d);
    const shape = sigs.length ? sigs.map((s) => `${member.getName()}${s}`).join(' / ') : `${member.getName()}: ${checker.typeToString(checker.getTypeOfSymbolAtLocation(member, d), d, FLAGS)}`;
    rows.push(`| ${code(isStatic ? `static ${shape}` : shape)} | ${cell(doc(member))} |`);
  };
  for (const member of checker.getPropertiesOfType(checker.getTypeOfSymbolAtLocation(symbol, decl))) add(member, true);
  const instance = checker.getDeclaredTypeOfSymbol(symbol);
  for (const member of checker.getPropertiesOfType(instance)) add(member, false);
  return rows;
}

function describe(name, symbol, depth) {
  const target = resolve(symbol);
  const decl = declOf(target);
  if (!decl) return [];
  const heading = '#'.repeat(depth);
  const summary = doc(target);
  const lines = [];
  if (target.flags & ts.SymbolFlags.Class) {
    lines.push(`${heading} \`${name}\` (class)`, '', summary, '', `Source: [\`${sourceLink(decl).split('#')[0]}\`](../${sourceLink(decl)})`, '');
    const rows = describeMembers(target, decl);
    if (rows.length) lines.push('| Member | Description |', '|---|---|', ...rows, '');
  } else if (target.flags & ts.SymbolFlags.Function) {
    lines.push(`| ${code(signatures(target, decl).map((s) => `${name}${s}`).join(' / '))} | ${cell(summary)} |`);
  } else if (target.flags & ts.SymbolFlags.Module) {
    lines.push(`${heading} \`${name}\` (namespace)`, '', summary, '');
    lines.push(...describeModule(target, depth + 1));
  } else if (target.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias | ts.SymbolFlags.Enum)) {
    lines.push(`| \`${name}\` (type) | ${cell(summary)} |`);
  } else {
    const type = checker.typeToString(checker.getTypeOfSymbolAtLocation(target, decl), decl, FLAGS);
    lines.push(`| ${code(`${name}: ${type.length > 160 ? `${type.slice(0, 157)}...` : type}`)} | ${cell(summary)} |`);
  }
  return lines;
}

function describeModule(moduleSymbol, depth) {
  const exports = checker.getExportsOfModule(moduleSymbol).sort((a, b) => a.getName().localeCompare(b.getName()));
  const isBlock = (s) => resolve(s).flags & (ts.SymbolFlags.Class | ts.SymbolFlags.Module);
  const table = exports.filter((s) => !isBlock(s)).flatMap((s) => describe(s.getName(), s, depth));
  const blocks = exports.filter(isBlock).flatMap((s) => describe(s.getName(), s, depth));
  return [...(table.length ? ['| Export | Description |', '|---|---|', ...table, ''] : []), ...blocks];
}

const out = [
  '# API reference',
  '',
  'Generated from the TypeScript source by `npm run docs:api`; do not edit by hand.',
  'Each entry point lists its functions, constants and types, then its classes and namespaces. Descriptions are the',
  "first paragraph of the export's doc comment. For what to use when, see [the README](../README.md).",
  '',
  '## Entry points',
  '',
  ...entries.map((e) => `- [\`${e.name}\`](#${e.name.replace(/[@/]/g, '').replace(/[^a-z0-9-]/gi, '-').toLowerCase()})`),
  '',
];
for (const entry of entries) {
  const source = program.getSourceFile(entry.file);
  const moduleSymbol = source && checker.getSymbolAtLocation(source);
  out.push(`## ${entry.name}`, '', `Source: \`${relative(root, entry.file)}\``, '');
  if (moduleSymbol) out.push(...describeModule(moduleSymbol, 3));
}
writeFileSync(join(root, 'docs/API.md'), `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`);
console.log(`docs/API.md: ${entries.length} entry points`);
