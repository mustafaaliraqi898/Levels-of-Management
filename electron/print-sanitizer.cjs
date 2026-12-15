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

/**
 * Sanitizes report HTML with DOMPurify and re-wraps it in a valid Standards-Mode
 * HTML5 document (<DOCTYPE html>, <html lang="ar" dir="rtl">, <meta charset="UTF-8">,
 * <head> for sanitized styles/links, and <body class="print-*">) so Chromium
 * print/printToPDF never falls into Quirks Mode or loses UTF-8/RTL context.
 */
function sanitizeAndWrapPrintHtml(htmlContent, options = {}) {
  const landscape = Boolean(options.landscape);
  const bodyClass = landscape ? 'print-landscape' : 'print-portrait';

  const sanitizedFragment = DOMPurify.sanitize(String(htmlContent || ''), printPurifyConfig);
  const fragment = JSDOM.fragment(sanitizedFragment);

  const headContainer = doc.createElement('div');
  const bodyContainer = doc.createElement('div');

  const children = Array.from(fragment.childNodes);
  for (const node of children) {
    const imported = doc.importNode(node, true);
    if (
      imported.nodeType === 1 &&
      (imported.tagName === 'STYLE' || imported.tagName === 'LINK')
    ) {
      headContainer.appendChild(imported);
    } else {
      bodyContainer.appendChild(imported);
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
  sanitizeAndWrapPrintHtml,
};
