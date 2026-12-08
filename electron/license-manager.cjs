const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const LICENSE_FILE = 'permanent-license.json';
const LEDGER_FILE = 'license-ledger.dat';
const ANCHOR_FILE = '.sg-lic-anchor.dat';
const REGISTRY_KEY_PATH = 'HKCU:\\Software\\SchoolGrades\\Licensing';
const REGISTRY_VALUE_NAME = 'TrialLedger';
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_TRIAL_DAYS = 3650;
const CLOCK_ROLLBACK_TOLERANCE_MS = 5 * 60 * 1000; // 5 minutes for harmless NTP drift

function normalizeDeviceCode(value) {
  const normalized = String(value || '').replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-F0-9]{32}$/.test(normalized)) throw new Error('رمز الجهاز غير صالح.');
  return normalized;
}

function buildTpmIdentityScript() {
  return [
    "$ErrorActionPreference = 'Stop'",
    "function Escape-JsonString([string]$str) {",
    "    if (-not $str) { return '' }",
    "    return $str.Replace('\\', '\\\\').Replace('\"', '\\\"').Replace(\"`r\", '').Replace(\"`n\", ' ')",
    "}",
    "$resultSmbiosUuid = ''",
    "$resultEkHash = ''",
    "$errorCode = ''",
    "$errorMessage = ''",
    "# 1. SMBIOS UUID Extraction",
    "try {",
    "    $rawUuid = $null",
    "    if (Get-Command Get-CimInstance -ErrorAction SilentlyContinue) {",
    "        $csp = Get-CimInstance -ClassName Win32_ComputerSystemProduct -ErrorAction SilentlyContinue",
    "        if ($csp -and $csp.UUID) { $rawUuid = [string]$csp.UUID }",
    "    }",
    "    if (-not $rawUuid -and (Get-Command Get-WmiObject -ErrorAction SilentlyContinue)) {",
    "        $csp = Get-WmiObject -Class Win32_ComputerSystemProduct -ErrorAction SilentlyContinue",
    "        if ($csp -and $csp.UUID) { $rawUuid = [string]$csp.UUID }",
    "    }",
    "    if (-not $rawUuid -or [string]::IsNullOrWhiteSpace($rawUuid)) {",
    "        $errorCode = 'SMBIOS_UUID_UNAVAILABLE'",
    "        $errorMessage = 'تعذر استخراج معرّف اللوحة الأم (SMBIOS UUID) من النظام.'",
    "        throw 'SMBIOS_ERROR'",
    "    }",
    "    $cleanUuid = $rawUuid.Trim().ToUpperInvariant()",
    "    if ($cleanUuid -match '^0{8}-0{4}-0{4}-0{4}-0{12}$' -or $cleanUuid -match '^0{32}$') {",
    "        $errorCode = 'SMBIOS_UUID_NOT_PROVISIONED'",
    "        $errorMessage = 'معرّف اللوحة الأم SMBIOS UUID غير مهيأ من المصنع (جميع الخانات أصفار).'",
    "        throw 'SMBIOS_ERROR'",
    "    }",
    "    if ($cleanUuid -match '^F{8}-F{4}-F{4}-F{4}-F{12}$' -or $cleanUuid -match '^F{32}$') {",
    "        $errorCode = 'SMBIOS_UUID_NOT_PROVISIONED'",
    "        $errorMessage = 'معرّف اللوحة الأم SMBIOS UUID غير صالح (جميع الخانات F).'",
    "        throw 'SMBIOS_ERROR'",
    "    }",
    "    if ($cleanUuid -match '^(NONE|DEFAULT|TO BE FILLED|12345678-1234-1234-1234-123456789ABC|03000200-0400-0500-0006-000700080009)') {",
    "        $errorCode = 'SMBIOS_UUID_INVALID'",
    "        $errorMessage = 'معرّف اللوحة الأم SMBIOS UUID يحتوي على قيمة افتراضية غير صالحة.'",
    "        throw 'SMBIOS_ERROR'",
    "    }",
    "    if (-not ($cleanUuid -match '^[A-F0-9-]{32,36}$')) {",
    "        $errorCode = 'SMBIOS_UUID_INVALID'",
    "        $errorMessage = 'تنسيق معرّف اللوحة الأم SMBIOS UUID غير صالح.'",
    "        throw 'SMBIOS_ERROR'",
    "    }",
    "    $resultSmbiosUuid = $cleanUuid",
    "} catch {",
    "    if (-not $errorCode) {",
    "        $errorCode = 'SMBIOS_UUID_UNAVAILABLE'",
    "        $errorMessage = 'حدث خطأ أثناء قراءة معرّف اللوحة الأم (SMBIOS UUID): ' + $_.Exception.Message",
    "    }",
    "    $out = '{\"Success\":false,\"ErrorCode\":\"' + (Escape-JsonString $errorCode) + '\",\"ErrorMessage\":\"' + (Escape-JsonString $errorMessage) + '\"}'",
    "    Write-Output $out",
    "    exit 0",
    "}",
    "# 2. TPM EK Extraction (attempt as standard user, fallback to SMBIOS UUID if unavailable)",
    "$tpmStatus = 'UNAVAILABLE'",
    "# Method A: Windows 10 & 11 via TrustedPlatformModule",
    "$hasTpmModule = $false",
    "try {",
    "    if (Get-Module -ListAvailable -Name TrustedPlatformModule -ErrorAction SilentlyContinue) {",
    "        Import-Module TrustedPlatformModule -ErrorAction SilentlyContinue",
    "        $hasTpmModule = $true",
    "    }",
    "} catch {}",
    "if ($hasTpmModule -and (Get-Command Get-Tpm -ErrorAction SilentlyContinue)) {",
    "    $tpmPresent = $false",
    "    $tpmReady = $false",
    "    try {",
    "        $tpmObj = Get-Tpm -ErrorAction SilentlyContinue",
    "        if ($tpmObj) {",
    "            $tpmPresent = [bool]$tpmObj.TpmPresent",
    "            $tpmReady = [bool]($tpmObj.TpmReady -and $tpmObj.TpmEnabled -and $tpmObj.TpmActivated)",
    "            if (-not $tpmPresent) { $tpmStatus = 'TPM_NOT_PRESENT' }",
    "            elseif (-not $tpmReady) { $tpmStatus = 'TPM_NOT_READY' }",
    "        }",
    "    } catch {",
    "        if ($_.Exception -and ($_.Exception.Message -match 'Access.*denied|Unauthorized|0x80070005')) {",
    "            $tpmStatus = 'TPM_ACCESS_DENIED'",
    "        }",
    "    }",
    "    if ((Get-Command Get-TpmEndorsementKeyInfo -ErrorAction SilentlyContinue)) {",
    "        try {",
    "            $ekInfo = Get-TpmEndorsementKeyInfo -HashAlgorithm SHA256 -ErrorAction Stop",
    "            if ($ekInfo) {",
    "                foreach ($entry in @($ekInfo)) {",
    "                    if ($entry.PublicKeyHash) {",
    "                        if ($entry.PublicKeyHash -is [byte[]]) {",
    "                            $cand = ([System.BitConverter]::ToString($entry.PublicKeyHash) -replace '-').ToUpperInvariant()",
    "                            if ($cand.Length -eq 64 -and $cand -match '^[A-F0-9]{64}$') {",
    "                                $resultEkHash = $cand",
    "                                break",
    "                            }",
    "                        } else {",
    "                            $cand = ([string]$entry.PublicKeyHash -replace '[^A-Fa-f0-9]', '').ToUpperInvariant()",
    "                            if ($cand.Length -eq 64 -and $cand -match '^[A-F0-9]{64}$') {",
    "                                $resultEkHash = $cand",
    "                                break",
    "                            }",
    "                        }",
    "                    }",
    "                    if (-not $resultEkHash -and $entry.PublicKey -and ($entry.PublicKey -is [byte[]])) {",
    "                        try {",
    "                            $sha = [System.Security.Cryptography.SHA256]::Create()",
    "                            $cand = ([System.BitConverter]::ToString($sha.ComputeHash($entry.PublicKey)) -replace '-').ToUpperInvariant()",
    "                            if ($cand.Length -eq 64 -and $cand -match '^[A-F0-9]{64}$') {",
    "                                $resultEkHash = $cand",
    "                                break",
    "                            }",
    "                        } catch {}",
    "                    }",
    "                }",
    "            }",
    "        } catch {",
    "            $ex = $_.Exception",
    "            if ($ex -and ($ex.Message -match 'Access.*denied|Unauthorized|0x80070005|0x80280005')) {",
    "                $tpmStatus = 'TPM_ACCESS_DENIED'",
    "            }",
    "        }",
    "        if (-not $resultEkHash) {",
    "            try {",
    "                $ekInfoRaw = Get-TpmEndorsementKeyInfo -ErrorAction SilentlyContinue",
    "                if ($ekInfoRaw) {",
    "                    foreach ($entry in @($ekInfoRaw)) {",
    "                        if ($entry.PublicKeyHash) {",
    "                            if ($entry.PublicKeyHash -is [byte[]]) {",
    "                                $cand = ([System.BitConverter]::ToString($entry.PublicKeyHash) -replace '-').ToUpperInvariant()",
    "                                if ($cand.Length -eq 64 -and $cand -match '^[A-F0-9]{64}$') {",
    "                                    $resultEkHash = $cand",
    "                                    break",
    "                                }",
    "                            } else {",
    "                                $cand = ([string]$entry.PublicKeyHash -replace '[^A-Fa-f0-9]', '').ToUpperInvariant()",
    "                                if ($cand.Length -eq 64 -and $cand -match '^[A-F0-9]{64}$') {",
    "                                    $resultEkHash = $cand",
    "                                    break",
    "                                }",
    "                            }",
    "                        }",
    "                        if (-not $resultEkHash -and $entry.PublicKey -and ($entry.PublicKey -is [byte[]])) {",
    "                            try {",
    "                                $sha = [System.Security.Cryptography.SHA256]::Create()",
    "                                $cand = ([System.BitConverter]::ToString($sha.ComputeHash($entry.PublicKey)) -replace '-').ToUpperInvariant()",
    "                                if ($cand.Length -eq 64 -and $cand -match '^[A-F0-9]{64}$') {",
    "                                    $resultEkHash = $cand",
    "                                    break",
    "                                }",
    "                            } catch {}",
    "                        }",
    "                    }",
    "                }",
    "            } catch {}",
    "        }",
    "    }",
    "}",
    "# Method B: Fallback via WMI Win32_Tpm (compatible with Windows 7)",
    "if (-not $resultEkHash) {",
    "    try {",
    "        $wmiTpm = $null",
    "        if (Get-Command Get-CimInstance -ErrorAction SilentlyContinue) {",
    "            $wmiTpm = Get-CimInstance -Namespace \"root\\CIMv2\\Security\\MicrosoftTpm\" -ClassName Win32_Tpm -ErrorAction SilentlyContinue",
    "        }",
    "        if (-not $wmiTpm -and (Get-Command Get-WmiObject -ErrorAction SilentlyContinue)) {",
    "            $wmiTpm = Get-WmiObject -Namespace \"root\\CIMv2\\Security\\MicrosoftTpm\" -Class Win32_Tpm -ErrorAction SilentlyContinue",
    "        }",
    "        if ($wmiTpm) {",
    "            $isEn = $wmiTpm.IsEnabled_InitialValue",
    "            $isAct = $wmiTpm.IsActivated_InitialValue",
    "            if ($null -ne $isEn -and $null -ne $isAct -and (-not $isEn -or -not $isAct)) {",
    "                $tpmStatus = 'TPM_NOT_READY'",
    "            } else {",
    "                $res = $null",
    "                try { $res = $wmiTpm.GetEndorsementKeyInfo(2) } catch {}",
    "                if (-not $res -or $res.ReturnValue -ne 0 -or -not $res.PublicKeyHash) {",
    "                    try { $res = $wmiTpm.GetEndorsementKeyInfo(0) } catch {}",
    "                }",
    "                if ($res -and $res.ReturnValue -eq 0) {",
    "                    if ($res.PublicKeyHash -and $res.PublicKeyHash -is [byte[]]) {",
    "                        $cand = ([System.BitConverter]::ToString($res.PublicKeyHash) -replace '-').ToUpperInvariant()",
    "                        if ($cand.Length -eq 64 -and $cand -match '^[A-F0-9]{64}$') {",
    "                            $resultEkHash = $cand",
    "                        }",
    "                    }",
    "                    if (-not $resultEkHash -and $res.PublicKey -and $res.PublicKey -is [byte[]]) {",
    "                        $sha = [System.Security.Cryptography.SHA256]::Create()",
    "                        $cand = ([System.BitConverter]::ToString($sha.ComputeHash($res.PublicKey)) -replace '-').ToUpperInvariant()",
    "                        if ($cand.Length -eq 64 -and $cand -match '^[A-F0-9]{64}$') {",
    "                            $resultEkHash = $cand",
    "                        }",
    "                    }",
    "                } elseif ($res -and ($res.ReturnValue -eq 2147942405 -or $res.ReturnValue -eq 0x80070005 -or $res.ReturnValue -eq 0x80280005)) {",
    "                    $tpmStatus = 'TPM_ACCESS_DENIED'",
    "                }",
    "            }",
    "        }",
    "    } catch {",
    "        if ($_.Exception -and ($_.Exception.Message -match 'Access.*denied|Unauthorized|0x80070005')) {",
    "            $tpmStatus = 'TPM_ACCESS_DENIED'",
    "        }",
    "    }",
    "}",
    "if ($resultEkHash -and ($resultEkHash -match '^[A-F0-9]{64}$')) {",
    "    $out = '{\"Success\":true,\"Mode\":\"TPM\",\"EkHash\":\"' + $resultEkHash + '\",\"SmbiosUuid\":\"' + (Escape-JsonString $resultSmbiosUuid) + '\",\"TpmStatus\":\"AVAILABLE\"}'",
    "} else {",
    "    $out = '{\"Success\":true,\"Mode\":\"SMBIOS\",\"EkHash\":\"\",\"SmbiosUuid\":\"' + (Escape-JsonString $resultSmbiosUuid) + '\",\"TpmStatus\":\"' + (Escape-JsonString $tpmStatus) + '\"}'",
    "}",
    "Write-Output $out"
  ].join("\n");
}

