const { dialog, shell } = require('electron');
const QRCode = require('qrcode');

function registerIpcHandlers(ipcMain, dependencies) {
  const { 
    app, mainWindow, db, smtpService, resetService, 
    sessionManager, validateSender, requireAuth, 
    requireAdminRole, handleInitDb, lanTeacherServer, getLanTeacherServer, licenseManager, onLicenseActivated,
    updaterService
  } = dependencies;

  const assertLicense = () => {
    if (licenseManager && typeof licenseManager.assertActivated === 'function') {
      licenseManager.assertActivated();
    }
  };

  ipcMain.handle('license:getStatus', (event) => {
    if (!validateSender(event)) return { activated: false, deviceCode: '' };
    return licenseManager.getStatus();
  });

  ipcMain.handle('license:activate', (event, serial) => {
    if (!validateSender(event)) return { activated: false, error: 'Unauthorized origin' };
    if (typeof serial !== 'string' || serial.length > 12000) return { activated: false, error: 'السيريال غير صالح.' };
    try {
      const status = licenseManager.activate(serial);
      if (status.activated && typeof onLicenseActivated === 'function') onLicenseActivated();
      return status;
    }
    catch (error) {
      return {
        activated: false,
        errorCode: error.code || 'ACTIVATION_FAILED',
        error: error.message || 'فشل التفعيل.'
      };
    }
  });

  ipcMain.handle('auth:createTeacherAccount', async (event, data) => {
    requireAdminRole(event);
    assertLicense();
    return db.createTeacherAccount(data);
  });

  ipcMain.handle('teacher:openHotspotSettings', async (event) => {
    requireAdminRole(event);
    assertLicense();
    if (process.platform !== 'win32') return { success: false, error: 'إعدادات نقطة الاتصال التلقائية متاحة على Windows فقط.' };
    try {
      await shell.openExternal('ms-settings:network-mobilehotspot');
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message || 'تعذر فتح إعدادات نقطة الاتصال.' };
    }
  });

  ipcMain.handle('teacher:getLanStatus', async (event) => {
    requireAdminRole(event);
    assertLicense();
    const activeServer = typeof getLanTeacherServer === 'function' ? getLanTeacherServer() : lanTeacherServer;
    return {
      enabled: Boolean(activeServer?.server?.listening),
      port: activeServer?.port || null,
      addresses: await Promise.all((activeServer?.getAddresses() || []).map(async (item) => ({
        ...item,
        qrDataUrl: await QRCode.toDataURL(item.url, { width: 280, margin: 2, errorCorrectionLevel: 'M' }),
      }))),
    };
  });

  ipcMain.handle('teacher:getConnectedTeachers', async (event) => {
    requireAdminRole(event);
    assertLicense();
    const activeServer = typeof getLanTeacherServer === 'function' ? getLanTeacherServer() : lanTeacherServer;
    if (!activeServer || typeof activeServer.getConnectedTeachers !== 'function') {
      return { items: [], summary: { totalConnected: 0, allowedEntryCount: 0, stoppedEntryCount: 0 }, updatedAt: new Date().toISOString() };
    }
    return activeServer.getConnectedTeachers();
  });

  ipcMain.handle('teacher:setGradeEntryPermission', async (event, teacherId, enabled) => {
    requireAdminRole(event);
    assertLicense();
    if (typeof teacherId !== 'string' || typeof enabled !== 'boolean') throw new Error('بيانات صلاحية إدخال الدرجات غير صحيحة.');
    return db.setTeacherGradeEntryPermission(teacherId, enabled);
  });

  ipcMain.handle('teacher:getGradeEntryControl', async (event, academicYearId) => {
    requireAdminRole(event);
    assertLicense();
    return db.getTeacherGradeEntryControl(academicYearId);
  });

  ipcMain.handle('teacher:saveGradeEntryControl', async (event, academicYearId, activeField) => {
    const session = requireAdminRole(event);
    assertLicense();
    return db.saveTeacherGradeEntryControl(academicYearId, activeField, session.user.id);
  });

  ipcMain.handle('teacher:getWorkspace', async (event) => {
    const session = requireAuth(event);
    assertLicense();
    if (session.user.role !== 'teacher') {
      throw new Error('هذه الخدمة مخصصة لحسابات المدرسين فقط.');
    }
    return db.getTeacherWorkspace(session.user.id);
  });

  ipcMain.handle('auth:updateOwnTeacherProfile', async (event, updates) => {
    const session = requireAuth(event);
    assertLicense();
    if (session.user.role !== 'teacher') {
      throw new Error('هذه العملية مخصصة لحساب المدرس الحالي فقط.');
    }
    const result = await db.updateTeacherProfile(session.user.id, updates);
    session.user.username = result.user.username;
    session.user.fullName = result.user.fullName;
    return result;
  });

  ipcMain.handle('auth:login', async (event, username, password) => {
    if (!validateSender(event)) return { success: false, error: 'Unauthorized origin' };
    
    assertLicense();
    const result = await db.verifyCredentials(username, password);
    if (result.success) {
      const session = sessionManager.createSession(event.sender.id, result.user);
      await db.updateUserLastLogin(result.user.id);
      return { success: true, session };
    }
    return result;
  });

  ipcMain.handle('auth:setupFirstAdmin', async (event, payload) => {
    if (!validateSender(event)) return { success: false, error: 'Unauthorized origin' };
    
    assertLicense();
    const { username, password, email } = payload && typeof payload === 'object' ? payload : {};
    const result = await db.setupFirstAdmin(username, password, email);
    if (result.success) {
      const session = sessionManager.createSession(event.sender.id, result.user);
      try {
        const credsFile = require('path').join(app.getPath('userData'), 'INITIAL_ADMIN_CREDENTIALS.txt');
        if (require('fs').existsSync(credsFile)) {
          require('fs').unlinkSync(credsFile);
        }
      } catch (e) {
        console.warn('Failed to cleanup legacy credentials file:', e.message);
      }
      return { success: true, session };
    }
    return result;
  });

  ipcMain.handle('auth:getSetupStatus', async (event) => {
    if (!validateSender(event)) return { setupRequired: false };
    return await db.getSetupStatus();
  });

  ipcMain.handle('auth:getCurrentUser', (event) => {
    if (!validateSender(event)) return null;
    const session = sessionManager.getSession(event.sender.id);
    return session ? session.user : null;
  });

  ipcMain.handle('auth:clearSession', (event) => {
    if (!validateSender(event)) return { success: false };
    sessionManager.clearSession(event.sender.id);
    return { success: true };
  });

  // Password Recovery & SMTP Services
  ipcMain.handle('auth:requestPasswordResetCode', (event, username) => {
    if (!validateSender(event)) return { success: false, error: 'Unauthorized' };
    return resetService.requestPasswordResetCode(username);
  });
  
  ipcMain.handle('auth:verifyResetCodeAndChangePassword', async (event, username, code, newPassword) => {
    if (!validateSender(event)) return { success: false, error: 'Unauthorized' };
    const res = await resetService.verifyResetCodeAndChangePassword(username, code, newPassword);
    if (res.success && res.userId) {
      sessionManager.clearSessionsByUserId(res.userId);
    } else if (res.success) {
      sessionManager.clearSession(event.sender.id);
    }
    return res;
  });

  ipcMain.handle('auth:changePassword', async (event, currentPassword, newPassword) => {
    const session = requireAuth(event);
    assertLicense();
    const verifyRes = await db.verifyCredentials(session.user.username, currentPassword);
    if (!verifyRes.success) {
      return { success: false, error: 'كلمة المرور الحالية غير صحيحة' };
    }
    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'يجب ألا تقل كلمة المرور الجديدة عن 6 خانات/أحرف.' };
    }
    await db.updateUserPassword(session.user.id, newPassword);
    sessionManager.clearSessionsByUserId(session.user.id);
    return { success: true };
  });

  ipcMain.handle('auth:forceChangePassword', async (event, newPassword, adminEmail) => {
    const session = requireAuth(event);
    assertLicense();
    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'يجب ألا تقل كلمة المرور الجديدة عن 6 خانات/أحرف.' };
    }
    if (session.user.role === 'admin' && adminEmail) {
      await db.updateUser(session.user.id, { email: adminEmail });
    }
    await db.updateUserPassword(session.user.id, newPassword);
    sessionManager.clearSessionsByUserId(session.user.id);
    return { success: true };
  });

  ipcMain.handle('auth:adminResetUserPassword', async (event, userId, newPassword) => {
    requireAdminRole(event);
    assertLicense();
    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'يجب ألا تقل كلمة المرور الجديدة عن 6 خانات/أحرف.' };
    }
    await db.updateUserPassword(userId, newPassword);
    sessionManager.clearSessionsByUserId(userId);
    return { success: true };
  });

  ipcMain.handle('db:updateUserPassword', async (event, id, newPassword) => {
    const session = requireAuth(event);
    assertLicense();
    if (session.user.role !== 'admin' && session.user.id !== id) {
      throw new Error('Unauthorized');
    }
    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'يجب ألا تقل كلمة المرور الجديدة عن 6 خانات/أحرف.' };
    }
    await db.updateUserPassword(id, newPassword);
    sessionManager.clearSessionsByUserId(id);
    return { success: true };
  });

  ipcMain.handle('smtp:getSmtpStatus', (event) => {
    if (!validateSender(event)) return { configured: false };
    return smtpService.getSmtpStatus();
  });
  
  ipcMain.handle('smtp:saveConfig', (event, config) => { 
    requireAdminRole(event);
    assertLicense();
    return smtpService.saveSmtpConfig(config); 
  });
  
  ipcMain.handle('smtp:testConnection', (event, config) => { 
    requireAdminRole(event);
    assertLicense();
    return smtpService.testSmtpConnection(config); 
  });

  ipcMain.handle('smtp:sendTestEmail', (event, toEmail) => {
    requireAdminRole(event);
    assertLicense();
    return smtpService.sendTestEmail(toEmail);
  });

  ipcMain.handle('db:init', (event) => {
    if (!validateSender(event)) return { success: false };
    return handleInitDb();
  });
  
  ipcMain.handle('db:loadAll', (event) => {
    assertLicense();
    const session = requireAuth(event);
    if (session.user.role === 'teacher') throw new Error('حساب المدرس لا يملك صلاحية الوصول إلى بيانات لوحة الإدارة.');
    return db.loadAll();
  });
  ipcMain.handle('db:saveSettings', (event, key, value) => { requireAdminRole(event); assertLicense(); return db.saveSettings(key, value); });
  ipcMain.handle('db:upsertUser', (event, user) => { requireAdminRole(event); assertLicense(); return db.upsertUser(user); });
  ipcMain.handle('db:getTeacherAssignments', (event, teacherId) => {
    requireAdminRole(event);
    assertLicense();
    if (teacherId !== undefined && teacherId !== null && typeof teacherId !== 'string') {
      return Promise.reject(new Error('معرف المدرس غير صالح.'));
    }
    return db.getTeacherAssignments(teacherId);
  });
  ipcMain.handle('db:saveTeacherAssignments', (event, teacherId, assignments) => { requireAdminRole(event); assertLicense(); return db.saveTeacherAssignments(teacherId, assignments); });
  ipcMain.handle('db:upsertYear', (event, year) => { requireAdminRole(event); assertLicense(); return db.upsertYear(year); });
  ipcMain.handle('db:upsertClass', (event, cls) => { requireAdminRole(event); assertLicense(); return db.upsertClass(cls); });
  ipcMain.handle('db:upsertSection', (event, sec) => { requireAdminRole(event); assertLicense(); return db.upsertSection(sec); });
  ipcMain.handle('db:upsertSubject', (event, sub) => { requireAdminRole(event); assertLicense(); return db.upsertSubject(sub); });
  ipcMain.handle('db:upsertStudent', (event, stu) => { requireAdminRole(event); assertLicense(); return db.upsertStudent(stu); });
  ipcMain.handle('db:executeStudentsBatch', (event, students, activityLog) => {
    requireAdminRole(event);
    assertLicense();
    if (!Array.isArray(students) || students.length < 1 || students.length > 5000) throw new Error('قائمة الطلاب غير صالحة.');
    return db.executeStudentsBatch(students, activityLog);
  });
  ipcMain.handle('db:executeStudentImportBatch', (event, newStudents, updatedStudents, activityLog) => {
    requireAdminRole(event);
    assertLicense();
    if (!Array.isArray(newStudents) || !Array.isArray(updatedStudents)) {
      throw new Error('بيانات استيراد الطلبة غير صالحة.');
    }
    if (newStudents.length + updatedStudents.length < 1 || newStudents.length + updatedStudents.length > 5000) {
      throw new Error('عدد سجلات استيراد الطلبة غير صالح.');
    }
    return db.executeStudentImportBatch(newStudents, updatedStudents, activityLog);
  });
  ipcMain.handle('db:executeClassWithSectionsBatch', (event, schoolClass, sections, activityLogs) => {
    requireAdminRole(event);
    assertLicense();
    if (!Array.isArray(sections) || sections.length > 500) throw new Error('قائمة الشعب غير صالحة.');
    return db.executeClassWithSectionsBatch(schoolClass, sections, activityLogs);
  });
  ipcMain.handle('db:executeSubjectsBatch', (event, classId, subjects, activityLog) => {
    requireAdminRole(event);
    assertLicense();
    if (!Array.isArray(subjects) || subjects.length > 500) throw new Error('قائمة المواد غير صالحة.');
    return db.executeSubjectsBatch(classId, subjects, activityLog);
  });
  ipcMain.handle('db:executeStructureCopyBatch', (event, classes, sections, subjects, activityLog) => {
    requireAdminRole(event);
    assertLicense();
    return db.executeStructureCopyBatch(classes, sections, subjects, activityLog);
  });
  ipcMain.handle('db:upsertGrade', (event, grade) => { requireAdminRole(event); assertLicense(); return db.upsertGrade(grade); });
  ipcMain.handle('db:saveExemptionSettings', (event, settings) => { requireAdminRole(event); assertLicense(); return db.saveExemptionSettings(settings); });
  ipcMain.handle('db:saveDecisionSettings', (event, settings) => { requireAdminRole(event); assertLicense(); return db.saveDecisionSettings(settings); });
  ipcMain.handle('db:upsertDecisionGrant', (event, grant) => { requireAdminRole(event); assertLicense(); return db.upsertDecisionGrant(grant); });
  ipcMain.handle('db:saveCertificateTemplate', (event, config, imageData) => { requireAdminRole(event); assertLicense(); return db.saveCertificateTemplate(config, imageData); });
  ipcMain.handle('db:upsertPromotionLog', (event, log) => { requireAdminRole(event); assertLicense(); return db.upsertPromotionLog(log); });
  ipcMain.handle('db:executeStudentPromotionBatch', (event, students, promotionLog, activityLog) => { requireAdminRole(event); assertLicense(); return db.executeStudentPromotionBatch(students, promotionLog, activityLog); });
  ipcMain.handle('db:executeStudentTransferBatch', (event, student, updatedGrades, deletedGradeIds, activityLog) => { requireAdminRole(event); assertLicense(); return db.executeStudentTransferBatch(student, updatedGrades, deletedGradeIds, activityLog); });
  ipcMain.handle('db:executeGradeSaveBatch', (event, grade, removedGrantIds, activityLog) => { requireAdminRole(event); assertLicense(); return db.executeGradeSaveBatch(grade, removedGrantIds, activityLog); });
  ipcMain.handle('db:insertActivityLog', (event, log) => { requireAdminRole(event); assertLicense(); return db.insertActivityLog(log); });
  ipcMain.handle('db:queryActivityLogs', (event, params) => {
    const session = requireAuth(event);
    assertLicense();
    if (session.user.role === 'teacher') throw new Error('لا يملك حساب المدرس صلاحية الاطلاع على سجلات الإدارة.');
    return db.queryActivityLogs(params);
  });
  ipcMain.handle('db:checkUserDeletion', (event, id) => {
    requireAdminRole(event);
    assertLicense();
    return db.checkUserDeletion(id);
  });
  ipcMain.handle('db:deleteEntity', (event, table, id) => { requireAdminRole(event); assertLicense(); return db.deleteEntity(table, id); });
  ipcMain.handle('db:deleteStudentCascade', (event, studentId, activityLog) => { requireAdminRole(event); assertLicense(); return db.deleteStudentCascade(studentId, activityLog); });
  ipcMain.handle('db:executeStudentsDeleteBatch', (event, studentIds, activityLog) => {
    requireAdminRole(event);
    assertLicense();
    if (!Array.isArray(studentIds) || studentIds.length < 1 || studentIds.length > 5000) {
      throw new Error('قائمة الطلبة المحددين للحذف غير صالحة.');
    }
    return db.executeStudentsDeleteBatch(studentIds, activityLog);
  });
  ipcMain.handle('db:deleteClassCascade', (event, classId, activityLog) => { requireAdminRole(event); assertLicense(); return db.deleteClassCascade(classId, activityLog); });
  
  ipcMain.handle('db:createBackup', (event) => {
    requireAdminRole(event);
    assertLicense();
    return db.createBackup();
  });
  
  ipcMain.handle('auth:setAccessCode', async (event, code, newAdminPassword) => {
    if (!validateSender(event)) return { success: false, error: 'Unauthorized origin' };
    requireAdminRole(event);
    assertLicense();
    return await db.setAccessCode(code, newAdminPassword);
  });

  ipcMain.handle('auth:verifyAccessCode', async (event, code) => {
    if (!validateSender(event)) return false;
    assertLicense();
    return await db.verifyAccessCode(code);
  });

  ipcMain.handle('auth:isAccessCodeConfigured', async (event) => {
    if (!validateSender(event)) return { isConfigured: false };
    return await db.isAccessCodeConfigured();
  });

  ipcMain.handle('db:getBackupsInfo', (event) => {
    requireAdminRole(event);
    assertLicense();
    return db.getBackupsInfo();
  });
  
  ipcMain.handle('db:exportSql', (event) => {
    requireAdminRole(event);
    assertLicense();
    return db.exportSql();
  });
  
  ipcMain.handle('db:restoreDb', async (event) => { 
    requireAdminRole(event);
    assertLicense(); 

    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'اختر ملف قاعدة البيانات للاستعادة (.db)',
      filters: [{ name: 'SQLite Database', extensions: ['db', 'sqlite', 'sqlite3'] }],
      properties: ['openFile']
    });

    if (canceled || !filePaths || filePaths.length === 0) {
      return { success: false, error: 'تم إلغاء عملية اختيار ملف الاستعادة.' };
    }

    const selectedPath = filePaths[0];
    return await db.restoreDb(selectedPath); 
  });

  ipcMain.handle('dialog:openDirectory', async (event) => {
    if (!validateSender(event)) return null;
    requireAdminRole(event);

    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: 'اختر مجلد حفظ النسخ الاحتياطية',
      buttonLabel: 'تحديد المجلد',
    });
    if (canceled) {
      return null;
    } else {
      return filePaths[0];
    }
  });

  ipcMain.handle('dialog:openFile', async (event, filters) => {
    if (!validateSender(event)) return null;
    requireAdminRole(event);

    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: filters,
      title: 'اختر ملف قاعدة البيانات لاستعادته',
      buttonLabel: 'استعادة',
    });
    if (canceled) {
      return null;
    } else {
      return filePaths[0];
    }
  });

  ipcMain.handle('shell:openExternal', async (event, urlString) => {
    if (!validateSender(event)) return { success: false, error: 'Unauthorized' };
    try {
      if (typeof urlString !== 'string' || !urlString.trim()) {
        return { success: false, error: 'رابط غير صالح' };
      }
      const parsedUrl = new URL(urlString.trim());
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return { success: false, error: 'بروتوكول غير مسموح به' };
      }
      if (parsedUrl.username || parsedUrl.password) {
        return { success: false, error: 'الرابط يحتوي على بيانات اعتماد غير آمنة' };
      }
      if (!parsedUrl.hostname) {
        return { success: false, error: 'وجهة الرابط غير صالحة' };
      }
      await shell.openExternal(parsedUrl.href);
      return { success: true };
    } catch (err) {
      console.error('shell.openExternal error:', err);
      return { success: false, error: 'رابط غير صالح أو تعذر فتحه' };
    }
  });

  ipcMain.handle('system:getInstalledFonts', async (event, forceRefresh = false) => {
    if (!validateSender(event)) return { success: false, fonts: [], error: 'Unauthorized' };
    try {
      const fonts = await getOsInstalledFonts(Boolean(forceRefresh));
      return { success: true, fonts, source: 'electron-os' };
    } catch (err) {
      console.error('Failed to enumerate installed system fonts:', err);
      return { success: false, fonts: [], error: err?.message || 'تعذر قراءة خطوط النظام' };
    }
  });

  ipcMain.handle('updater:getState', (event) => {
    requireAuth(event);
    if (!updaterService) return null;
    return updaterService.getState();
  });

  ipcMain.handle('updater:checkForUpdates', async (event, options = {}) => {
    requireAdminRole(event);
    if (!updaterService) return { success: false, error: 'خدمة التحديث غير مهيأة.' };
    return updaterService.checkForUpdates(options || {});
  });

  ipcMain.handle('updater:downloadUpdate', async (event) => {
    requireAdminRole(event);
    if (!updaterService) return { success: false, error: 'خدمة التحديث غير مهيأة.' };
    return updaterService.downloadUpdate();
  });

  ipcMain.handle('updater:deferUpdate', (event) => {
    requireAdminRole(event);
    if (!updaterService) return { success: false, error: 'خدمة التحديث غير مهيأة.' };
    return updaterService.deferUpdate();
  });

  ipcMain.handle('updater:installUpdate', async (event, options = {}) => {
    requireAdminRole(event);
    if (!updaterService) return { success: false, error: 'خدمة التحديث غير مهيأة.' };
    return updaterService.installUpdate(options || {});
  });

  ipcMain.handle('updater:setChannel', (event, channel, betaFeedUrl) => {
    requireAdminRole(event);
    if (!updaterService) return null;
    return updaterService.setChannel(channel, betaFeedUrl);
  });

  ipcMain.handle('updater:setUnsavedEdits', (event, hasUnsaved) => {
    requireAuth(event);
    if (!updaterService) return { hasUnsavedEdits: false };
    return updaterService.setUnsavedEditsFlag(hasUnsaved);
  });

  ipcMain.handle('updater:clearRecoveryBanner', (event) => {
    requireAdminRole(event);
    if (!updaterService) return { success: false };
    return updaterService.clearRecoveryBanner();
  });

  ipcMain.handle('updater:getHistory', async (event) => {
    requireAdminRole(event);
    if (!updaterService) return { history: [], backups: [], schemaVersion: 0, migrations: [], dbLocation: null };
    return updaterService.getHistory();
  });

  ipcMain.handle('updater:rollbackDatabaseBackup', async (event, backupPath) => {
    requireAdminRole(event);
    if (!updaterService) return { success: false, error: 'خدمة التحديث غير مهيأة.' };
    return updaterService.rollbackDatabaseBackup(backupPath);
  });
}

