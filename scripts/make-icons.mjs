// Usage: node scripts/make-icons.mjs (requires ImageMagick's convert).
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const logo = "shared/brand-assets/toad-logo.png";
const sizes = [16, 24, 32, 48, 64, 128, 256, 512];

function convert(args, output) {
  execFileSync("convert", [...args, `PNG32:${output}`], { cwd: root });
}

mkdirSync(new URL("../build/icons/", import.meta.url), { recursive: true });

convert([logo, "-sample", "96x96"], "shared/brand-assets/toad-mark.png");

for (const size of sizes) {
  const mark = Math.round(size * 0.875);
  convert([
    "-size", `${size}x${size}`, "xc:#292b1f",
    "(", logo, "-sample", `${mark}x${mark}`, ")",
    "-gravity", "center", "-composite",
  ], `build/icons/${size}x${size}.png`);
}

for (const [source, output] of [
  ["build/icons/512x512.png", "build/icon.png"],
  ["build/icons/32x32.png", "build/tray.png"],
  ["build/icons/32x32.png", "website/public/favicon.png"],
]) {
  copyFileSync(new URL(`../${source}`, import.meta.url), new URL(`../${output}`, import.meta.url));
}