function parseTpmIdentityOutput(rawOutput) {
  const trimmed = String(rawOutput || '').trim();
  if (!trimmed) {
    const error = new Error('لم يتم استلام أي بيانات من استعلام هوية الجهاز.');
    error.code = 'TPM_EXTRACTION_EMPTY';
    throw error;
  }

  let identity;
  try {
    identity = JSON.parse(trimmed);
  } catch {
    const jsonMatch = trimmed.match(/\{[\s\S]*"Success"[\s\S]*\}/);
    if (jsonMatch) {
      try {
        identity = JSON.parse(jsonMatch[0]);
      } catch {}
    }
    if (!identity) {
      const error = new Error('تعذر تحليل بيانات هوية الجهاز من Windows: ' + trimmed.slice(0, 200));
      error.code = 'TPM_OUTPUT_PARSE_FAILED';
      throw error;
    }
  }

  if (!identity.Success) {
    const error = new Error(identity.ErrorMessage || 'فشل استخراج هوية الجهاز.');
    error.code = identity.ErrorCode || 'TPM_EXTRACTION_FAILED';
    throw error;
  }

  const rawEk = String(identity.EkHash || '').replace(/[^A-F0-9]/gi, '').toUpperCase();
  const ekHash = /^[A-F0-9]{64}$/.test(rawEk) ? rawEk : null;
  const smbiosUuid = String(identity.SmbiosUuid || '').trim().toUpperCase();

  if (
    !/^[A-F0-9-]{32,36}$/.test(smbiosUuid) ||
    /^0{8}-0{4}-0{4}-0{4}-0{12}$|^0{32}$/.test(smbiosUuid) ||
    /^F{8}-F{4}-F{4}-F{4}-F{12}$|^F{32}$/.test(smbiosUuid) ||
    /^(NONE|DEFAULT|TO BE FILLED|12345678-1234-1234-1234-123456789ABC|03000200-0400-0500-0006-000700080009)/i.test(smbiosUuid)
  ) {
    const error = new Error('معرّف اللوحة الأم SMBIOS UUID غير صالح أو غير مهيأ من المصنع.');
    error.code = 'SMBIOS_UUID_INVALID';
    throw error;
  }

  const mode = (identity.Mode === 'TPM' && ekHash) ? 'TPM' : (ekHash ? 'TPM' : 'SMBIOS');

  return {
    mode,
    ekHash,
    smbiosUuid,
    tpmStatus: identity.TpmStatus || (ekHash ? 'AVAILABLE' : 'UNAVAILABLE'),
  };
}

