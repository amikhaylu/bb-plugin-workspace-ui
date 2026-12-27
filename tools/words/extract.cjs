// node extract.cjs <path to typescript> <out.jsonl> <files...>
// Collects the words of an interface from built React code: what is put into
// children or into a prop people read, with {0} for every value in between.
const ts = require(process.argv[2]);
const fs = require("fs"), path = require("path");
const files = process.argv.slice(4);
const SHOWN = new Set("children title label aria-label ariaLabel placeholder description alt heading subtitle message tooltip hint text caption summary detail details body header footer emptyMessage emptyText empty name displayName confirmLabel cancelLabel actionLabel buttonLabel helpText helperText help note content value reason error status shortLabel longLabel labelText triggerLabel menuLabel searchPlaceholder loadingLabel errorMessage fallback subLabel sublabel secondary primary badge copyLabel copiedLabel submitLabel doneLabel info warning notice question prompt groupLabel sectionLabel ariaDescription aria-description aria-valuetext aria-roledescription tip legend intro lead headline eyebrow".split(" "));
const out = new Map();
const words = (s) => /\p{L}{2,}/u.test(s.replace(/\{\d\}/g, ""));
function put(raw, src, how, ctx) {
  const s = raw.replace(/\s+/g, " ").trim();
  if (!s || s.length > 900 || !words(s)) return;
  if (/^[a-z][\w.-]*$/.test(s) && how !== "children" && how !== "fragment") return; // an id
  if (/^(https?:|\/|\.\/|#|--|@)/.test(s) || /[{};]\s*$/.test(s) && !/\{\d\}/.test(s)) return;
  if (/^[\w-]+(\s+[\w:/[\].%()-]+)*$/.test(s) && /(^|\s)(flex|grid|text-|bg-|px-|py-|size-|min-w|rounded|border|absolute|relative|hidden)/.test(s)) return; // classes
  const one = out.get(s) ?? { how: new Set(), src: new Set() };
  one.how.add(how); one.src.add(src); if (ctx && ctx !== s && !one.ctx) one.ctx = ctx.slice(0, 260); out.set(s, one);
}
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const src = path.basename(path.dirname(file)) === "assets" ? "bb" : file.split("/builtin-plugins/")[1]?.split("/")[0] ?? path.basename(file);
  const draws = Math.max((text.match(/\bjsxs?\)?\(/g) ?? []).length, (text.match(/children:/g) ?? []).length / 4);
  const server = /server\.js$/.test(file);
  const plain = !server && draws < 3; if (plain && !/command-metadata|sortable|dnd|settings|shortcut|label|JobsHost|server-move|redeem|update-(state|preferences)|Dispatcher|collection-copy|Lightbox|display-name/i.test(path.basename(file))) continue;
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const K = ts.SyntaxKind;
  const strip = (n) => { while (n && (n.kind === K.ParenthesizedExpression)) n = n.expression; return n; };
  const lit1 = (e) => e && (ts.isStringLiteral(e) || e.kind === K.NoSubstitutionTemplateLiteral);
  // "file" + (n === 1 ? "" : "s"), "is" or "are": the ways a word may end.
  const ends = (e) => e && ts.isConditionalExpression(e) && lit1(strip(e.whenTrue)) && lit1(strip(e.whenFalse)) && strip(e.whenTrue).text.length + strip(e.whenFalse).text.length < 60 ? [strip(e.whenTrue).text, strip(e.whenFalse).text] : null;
  function spell(parts) {
    let all = [""], i = 0;
    for (const p of parts) {
      const two = typeof p === "string" ? [p] : ends(strip(p));
      const put1 = two ?? [`{${i++}}`];
      if (all.length * put1.length > 8) return [];
      all = all.flatMap((a) => put1.map((b) => a + b));
    }
    return i < 7 ? all : [];
  }
  // The strings an expression may turn into.
  function shown(n, how, depth = 0) {
    n = strip(n); if (!n || depth > 8) return;
    if (ts.isStringLiteral(n) || n.kind === K.NoSubstitutionTemplateLiteral) return put(n.text, src, how);
    if (ts.isTemplateExpression(n)) { for (const s of spell([n.head.text, ...n.templateSpans.flatMap((p) => [p.expression, p.literal.text])])) put(s, src, how); for (const p of n.templateSpans) if (!ends(strip(p.expression))) shown(p.expression, "piece", depth + 1); return; }
    if (ts.isConditionalExpression(n)) { shown(n.whenTrue, how, depth + 1); shown(n.whenFalse, how, depth + 1); return; }
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.kind;
      if (op === K.AmpersandAmpersandToken) return shown(n.right, how, depth + 1);
      if (op === K.BarBarToken || op === K.QuestionQuestionToken) { shown(n.left, how, depth + 1); return shown(n.right, how, depth + 1); }
      if (op === K.PlusToken) { shown(n.left, how, depth + 1); return shown(n.right, how, depth + 1); }
      return;
    }
    if (ts.isArrayLiteralExpression(n)) {
      const parts = n.elements.map(strip); const lit = (e) => ts.isStringLiteral(e) || e.kind === K.NoSubstitutionTemplateLiteral;
      const jsx = (e) => ts.isCallExpression(e) && (/jsxs?|createElement/.test(text.slice(e.expression.pos, e.expression.end)) || e.arguments.length > 1 && ts.isObjectLiteralExpression(e.arguments[1])) || ts.isBinaryExpression(e) || ts.isArrayLiteralExpression(e);
      // Runs of text and values side by side read as one sentence.
      let run = [], texts = 0; const flush = () => { if (texts && run.length > 1) for (const s of spell(run)) put(s, src, "sentence"); run = []; texts = 0; };
      const holdsJsx = (e) => ts.isConditionalExpression(e) && (holdsJsx(strip(e.whenTrue)) || holdsJsx(strip(e.whenFalse))) || jsx(e);
      for (const e of parts) { if (lit(e)) { run.push(e.text); texts++; } else if (holdsJsx(e)) flush(); else { if (ends(e)) texts++; run.push(e); } }
      flush();
      // A piece of a sentence is only understood with the rest of it.
      const inner = (e) => { if (lit(e)) return e.text; let t = ""; (function dig(x, d) { if (t || d > 4 || !x) return; if (ts.isObjectLiteralExpression(x)) for (const p of x.properties) if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === "children") { const c = strip(p.initializer); if (lit(c)) t = c.text; else dig(c, d + 1); } if (ts.isCallExpression(x)) for (const a of x.arguments) dig(strip(a), d + 1); })(e, 0); return t ? `<${t}>` : "<…>"; };
      const whole = parts.map(inner).join("").replace(/\s+/g, " ").trim();
      for (const e of parts) if (lit(e)) put(e.text, src, parts.length > 1 ? "fragment" : how, parts.length > 1 ? whole : null); else shown(e, how, depth + 1);
      return;
    }
  }
  (function walk(n) {
    if (server) {
      if (ts.isObjectLiteralExpression(n)) {
        const at = new Map(n.properties.filter((p) => ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))).map((p) => [p.name.text, p.initializer]));
        const type = at.get("type");
        if (type && ts.isStringLiteral(type) && /^(boolean|string|select|number|secret|text|multiline|project)$/.test(type.text) && at.has("label")) for (const k of ["label", "description", "placeholder"]) if (at.has(k)) shown(at.get(k), "setting");
      }
      return ts.forEachChild(n, walk);
    }
    if (ts.isPropertyAssignment(n)) { const key = ts.isIdentifier(n.name) || ts.isStringLiteral(n.name) ? n.name.text : ""; if (SHOWN.has(key)) shown(n.initializer, key); else if (lit1(strip(n.initializer)) || ts.isTemplateExpression(n.initializer)) maybe(n.initializer, "prop:" + key); }
    else if (ts.isCallExpression(n)) { const f = text.slice(n.expression.pos, n.expression.end); if (/\.(error|success|info|warning|message|loading)$|toast/i.test(f)) for (const a of n.arguments) shown(a, "toast"); else for (const a of n.arguments) maybe(a, "arg"); }
    else if (ts.isReturnStatement(n) && n.expression || ts.isArrowFunction(n) && !ts.isBlock(n.body)) deep(n.expression ?? n.body, "return");
    else if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.EqualsToken) deep(n.right, "const");
    else if (ts.isVariableDeclaration(n) && n.initializer) deep(n.initializer, "const");
    ts.forEachChild(n, walk);
  })(tree);
  // Elsewhere only what cannot be anything but a phrase counts.
  function maybe(n, how) { n = strip(n); if (n && (ts.isStringLiteral(n) || n.kind === K.NoSubstitutionTemplateLiteral)) phrase(n.text, how); else if (n && ts.isTemplateExpression(n)) { let i = 0; phrase(n.head.text + n.templateSpans.map((p) => `{${i++}}` + p.literal.text).join(""), how); } }
  function phrase(s, how) { if (/^[a-z][\w' ,-]+ [\w' ,.()/-]+\.( [A-Z{].*)?$/.test(s) && s.split(' ').length > 5) return put(s, src, how); if (/^[\p{Lu}{]/u.test(s) && /\p{Ll}/u.test(s) && !/[<>=]|\\|^\{0\}[^ ]*$/.test(s) && (/\s/.test(s) || /^\p{Lu}\p{Ll}{2,}$/u.test(s))) put(s, src, how); }
  function deep(n, how, d = 0) { n = strip(n); if (!n || d > 6) return; if (ts.isConditionalExpression(n)) { deep(n.whenTrue, how, d + 1); deep(n.whenFalse, how, d + 1); } else if (ts.isBinaryExpression(n)) { deep(n.left, how, d + 1); deep(n.right, how, d + 1); } else maybe(n, how); }
}
for (const [k, o] of [...out]) if ([...o.how].every((h) => h === "name" || h === "value" || h === "content")) out.delete(k);
const rows = [...out].map(([s, o]) => ({ s, how: [...o.how], src: [...o.src], ctx: o.ctx }));
fs.writeFileSync(process.argv[3], rows.map((r) => JSON.stringify(r)).join("\n"));
const strong = rows.filter((r) => r.how.some((h) => !/^(arg|return|const|prop:|piece)/.test(h)));
console.log(files.length, "files", rows.length, "phrases", strong.length, "surely shown", rows.reduce((n, r) => n + r.s.length, 0), "chars");
