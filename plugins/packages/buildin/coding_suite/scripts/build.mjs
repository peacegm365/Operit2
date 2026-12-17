import { build } from "esbuild";
import { zipSync } from "fflate";
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
async function sources(directory) {
  const result = [];
  for (const entry of await readdir(path.join(root, directory), { withFileTypes: true })) {
    const name = directory + "/" + entry.name;
    if (entry.isDirectory()) result.push(...await sources(name));
    else if (entry.isFile()) result.push(name);
  }
  return result.sort();
}
/** Bundles shared imports into the exact executable entries declared by this package. */
export async function buildPackage() {
  const files = {};
  for (const name of ["main", "tools", "git-tools", "context-tools", "collaboration-tools"]) {
    const entry = "src/" + name + ".ts", source = await readFile(path.join(root, entry), "utf8");
    const metadata = source.match(/\/\* METADATA\s*([\s\S]*?)\*\//);
    if (name !== "main" && !metadata) throw new Error("Missing tool metadata: " + entry);
    const result = await build({ absWorkingDir: root, entryPoints: [entry], bundle: true, write: false, format: "cjs", platform: "neutral", target: "es2020", legalComments: "none", external: name === "main" ? ["./settings.ui.js", "./ui/*/index.ui.js"] : [], banner: metadata ? { js: metadata[0] } : undefined });
    if (result.outputFiles.length !== 1) throw new Error("Expected one executable bundle: " + entry);
    files["dist/" + name + ".js"] = result.outputFiles[0].contents;
  }
  for (const entry of (await sources("src")).filter(name => name.endsWith(".ui.ts"))) {
    const result = await build({ absWorkingDir: root, entryPoints: [entry], bundle: true, write: false, format: "cjs", platform: "neutral", target: "es2020", legalComments: "none" });
    if (result.outputFiles.length !== 1) throw new Error("Expected one Compose entry: " + entry);
    files[entry.replace(/^src\//, "dist/").replace(/\.ts$/, ".js")] = result.outputFiles[0].contents;
  }
  for (const name of ["manifest.json", "README.md", "tsconfig.json", "package.json", ...await sources("src"), ...await sources("scripts"), ...await sources("resources")]) files[name] = new Uint8Array(await readFile(path.join(root, name)));
  const manifest = JSON.parse(new TextDecoder().decode(files["manifest.json"]));
  for (const entry of [manifest.main, ...manifest.subpackages.map(item => item.entry)]) if (!files[entry]?.length) throw new Error("Missing manifest executable: " + entry);
  await mkdir(path.join(root, "dist"), { recursive: true });
  for (const [name, bytes] of Object.entries(files)) if (name.startsWith("dist/")) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), bytes);
  }
  await writeFile(path.join(root, "dist/coding_suite.toolpkg"), zipSync(files, { mtime: new Date(1980, 0, 1) }));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildPackage();