function computeTpmDeviceCode(ekHash, smbiosUuid) {
  const cleanEk = String(ekHash || '').replace(/[^A-F0-9]/gi, '').toUpperCase();
  const cleanUuid = String(smbiosUuid || '').trim().toUpperCase();
  const digest = crypto.createHash('sha256')
    .update('LevelsOfManagement|permanent-license|v2|TPM_EK:' + cleanEk + '|SMBIOS_UUID:' + cleanUuid, 'utf8')
    .digest('hex')
    .slice(0, 32)
    .toUpperCase();
  return digest.match(/.{1,4}/g).join('-');
}

function computeSmbiosDeviceCode(smbiosUuid) {
  const cleanUuid = String(smbiosUuid || '').trim().toUpperCase();
  const digest = crypto.createHash('sha256')
    .update('LevelsOfManagement|permanent-license|v2|SMBIOS_UUID:' + cleanUuid, 'utf8')
    .digest('hex')
    .slice(0, 32)
    .toUpperCase();
  return digest.match(/.{1,4}/g).join('-');
}

function readDeviceIdentity(options = {}) {
  const identity = (options && options.smbiosUuid)
    ? {
        mode: options.ekHash ? 'TPM' : 'SMBIOS',
        ekHash: options.ekHash ? String(options.ekHash).replace(/[^A-F0-9]/gi, '').toUpperCase() : null,
        smbiosUuid: String(options.smbiosUuid).trim().toUpperCase(),
        tpmStatus: options.tpmStatus || (options.ekHash ? 'AVAILABLE' : 'UNAVAILABLE'),
      }
    : readTpmIdentity(options);

  const smbiosDeviceCode = computeSmbiosDeviceCode(identity.smbiosUuid);
  const tpmDeviceCode = identity.ekHash ? computeTpmDeviceCode(identity.ekHash, identity.smbiosUuid) : null;
  const currentDeviceCode = tpmDeviceCode || smbiosDeviceCode;

  const candidateCodes = [];
  if (tpmDeviceCode) candidateCodes.push(tpmDeviceCode);
  candidateCodes.push(smbiosDeviceCode);

  return {
    ...identity,
    currentDeviceCode,
    tpmDeviceCode,
    smbiosDeviceCode,
    candidateCodes,
  };
}

function readTpmIdentity(options = {}) {
  const platform = options.platform || process.platform;
  if (platform !== 'win32') {
    const error = new Error('قراءة TPM EK وSMBIOS UUID متاحة على Windows فقط.');
    error.code = 'PLATFORM_NOT_SUPPORTED';
    throw error;
  }

  if (typeof options.execPowerShell === 'function') {
    const output = options.execPowerShell(buildTpmIdentityScript());
    return parseTpmIdentityOutput(output);
  }

  const script = buildTpmIdentityScript();
  const encodedScript = Buffer.from(script, 'utf16le').toString('base64');

  let output;
  try {
    output = execFileSync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy', 'Bypass',
      '-EncodedCommand', encodedScript,
    ], {
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 15000,
    });
  } catch (error) {
    const detail = String(error.stderr || error.message || '').trim();
    const isAccessDenied = /Access.*denied|Unauthorized|0x80070005|0x80280005/i.test(detail);
    const err = new Error(
      isAccessDenied
        ? 'لا تتوفر صلاحيات كافية للوصول إلى شريحة TPM. يرجى تشغيل البرنامج كمسؤول (Run as Administrator).'
        : 'تعذر تشغيل PowerShell لاستخراج هوية الجهاز: ' + (detail ? detail.slice(0, 300) : error.message)
    );
    err.code = isAccessDenied ? 'TPM_ACCESS_DENIED' : 'TPM_EXECUTION_ERROR';
    throw err;
  }

  return parseTpmIdentityOutput(output);
}

function getDeviceCode(options = {}) {
  if (options && options.ekHash && options.smbiosUuid) {
    return computeTpmDeviceCode(options.ekHash, options.smbiosUuid);
  }
  if (options && !options.ekHash && options.smbiosUuid) {
    return computeSmbiosDeviceCode(options.smbiosUuid);
  }
  return readDeviceIdentity(options).currentDeviceCode;
}

function resolvePublicKeyPath(options = {}) {
  const envPath = options.envPublicKeyPath !== undefined
    ? options.envPublicKeyPath
    : process.env.LEVELS_LICENSE_PUBLIC_KEY_PATH;
  if (envPath) {
    return path.resolve(envPath);
  }

  const resourcesPath = options.resourcesPath !== undefined ? options.resourcesPath : process.resourcesPath;
  const execPath = options.execPath !== undefined ? options.execPath : process.execPath;

  const candidates = [
    resourcesPath ? path.join(resourcesPath, 'license-public-key.pem') : null,
    path.join(__dirname, '..', 'resources', 'license-public-key.pem'),
    execPath ? path.join(path.dirname(execPath), 'resources', 'license-public-key.pem') : null,
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[0];
}

function getPublicKey(publicKeyOverride, options = {}) {
  if (publicKeyOverride) return publicKeyOverride;
  if (!options.ignoreEnvPublicKey && process.env.LEVELS_LICENSE_PUBLIC_KEY) {
    return process.env.LEVELS_LICENSE_PUBLIC_KEY.replace(/\\n/g, '\n');
  }
  const keyPath = resolvePublicKeyPath(options);
  if (!keyPath || !fs.existsSync(keyPath)) {
    throw new Error('مفتاح التحقق العام غير مثبت. انسخ المفتاح العام من تطبيق الهاتف إلى resources/license-public-key.pem ثم أعد بناء البرنامج.');
  }
  const key = fs.readFileSync(keyPath, 'utf8').trim();
  if (!key.includes('-----BEGIN PUBLIC KEY-----') || !key.includes('-----END PUBLIC KEY-----') || key.includes('PASTE_ANDROID_PUBLIC_KEY_HERE')) {
    throw new Error('ملف المفتاح العام غير مهيأ. استبدل محتواه بالمفتاح العام المنسوخ من تطبيق الهاتف.');
  }
  try {
    const parsedKey = crypto.createPublicKey(key);
    if (parsedKey.asymmetricKeyType !== 'ec') {
      throw new Error('Invalid key type');
    }
  } catch {
    throw new Error('ملف المفتاح العام للترخيص تالف أو بصيغة غير صالحة.');
  }
  return key;
}

function decodeBase64Url(value, label) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error(label + ' غير صالح.');
  const bytes = Buffer.from(value, 'base64url');
  if (!bytes.length || bytes.toString('base64url') !== value) throw new Error(label + ' غير صالح.');
  return bytes;
}

