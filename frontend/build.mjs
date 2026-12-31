// Minifies the page into dist/, with a .gz copy of each file so nginx does not compress on every visit
import { build } from "esbuild";
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

await build({ entryPoints: ["src/app.js", "src/style.css"], outdir: "dist", bundle: true, minify: true, target: "es2022" });
copyFileSync("src/index.html", "dist/index.html");
for (const file of readdirSync("dist")) writeFileSync(`dist/${file}.gz`, gzipSync(readFileSync(`dist/${file}`), { level: 9 }));