let cachedSystemFonts = null;

function execFileAsync(command, args, options = {}) {
  const { execFile } = require('child_process');
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      {
        encoding: 'utf8',
        timeout: 12000,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
        ...options,
      },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr || error.message));
        } else {
          resolve(stdout || '');
        }
      }
    );
  });
}

function cleanAndDeduplicateFontNames(rawList) {
  const seen = new Map();
  for (const item of rawList) {
    const trimmed = String(item || '').trim().replace(/^["']|["']$/g, '');
    if (!trimmed || trimmed.startsWith('@') || trimmed.startsWith('.')) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, trimmed);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'ar', { sensitivity: 'base' }));
}

async function getOsInstalledFonts(forceRefresh = false) {
  if (cachedSystemFonts && !forceRefresh) {
    return cachedSystemFonts;
  }

  const discovered = [];
  const platform = process.platform;

  if (platform === 'win32') {
    try {
      const psScript =
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ' +
        'Add-Type -AssemblyName System.Drawing; ' +
        '(New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }';
      const stdout = await execFileAsync('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        psScript,
      ]);
      discovered.push(...stdout.split(/\r?\n/));
    } catch {
      // Fallback to Windows Registry fonts list if PowerShell is restricted
      try {
        const regOut = await execFileAsync('reg.exe', [
          'query',
          'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts',
        ]);
        for (const line of regOut.split(/\r?\n/)) {
          const match = line.match(/^\s*(.+?)\s+REG_SZ\s+/);
          if (match && match[1]) {
            const cleanName = match[1]
              .replace(/\s*\((TrueType|OpenType|All res|VGA res|8514 res|Plotter)[^)]*\)\s*/gi, '')
              .trim();
            if (cleanName) discovered.push(cleanName);
          }
        }
      } catch {
        // Ignore if registry query fails too
      }
    }
  } else {
    try {
      const stdout = await execFileAsync('fc-list', [':', 'family']);
      for (const line of stdout.split(/\r?\n/)) {
        for (const part of line.split(',')) {
          if (part.trim()) discovered.push(part.trim());
        }
      }
    } catch {
      // macOS / minimal Linux fallback scanning font directories
      const fs = require('fs');
      const path = require('path');
      const os = require('os');
      const dirs =
        platform === 'darwin'
          ? ['/System/Library/Fonts', '/Library/Fonts', path.join(os.homedir(), 'Library/Fonts')]
          : ['/usr/share/fonts', '/usr/local/share/fonts', path.join(os.homedir(), '.fonts')];

      for (const dir of dirs) {
        try {
          if (!fs.existsSync(dir)) continue;
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          for (const entry of entries) {
            if (entry.isFile() && /\.(ttf|otf|ttc)$/i.test(entry.name)) {
              const name = entry.name.replace(/\.(ttf|otf|ttc)$/i, '').replace(/[-_](Regular|Bold|Italic|Medium|Light)$/i, '').trim();
              if (name) discovered.push(name);
            }
          }
        } catch {
          // ignore unreadable directories
        }
      }
    }
  }

  cachedSystemFonts = cleanAndDeduplicateFontNames(discovered);
  return cachedSystemFonts;
}

module.exports = { registerIpcHandlers };