function normalizeDeclaredType(value) {
  if (value === undefined || value === null) return null;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'perpetual' || normalized === 'permanent') return 'permanent';
  if (normalized === 'trial') return 'trial';
  return 'unknown';
}

function resolveLicenseType(payload) {
  const fromEdition = normalizeDeclaredType(payload.edition);
  const fromLicenseType = normalizeDeclaredType(payload.licenseType);

  if (fromEdition === 'unknown' || fromLicenseType === 'unknown') {
    throw new Error('نوع الترخيص غير معروف أو غير مدعوم.');
  }
  if (fromEdition && fromLicenseType && fromEdition !== fromLicenseType) {
    throw new Error('تضارب في نوع الترخيص داخل بيانات السيريال.');
  }

  const resolved = fromLicenseType || fromEdition;
  if (resolved !== 'permanent' && resolved !== 'trial') {
    throw new Error('نوع الترخيص غير محدد داخل بيانات السيريال.');
  }

  return {
    licenseType: resolved,
    edition: resolved === 'permanent' ? 'perpetual' : 'trial',
  };
}

function parseLicenseCode(code, options = {}) {
  const parts = String(code || '').trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'SGP1') throw new Error('صيغة السيريال غير صحيحة.');
  const payloadBytes = decodeBase64Url(parts[1], 'بيانات السيريال');
  const signature = decodeBase64Url(parts[2], 'التوقيع الرقمي');
  const publicKey = getPublicKey(options.publicKey, options);
  const valid = crypto.verify('sha256', Buffer.from(parts[1], 'utf8'), publicKey, signature);
  if (!valid) throw new Error('السيريال غير معتمد أو تم التلاعب به.');

  let payload;
  try { payload = JSON.parse(payloadBytes.toString('utf8')); }
  catch { throw new Error('بيانات السيريال تالفة.'); }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('بيانات السيريال غير صالحة.');
  }

  if (payload.version !== 1 && payload.version !== 2) {
    throw new Error('إصدار بيانات الترخيص غير مدعوم.');
  }

  const { licenseType, edition } = resolveLicenseType(payload);

  const licenseId = typeof payload.licenseId === 'string' ? payload.licenseId.trim() : '';
  if (!licenseId || licenseId.length < 4 || licenseId.length > 128) {
    throw new Error('معرّف الترخيص غير صالح.');
  }

  if (!payload.deviceCode) {
    throw new Error('بيانات الترخيص لا تحتوي على رمز الجهاز.');
  }
  const normalizedPayloadDevice = normalizeDeviceCode(payload.deviceCode);
  let acceptedNormalizedCodes = [];
  if (Array.isArray(options.acceptedDeviceCodes) && options.acceptedDeviceCodes.length > 0) {
    acceptedNormalizedCodes = options.acceptedDeviceCodes.map(normalizeDeviceCode);
  } else if (options.deviceCode) {
    acceptedNormalizedCodes = [normalizeDeviceCode(options.deviceCode)];
  } else {
    try {
      const devId = readDeviceIdentity(options);
      acceptedNormalizedCodes = devId.candidateCodes.map(normalizeDeviceCode);
    } catch {
      acceptedNormalizedCodes = [normalizeDeviceCode(getDeviceCode(options))];
    }
  }

  if (!acceptedNormalizedCodes.includes(normalizedPayloadDevice)) {
    throw new Error('هذا السيريال مخصص لجهاز آخر.');
  }

  if (typeof payload.issuedAt !== 'string') {
    throw new Error('تاريخ إصدار الترخيص غير صالح.');
  }
  const issuedAtMs = Date.parse(payload.issuedAt);
  if (!Number.isFinite(issuedAtMs)) throw new Error('تاريخ إصدار الترخيص غير صالح.');

  let durationDays = null;
  const hasTrialDays = payload.trialDays !== undefined && payload.trialDays !== null;
  const hasDurationDays = payload.durationDays !== undefined && payload.durationDays !== null;

  if (licenseType === 'trial') {
    if (hasTrialDays && hasDurationDays && payload.trialDays !== payload.durationDays) {
      throw new Error('مدة الترخيص التجريبي متعارضة داخل السيريال.');
    }
    const rawDuration = hasTrialDays ? payload.trialDays : payload.durationDays;
    if (
      typeof rawDuration !== 'number' ||
      !Number.isFinite(rawDuration) ||
      !Number.isInteger(rawDuration) ||
      rawDuration < 1 ||
      rawDuration > MAX_TRIAL_DAYS
    ) {
      throw new Error('مدة الترخيص التجريبي غير صالحة.');
    }
    durationDays = rawDuration;
  } else {
    if (hasTrialDays && payload.trialDays !== 0) {
      throw new Error('الترخيص الدائم لا يمكن أن يحتوي على مدة تجريبية.');
    }
    if (hasDurationDays && payload.durationDays !== 0) {
      throw new Error('الترخيص الدائم لا يمكن أن يحتوي على مدة صلاحية.');
    }
  }

  return {
    ...payload,
    licenseId,
    deviceCode: normalizedPayloadDevice,
    licenseType,
    edition,
    durationDays,
  };
}

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map((item) => canonicalStringify(item)).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalStringify(value[k])).join(',') + '}';
}

function deriveIntegrityKey(normalizedDeviceCode) {
  return crypto
    .createHmac('sha256', 'SchoolGrades|LicenseIntegrity|v1')
    .update(String(normalizedDeviceCode), 'utf8')
    .digest();
}

function computeRecordHmac(recordWithoutHmac, normalizedDeviceCode) {
  const key = deriveIntegrityKey(normalizedDeviceCode);
  return crypto
    .createHmac('sha256', key)
    .update(canonicalStringify(recordWithoutHmac), 'utf8')
    .digest('hex');
}

function verifyRecordHmac(record, normalizedDeviceCode) {
  if (!record || typeof record !== 'object' || typeof record.hmac !== 'string') return false;
  if (!/^[a-f0-9]{64}$/i.test(record.hmac)) return false;
  const { hmac, ...rest } = record;
  const expected = computeRecordHmac(rest, normalizedDeviceCode);
  const actualBuf = Buffer.from(hmac.toLowerCase(), 'utf8');
  const expectedBuf = Buffer.from(expected.toLowerCase(), 'utf8');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value || '').trim(), 'utf8').digest('hex');
}

