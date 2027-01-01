/**
 * Writes one complete, paste-ready function per Bubble code box into dist/.
 * Bubble code boxes cannot import files, so each function carries the shared code it uses.
 *
 * Run: npm run build
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const actionsDir = path.join(root, "actions");
const DECLARATION_RE = /^(?:export )?(?:async )?(?:function|const) ([A-Za-z0-9_$]+)/;

/** Splits a module into its top-level declarations, in file order. */
function readDeclarations(file) {
  const source = fs.readFileSync(path.join(actionsDir, file), "utf8")
    .replace(/^import crypto from "node:crypto";$/m, 'const crypto = require("node:crypto");')
    .replace(/^import \{[^}]*\} from "\.\/shared\.js";$/m, "")
    .replace(/^export default .*$/m, "");
  if (/^import /m.test(source)) throw new Error(`${file}: this build does not know one of its imports`);

  const declarations = [];
  let comment = [];
  for (const line of source.split("\n")) {
    const name = line.match(DECLARATION_RE)?.[1];
    if (name) {
      declarations.push({ name, lines: [...comment, line.replace(/^export /, "")] });
      comment = [];
    } else if (/^(\/\*\*| \*|\/\/)/.test(line)) {
      comment.push(line);
    } else if (line.trim() && declarations.length) {
      declarations.at(-1).lines.push(line);
    } else if (!line.trim()) {
      if (!declarations.length) comment = [];
      else declarations.at(-1).lines.push(line);
    } else {
      throw new Error(`${file}: unexpected top-level code: ${line}`);
    }
  }
  return declarations.map(({ name, lines }) => ({ name, code: lines.join("\n").trimEnd() }));
}

/** Keeps only the declarations that `entry` needs, directly or through others. */
function pickNeeded(declarations, entry) {
  const byName = new Map(declarations.map((d) => [d.name, d]));
  if (!byName.has(entry)) throw new Error(`Function ${entry} was not found`);
  const needed = new Set();
  const visit = (name) => {
    if (needed.has(name)) return;
    needed.add(name);
    for (const word of byName.get(name).code.match(/[A-Za-z0-9_$]+/g)) {
      if (byName.has(word)) visit(word);
    }
  };
  visit(entry);
  return declarations.filter((d) => needed.has(d.name));
}

function completeFunction({ file, entry, args, isAsync = false, fields = null }) {
  const declarations = pickNeeded([...readDeclarations("shared.js"), ...readDeclarations(file)], entry);
  const parts = [`${isAsync ? "async " : ""}function(${args.join(", ")}) {`];
  const callArgs = [...args];
  if (fields) {
    // Bubble may stop and rerun a function while it loads a value, so read them all before doing anything.
    parts.push(`const inputs = {};\nfor (const name of ${JSON.stringify(fields)}) inputs[name] = properties[name];`);
    callArgs[callArgs.indexOf("properties")] = "inputs";
  }
  parts.push(...declarations.map((d) => d.code));
  parts.push(`${isAsync ? "return " : ""}${entry}(${callArgs.join(", ")});`, "}");
  return `${parts.join("\n\n")}\n`;
}

function entryName(file) {
  const source = fs.readFileSync(path.join(actionsDir, file), "utf8");
  return source.match(/^export default ([A-Za-z0-9_$]+);$/m)[1];
}

/** Returns every generated file as { "path/in/dist": "code" }. */
export function buildAll() {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "plugin.json"), "utf8"));
  const files = { "html_header.html": fs.readFileSync(path.join(root, manifest.html_header), "utf8") };

  for (const [name, action] of Object.entries(manifest.server_actions)) {
    const file = path.basename(action.module);
    files[`server_actions/${name}.js`] = completeFunction({
      file,
      entry: entryName(file),
      args: ["properties", "context"],
      isAsync: true,
    });
  }

  const element = manifest.elements.apiclay_client_app;
  const file = path.basename(element.module);
  const instanceArgs = ["instance", "properties", "context"];
  const elementFunctions = {
    initialize: { entry: "initialize", args: ["instance", "context"] },
    update: { entry: "update", args: instanceArgs, fields: Object.keys(element.fields) },
    call_route: { entry: "callRoute", args: instanceArgs, fields: Object.keys(element.actions.call_route.fields) },
    extract_url: { entry: "extractUrlClient", args: instanceArgs, fields: Object.keys(element.actions.extract_url.fields) },
  };
  for (const [name, spec] of Object.entries(elementFunctions)) {
    files[`elements/apiclay_client_app/${name}.js`] = completeFunction({ file, ...spec });
  }
  return files;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = buildAll();
  for (const [name, code] of Object.entries(files)) {
    const target = path.join(root, "dist", name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, code);
  }
  console.log(`Wrote ${Object.keys(files).length} files to dist/`);
}
