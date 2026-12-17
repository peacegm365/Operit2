import { build } from "esbuild";
import { zipSync } from "fflate";
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));

/** Collects editable package inputs so the archive retains all sources and resources. */
async function sources(directory) {
  const files = [];
  for (const entry of await readdir(path.join(root, directory), { withFileTypes: true })) {
    const name = directory + "/" + entry.name;
    if (entry.isDirectory()) files.push(...await sources(name));
    else if (entry.isFile()) files.push(name);
    else throw new Error("Unsupported package entry: " + name);
  }
  return files.sort();
}

/** Bundles the runtime entry and its separately loaded toolbox settings screen. */
export async function buildPackage() {
  const files = {};
  for (const [entry, output, external] of [
    ["src/main.ts", "dist/main.js", ["./settings.ui.js"]],
    ["src/settings.ui.ts", "dist/settings.ui.js", []],
  ]) {
    const result = await build({
      absWorkingDir: root,
      entryPoints: [entry],
      bundle: true,
      write: false,
      format: "cjs",
      platform: "neutral",
      target: "es2020",
      legalComments: "none",
      external,
    });
    if (result.outputFiles.length !== 1) throw new Error("Expected one bundle for " + entry);
    files[output] = result.outputFiles[0].contents;
  }

  for (const name of ["manifest.json", "package.json", "README.md", "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.json", ...await sources("src"), ...await sources("scripts"), ...await sources("resources")]) {
    files[name] = new Uint8Array(await readFile(path.join(root, name)));
  }

  const manifest = JSON.parse(new TextDecoder().decode(files["manifest.json"]));
  for (const entry of [manifest.main, "dist/settings.ui.js"]) {
    if (!(files[entry] instanceof Uint8Array) || files[entry].length === 0) {
      throw new Error("Missing package executable: " + entry);
    }
  }

  const archive = zipSync(files, { mtime: new Date(1980, 0, 1) });
  await mkdir(path.join(root, "dist"), { recursive: true });
  for (const [name, bytes] of Object.entries(files)) {
    if (!name.startsWith("dist/")) continue;
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), bytes);
  }
  await writeFile(path.join(root, "dist/cli_models.toolpkg"), archive);
  console.log("PACKED: cli_models.toolpkg");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildPackage();
