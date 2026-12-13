import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";

const root = process.cwd();
const pptxPath = path.join(root, "public", "buchempfehlung neu.pptx");
const outDir = path.join(root, "public", "buchvideo-v6");

async function main() {
  if (!fs.existsSync(pptxPath)) {
    throw new Error(`PPTX template not found at ${pptxPath}`);
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(path.join(outDir, "fonts"), { recursive: true });

  const buf = fs.readFileSync(pptxPath);
  const zip = await JSZip.loadAsync(buf);

  const mapping = [
    ["ppt/media/image1.png", "bg-slide1.png"],
    ["ppt/media/image2.png", "logo.png"],
    ["ppt/media/image3.png", "bg-content.png"],
  ];

  for (const [src, dest] of mapping) {
    const file = zip.files[src];
    if (!file) {
      throw new Error(`Missing ${src} inside ${pptxPath}`);
    }
    const data = await file.async("nodebuffer");
    const target = path.join(outDir, dest);
    fs.writeFileSync(target, data);
    console.log(`Extracted ${src} -> ${target} (${data.length} bytes)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
