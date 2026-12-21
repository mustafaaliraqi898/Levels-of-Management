const { JSDOM } = require('jsdom');
const createDOMPurify = require('dompurify');

const windowDom = new JSDOM('');
const doc = windowDom.window.document;
const DOMPurify = createDOMPurify(windowDom.window);

// Domain-specific DOMPurify configuration for school reports
const printPurifyConfig = {
  ALLOWED_TAGS: [
    'div', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
    'ul', 'ol', 'li', 'b', 'strong', 'i', 'em', 'u', 's', 'small',
    'img', 'style', 'link', 'canvas',
    'article', 'header', 'section', 'footer',
  ],
  ALLOWED_ATTR: [
    'style', 'class', 'id', 'dir', 'lang', 'width', 'height', 'src', 'alt',
    'cellpadding', 'cellspacing', 'border', 'colspan', 'rowspan', 'rel', 'href', 'type',
  ],
  FORBID_TAGS: ['form', 'iframe', 'object', 'embed', 'script', 'applet', 'base'],
  FORBID_ATTR: ['onerror', 'onclick', 'onload', 'onmouseover', 'onfocus', 'onblur'],
  FORCE_BODY: true,
};

const DATA_IMAGE_SRC_REGEX = /src\s*=\s*(["'])(data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+)\1/gi;

/**
 * Replaces repeated inline data:image/... URIs inside HTML with local relative
 * filenames and returns the deduplicated asset map so Electron Main writes each
 * unique image once into an isolated per-job temp directory and DOMPurify only
 * parses compact HTML.
 */
function extractDuplicateDataImagesToMap(htmlContent, options = {}) {
  const input = String(htmlContent || '');
  const minOccurrences = options.minOccurrences ?? 2;
  const minLength = options.minLength ?? 1024;
  const maxAssets = options.maxAssets ?? 64;

  // Count occurrences first without allocating copies
  const counts = new Map();
  DATA_IMAGE_SRC_REGEX.lastIndex = 0;
  let match;
  while ((match = DATA_IMAGE_SRC_REGEX.exec(input)) !== null) {
    const uri = match[2];
    if (uri.length < minLength) continue;
    counts.set(uri, (counts.get(uri) || 0) + 1);
  }

  const uriToFile = new Map();
  const assets = {};
  let nextIdx = 0;

  for (const [uri, count] of counts.entries()) {
    if (count < minOccurrences) continue;
    if (nextIdx >= maxAssets) break;
    const extMatch = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.exec(uri);
    const rawExt = extMatch ? extMatch[1].toLowerCase() : 'png';
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    const fileName = `sg_print_asset_${nextIdx}.${ext}`;
    uriToFile.set(uri, fileName);
    assets[fileName] = uri;
    nextIdx += 1;
  }

  if (uriToFile.size === 0) {
    return { html: input, assets, deduplicatedCount: 0, savedBytes: 0 };
  }

  let savedBytes = 0;
  DATA_IMAGE_SRC_REGEX.lastIndex = 0;
  const html = input.replace(DATA_IMAGE_SRC_REGEX, (full, quote, uri) => {
    const fileName = uriToFile.get(uri);
    if (!fileName) return full;
    savedBytes += Math.max(0, uri.length - fileName.length);
    return `src=${quote}${fileName}${quote}`;
  });

  return { html, assets, deduplicatedCount: uriToFile.size, savedBytes };
}

/**
 * Sanitizes report HTML with DOMPurify and re-wraps it in a valid Standards-Mode
 * HTML5 document (<DOCTYPE html>, <html lang="ar" dir="rtl">, <meta charset="UTF-8">,
 * <head> for sanitized styles/links, and <body class="print-*">) so Chromium
 * print/printToPDF never falls into Quirks Mode or loses UTF-8/RTL context.
 *
 * Uses RETURN_DOM_FRAGMENT for a single DOM parse + single serialization pass
 * instead of triple-parsing/deep-cloning large batch print documents.
 */
function sanitizeAndWrapPrintHtml(htmlContent, options = {}) {
  const landscape = Boolean(options.landscape);
  const bodyClass = landscape ? 'print-landscape' : 'print-portrait';

  const sanitizedFragment = DOMPurify.sanitize(String(htmlContent || ''), {
    ...printPurifyConfig,
    RETURN_DOM_FRAGMENT: true,
  });

  const headContainer = doc.createElement('div');
  const bodyContainer = doc.createElement('div');

  const children = Array.from(sanitizedFragment.childNodes);
  for (let i = 0; i < children.length; i += 1) {
    const node = children[i];
    if (
      node.nodeType === 1 &&
      (node.tagName === 'STYLE' || node.tagName === 'LINK')
    ) {
      headContainer.appendChild(node);
    } else {
      bodyContainer.appendChild(node);
    }
  }

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>تقرير مدرسي</title>
  ${headContainer.innerHTML}
</head>
<body class="${bodyClass}" dir="rtl">
  ${bodyContainer.innerHTML}
</body>
</html>`;
}

module.exports = {
  DOMPurify,
  printPurifyConfig,
  extractDuplicateDataImagesToMap,
  sanitizeAndWrapPrintHtml,
};
