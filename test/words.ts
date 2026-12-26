/** Every Russian word group the interface can say, read from the sources. */
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";

const RUSSIAN = /[А-Яа-яЁё]/;
/** Files whose Russian is not said through tr(): prompts and
 * roles carry both languages side by side, and steps.ts only works while the interface is Russian. */
const OWN_WAY = new Set(["en.ts", "helper.ts", "router.ts", "steps.ts", "lang.ts", "labels.ts", "roles.ts"]);

export function words(root: string) {
  const said = new Set<string>();
  const forms = new Set<string>();
  /** Russian that no tr() or plural() covers, except in lists named here. */
  const bare: string[] = [];
  for (const file of readdirSync(root).filter((f) => /\.tsx?$/.test(f) && !OWN_WAY.has(f))) {
    const source = ts.createSourceFile(file, readFileSync(`${root}/${file}`, "utf8"), ts.ScriptTarget.Latest, true);
    const inFunction = (node: ts.Node) => {
      for (let p = node.parent; p; p = p.parent) if (ts.isFunctionLike(p)) return true;
      return false;
    };
    const walk = (node: ts.Node) => {
      if (ts.isCallExpression(node) && /^(tr|plural)$/.test(node.expression.getText())) {
        const plural = node.expression.getText() === "plural";
        node.arguments.forEach((arg, i) => {
          if (ts.isStringLiteral(arg) && RUSSIAN.test(arg.text)) {
            if (!plural) said.add(arg.text);
            else if (i === 1) forms.add(arg.text);
          } else walk(arg);
        });
        return;
      }
      const text = ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node) ? node.text : "";
      if (RUSSIAN.test(text)) {
        if (inFunction(node)) bare.push(`${file}: ${text.trim()}`);
        else said.add(text);
      }
      ts.forEachChild(node, walk);
    };
    walk(source);
  }
  return { said: [...said], forms: [...forms], bare };
}
