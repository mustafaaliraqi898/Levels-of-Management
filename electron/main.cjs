const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require('electron');
const path = require('path');
// Give this app its own stable Windows data directory before loading database.cjs.
app.setName('SchoolGrades');
app.setPath('userData', path.join(app.getPath('appData'), 'SchoolGrades'));
const url = require('url');
const crypto = require('crypto');
const db = require('./database.cjs');
const smtpService = require('./smtp-service.cjs');
const resetService = require('./reset-service.cjs');
const fs = require('fs');
const sessionManager = require('./session-manager.cjs');
const { createLanTeacherServer } = require('./lan-teacher-server.cjs');
const { createLicenseManager } = require('./license-manager.cjs');
const { createUpdaterService } = require('./updater-service.cjs');

let lanTeacherServer = null;
let databaseIsReady = false;
let updaterService = null;
const pendingLicenseEvents = [];

function describeLicenseSecurityEvent(event) {
  switch (event.eventType) {
    case 'CLOCK_ROLLBACK_DETECTED':
    case 'CLOCK_ROLLBACK_ON_ACTIVATE':
      return `تم رصد إرجاع ساعة النظام إلى (${event.systemTime || 'غير محدد'}) قبل آخر وقت موثوق (${event.lastTrustedTime || 'غير محدد'}).`;
    case 'TRIAL_EXPIRED':
      return `انتهت صلاحية الترخيص التجريبي (${event.expiresAt || ''}).`;
    case 'TRIAL_ACTIVATED':
      return `تم تفعيل الترخيص التجريبي لمدة ${event.durationDays || ''} يوم حتى (${event.expiresAt || ''}).`;
    case 'PERMANENT_ACTIVATED':
      return 'تم تفعيل الترخيص الدائم للبرنامج على هذا الجهاز.';
    case 'TRIAL_FILE_TAMPERED':
    case 'TRIAL_EXPIRY_TAMPERED':
    case 'TRIAL_ANCHOR_MISMATCH':
    case 'TRIAL_LEDGER_CORRUPTED':
    case 'ANCHOR_TAMPERED':
    case 'LICENSE_FILE_CORRUPTED':
      return `تم رصد عدم تطابق أو تعديل غير مصرح به في بيانات الترخيص المحلية (${event.code || event.eventType}).`;
    default:
      return `حدث نظام الترخيص: ${event.eventType}`;
  }
}

async function flushLicenseSecurityEvents() {
  if (!databaseIsReady || pendingLicenseEvents.length === 0) return;
  const batch = pendingLicenseEvents.splice(0, pendingLicenseEvents.length);
  for (const event of batch) {
    try {
      await db.insertActivityLog({
        id: `lic-${Date.now()}-${crypto.randomUUID()}`,
        actorId: 'system-license',
        actorUsername: 'نظام الحماية والترخيص',
        actorRole: 'system',
        actionType: event.eventType === 'TRIAL_ACTIVATED' || event.eventType === 'PERMANENT_ACTIVATED' ? 'create' : 'update',
        sectionKey: 'settings',
        sectionLabel: 'إعدادات النظام',
        entityType: 'license',
        entityId: event.licenseId || 'license',
        entityName: 'ترخيص البرنامج',
        description: describeLicenseSecurityEvent(event),
        timestamp: event.timestamp || new Date().toISOString(),
        metadata: {
          code: event.code,
          licenseId: event.licenseId,
          expiresAt: event.expiresAt,
          durationDays: event.durationDays,
          systemTime: event.systemTime,
          lastTrustedTime: event.lastTrustedTime,
        },
      });
    } catch {
      // Do not fail application startup or licensing if log insert fails
    }
  }
}

const licenseManager = createLicenseManager(app.getPath('userData'), {
  // Production always uses the pinned Android-issued public key. Test/development
  // injection remains available without affecting packaged Windows installations.
  allowPublicKeyOverride: !app.isPackaged,
  ignoreEnvPublicKey: app.isPackaged,
  ignoreEnvPublicKeyPath: app.isPackaged,
  // Verify once per packaged app session; IPC authorization uses the cached result.
  cacheStatus: app.isPackaged,
  onSecurityEvent: (event) => {
    pendingLicenseEvents.push(event);
    if (pendingLicenseEvents.length > 50) pendingLicenseEvents.shift();
    void flushLicenseSecurityEvents();
  },
});