function writeFileAtomic(targetPath, content) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tempPath = `${targetPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, content, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tempPath, targetPath);
}

function resolveDefaultAnchorDirs() {
  if (process.platform !== 'win32') return [];
  const dirs = [];
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  if (localAppData) {
    dirs.push(path.join(localAppData, 'SchoolGrades'));
  }
  return dirs;
}

function createWindowsRegistryStore(normalizedDeviceCode) {
  const entropyBase64 = crypto
    .createHash('sha256')
    .update('SchoolGrades|DPAPI|v1|' + normalizedDeviceCode, 'utf8')
    .digest('base64');

  return {
    read() {
      if (process.platform !== 'win32') return null;
      const script = [
        "$ErrorActionPreference = 'Stop'",
        "Add-Type -AssemblyName System.Security",
        `$regPath = '${REGISTRY_KEY_PATH}'`,
        `if (-not (Test-Path $regPath)) { exit 0 }`,
        `$prop = Get-ItemProperty -Path $regPath -Name '${REGISTRY_VALUE_NAME}' -ErrorAction SilentlyContinue`,
        `if (-not $prop -or -not $prop.${REGISTRY_VALUE_NAME}) { exit 0 }`,
        `$cipherBytes = [Convert]::FromBase64String([string]$prop.${REGISTRY_VALUE_NAME})`,
        `$entropy = [Convert]::FromBase64String('${entropyBase64}')`,
        `$plainBytes = [System.Security.Cryptography.ProtectedData]::Unprotect($cipherBytes, $entropy, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)`,
        `[System.Text.Encoding]::UTF8.GetString($plainBytes)`
      ].join('; ');

      const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 8000,
      }).trim();

      if (!out) return null;
      return out;
    },
    write(serializedJson) {
      if (process.platform !== 'win32') return;
      const payloadBase64 = Buffer.from(String(serializedJson), 'utf8').toString('base64');
      const script = [
        "$ErrorActionPreference = 'Stop'",
        "Add-Type -AssemblyName System.Security",
        `$regPath = '${REGISTRY_KEY_PATH}'`,
        `if (-not (Test-Path $regPath)) { New-Item -Path $regPath -Force | Out-Null }`,
        `$plainBytes = [Convert]::FromBase64String('${payloadBase64}')`,
        `$entropy = [Convert]::FromBase64String('${entropyBase64}')`,
        `$cipherBytes = [System.Security.Cryptography.ProtectedData]::Protect($plainBytes, $entropy, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)`,
        `$cipherBase64 = [Convert]::ToBase64String($cipherBytes)`,
        `Set-ItemProperty -Path $regPath -Name '${REGISTRY_VALUE_NAME}' -Value $cipherBase64 -Type String`
      ].join('; ');

      execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 8000,
      });
    },
  };
}

function createLicenseManager(userDataPath, options = {}) {
  const licensePath = path.join(userDataPath, LICENSE_FILE);
  const ledgerPath = path.join(userDataPath, LEDGER_FILE);
  const anchorDirs = Array.isArray(options.anchorDirs) ? options.anchorDirs : resolveDefaultAnchorDirs();
  const anchorFiles = [ledgerPath, ...anchorDirs.map((dir) => path.join(dir, ANCHOR_FILE))];
  const readDeviceCode = typeof options.getDeviceCode === 'function'
    ? () => options.getDeviceCode()
    : () => getDeviceCode(options);
  const hasCustomClock = typeof options.now === 'function';
  const getSystemNowMs = () => {
    const val = hasCustomClock ? Number(options.now()) : Date.now();
    if (!Number.isFinite(val) || val <= 0) throw new Error('ساعة النظام غير صالحة.');
    return Math.floor(val);
  };

  // In-session monotonic floor to catch runtime clock rollbacks even before disk flush
  const sessionStartWallMs = hasCustomClock ? 0 : Date.now();
  const sessionStartMonoNs = hasCustomClock ? 0n : process.hrtime.bigint();
  const getSessionMonotonicFloorMs = () => {
    if (hasCustomClock) return 0;
    const elapsedMs = Number((process.hrtime.bigint() - sessionStartMonoNs) / 1_000_000n);
    return sessionStartWallMs + Math.max(0, elapsedMs);
  };

  let registryStoreInstance = options.registryStore || null;
  let registryCache = { loaded: false, raw: null };
  let lastRegistryWriteMs = 0;
  let lastLoggedIncidentKey = '';

  function emitSecurityEvent(eventType, details = {}) {
    if (typeof options.onSecurityEvent !== 'function') return;
    const incidentKey = `${eventType}:${details.licenseId || ''}:${details.code || ''}`;
    if (incidentKey === lastLoggedIncidentKey && eventType !== 'TRIAL_ACTIVATED') return;
    lastLoggedIncidentKey = incidentKey;
    try {
      options.onSecurityEvent({
        eventType,
        timestamp: new Date(getSystemNowMs()).toISOString(),
        ...details,
      });
    } catch {
      // Never allow audit logging failure to disrupt license verification
    }
  }

  function getRegistryAdapter(normalizedDeviceCode) {
    if (registryStoreInstance) return registryStoreInstance;
    if (process.platform === 'win32' && options.useWindowsRegistry !== false) {
      registryStoreInstance = createWindowsRegistryStore(normalizedDeviceCode);
      return registryStoreInstance;
    }
    return null;
  }

  function encodeEnvelope(record) {
    return Buffer.from(JSON.stringify(record), 'utf8').toString('base64url');
  }

  function decodeEnvelope(rawText) {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('{')) {
      return JSON.parse(trimmed);
    }
    const jsonStr = Buffer.from(trimmed, 'base64url').toString('utf8');
    return JSON.parse(jsonStr);
  }

  function buildSignedLedger(ledgerData, normalizedDeviceCode) {
    const body = {
      version: 1,
      deviceCode: normalizedDeviceCode,
      lastTrustedTimeMs: Math.floor(Number(ledgerData.lastTrustedTimeMs) || 0),
      trials: ledgerData.trials || {},
      updatedAtMs: Math.floor(Number(ledgerData.updatedAtMs) || 0),
    };
    return {
      ...body,
      hmac: computeRecordHmac(body, normalizedDeviceCode),
    };
  }

  function loadMergedLedger(normalizedDeviceCode, alternateCodes = []) {
    const validLedgers = [];
    let corruptionDetected = false;
    let totalPresentStores = 0;
    const acceptedCodes = [normalizedDeviceCode, ...(Array.isArray(alternateCodes) ? alternateCodes.map(normalizeDeviceCode) : [])];

    for (const filePath of anchorFiles) {
      if (!fs.existsSync(filePath)) continue;
      totalPresentStores++;
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = decodeEnvelope(raw);
        if (!parsed || !acceptedCodes.includes(parsed.deviceCode) || !verifyRecordHmac(parsed, parsed.deviceCode)) {
          corruptionDetected = true;
          continue;
        }
        validLedgers.push(parsed);
      } catch {
        corruptionDetected = true;
      }
    }

    const reg = getRegistryAdapter(normalizedDeviceCode);
    if (reg) {
      try {
        const rawReg = registryCache.loaded ? registryCache.raw : reg.read();
        registryCache = { loaded: true, raw: rawReg };
        if (rawReg) {
          totalPresentStores++;
          const parsedReg = decodeEnvelope(rawReg);
          if (!parsedReg || !acceptedCodes.includes(parsedReg.deviceCode) || !verifyRecordHmac(parsedReg, parsedReg.deviceCode)) {
            corruptionDetected = true;
          } else {
            validLedgers.push(parsedReg);
          }
        }
      } catch {
        // Registry unavailable in constrained context; do not falsely mark corruption unless payload existed and failed HMAC
      }
    }

    const merged = {
      version: 1,
      deviceCode: normalizedDeviceCode,
      lastTrustedTimeMs: 0,
      trials: {},
      updatedAtMs: 0,
    };

    for (const ledger of validLedgers) {
      if (Number(ledger.lastTrustedTimeMs) > merged.lastTrustedTimeMs) {
        merged.lastTrustedTimeMs = Math.floor(Number(ledger.lastTrustedTimeMs));
      }
      if (Number(ledger.updatedAtMs) > merged.updatedAtMs) {
        merged.updatedAtMs = Math.floor(Number(ledger.updatedAtMs));
      }
      if (ledger.trials && typeof ledger.trials === 'object') {
        for (const [id, trial] of Object.entries(ledger.trials)) {
          if (!trial || typeof trial !== 'object') continue;
          const startedAt = Number(trial.trialStartedAtMs);
          const duration = Number(trial.durationDays);
          const expiresAt = Number(trial.expiresAtMs);
          if (!Number.isFinite(startedAt) || !Number.isInteger(duration) || !Number.isFinite(expiresAt)) continue;
          const existing = merged.trials[id];
          if (!existing || startedAt < existing.trialStartedAtMs) {
            merged.trials[id] = {
              licenseId: String(trial.licenseId || id),
              serialDigest: String(trial.serialDigest || ''),
              durationDays: duration,
              trialStartedAtMs: startedAt,
              expiresAtMs: expiresAt,
            };
          }
        }
      }
    }

    return {
      ledger: merged,
      corruptionDetected,
      validStoreCount: validLedgers.length,
      totalPresentStores,
    };
  }

  function persistLedger(ledgerData, normalizedDeviceCode, persistOptions = {}) {
    const signed = buildSignedLedger(
      { ...ledgerData, updatedAtMs: getSystemNowMs() },
      normalizedDeviceCode
    );
    const encoded = encodeEnvelope(signed);

    for (const filePath of anchorFiles) {
      try {
        writeFileAtomic(filePath, encoded);
      } catch {
        // Primary userData ledger failure will surface on primary license commit if directory is non-writable
      }
    }

    const reg = getRegistryAdapter(normalizedDeviceCode);
    if (reg) {
      const systemNow = getSystemNowMs();
      const shouldWriteRegistry = persistOptions.forceRegistry || (systemNow - lastRegistryWriteMs >= 60 * 1000);
      if (shouldWriteRegistry) {
        try {
          reg.write(encoded);
          registryCache = { loaded: true, raw: encoded };
          lastRegistryWriteMs = systemNow;
        } catch {
          // Best-effort registry persistence on Windows
        }
      }
    }

    return signed;
  }

  function advanceTrustedClockIfSafe(mergedInfo, normalizedDeviceCode, currentTimeMs, forcePersist = false) {
    const { ledger } = mergedInfo;
    if (currentTimeMs > ledger.lastTrustedTimeMs) {
      const delta = currentTimeMs - ledger.lastTrustedTimeMs;
      ledger.lastTrustedTimeMs = currentTimeMs;
      if (forcePersist || delta >= 1000) {
        persistLedger(ledger, normalizedDeviceCode, { forceRegistry: forcePersist || delta >= 5 * 60 * 1000 });
      }
    }
  }

  function getStatus() {
    let deviceCode = '';
    try {
      const devIdentity = (typeof options.getDeviceCode === 'function')
        ? null
        : (() => { try { return readDeviceIdentity(options); } catch { return null; } })();

      deviceCode = readDeviceCode();
      const normalizedDevice = normalizeDeviceCode(deviceCode);
      const candidateCodes = devIdentity
        ? devIdentity.candidateCodes.map(normalizeDeviceCode)
        : [normalizedDevice];

      if (!fs.existsSync(licensePath)) {
        const mergedInfo = loadMergedLedger(normalizedDevice, candidateCodes);
        const systemNowMs = getSystemNowMs();
        const monoFloorMs = getSessionMonotonicFloorMs();
        const floor = Math.max(mergedInfo.ledger.lastTrustedTimeMs || 0, monoFloorMs || 0);
        const clockTampered = floor > 0 && (systemNowMs + CLOCK_ROLLBACK_TOLERANCE_MS) < floor;
        if (!clockTampered) {
          advanceTrustedClockIfSafe(mergedInfo, normalizedDevice, systemNowMs, false);
        }
        return {
          activated: false,
          deviceCode,
          clockTampered,
          errorCode: clockTampered ? 'CLOCK_TAMPERED' : 'LICENSE_REQUIRED',
          error: clockTampered ? 'تم اكتشاف إرجاع تاريخ أو ساعة النظام إلى وقت سابق.' : undefined,
        };
      }

      let saved;
      try {
        saved = JSON.parse(fs.readFileSync(licensePath, 'utf8'));
      } catch {
        emitSecurityEvent('LICENSE_FILE_CORRUPTED', { code: 'TAMPERED_LICENSE_DATA' });
        return {
          activated: false,
          deviceCode,
          errorCode: 'TAMPERED_LICENSE_DATA',
          error: 'بيانات الترخيص المحلية تالفة أو تم العبث بها.',
        };
      }

      const acceptedCodesForSaved = [...candidateCodes];
      let savedPayloadDevice = '';
      try {
        const parts = String(saved.licenseCode || '').trim().split('.');
        if (parts.length === 3 && parts[0] === 'SGP1') {
          const payloadRaw = Buffer.from(parts[1], 'base64url').toString('utf8');
          const p = JSON.parse(payloadRaw);
          if (p && p.deviceCode) {
            savedPayloadDevice = normalizeDeviceCode(p.deviceCode);
          }
        }
      } catch {}

      if (savedPayloadDevice && !acceptedCodesForSaved.includes(savedPayloadDevice)) {
        const currentSmbiosUuid = devIdentity ? devIdentity.smbiosUuid : null;
        if (currentSmbiosUuid) {
          if (saved.boundSmbiosUuid === currentSmbiosUuid) {
            acceptedCodesForSaved.push(savedPayloadDevice);
          } else if (!saved.boundSmbiosUuid) {
            acceptedCodesForSaved.push(savedPayloadDevice);
            try {
              writeFileAtomic(licensePath, JSON.stringify({
                ...saved,
                boundSmbiosUuid: currentSmbiosUuid,
              }));
            } catch {}
          }
        }
      }

      const payload = parseLicenseCode(saved.licenseCode, {
        publicKey: options.publicKey,
        resourcesPath: options.resourcesPath,
        execPath: options.execPath,
        envPublicKeyPath: options.envPublicKeyPath,
        ignoreEnvPublicKey: options.ignoreEnvPublicKey,
        acceptedDeviceCodes: acceptedCodesForSaved,
      });

      // Permanent license: preserve existing behavior completely without expiration or clock-lock interference
      if (payload.licenseType === 'permanent') {
        return {
          activated: true,
          deviceCode: payload.deviceCode || deviceCode,
          licenseId: payload.licenseId,
          issuedAt: payload.issuedAt,
          edition: 'perpetual',
          licenseType: 'permanent',
          durationDays: null,
          trialStartedAt: null,
          expiresAt: null,
          remainingDays: null,
          expired: false,
          clockTampered: false,
        };
      }

      // Trial license validation & integrity cross-checks
      const activeTrialDevice = acceptedCodesForSaved.includes(normalizedDevice)
        ? normalizedDevice
        : (savedPayloadDevice || normalizedDevice);

      const mergedInfo = loadMergedLedger(activeTrialDevice, acceptedCodesForSaved);
      const systemNowMs = getSystemNowMs();
      const monoFloorMs = getSessionMonotonicFloorMs();

      if (mergedInfo.corruptionDetected) {
        emitSecurityEvent('ANCHOR_TAMPERED', { code: 'ANCHOR_INTEGRITY' });
      }

      const expectedSerialDigest = sha256Hex(saved.licenseCode);
      const isSavedHmacValid = verifyRecordHmac(saved, activeTrialDevice) || (savedPayloadDevice && verifyRecordHmac(saved, savedPayloadDevice));

      if (
        !saved ||
        saved.licenseType !== 'trial' ||
        saved.licenseId !== payload.licenseId ||
        saved.durationDays !== payload.durationDays ||
        saved.serialDigest !== expectedSerialDigest ||
        !Number.isFinite(Number(saved.trialStartedAtMs)) ||
        !Number.isFinite(Number(saved.expiresAtMs)) ||
        !isSavedHmacValid
      ) {
        emitSecurityEvent('TRIAL_FILE_TAMPERED', { licenseId: payload.licenseId, code: 'TAMPERED_LICENSE_DATA' });
        return {
          activated: false,
          deviceCode,
          licenseId: payload.licenseId,
          issuedAt: payload.issuedAt,
          edition: 'trial',
          licenseType: 'trial',
          durationDays: payload.durationDays,
          errorCode: 'TAMPERED_LICENSE_DATA',
          error: 'تم اكتشاف تعديل غير مصرح به في بيانات الترخيص التجريبي.',
        };
      }

      const trialStartedAtMs = Number(saved.trialStartedAtMs);
      const expectedExpiresAtMs = trialStartedAtMs + payload.durationDays * DAY_MS;
      if (Number(saved.expiresAtMs) !== expectedExpiresAtMs) {
        emitSecurityEvent('TRIAL_EXPIRY_TAMPERED', { licenseId: payload.licenseId, code: 'TAMPERED_LICENSE_DATA' });
        return {
          activated: false,
          deviceCode,
          licenseId: payload.licenseId,
          issuedAt: payload.issuedAt,
          edition: 'trial',
          licenseType: 'trial',
          durationDays: payload.durationDays,
          errorCode: 'TAMPERED_LICENSE_DATA',
          error: 'تم اكتشاف تضارب في مدة أو تاريخ انتهاء الترخيص التجريبي.',
        };
      }

      const ledgerTrial = mergedInfo.ledger.trials[payload.licenseId];
      if (ledgerTrial) {
        if (
          ledgerTrial.trialStartedAtMs !== trialStartedAtMs ||
          ledgerTrial.expiresAtMs !== expectedExpiresAtMs ||
          ledgerTrial.durationDays !== payload.durationDays ||
          (ledgerTrial.serialDigest && ledgerTrial.serialDigest !== expectedSerialDigest)
        ) {
          emitSecurityEvent('TRIAL_ANCHOR_MISMATCH', { licenseId: payload.licenseId, code: 'TAMPERED_LICENSE_DATA' });
          return {
            activated: false,
            deviceCode,
            licenseId: payload.licenseId,
            issuedAt: payload.issuedAt,
            edition: 'trial',
            licenseType: 'trial',
            durationDays: payload.durationDays,
            trialStartedAt: new Date(ledgerTrial.trialStartedAtMs).toISOString(),
            expiresAt: new Date(ledgerTrial.expiresAtMs).toISOString(),
            errorCode: 'TAMPERED_LICENSE_DATA',
            error: 'تم اكتشاف محاولة استبدال أو إعادة ضبط بيانات الفترة التجريبية.',
          };
        }
      } else if (mergedInfo.corruptionDetected && mergedInfo.validStoreCount === 0) {
        emitSecurityEvent('TRIAL_LEDGER_CORRUPTED', { licenseId: payload.licenseId, code: 'TAMPERED_LICENSE_DATA' });
        return {
          activated: false,
          deviceCode,
          licenseId: payload.licenseId,
          issuedAt: payload.issuedAt,
          edition: 'trial',
          licenseType: 'trial',
          durationDays: payload.durationDays,
          errorCode: 'TAMPERED_LICENSE_DATA',
          error: 'تعذر التحقق من سلامة سجل الفترة التجريبية المحفوظ.',
        };
      } else {
        // Re-seed surviving ledger copy from authenticated primary trial record
        mergedInfo.ledger.trials[payload.licenseId] = {
          licenseId: payload.licenseId,
          serialDigest: expectedSerialDigest,
          durationDays: payload.durationDays,
          trialStartedAtMs,
          expiresAtMs: expectedExpiresAtMs,
        };
        persistLedger(mergedInfo.ledger, normalizedDevice, { forceRegistry: true });
      }

      const trustedFloorMs = Math.max(
        mergedInfo.ledger.lastTrustedTimeMs || 0,
        trialStartedAtMs,
        monoFloorMs || 0
      );
      const clockTampered = (systemNowMs + CLOCK_ROLLBACK_TOLERANCE_MS) < trustedFloorMs;
      const effectiveNowMs = Math.max(systemNowMs, trustedFloorMs);

      if (clockTampered) {
        emitSecurityEvent('CLOCK_ROLLBACK_DETECTED', {
          licenseId: payload.licenseId,
          code: 'CLOCK_TAMPERED',
          systemTime: new Date(systemNowMs).toISOString(),
          lastTrustedTime: new Date(trustedFloorMs).toISOString(),
        });
      } else {
        advanceTrustedClockIfSafe(mergedInfo, normalizedDevice, systemNowMs, false);
      }

      const msRemaining = Math.max(0, expectedExpiresAtMs - effectiveNowMs);
      const expired = effectiveNowMs >= expectedExpiresAtMs;
      const remainingDays = expired ? 0 : Math.ceil(msRemaining / DAY_MS);

      if (expired) {
        emitSecurityEvent('TRIAL_EXPIRED', {
          licenseId: payload.licenseId,
          code: 'TRIAL_EXPIRED',
          expiresAt: new Date(expectedExpiresAtMs).toISOString(),
        });
        return {
          activated: false,
          deviceCode,
          licenseId: payload.licenseId,
          issuedAt: payload.issuedAt,
          edition: 'trial',
          licenseType: 'trial',
          durationDays: payload.durationDays,
          trialStartedAt: new Date(trialStartedAtMs).toISOString(),
          expiresAt: new Date(expectedExpiresAtMs).toISOString(),
          remainingDays: 0,
          expired: true,
          clockTampered,
          lastTrustedTime: new Date(Math.max(mergedInfo.ledger.lastTrustedTimeMs || 0, trustedFloorMs)).toISOString(),
          errorCode: 'TRIAL_EXPIRED',
          error: clockTampered
            ? 'انتهت الفترة التجريبية للبرنامج وتم اكتشاف إرجاع ساعة النظام.'
            : 'انتهت الفترة التجريبية للبرنامج. يرجى إدخال سيريال جديد للتفعيل.',
        };
      }

      if (clockTampered) {
        return {
          activated: false,
          deviceCode,
          licenseId: payload.licenseId,
          issuedAt: payload.issuedAt,
          edition: 'trial',
          licenseType: 'trial',
          durationDays: payload.durationDays,
          trialStartedAt: new Date(trialStartedAtMs).toISOString(),
          expiresAt: new Date(expectedExpiresAtMs).toISOString(),
          remainingDays,
          expired: false,
          clockTampered: true,
          lastTrustedTime: new Date(trustedFloorMs).toISOString(),
          errorCode: 'CLOCK_TAMPERED',
          error: 'تم اكتشاف إرجاع تاريخ أو ساعة النظام إلى وقت سابق. يرجى ضبط الساعة للوقت الصحيح لاستئناف العمل.',
        };
      }

      return {
        activated: true,
        deviceCode,
        licenseId: payload.licenseId,
        issuedAt: payload.issuedAt,
        edition: 'trial',
        licenseType: 'trial',
        durationDays: payload.durationDays,
        trialStartedAt: new Date(trialStartedAtMs).toISOString(),
        expiresAt: new Date(expectedExpiresAtMs).toISOString(),
        remainingDays,
        expired: false,
        clockTampered: false,
        lastTrustedTime: new Date(Math.max(mergedInfo.ledger.lastTrustedTimeMs || 0, systemNowMs)).toISOString(),
      };
    } catch (error) {
      return {
        activated: false,
        deviceCode,
        errorCode: error.code || 'INVALID_LICENSE',
        error: error.message || 'ملف الترخيص غير صالح.',
      };
    }
  }

  function activate(licenseCode) {
    const trimmedCode = String(licenseCode || '').trim();
    const devIdentity = (typeof options.getDeviceCode === 'function')
      ? null
      : (() => { try { return readDeviceIdentity(options); } catch { return null; } })();

    const candidateCodes = devIdentity
      ? devIdentity.candidateCodes.map(normalizeDeviceCode)
      : [normalizeDeviceCode(readDeviceCode())];
    const normalizedDevice = candidateCodes[0];

    const payload = parseLicenseCode(trimmedCode, {
      publicKey: options.publicKey,
      resourcesPath: options.resourcesPath,
      execPath: options.execPath,
      envPublicKeyPath: options.envPublicKeyPath,
      ignoreEnvPublicKey: options.ignoreEnvPublicKey,
      acceptedDeviceCodes: candidateCodes,
    });

    const mergedInfo = loadMergedLedger(normalizedDevice, candidateCodes);
    const systemNowMs = getSystemNowMs();
    const monoFloorMs = getSessionMonotonicFloorMs();

    if (payload.licenseType === 'permanent') {
      // Advance trusted clock if system clock is valid, without blocking permanent activation
      if ((systemNowMs + CLOCK_ROLLBACK_TOLERANCE_MS) >= (mergedInfo.ledger.lastTrustedTimeMs || 0)) {
        advanceTrustedClockIfSafe(mergedInfo, normalizedDevice, systemNowMs, true);
      }
      writeFileAtomic(licensePath, JSON.stringify({
        version: 2,
        licenseCode: trimmedCode,
        licenseId: payload.licenseId,
        licenseType: 'permanent',
        boundSmbiosUuid: devIdentity ? devIdentity.smbiosUuid : undefined,
      }));
      emitSecurityEvent('PERMANENT_ACTIVATED', { licenseId: payload.licenseId, code: 'PERMANENT_ACTIVATED' });
      return getStatus();
    }

    // Trial activation
    const trustedFloorMs = Math.max(mergedInfo.ledger.lastTrustedTimeMs || 0, monoFloorMs || 0);
    if (trustedFloorMs > 0 && (systemNowMs + CLOCK_ROLLBACK_TOLERANCE_MS) < trustedFloorMs) {
      emitSecurityEvent('CLOCK_ROLLBACK_ON_ACTIVATE', {
        licenseId: payload.licenseId,
        code: 'CLOCK_TAMPERED',
        systemTime: new Date(systemNowMs).toISOString(),
        lastTrustedTime: new Date(trustedFloorMs).toISOString(),
      });
      throw new Error('تم اكتشاف إرجاع تاريخ أو ساعة النظام. يرجى ضبط الساعة للوقت الصحيح قبل تفعيل الترخيص التجريبي.');
    }

    const serialDigest = sha256Hex(trimmedCode);
    const existingTrial = mergedInfo.ledger.trials[payload.licenseId];

    let trialStartedAtMs;
    let expiresAtMs;
    let isFirstActivation = false;

    if (existingTrial) {
      if (
        existingTrial.durationDays !== payload.durationDays ||
        (existingTrial.serialDigest && existingTrial.serialDigest !== serialDigest)
      ) {
        throw new Error('بيانات السيريال التجريبي لا تطابق سجل التفعيل السابق لهذا المعرّف.');
      }
      trialStartedAtMs = existingTrial.trialStartedAtMs;
      expiresAtMs = existingTrial.expiresAtMs;
    } else {
      isFirstActivation = true;
      trialStartedAtMs = systemNowMs;
      expiresAtMs = trialStartedAtMs + payload.durationDays * DAY_MS;
      mergedInfo.ledger.trials[payload.licenseId] = {
        licenseId: payload.licenseId,
        serialDigest,
        durationDays: payload.durationDays,
        trialStartedAtMs,
        expiresAtMs,
      };
    }

    mergedInfo.ledger.lastTrustedTimeMs = Math.max(mergedInfo.ledger.lastTrustedTimeMs || 0, systemNowMs);
    // Commit protected anchors FIRST so crash mid-activation never grants a second start date
    persistLedger(mergedInfo.ledger, normalizedDevice, { forceRegistry: true });

    const primaryBody = {
      version: 2,
      licenseCode: trimmedCode,
      serialDigest,
      licenseId: payload.licenseId,
      licenseType: 'trial',
      durationDays: payload.durationDays,
      trialStartedAtMs,
      expiresAtMs,
    };
    const signedPrimary = {
      ...primaryBody,
      hmac: computeRecordHmac(primaryBody, normalizedDevice),
    };
    writeFileAtomic(licensePath, JSON.stringify(signedPrimary));

    if (isFirstActivation) {
      emitSecurityEvent('TRIAL_ACTIVATED', {
        licenseId: payload.licenseId,
        code: 'TRIAL_ACTIVATED',
        durationDays: payload.durationDays,
        expiresAt: new Date(expiresAtMs).toISOString(),
      });
    }

    return getStatus();
  }

  function recordHeartbeat() {
    try {
      const deviceCode = readDeviceCode();
      const normalizedDevice = normalizeDeviceCode(deviceCode);
      const mergedInfo = loadMergedLedger(normalizedDevice);
      const systemNowMs = getSystemNowMs();
      const monoFloorMs = getSessionMonotonicFloorMs();
      const floor = Math.max(mergedInfo.ledger.lastTrustedTimeMs || 0, monoFloorMs || 0);
      if ((systemNowMs + CLOCK_ROLLBACK_TOLERANCE_MS) >= floor) {
        advanceTrustedClockIfSafe(mergedInfo, normalizedDevice, systemNowMs, true);
      }
    } catch {
      // Best-effort heartbeat on shutdown / interval
    }
  }

  function assertActivated() {
    const status = getStatus();
    if (!status.activated) {
      const message = status.error || 'يجب تفعيل البرنامج بسيريال صالح قبل استخدامه.';
      const error = new Error(message);
      error.code = status.errorCode || 'LICENSE_REQUIRED';
      error.licenseStatus = status;
      throw error;
    }
    return status;
  }

  return { getStatus, activate, assertActivated, recordHeartbeat };
}

module.exports = {
  createLicenseManager,
  getDeviceCode,
  getPublicKey,
  resolvePublicKeyPath,
  parseLicenseCode,
  normalizeDeviceCode,
  readTpmIdentity,
  readDeviceIdentity,
  computeTpmDeviceCode,
  computeSmbiosDeviceCode,
  buildTpmIdentityScript,
  parseTpmIdentityOutput,
  DAY_MS,
  CLOCK_ROLLBACK_TOLERANCE_MS,
};
