import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const HOOK_NAME_RE = /^use[A-Z0-9]/;
const COMPONENT_OR_HOOK_NAME_RE = /^(?:[A-Z]|use[A-Z0-9])/;

function collectTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectTsxFiles(full));
    } else if (entry.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function getFunctionName(node: ts.Node): string | null {
  if (ts.isFunctionDeclaration(node) && node.name) {
    return node.name.text;
  }
  if (ts.isFunctionExpression(node) && node.name) {
    return node.name.text;
  }
  if (
    (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
    node.parent &&
    ts.isVariableDeclaration(node.parent) &&
    ts.isIdentifier(node.parent.name)
  ) {
    return node.parent.name.text;
  }
  return null;
}

function getDirectHookName(call: ts.CallExpression): string | null {
  const expr = call.expression;
  if (ts.isIdentifier(expr) && HOOK_NAME_RE.test(expr.text)) {
    return expr.text;
  }
  if (
    ts.isPropertyAccessExpression(expr) &&
    ts.isIdentifier(expr.expression) &&
    expr.expression.text === "React" &&
    HOOK_NAME_RE.test(expr.name.text)
  ) {
    return expr.name.text;
  }
  return null;
}

function findEarlyReturnEndInFn(fn: ts.FunctionLikeDeclaration): number {
  if (!fn.body || !ts.isBlock(fn.body)) return Number.POSITIVE_INFINITY;
  let earliest = Number.POSITIVE_INFINITY;

  function visitForEarlyReturn(node: ts.Node, underIf: boolean): void {
    if (
      node !== fn &&
      (ts.isFunctionDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isArrowFunction(node))
    ) {
      return;
    }
    if (ts.isReturnStatement(node) && underIf) {
      earliest = Math.min(earliest, node.getEnd());
      return;
    }
    const nextUnderIf = underIf || ts.isIfStatement(node);
    ts.forEachChild(node, (child) => visitForEarlyReturn(child, nextUnderIf));
  }

  visitForEarlyReturn(fn.body, false);
  return earliest;
}

function findHookViolationsInFile(filePath: string): string[] {
  const source = readFileSync(filePath, "utf8");
  const sf = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const relPath = relative(process.cwd(), filePath).replace(/\\/g, "/");
  const violations: string[] = [];

  function checkComponentOrHook(fn: ts.FunctionLikeDeclaration, fnName: string): void {
    if (!fn.body) return;
    const earlyReturnEnd = findEarlyReturnEndInFn(fn);

    function walk(node: ts.Node, ancestors: ts.Node[]): void {
      if (node !== fn) {
        if (
          ts.isFunctionDeclaration(node) ||
          ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node)
        ) {
          const innerName = getFunctionName(node);
          if (innerName && COMPONENT_OR_HOOK_NAME_RE.test(innerName)) {
            return; // Checked separately as its own component/hook
          }
        }
      }

      if (ts.isCallExpression(node)) {
        const hookName = getDirectHookName(node);
        if (hookName) {
          const line =
            sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          let reason: string | null = null;

          // Check enclosing ancestors strictly below fn
          for (let i = ancestors.length - 1; i >= 0; i--) {
            const anc = ancestors[i];
            if (anc === fn) break;

            if (
              ts.isIfStatement(anc) ||
              ts.isConditionalExpression(anc) ||
              ts.isForStatement(anc) ||
              ts.isForOfStatement(anc) ||
              ts.isForInStatement(anc) ||
              ts.isWhileStatement(anc) ||
              ts.isDoStatement(anc) ||
              ts.isTryStatement(anc)
            ) {
              reason = `conditional/loop/try (${ts.SyntaxKind[anc.kind]})`;
              break;
            }
            if (
              ts.isBinaryExpression(anc) &&
              (anc.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
                anc.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
                anc.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
            ) {
              reason = `logical operator (${anc.operatorToken.getText(sf)})`;
              break;
            }
            if (
              (ts.isArrowFunction(anc) || ts.isFunctionExpression(anc)) &&
              anc.parent &&
              ts.isCallExpression(anc.parent)
            ) {
              const innerName = getFunctionName(anc);
              if (!innerName || !COMPONENT_OR_HOOK_NAME_RE.test(innerName)) {
                reason = "inside callback argument to a call";
                break;
              }
            }
          }

          if (!reason && node.getStart(sf) > earlyReturnEnd) {
            reason = "called after an early conditional return";
          }

          if (reason) {
            violations.push(
              `${relPath}:${line} [${fnName}] ${hookName}: ${reason}`
            );
          }
        }
      }

      const nextAncestors = [...ancestors, node];
      ts.forEachChild(node, (child) => walk(child, nextAncestors));
    }

    walk(fn.body, [fn]);
  }

  function visitRoot(node: ts.Node): void {
    if (
      ts.isFunctionDeclaration(node) ||
      ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node)
    ) {
      const name = getFunctionName(node);
      if (name && COMPONENT_OR_HOOK_NAME_RE.test(name)) {
        checkComponentOrHook(node, name);
      }
    }
    ts.forEachChild(node, visitRoot);
  }

  visitRoot(sf);
  return violations;
}

describe("Phase 4 Fix — Rules of Hooks AST Check", () => {
  it("reports zero conditional, loop, callback, or post-early-return hook calls across src/components and src/app", () => {
    const roots = [
      join(process.cwd(), "src", "components"),
      join(process.cwd(), "src", "app"),
    ];
    const files = roots.flatMap(collectTsxFiles);
    expect(files.length).toBeGreaterThan(0);

    const violations = files.flatMap(findHookViolationsInFile);
    expect(violations).toEqual([]);
  });
});
