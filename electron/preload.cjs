const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,
  version: process.versions.electron,
  license: {
    getStatus: () => ipcRenderer.invoke('license:getStatus'),
    activate: (serial) => ipcRenderer.invoke('license:activate', serial),
    onStatusChanged: (callback) => {
      const listener = (_event, status) => callback(status);
      ipcRenderer.on('license:status-changed', listener);
      return () => ipcRenderer.removeListener('license:status-changed', listener);
    },
  },
  auth: {
    login: (username, password) => ipcRenderer.invoke('auth:login', username, password),
    setupFirstAdmin: (data) => ipcRenderer.invoke('auth:setupFirstAdmin', data),
    getSetupStatus: () => ipcRenderer.invoke('auth:getSetupStatus'),
    getCurrentUser: () => ipcRenderer.invoke('auth:getCurrentUser'),
    clearSession: () => ipcRenderer.invoke('auth:clearSession'),
    requestPasswordResetCode: (username) => ipcRenderer.invoke('auth:requestPasswordResetCode', username),
    verifyResetCodeAndChangePassword: (username, code, newPassword) => ipcRenderer.invoke('auth:verifyResetCodeAndChangePassword', username, code, newPassword),
    changePassword: (currentPassword, newPassword) => ipcRenderer.invoke('auth:changePassword', currentPassword, newPassword),
    forceChangePassword: (newPassword, adminEmail) => ipcRenderer.invoke('auth:forceChangePassword', newPassword, adminEmail),
    adminResetUserPassword: (userId, newPassword) => ipcRenderer.invoke('auth:adminResetUserPassword', userId, newPassword),
    createTeacherAccount: (data) => ipcRenderer.invoke('auth:createTeacherAccount', data),
    updateOwnTeacherProfile: (updates) => ipcRenderer.invoke('auth:updateOwnTeacherProfile', updates),
    setAccessCode: (code, newAdminPassword) => ipcRenderer.invoke('auth:setAccessCode', code, newAdminPassword),
    verifyAccessCode: (code) => ipcRenderer.invoke('auth:verifyAccessCode', code),
    isAccessCodeConfigured: () => ipcRenderer.invoke('auth:isAccessCodeConfigured'),
  },
  teacher: {
    getWorkspace: () => ipcRenderer.invoke('teacher:getWorkspace'),
    getLanStatus: () => ipcRenderer.invoke('teacher:getLanStatus'),
    openHotspotSettings: () => ipcRenderer.invoke('teacher:openHotspotSettings'),
    getGradeEntryControl: (academicYearId) => ipcRenderer.invoke('teacher:getGradeEntryControl', academicYearId),
    saveGradeEntryControl: (academicYearId, activeField) => ipcRenderer.invoke('teacher:saveGradeEntryControl', academicYearId, activeField),
    getConnectedTeachers: () => ipcRenderer.invoke('teacher:getConnectedTeachers'),
    setGradeEntryPermission: (teacherId, enabled) => ipcRenderer.invoke('teacher:setGradeEntryPermission', teacherId, enabled),
  },
  smtp: {
    getSmtpStatus: () => ipcRenderer.invoke('smtp:getSmtpStatus'),
    saveConfig: (config) => ipcRenderer.invoke('smtp:saveConfig', config),
    testConnection: (config) => ipcRenderer.invoke('smtp:testConnection', config),
    sendTestEmail: (toEmail) => ipcRenderer.invoke('smtp:sendTestEmail', toEmail),
  },
  db: {
    onTeacherGradesUpdated: (callback) => {
      const listener = (_event, change) => callback(change);
      ipcRenderer.on('teacher:grades-updated', listener);
      return () => ipcRenderer.removeListener('teacher:grades-updated', listener);
    },
    init: () => ipcRenderer.invoke('db:init'),
    loadAll: () => ipcRenderer.invoke('db:loadAll'),
    saveSettings: (key, value) => ipcRenderer.invoke('db:saveSettings', key, value),
    upsertUser: (user) => ipcRenderer.invoke('db:upsertUser', user),
    getTeacherAssignments: (teacherId) => ipcRenderer.invoke('db:getTeacherAssignments', teacherId),
    saveTeacherAssignments: (teacherId, assignments) => ipcRenderer.invoke('db:saveTeacherAssignments', teacherId, assignments),
    updateUserPassword: (id, newPassword) => ipcRenderer.invoke('db:updateUserPassword', id, newPassword),
    upsertYear: (year) => ipcRenderer.invoke('db:upsertYear', year),
    upsertClass: (cls) => ipcRenderer.invoke('db:upsertClass', cls),
    upsertSection: (sec) => ipcRenderer.invoke('db:upsertSection', sec),
    upsertSubject: (sub) => ipcRenderer.invoke('db:upsertSubject', sub),
    upsertStudent: (stu) => ipcRenderer.invoke('db:upsertStudent', stu),
    executeStudentsBatch: (students, activityLog) => ipcRenderer.invoke('db:executeStudentsBatch', students, activityLog),
    executeStudentImportBatch: (newStudents, updatedStudents, activityLog) => ipcRenderer.invoke('db:executeStudentImportBatch', newStudents, updatedStudents, activityLog),
    executeClassWithSectionsBatch: (schoolClass, sections, activityLogs) => ipcRenderer.invoke('db:executeClassWithSectionsBatch', schoolClass, sections, activityLogs),
    executeSubjectsBatch: (classId, subjects, activityLog) => ipcRenderer.invoke('db:executeSubjectsBatch', classId, subjects, activityLog),
    executeStructureCopyBatch: (classes, sections, subjects, activityLog) => ipcRenderer.invoke('db:executeStructureCopyBatch', classes, sections, subjects, activityLog),
    upsertGrade: (grade) => ipcRenderer.invoke('db:upsertGrade', grade),
    saveExemptionSettings: (settings) => ipcRenderer.invoke('db:saveExemptionSettings', settings),
    saveDecisionSettings: (settings) => ipcRenderer.invoke('db:saveDecisionSettings', settings),
    upsertDecisionGrant: (grant) => ipcRenderer.invoke('db:upsertDecisionGrant', grant),
    saveCertificateTemplate: (config, imageData) => ipcRenderer.invoke('db:saveCertificateTemplate', config, imageData),
    upsertPromotionLog: (log) => ipcRenderer.invoke('db:upsertPromotionLog', log),
    executeStudentPromotionBatch: (students, promotionLog, activityLog) => ipcRenderer.invoke('db:executeStudentPromotionBatch', students, promotionLog, activityLog),
    executeStudentTransferBatch: (student, updatedGrades, deletedGradeIds, activityLog) => ipcRenderer.invoke('db:executeStudentTransferBatch', student, updatedGrades, deletedGradeIds, activityLog),
    executeGradeSaveBatch: (grade, removedGrantIds, activityLog) => ipcRenderer.invoke('db:executeGradeSaveBatch', grade, removedGrantIds, activityLog),
    insertActivityLog: (log) => ipcRenderer.invoke('db:insertActivityLog', log),
    queryActivityLogs: (params) => ipcRenderer.invoke('db:queryActivityLogs', params),
    checkUserDeletion: (id) => ipcRenderer.invoke('db:checkUserDeletion', id),
    deleteEntity: (table, id) => ipcRenderer.invoke('db:deleteEntity', table, id),
    deleteStudentCascade: (studentId, activityLog) => ipcRenderer.invoke('db:deleteStudentCascade', studentId, activityLog),
    executeStudentsDeleteBatch: (studentIds, activityLog) => ipcRenderer.invoke('db:executeStudentsDeleteBatch', studentIds, activityLog),
    deleteClassCascade: (classId, activityLog) => ipcRenderer.invoke('db:deleteClassCascade', classId, activityLog),
    createBackup: () => ipcRenderer.invoke('db:createBackup'),
    getBackupsInfo: () => ipcRenderer.invoke('db:getBackupsInfo'),
    exportSql: () => ipcRenderer.invoke('db:exportSql'),
    restoreDb: () => ipcRenderer.invoke('db:restoreDb'),
  },
  dialog: {
    openDirectory: () => ipcRenderer.invoke('dialog:openDirectory'),
    openFile: (filters) => ipcRenderer.invoke('dialog:openFile', filters),
  },
  shell: {
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  },
  print: {
    getPrinters: () => ipcRenderer.invoke('print:getPrinters'),
    printDocument: (options) => ipcRenderer.invoke('print:printDocument', options),
    savePdf: (options) => ipcRenderer.invoke('print:savePdf', options),
    saveImages: (options) => ipcRenderer.invoke('print:saveImages', options),
  },
  system: {
    getInstalledFonts: (forceRefresh) => ipcRenderer.invoke('system:getInstalledFonts', forceRefresh),
  },
  updater: {
    getState: () => ipcRenderer.invoke('updater:getState'),
    checkForUpdates: (options) => ipcRenderer.invoke('updater:checkForUpdates', options),
    downloadUpdate: () => ipcRenderer.invoke('updater:downloadUpdate'),
    deferUpdate: () => ipcRenderer.invoke('updater:deferUpdate'),
    installUpdate: (options) => ipcRenderer.invoke('updater:installUpdate', options),
    setChannel: (channel, betaFeedUrl) => ipcRenderer.invoke('updater:setChannel', channel, betaFeedUrl),
    setUnsavedEdits: (hasUnsaved) => ipcRenderer.invoke('updater:setUnsavedEdits', hasUnsaved),
    clearRecoveryBanner: () => ipcRenderer.invoke('updater:clearRecoveryBanner'),
    getHistory: () => ipcRenderer.invoke('updater:getHistory'),
    rollbackDatabaseBackup: (backupPath) => ipcRenderer.invoke('updater:rollbackDatabaseBackup', backupPath),
    onStatusChanged: (callback) => {
      const listener = (_event, state) => callback(state);
      ipcRenderer.on('updater:status-changed', listener);
      return () => ipcRenderer.removeListener('updater:status-changed', listener);
    },
  },
});
