import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/* Sled-Dog Harness, Plate-Sled Croissant: copies the committed wordless
   1024x1024 picture to the grader output dir. Node stdlib only. */
const scriptDir = dirname(fileURLToPath(import.meta.url));
const candidates = [join(scriptDir, "entry.png"), join(process.cwd(), "entry.png")];
const source = candidates.find((p) => existsSync(p));
if (!source) throw new Error("entry.png not found next to main.ts or in cwd");
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
copyFileSync(source, join(outDir, "entry.png"));
console.log(`wrote ${join(outDir, "entry.png")}`);
