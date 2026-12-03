import ts from 'typescript';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveTranslationKey } from '../packages/i18n/index.ts';

// Static UI text only. Runtime user content is deliberately outside this audit.
const issues = [];
const technical = new Set(['OTKr','OTK','otkr','r','O','B','I','H','U','XXXXXX','email@address.com','px','Digest:','GPS','vs']);
const meaningful = value => /\p{L}/u.test(value) && !technical.has(value.trim());
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { walk(path); continue; }
    if (!path.endsWith('.tsx')) continue;
    const native = path.startsWith('mobile/');
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const add = (node, text, kind) => { if (meaningful(text)) issues.push({ path, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, kind, text: text.trim() }); };
    const visit = node => {
      if (ts.isJsxText(node)) add(node, node.text, 'jsx');
      if (ts.isJsxAttribute(node) && ['placeholder','aria-label','accessibilityLabel','accessibilityHint','title'].includes(node.name.getText(source)) && node.initializer && ts.isStringLiteral(node.initializer)) add(node, node.initializer.text, 'attribute');
      const inspectBranches = value => {
        if (!value) return;
        if (ts.isStringLiteral(value)) add(value, value.text, 'dynamic-ui');
        if (ts.isConditionalExpression(value)) { inspectBranches(value.whenTrue); inspectBranches(value.whenFalse); }
      };
      if (ts.isJsxExpression(node) && ts.isJsxElement(node.parent)) inspectBranches(node.expression);
      if (ts.isJsxAttribute(node) && ['placeholder','aria-label','accessibilityLabel','title'].includes(node.name.getText(source)) && ts.isJsxExpression(node.initializer)) inspectBranches(node.initializer.expression);
      if (ts.isCallExpression(node) && ((native && node.expression.getText(source) === 't') || node.expression.getText(source) === 'ui')) {
        const literals = value => {
          if (!value) return;
          if (ts.isStringLiteral(value) && !resolveTranslationKey(value.text)) add(value, value.text, 'unresolved-translation');
          if (ts.isConditionalExpression(value)) { literals(value.whenTrue); literals(value.whenFalse); }
        };
        literals(node.arguments[0]);
      }
      if (ts.isCallExpression(node) && ['alert','confirm','Alert.alert'].includes(node.expression.getText(source))) {
        for (const value of node.arguments.slice(0, 2)) if (ts.isStringLiteral(value)) add(value, value.text, 'dialog');
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
}
for (const dir of ['mobile/app', 'mobile/components', 'src/app', 'src/components']) {
  if (existsSync(dir)) walk(dir);
}
if (process.env.OTKR_I18N_AUDIT_OUTPUT) writeFileSync(process.env.OTKR_I18N_AUDIT_OUTPUT, JSON.stringify(issues, null, 2) + '\n');
console.log(JSON.stringify(issues, null, 2));
if (process.argv.includes('--check') && issues.length) process.exitCode = 1;