function stopLanTeacherServerIfRunning() {
  if (!lanTeacherServer) return Promise.resolve();
  const serverToClose = lanTeacherServer;
  lanTeacherServer = null;
  return serverToClose.close().catch((error) => console.warn('Teacher LAN server shutdown warning:', error));
}

let shutdownPromise = null;
let shutdownCompleted = false;

async function finalizeAppShutdown(reason = 'app-shutdown') {
  if (shutdownCompleted) return;
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    await stopLanTeacherServerIfRunning();
    if (databaseIsReady) {
      try {
        await db.closeAllTeacherGradeEntryPeriods(reason);
      } catch (err) {
        console.warn('Failed to close teacher grade entry periods on shutdown:', err);
      }
    }
    try {
      licenseManager.recordHeartbeat();
    } catch {}
    shutdownCompleted = true;
  })();
  return shutdownPromise;
}

function startLanTeacherServer() {
  if (!databaseIsReady || lanTeacherServer || !licenseManager.getStatus().activated) return;
  try {
    lanTeacherServer = createLanTeacherServer({
      db,
      appPath: app.getAppPath(),
      isLicenseValid: () => licenseManager.getStatus().activated,
      onGradeSaved: (change) => {
        if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
          mainWindow.webContents.send('teacher:grades-updated', change);
        }
      },
    });
    lanTeacherServer.server.on('listening', () => {
      const addresses = lanTeacherServer.getAddresses();
      console.log('Teacher portal listening on the school LAN:', addresses.map((item) => item.url).join(', ') || `port ${lanTeacherServer.port}`);
    });
  } catch (error) {
    console.error('Teacher LAN portal could not be started:', error);
    lanTeacherServer = null;
  }
}

const {
  sanitizeAndWrapPrintHtml,
  extractDuplicateDataImagesToMap,
} = require('./print-sanitizer.cjs');

let mainWindow = null;

async function handleInitDb() {
  try {
    await db.initDb();
    return { success: true };
  } catch (err) {
    console.error('Failed to initialize database:', err);
    return { success: false, error: err.message };
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#020617', // Dark slate 950
    title: 'نظام إدارة الدرجات المدرسية',
    icon: path.join(__dirname, '../public/icon.ico'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: false,
    },
  });

  // Load from local build or local dev server
  const isDev = !app.isPackaged;
  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Security: Prevent unauthorized navigation and handle external links
  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    try {
      const parsed = new URL(navigationUrl);
      if (!app.isPackaged) {
        if (parsed.protocol === 'http:' && parsed.hostname === 'localhost' && parsed.port === '3000') return;
      } else {
        if (parsed.protocol === 'file:') return;
      }
    } catch {}
    event.preventDefault();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url: openUrl }) => {
    if (openUrl.startsWith('http://') || openUrl.startsWith('https://')) {
      shell.openExternal(openUrl);
    }
    return { action: 'deny' };
  });

  // Remove standard English menu for a clean custom dark native feel
  Menu.setApplicationMenu(null);

  const webContentsId = mainWindow.webContents.id;
  mainWindow.on('closed', () => {
    sessionManager.handleWindowClosed(webContentsId);
    mainWindow = null;
  });
}

// Session and Authorization logic moved to session-manager.cjs
const { validateSender, requireAuth, requireAdminRole } = sessionManager;

