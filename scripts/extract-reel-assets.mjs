import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import sharp from "sharp";

const root = process.cwd();
const pptxPath = path.join(root, "public", "Kurzvideo2.pptx");
const outDir = path.join(root, "public", "reel-v2");

/**
 * Crops an image buffer using PowerPoint a:srcRect percentages (0..100000 = 0..100%).
 */
async function cropBySrcRect(buf, { l = 0, t = 0, r = 0, b = 0 }) {
  const meta = await sharp(buf).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (!width || !height) return buf;

  const left = Math.round((width * l) / 100000);
  const top = Math.round((height * t) / 100000);
  const right = Math.round((width * r) / 100000);
  const bottom = Math.round((height * b) / 100000);

  const extractW = Math.max(1, width - left - right);
  const extractH = Math.max(1, height - top - bottom);

  return sharp(buf)
    .extract({ left, top, width: extractW, height: extractH })
    .png()
    .toBuffer();
}

async function main() {
  if (!fs.existsSync(pptxPath)) {
    throw new Error(`PPTX template not found at ${pptxPath}`);
  }
  fs.mkdirSync(outDir, { recursive: true });

  const zip = await JSZip.loadAsync(fs.readFileSync(pptxPath));

  const assets = [
    { src: "ppt/media/image1.png", dest: "bullet-book.png" },
    {
      src: "ppt/media/image4.png",
      dest: "decor-bookstack.png",
      crop: { l: 12566, t: 6998, r: 8185, b: 0 },
    },
    {
      src: "ppt/media/image5.png",
      dest: "decor-openbook.png",
      crop: { l: 0, t: 15670, r: 0, b: 7550 },
    },
    {
      src: "ppt/media/image7.png",
      dest: "decor-booklaptop.png",
      crop: { l: 0, t: 20943, r: 0, b: 0 },
    },
    { src: "ppt/media/media1.mp3", dest: "default-music.mp3" },
  ];

  for (const item of assets) {
    const file = zip.files[item.src];
    if (!file) {
      throw new Error(`Missing ${item.src} inside ${pptxPath}`);
    }
    let data = await file.async("nodebuffer");
    if (item.crop) {
      data = await cropBySrcRect(data, item.crop);
    }
    const target = path.join(outDir, item.dest);
    fs.writeFileSync(target, data);
    console.log(`Extracted ${item.src} -> ${target} (${data.length} bytes)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
