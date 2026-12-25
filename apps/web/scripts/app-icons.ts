// Draws design-system/assets/logo/the-office-icon-light.svg into the PNG icons the web app manifest
// and the iOS Home Screen use (`npm run app-icons -w apps/web`), in apps/web/public/icons/. The light
// icon, since they sit on the Light background.
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

// The manifest's background_color: Light --bg, which a script outside the app can't read as a token.
// oxlint-disable-next-line office/restricted-syntax
const LIGHT_BACKGROUND = "#F4F4F2";
const mark = readFileSync(
  fileURLToPath(
    new URL("../../../design-system/assets/logo/the-office-icon-light.svg", import.meta.url),
  ),
  "utf8",
);
const outputFolder = fileURLToPath(new URL("../public/icons/", import.meta.url));

interface AppIcon {
  fileName: string;
  size: number;
  /** The mark's share of the square; the rest is full-bleed Light background, or transparent when none is given. */
  markShare: number;
  background?: string;
}

const APP_ICONS: AppIcon[] = [
  { fileName: "icon-192.png", size: 192, markShare: 1 },
  { fileName: "icon-512.png", size: 512, markShare: 1 },
  { fileName: "icon-maskable-512.png", size: 512, markShare: 0.6, background: LIGHT_BACKGROUND },
  { fileName: "apple-touch-icon.png", size: 180, markShare: 0.7, background: LIGHT_BACKGROUND },
];

await mkdir(outputFolder, { recursive: true });
const browser = await chromium.launch();
try {
  for (const { fileName, size, markShare, background } of APP_ICONS) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    const markSize = Math.round(size * markShare);
    await page.setContent(
      `<style>html,body{margin:0;width:${size}px;height:${size}px;background:${background ?? "transparent"};display:grid;place-items:center}` +
        `body>svg{width:${markSize}px;height:${markSize}px}</style>${mark}`,
    );
    await page.screenshot({ path: `${outputFolder}${fileName}`, omitBackground: !background });
    await page.close();
  }
} finally {
  await browser.close();
}