app.whenReady().then(async () => {
  // Complete the only full license/device-identity verification for this session
  // before initializing the UI. Later checks reuse the in-memory verified result.
  licenseManager.getStatus();

  let databaseReady = await handleInitDb();
  databaseIsReady = databaseReady.success;

  updaterService = createUpdaterService({
    db,
    app,
    userDataPath: app.getPath('userData'),
    onStatusChanged: (state) => {
      if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
        mainWindow.webContents.send('updater:status-changed', state);
      }
    },
    stopBackgroundServicesBeforeInstall: async () => {
      await finalizeAppShutdown('updater-install-shutdown');
    },
  });

  const healthCheck = await updaterService.runStartupHealthCheck({
    dbInitError: databaseReady.success ? null : databaseReady.error,
  });
  if (!databaseIsReady && healthCheck && healthCheck.status === 'recovered') {
    databaseReady = await handleInitDb();
    databaseIsReady = databaseReady.success;
  }

  if (databaseIsReady) {
    try {
      await db.closeAllTeacherGradeEntryPeriods('system-startup');
    } catch (err) {
      console.warn('Failed to ensure closed teacher grade entry periods on startup:', err);
    }
  }

  await flushLicenseSecurityEvents();
  startLanTeacherServer();

  const { registerIpcHandlers } = require('./ipc-handlers.cjs');
  registerIpcHandlers(ipcMain, { 
    app, mainWindow, db, smtpService, resetService, 
    sessionManager, validateSender, requireAuth, 
    requireAdminRole, handleInitDb, lanTeacherServer, getLanTeacherServer: () => lanTeacherServer, licenseManager,
    onLicenseActivated: () => {
      startLanTeacherServer();
      void flushLicenseSecurityEvents();
    },
    updaterService,
  });


  // Print & PDF Export Services
  ipcMain.handle('print:getPrinters', async (event) => {
    requireAuth(event);
    licenseManager.assertActivated();
    if (!mainWindow || !mainWindow.webContents) return [];
    try {
      const printers = await mainWindow.webContents.getPrintersAsync();
      return printers.map((p) => ({
        name: p.name,
        displayName: p.displayName || p.name,
        description: p.description || '',
        isDefault: Boolean(p.isDefault),
        status: p.status,
      }));
    } catch (err) {
      console.error('Failed to get printers:', err);
      return [];
    }
  });

  let cachedBundledZahraFontCss = null;
  function getBundledZahraFontStyleTag() {
    if (cachedBundledZahraFontCss !== null) return cachedBundledZahraFontCss;
    try {
      const fontsDir = path.join(__dirname, '../public/fonts');
      const regularPath = path.join(fontsDir, 'ArbFONTS-18618-zahra.arabic.otf');
      const boldPath = path.join(fontsDir, 'ArbFONTS-18617-zahra.arabic.bold.otf');
      if (fs.existsSync(regularPath) && fs.existsSync(boldPath)) {
        const regularB64 = fs.readFileSync(regularPath).toString('base64');
        const boldB64 = fs.readFileSync(boldPath).toString('base64');
        cachedBundledZahraFontCss = `<style data-electron-bundled-fonts="zahra-arabic">
@font-face {
  font-family: 'Zahra Arabic';
  src: url("data:font/opentype;base64,${regularB64}") format("opentype");
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'Zahra Arabic';
  src: url("data:font/opentype;base64,${boldB64}") format("opentype");
  font-weight: 700;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'Zahra Arabic Bold';
  src: url("data:font/opentype;base64,${boldB64}") format("opentype");
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}
</style>`;
      } else {
        cachedBundledZahraFontCss = '';
      }
    } catch (fontErr) {
      console.warn('Could not load bundled Zahra Arabic fonts for print window:', fontErr);
      cachedBundledZahraFontCss = '';
    }
    return cachedBundledZahraFontCss;
  }

  const SAFE_PRINT_ASSET_NAME_RE = /^[a-zA-Z0-9_-]+\.(png|jpe?g|webp|gif)$/;
  const SAFE_PRINT_ASSET_DATA_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/;

  async function cleanupTempPrintWindow(win) {
    if (!win) return;
    const tempJobDir = win._tempJobDir;
    const tempFile = win._tempHtmlFile;
    if (!win.isDestroyed()) {
      win.destroy();
    }
    if (tempJobDir) {
      await fs.promises.rm(tempJobDir, { recursive: true, force: true }).catch(() => {});
    } else if (tempFile) {
      await fs.promises.unlink(tempFile).catch(() => {});
    }
  }

  async function renderHtmlToPrintWindow(
    htmlContent,
    landscape,
    showForSystemDialog = false,
    windowOptions = {}
  ) {
    if (!htmlContent || typeof htmlContent !== 'string') {
      throw new Error('محتوى المستند المراد طباعته غير متاح.');
    }

    // Extract repeated data:image/... URIs into local asset references BEFORE
    // checking HTML size or running DOMPurify so large batches stay fast and compact.
    const dedup = extractDuplicateDataImagesToMap(htmlContent);
    const compactHtml = dedup.html;

    if (compactHtml.length > 15 * 1024 * 1024) {
      throw new Error('حجم مستند الطباعة كبير جداً ويشكل خطراً على ذاكرة التطبيق.');
    }

    // Merge renderer-supplied deduplicated assets with any extracted inline duplicates
    const combinedAssets = { ...dedup.assets };
    if (windowOptions.assets && typeof windowOptions.assets === 'object') {
      const entries = Object.entries(windowOptions.assets);
      for (let i = 0; i < entries.length && Object.keys(combinedAssets).length < 64; i += 1) {
        const [name, dataUri] = entries[i];
        if (
          typeof name === 'string' &&
          SAFE_PRINT_ASSET_NAME_RE.test(name) &&
          typeof dataUri === 'string' &&
          SAFE_PRINT_ASSET_DATA_RE.test(dataUri)
        ) {
          combinedAssets[name] = dataUri;
        }
      }
    }

    const alreadyHasEmbeddedZahra =
      compactHtml.includes("Zahra Arabic") && compactHtml.includes("data:font/opentype;base64,");
    const bundledFontStyle = alreadyHasEmbeddedZahra ? '' : getBundledZahraFontStyleTag();
    const htmlWithBundledFonts = bundledFontStyle
      ? compactHtml.includes('</head>')
        ? compactHtml.replace('</head>', `${bundledFontStyle}\n</head>`)
        : `${bundledFontStyle}\n${compactHtml}`
      : compactHtml;

    // Robust HTML sanitization using DOMPurify while preserving valid HTML5 document structure
    const sanitizedHtml = sanitizeAndWrapPrintHtml(htmlWithBundledFonts, {
      landscape: Boolean(landscape),
    });

    const printWin = new BrowserWindow({
      // Windows print preview may not render for a fully hidden Electron window.
      // Keep the isolated document visible (without stealing focus) only for the native system dialog.
      show: false,
      width: windowOptions.width || (landscape ? 1400 : 1000),
      height: windowOptions.height || (landscape ? 1000 : 1400),
      useContentSize: Boolean(windowOptions.useContentSize),
      enableLargerThanScreen: Boolean(windowOptions.enableLargerThanScreen),
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
      },
    });

    // Prevent navigation and opening popups in print window
    printWin.webContents.on('will-navigate', (e) => e.preventDefault());
    printWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    let tempJobDir = null;
    let tempHtmlFile = null;
    try {
      const tempBase = app.getPath('temp');
      tempJobDir = await fs.promises.mkdtemp(path.join(tempBase, 'sg_print_'));

      // Write deduplicated image assets once into the isolated job directory
      let totalAssetBytes = 0;
      const maxTotalAssetBytes = 40 * 1024 * 1024;
      for (const [assetName, dataUri] of Object.entries(combinedAssets)) {
        if (!SAFE_PRINT_ASSET_NAME_RE.test(assetName)) continue;
        const m = SAFE_PRINT_ASSET_DATA_RE.exec(dataUri);
        if (!m) continue;
        const buf = Buffer.from(m[2], 'base64');
        totalAssetBytes += buf.length;
        if (totalAssetBytes > maxTotalAssetBytes) {
          throw new Error('تجاوزت صور مستند الطباعة الحد الأقصى المسموح للذاكرة.');
        }
        await fs.promises.writeFile(path.join(tempJobDir, assetName), buf);
      }

      const uniqueSuffix = crypto.randomBytes(8).toString('hex');
      tempHtmlFile = path.join(tempJobDir, `print_doc_${Date.now()}_${uniqueSuffix}.html`);
      await fs.promises.writeFile(tempHtmlFile, sanitizedHtml, 'utf8');

      const fileUrl = url.pathToFileURL(tempHtmlFile).href;
      await printWin.loadURL(fileUrl);
    } catch (loadErr) {
      console.error('Failed to write or load isolated HTML in print window:', loadErr);
      if (tempJobDir) {
        await fs.promises.rm(tempJobDir, { recursive: true, force: true }).catch(() => {});
      }
      if (!printWin.isDestroyed()) printWin.destroy();
      throw loadErr;
    }

    printWin._tempJobDir = tempJobDir;
    printWin._tempHtmlFile = tempHtmlFile;

    // Wait until document, fonts (with offline-safe timeout), and images are decoded
    try {
      await printWin.webContents.executeJavaScript(`
        new Promise((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          const safetyTimer = setTimeout(finish, 4500);

          const waitForResources = () => {
            const fontReady = document.fonts && document.fonts.ready
              ? Promise.race([
                  document.fonts.ready.catch(() => {}),
                  new Promise((res) => setTimeout(res, 1500)),
                ])
              : Promise.resolve();

            const imgPromises = Array.from(document.images).map((img) => {
              if (img.complete && img.naturalWidth > 0) {
                if ('decode' in img && typeof img.decode === 'function') {
                  return img.decode().catch(() => {});
                }
                return Promise.resolve();
              }
              return new Promise((res) => {
                img.addEventListener('load', res, { once: true });
                img.addEventListener('error', res, { once: true });
                setTimeout(res, 2500);
              });
            });

            Promise.all([fontReady, Promise.all(imgPromises)]).then(() => {
              const raf = typeof requestAnimationFrame === 'function'
                ? (cb) => requestAnimationFrame(cb)
                : (cb) => cb();
              raf(() => {
                setTimeout(() => {
                  clearTimeout(safetyTimer);
                  finish();
                }, 180);
              });
            });
          };

          if (document.readyState === 'complete' || document.readyState === 'interactive') {
            waitForResources();
          } else {
            window.addEventListener('load', waitForResources, { once: true });
          }
        });
      `);
    } catch (e) {
      console.warn('Wait for fonts/images in printWin warning:', e);
    }

    if (showForSystemDialog && !printWin.isDestroyed()) {
      // The native Windows print dialog needs a visible document surface to render its preview.
      // showInactive keeps the application dialog in front while leaving the print content available.
      printWin.showInactive();
    }

    return printWin;
  }

  ipcMain.handle('print:printDocument', async (event, options = {}) => {
    requireAuth(event);
    licenseManager.assertActivated();
    if (!mainWindow || !mainWindow.webContents) {
      return { success: false, error: 'النافذة الرئيسية غير متاحة' };
    }

    const printOpts = {
      silent: Boolean(options.silent),
      printBackground: options.printBackground !== false,
      deviceName: options.deviceName || '',
      color: options.color !== false,
      landscape: Boolean(options.landscape),
      margins: options.margins || { marginType: 'printableArea' },
      copies: options.copies || 1,
      pageSize: options.pageSize || 'A4',
    };

    let targetWebContents = mainWindow.webContents;
    let tempWin = null;

    try {
      if (options.html) {
        tempWin = await renderHtmlToPrintWindow(
          options.html,
          Boolean(options.landscape),
          !printOpts.silent,
          { assets: options.assets }
        );
        targetWebContents = tempWin.webContents;
      }

      return await new Promise((resolve) => {
        targetWebContents.print(printOpts, (success, failureReason) => {
          if (!success) {
            console.error('Print failed:', failureReason);
            resolve({
              success: false,
              error: failureReason || 'فشلت عملية إرسال أمر الطباعة إلى الطابعة المحددة أو ألغيت من المستخدم.',
            });
          } else {
            resolve({ success: true });
          }
        });
      });
    } catch (err) {
      console.error('Print failed with error:', err);
      return { success: false, error: err.message || 'حدث خطأ غير متوقع أثناء الطباعة' };
    } finally {
      await cleanupTempPrintWindow(tempWin);
    }
  });

  ipcMain.handle('print:savePdf', async (event, options = {}) => {
    requireAuth(event);
    licenseManager.assertActivated();
    if (!mainWindow || !mainWindow.webContents) {
      return { success: false, error: 'النافذة الرئيسية غير متاحة' };
    }

    const defaultTitle = options.title || 'تقرير_مدرسي';
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'حفظ التقرير كملف PDF',
      defaultPath: `${defaultTitle}.pdf`,
      filters: [{ name: 'مستندات PDF (*.pdf)', extensions: ['pdf'] }],
    });

    if (canceled || !filePath) {
      return { success: false, canceled: true };
    }

    let targetWebContents = mainWindow.webContents;
    let tempWin = null;

    try {
      if (options.html) {
        tempWin = await renderHtmlToPrintWindow(options.html, Boolean(options.landscape), false, {
          assets: options.assets,
        });
        targetWebContents = tempWin.webContents;
      }

      const pdfBuffer = await targetWebContents.printToPDF({
        landscape: Boolean(options.landscape),
        printBackground: options.printBackground !== false,
        pageSize: options.pageSize || 'A4',
        preferCSSPageSize: true,
        ...(options.margins ? { margins: options.margins } : {}),
      });

      if (!pdfBuffer || pdfBuffer.length === 0) {
        return { success: false, error: 'تعذر توليد بيانات PDF من المستند المطبوع (ملف فارغ)' };
      }

      await fs.promises.writeFile(filePath, pdfBuffer);
      return { success: true, filePath };
    } catch (err) {
      console.error('Failed to generate or save PDF:', err);
      return { success: false, error: err.message || 'حدث خطأ أثناء تصدير وحفظ ملف PDF' };
    } finally {
      await cleanupTempPrintWindow(tempWin);
    }
  });

  ipcMain.handle('print:saveImages', async (event, options = {}) => {
    requireAuth(event);
    licenseManager.assertActivated();
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) {
      return { success: false, error: 'النافذة الرئيسية غير متاحة' };
    }
    const hasIndexPages = typeof options.html === 'string' && options.html.includes('index-print-page');
    const hasHonorPages = typeof options.html === 'string' && options.html.includes('honor-print-page');
    if (!hasIndexPages && !hasHonorPages) {
      return { success: false, error: 'محتوى صفحات المعاينة غير متاح للتصدير كصور.' };
    }

    const folderResult = await dialog.showOpenDialog(mainWindow, {
      title: hasHonorPages ? 'اختيار مجلد حفظ صور لوحة المتفوقين' : 'اختيار مجلد حفظ صور الفهرست',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (folderResult.canceled || !folderResult.filePaths?.[0]) {
      return { success: false, canceled: true };
    }

    const pageSelector = hasHonorPages ? '.honor-print-page' : '.index-print-page';
    let imageWindow = null;
    try {
      imageWindow = await renderHtmlToPrintWindow(options.html, false, false, {
        enableLargerThanScreen: true,
        useContentSize: true,
        width: 900,
        height: 1250,
        assets: options.assets,
      });

      const pageMeta = await imageWindow.webContents.executeJavaScript(`
        (() => {
          const styleEl = document.createElement('style');
          styleEl.textContent = 'html, body { scrollbar-width: none !important; } html::-webkit-scrollbar, body::-webkit-scrollbar { display: none !important; }';
          document.head.appendChild(styleEl);

          const pages = Array.from(document.querySelectorAll('${pageSelector}')).filter(
            (el) => !el.closest('.no-print') && !el.hasAttribute('data-measure-page')
          );
          if (!pages.length) {
            return { count: 0, maxWidth: 0, maxHeight: 0 };
          }
          let maxWidth = 0;
          let maxHeight = 0;
          for (const page of pages) {
            const rect = page.getBoundingClientRect();
            maxWidth = Math.max(maxWidth, Math.ceil(rect.width));
            maxHeight = Math.max(maxHeight, Math.ceil(rect.height));
          }
          document.body.style.paddingBottom = (maxHeight + 120) + 'px';
          return { count: pages.length, maxWidth, maxHeight };
        })()
      `);

      if (!pageMeta.count) {
        throw new Error(hasHonorPages ? 'لم يتم العثور على صفحات لوحة المتفوقين داخل المستند.' : 'لم يتم العثور على صفحات الفهرست داخل المستند.');
      }

      const targetWidth = Math.max(900, pageMeta.maxWidth + 40);
      const targetHeight = Math.max(1250, pageMeta.maxHeight + 40);
      imageWindow.setContentSize(targetWidth, targetHeight);
      await imageWindow.webContents.executeJavaScript(`
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      `);

      const folderPath = folderResult.filePaths[0];
      const defaultTitle = hasHonorPages ? 'لوحة_المتفوقين' : 'فهرست_الطلبة';
      const safeTitle = String(options.title || defaultTitle).replace(/[\\/:*?"<>|]/g, '_').trim();
      const savedFiles = [];

      for (let index = 0; index < pageMeta.count; index += 1) {
        const rect = await imageWindow.webContents.executeJavaScript(`
          (async () => {
            const pages = Array.from(document.querySelectorAll('${pageSelector}')).filter(
              (el) => !el.closest('.no-print') && !el.hasAttribute('data-measure-page')
            );
            const target = pages[${index}];
            if (!target) return null;
            const before = target.getBoundingClientRect();
            window.scrollTo({
              left: 0,
              top: Math.max(0, Math.floor(before.top + window.scrollY)),
              behavior: 'instant'
            });
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const after = target.getBoundingClientRect();
            return {
              x: Math.max(0, Math.round(after.left)),
              y: Math.max(0, Math.round(after.top)),
              width: Math.round(after.width),
              height: Math.round(after.height),
            };
          })()
        `);

        if (!rect || rect.width <= 0 || rect.height <= 0) {
          throw new Error(`تعذر تحديد أبعاد الصفحة ${index + 1} داخل المستند.`);
        }

        const capture = await imageWindow.webContents.capturePage({
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
        });
        if (capture.isEmpty() || capture.getSize().width <= 0 || capture.getSize().height <= 0) {
          throw new Error(`تعذر التقاط الصفحة ${index + 1} كصورة.`);
        }
        const outputPath = path.join(folderPath, `${safeTitle}_صفحة_${String(index + 1).padStart(2, '0')}.png`);
        await fs.promises.writeFile(outputPath, capture.toPNG());
        savedFiles.push(outputPath);
      }
      return { success: true, files: savedFiles };
    } catch (err) {
      console.error('Failed to export print preview pages as images:', err);
      return { success: false, error: err.message || 'فشل تصدير الصفحات كصور.' };
    } finally {
      await cleanupTempPrintWindow(imageWindow);
    }
  });

  createWindow();

  let isQuitting = false;

  app.on('before-quit', (e) => {
    isQuitting = true;
    if (shutdownCompleted) return;
    e.preventDefault();
    void finalizeAppShutdown('app-before-quit')
      .finally(() => {
        app.quit();
      });
  });

  process.once('SIGINT', () => {
    isQuitting = true;
    void finalizeAppShutdown('process-sigint').finally(() => app.exit(0));
  });

  process.once('SIGTERM', () => {
    isQuitting = true;
    void finalizeAppShutdown('process-sigterm').finally(() => app.exit(0));
  });

  mainWindow.on('close', async (e) => {
    if (isQuitting) return;

    e.preventDefault();
    try {
      await finalizeAppShutdown('window-close');
      // Trigger backup on exit after grade entry period is closed & LAN portal stopped
      console.log('Starting automated backup before exit...');
      await db.createBackup();
      console.log('Automated backup completed.');
    } catch (err) {
      console.error('Automated backup failed on exit:', err);
    } finally {
      isQuitting = true;
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
