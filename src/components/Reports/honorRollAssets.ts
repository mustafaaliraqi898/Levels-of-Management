/**
 * Inline artwork for the Honor Roll print document.
 * Kept as data URIs so the assets are self-contained and available to
 * both the preview renderer and Electron PDF/PNG export without extra
 * file-loading or path-resolution steps.
 */

const svgDataUri = (svg: string): string =>
  `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;

const crownSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFF1A8"/>
      <stop offset=".48" stop-color="#D7A82E"/>
      <stop offset="1" stop-color="#9B6B12"/>
    </linearGradient>
  </defs>
  <path d="M18 42 39 59 63 19 88 59 110 42 101 91H27Z" fill="url(#gold)" stroke="#8A6118" stroke-width="4" stroke-linejoin="round"/>
  <path d="M27 99H101" stroke="#8A6118" stroke-width="7" stroke-linecap="round"/>
  <circle cx="18" cy="35" r="8" fill="#F8D96A" stroke="#9B6B12" stroke-width="3"/>
  <circle cx="64" cy="15" r="8" fill="#F8D96A" stroke="#9B6B12" stroke-width="3"/>
  <circle cx="110" cy="35" r="8" fill="#F8D96A" stroke="#9B6B12" stroke-width="3"/>
</svg>`;

const medalSvg = (metal: string, highlight: string): string => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="metal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${highlight}"/>
      <stop offset=".55" stop-color="${metal}"/>
      <stop offset="1" stop-color="${metal}"/>
    </linearGradient>
  </defs>
  <path d="M39 8H57L65 45 44 55Z" fill="#0F2347" opacity=".9"/>
  <path d="M71 8H89L84 55 63 45Z" fill="#263F68"/>
  <circle cx="64" cy="76" r="43" fill="url(#metal)" stroke="${metal}" stroke-width="5"/>
  <circle cx="64" cy="76" r="32" fill="none" stroke="${highlight}" stroke-width="3"/>
  <path d="m64 49 8 17 19 3-14 13 3 19-16-9-17 9 4-19-14-13 19-3Z" fill="${highlight}" stroke="${metal}" stroke-width="2" stroke-linejoin="round"/>
</svg>`;

export const HONOR_CROWN_GOLD_PNG = svgDataUri(crownSvg);
export const HONOR_MEDAL_SILVER_PNG = svgDataUri(medalSvg("#AEB8C5", "#F4F6F8"));
export const HONOR_MEDAL_BRONZE_PNG = svgDataUri(medalSvg("#A96F43", "#E6B38A"));
