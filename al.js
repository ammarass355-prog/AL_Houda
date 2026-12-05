// ==========================================
// 1. الإعدادات العامة وطبقات الحماية (أوفلاين + طوابير + JSON)
// ==========================================
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxjO_kVK2zCchn4OypC9NksIqE1QuwiuXRiEYVT2mSNfdpRhrKzuIo4ffM209mUHk9A/exec";
const PASSWORDS = { admin: "Ammar@444", assistant: "AL_HOUDA" };
const PENDING_QUEUE_KEY = "smart_system_pending_queue_v1";
const PENDING_MIRROR_KEY = "smart_system_pending_mirror_v1";
const STUDENTS_CACHE_KEY = "smart_system_students_cache_v1";
const STUDENTS_MIRROR_KEY = "smart_system_students_mirror_v1";
const BACKUPS_STORAGE_KEY = "smart_system_backups_v1";
const WA_TEMPLATES_KEY = "smart_system_wa_templates_v1";
const WA_OUTBOX_KEY = "smart_system_wa_outbox_v1";
const WA_BROADCAST_KEY = "smart_system_wa_broadcast_v1";
const SHEET_ATTENDANCE_CACHE_KEY = "smart_system_sheet_attendance_v1";
const MOBILE_ATTENDANCE_LOG_KEY = "smart_system_mobile_attendance_v1";
const BARCODE_LIB_CACHE_NAME = "smart_system_barcode_lib_v1";
const BARCODE_LIB_URLS = [
    "./html5-qrcode.min.js",
    "https://unpkg.com/html5-qrcode",
    "https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js"
];
const MAX_BACKUPS_COUNT = 8;
const DUPLICATE_SCAN_WINDOW_MS = 10000; // رفض تكرار نفس الكود خلال 10 ثوانٍ

let html5QrCode = null;
let currentScanType = "";
let currentRole = "";
let isContinuousScan = false;
let lastScannedCode = "";
let lastScanTimestamp = 0;
let isFlushingQueue = false;

// حالة الحضور وتأكيد الحضور
let attendanceTabMode = "normal"; // 'normal' | 'repeated'
let attendanceConfirmed = false;
let firstSessionPresentIds = new Set();
let repeatedPresentIds = new Set();

// حالة تأكيد الحسم والمكافأة بعد الضغط على "تم"
let activeDeductionData = null;
let activeRewardMarks = null;

// كاش الطلاب المحلي المتزامن مع التخزين والنسخ الاحتياطية
const sessionStudentsCache = loadPersistedStudentsCache();

// ==========================================
// إضافة: تحميل وتخزين مكتبة الباركود في الكاش تلقائياً (أونلاين ثم أوفلاين)
// ==========================================
function getDetectedBarcodeScriptUrls() {
    const detected = [];
    document.querySelectorAll("script[src]").forEach(s => {
        const src = s.getAttribute("src") || "";
        if (/html5-qrcode/i.test(src)) {
            detected.push(s.src || src);
        }
    });
    return Array.from(new Set([...detected, ...BARCODE_LIB_URLS]));
}

async function cacheBarcodeLibraryOnline() {
    if (!("caches" in window) || !navigator.onLine) return;
    try {
        const cache = await caches.open(BARCODE_LIB_CACHE_NAME);
        const urls = getDetectedBarcodeScriptUrls();
        for (const url of urls) {
            try {
                const existing = await cache.match(url);
                if (existing) return;
                const resp = await fetch(url, { mode: "cors" }).catch(() => fetch(url));
                if (resp && resp.ok) {
                    await cache.put(url, resp.clone());
                    return;
                }
            } catch (_) {}
        }
    } catch (err) {
        console.log("تنبيه كاش مكتبة الباركود:", err);
    }
}

async function ensureBarcodeLibraryLoaded() {
    if (typeof Html5Qrcode !== "undefined") {
        cacheBarcodeLibraryOnline();
        return true;
    }
    if ("caches" in window) {
        try {
            const cache = await caches.open(BARCODE_LIB_CACHE_NAME);
            const urls = getDetectedBarcodeScriptUrls();
            for (const url of urls) {
                const cachedResp = await cache.match(url);
                if (cachedResp) {
                    const codeText = await cachedResp.text();
                    if (codeText && codeText.length > 500) {
                        const scriptEl = document.createElement("script");
                        scriptEl.textContent = codeText;
                        document.head.appendChild(scriptEl);
                        if (typeof Html5Qrcode !== "undefined") {
                            return true;
                        }
                    }
                }
            }
        } catch (_) {}
    }
    if (navigator.onLine) {
        const urls = getDetectedBarcodeScriptUrls();
        for (const url of urls) {
            const loaded = await new Promise((resolve) => {
                const scriptEl = document.createElement("script");
                scriptEl.src = url;
                scriptEl.async = true;
                scriptEl.onload = () => resolve(typeof Html5Qrcode !== "undefined");
                scriptEl.onerror = () => resolve(false);
                document.head.appendChild(scriptEl);
            });
            if (loaded) {
                await cacheBarcodeLibraryOnline();
                return true;
            }
        }
    }
    return typeof Html5Qrcode !== "undefined";
}

function createEmptySabr() {
    return {
        sabr1: "", sabr2: "", sabr3: "", sabr4: "", sabr5: "",
        sabr6: "", sabr7: "", sabr8: "", sabr9: "", sabr10: ""
    };
}

function normalizePreferredPhoneChoice(val) {
    return val === "mother" ? "mother" : "father";
}

function normalizeStudentRecord(id, raw = {}) {
    const sabr = createEmptySabr();
    if (raw.sabr && typeof raw.sabr === "object") {
        for (let i = 1; i <= 10; i++) {
            const key = `sabr${i}`;
            if (raw.sabr[key] !== undefined && raw.sabr[key] !== null) {
                sabr[key] = raw.sabr[key];
            }
        }
    }
    return {
        id: String(id).trim(),
        number: raw.number ?? "",
        name: raw.name ?? "",
        circle: raw.circle ?? "",
        circleCat: raw.circleCat ?? "",
        quranDay: raw.quranDay ?? "",
        groupNum: raw.groupNum ?? "",
        grade: raw.grade ?? "",
        fatherPhone: raw.fatherPhone ?? "",
        motherPhone: raw.motherPhone ?? "",
        preferredPhone: normalizePreferredPhoneChoice(raw.preferredPhone),
        notes: raw.notes ?? "",
        points: Number(raw.points || 0),
        deductionsCount: Number(raw.deductionsCount || 0),
        sabr
    };
}

function parseStudentsObject(rawObj) {
    const normalized = {};
    if (rawObj && typeof rawObj === "object") {
        Object.keys(rawObj).forEach(id => {
            if (String(id).trim()) {
                normalized[String(id).trim()] = normalizeStudentRecord(id, rawObj[id]);
            }
        });
    }
    return normalized;
}

function loadPersistedStudentsCache() {
    try {
        const primaryRaw = localStorage.getItem(STUDENTS_CACHE_KEY);
        if (primaryRaw) {
            const parsed = JSON.parse(primaryRaw);
            const normalized = parseStudentsObject(parsed);
            if (Object.keys(normalized).length > 0) return normalized;
        }
    } catch (_) {}
    try {
        const mirrorRaw = localStorage.getItem(STUDENTS_MIRROR_KEY);
        if (mirrorRaw) {
            const parsedMirror = JSON.parse(mirrorRaw);
            return parseStudentsObject(parsedMirror);
        }
    } catch (_) {}
    return {};
}

function persistStudentsCache() {
    try {
        const serialized = JSON.stringify(sessionStudentsCache);
        localStorage.setItem(STUDENTS_CACHE_KEY, serialized);
        localStorage.setItem(STUDENTS_MIRROR_KEY, serialized);
        updateTopStatusBar();
    } catch (err) {
        console.error("تعذر حفظ كاش الطلاب محلياً:", err);
    }
}

function cacheStudent(studentId, studentRecord) {
    const cleanId = String(studentId || "").trim();
    if (!cleanId || !studentRecord) return;
    sessionStudentsCache[cleanId] = normalizeStudentRecord(cleanId, studentRecord);
    persistStudentsCache();
}

function removeCachedStudent(studentId) {
    const cleanId = String(studentId || "").trim();
    if (!cleanId) return;
    delete sessionStudentsCache[cleanId];
    persistStudentsCache();
}

function removeTestStudentsIfAny(customIdsOrNames = []) {
    const testMatchers = customIdsOrNames.map(x => String(x || "").trim().toLowerCase()).filter(Boolean);
    if (!testMatchers.length) return;
    let removedAny = false;
    Object.keys(sessionStudentsCache).forEach(id => {
        const st = sessionStudentsCache[id];
        const idMatch = testMatchers.includes(String(id).toLowerCase());
        const nameMatch = testMatchers.includes(String(st?.name || "").trim().toLowerCase());
        if (idMatch || nameMatch) {
            delete sessionStudentsCache[id];
            removedAny = true;
        }
    });
    if (removedAny) {
        persistStudentsCache();
    }
}

// ==========================================
// إضافة: إضافة حضور وحسم بالاسم (أسلوب أمازون / بحث سريع بالاسم أو الرقم أو الكود)
// ==========================================
function searchStudentsByNameOrCode(query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return [];
    return Object.values(sessionStudentsCache)
        .filter(st => {
            const hay = `${st.name || ""} ${st.number || ""} ${st.id || ""} ${st.circle || ""}`.toLowerCase();
            return hay.includes(q);
        })
        .slice(0, 8);
}

function renderAmazonQuickSearchResults(mode, query) {
    const boxId = mode === "attendance" ? "amazon-att-results" : "amazon-ded-results";
    const box = document.getElementById(boxId);
    if (!box) return;
    const q = String(query || "").trim();
    if (!q) {
        box.innerHTML = "";
        return;
    }
    const matches = searchStudentsByNameOrCode(q);
    if (!matches.length) {
        box.innerHTML = `<div style="padding:10px; font-size:12px; color:var(--text-muted); text-align:center;">لا يوجد طالب مطابق</div>`;
        return;
    }
    box.innerHTML = matches.map(st => {
        const actionBtn = mode === "attendance"
            ? `<button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px;" onclick="applyAttendanceByName('${escapeHtmlAttr(st.id)}')">تسجيل حضور</button>`
            : `<button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px;" onclick="applyDeductionByName('${escapeHtmlAttr(st.id)}')">تطبيق الحسم</button>`;
        return `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:var(--bg-surface); padding:9px 11px; border-radius:10px; margin-top:6px; border:1px solid rgba(255,255,255,0.08);">
                <div style="font-size:12.5px;">
                    <strong>${escapeHtmlAttr(st.name || "طالب")}</strong>
                    <span style="font-size:11px; color:var(--text-muted);">${st.number ? ` | رقم: ${escapeHtmlAttr(st.number)}` : ""} | كود: ${escapeHtmlAttr(st.id)}</span>
                </div>
                ${actionBtn}
            </div>
        `;
    }).join("");
}

function applyAttendanceByName(studentId) {
    const cleanId = String(studentId || "").trim();
    const student = sessionStudentsCache[cleanId];
    if (!student) {
        showToast("لم يتم العثور على الطالب", "error");
        return;
    }
    const dateVal = document.getElementById("attendance-date")?.value || getTodayDateValue();
    const alreadyRecordedToday = firstSessionPresentIds.has(cleanId) || isStudentAlreadyRecordedOnDate(dateVal, cleanId);

    playBeep("success");
    showScanAlert("success", "✅ تم التعرف", student.name);

    if (!alreadyRecordedToday) {
        firstSessionPresentIds.add(cleanId);
        const statusSelect = document.getElementById("attendance-status");
        const statusVal = statusSelect ? statusSelect.value : "1";
        const statusText = statusSelect ? statusSelect.options[statusSelect.selectedIndex].text : "";
        const timeVal = (statusText === "تأخير" || statusText === "انصراف مبكر")
            ? (document.getElementById("attendance-time")?.value || "")
            : "";
        recordMobileAttendance(dateVal, cleanId, statusText, statusVal);
        sendToSheet("sync_attendance", {
            id: cleanId,
            name: student.name,
            date: dateVal,
            value: statusVal,
            statusText: statusText,
            time: timeVal
        });
        if (statusText === "تأخير") {
            recordWhatsAppNotification(student, "late", { time: timeVal });
        } else if (statusText === "انصراف مبكر") {
            recordWhatsAppNotification(student, "early_leave", { time: timeVal });
        } else {
            recordWhatsAppNotification(student, "present", {});
        }
    }

    if (student.notes && student.notes.trim() !== "") {
        setTimeout(() => {
            showScanAlert("warning", "⚠️ ملاحظة هامة", student.notes);
        }, 100);
    }
    setTimeout(() => hideScanAlerts(), 700);
}

function applyDeductionByName(studentId) {
    const cleanId = String(studentId || "").trim();
    const student = sessionStudentsCache[cleanId];
    if (!student) {
        showToast("لم يتم العثور على الطالب", "error");
        return;
    }
    const resp = activeDeductionData ? activeDeductionData.resp : (document.getElementById("deduction-resp")?.value.trim() || "");
    const reason = activeDeductionData ? activeDeductionData.reason : (document.getElementById("deduction-reason")?.value.trim() || "");
    const marks = activeDeductionData ? activeDeductionData.marks : Number(document.getElementById("deduction-marks")?.value || 0);
    if (!marks || marks < 1) {
        showToast("أدخل عدد علامات صحيح (1 أو أكثر)", "error");
        return;
    }

    playBeep("success");
    student.points = Number(student.points || 0) - marks;
    student.deductionsCount = Number(student.deductionsCount || 0) + 1;
    cacheStudent(cleanId, student);
    showScanAlert("success", "✅ تم التعرف", `${student.name} (-${marks})`);
    sendToSheet("sync_deduction", {
        id: cleanId,
        name: student.name,
        date: getTodayDateValue(),
        marks: marks,
        reason: reason,
        responsible: resp
    });
    recordWhatsAppNotification(student, "deduction", {
        marks: marks,
        reason: reason
    });
    setTimeout(() => hideScanAlerts(), 700);
}

async function requestPersistentStorage() {
    try {
        if (navigator.storage && navigator.storage.persist) {
            await navigator.storage.persist();
        }
    } catch (err) {
        console.log("تنبيه التخزين الدائم:", err);
    }
}

function getStoredBackups() {
    try {
        const list = JSON.parse(localStorage.getItem(BACKUPS_STORAGE_KEY) || "[]");
        return Array.isArray(list) ? list : [];
    } catch (_) {
        return [];
    }
}

function createLocalBackup(reason = "auto") {
    try {
        const backups = getStoredBackups();
        const snapshot = {
            id: `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            createdAt: new Date().toISOString(),
            reason,
            queue: getPendingQueue(),
            students: { ...sessionStudentsCache }
        };
        const updated = [snapshot, ...backups].slice(0, MAX_BACKUPS_COUNT);
        localStorage.setItem(BACKUPS_STORAGE_KEY, JSON.stringify(updated));
        return snapshot;
    } catch (err) {
        console.error("تعذر إنشاء نسخة احتياطية:", err);
        return null;
    }
}

function getPendingQueue() {
    try {
        const raw = localStorage.getItem(PENDING_QUEUE_KEY);
        if (raw !== null) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed;
        }
    } catch (_) {}
    try {
        const mirrorRaw = localStorage.getItem(PENDING_MIRROR_KEY);
        if (mirrorRaw !== null) {
            const parsedMirror = JSON.parse(mirrorRaw);
            if (Array.isArray(parsedMirror)) return parsedMirror;
        }
    } catch (_) {}
    return [];
}

function savePendingQueue(queue, makeBackup = false) {
    try {
        const safeQueue = Array.isArray(queue) ? queue : [];
        const serialized = JSON.stringify(safeQueue);
        localStorage.setItem(PENDING_QUEUE_KEY, serialized);
        localStorage.setItem(PENDING_MIRROR_KEY, serialized);
        if (makeBackup && safeQueue.length > 0) {
            createLocalBackup("queue_update");
        }
        updateTopStatusBar();
    } catch (err) {
        console.error("تعذر حفظ طابور الانتظار:", err);
    }
}

function autoHealLocalStorage() {
    try {
        const primaryExists = localStorage.getItem(PENDING_QUEUE_KEY) !== null;
        const mirrorRaw = localStorage.getItem(PENDING_MIRROR_KEY);
        if (!primaryExists && mirrorRaw) {
            const mirrorQueue = JSON.parse(mirrorRaw);
            if (Array.isArray(mirrorQueue) && mirrorQueue.length > 0) {
                localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(mirrorQueue));
            }
        }
        if (Object.keys(sessionStudentsCache).length === 0) {
            const backups = getStoredBackups();
            const latestWithStudents = backups.find(b => b.students && Object.keys(b.students).length > 0);
            if (latestWithStudents) {
                Object.keys(latestWithStudents.students).forEach(id => {
                    sessionStudentsCache[id] = normalizeStudentRecord(id, latestWithStudents.students[id]);
                });
                persistStudentsCache();
            }
        }
    } catch (err) {
        console.error("خطأ في الفحص التلقائي للتخزين:", err);
    }
}

function enqueuePendingOperation(action, payload) {
    const queue = getPendingQueue();
    queue.push({
        id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        action,
        payload,
        createdAt: Date.now()
    });
    savePendingQueue(queue, true);
}

function updateTopStatusBar() {
    const qEl = document.getElementById("top-queue-count");
    const sEl = document.getElementById("top-students-count");
    const cEl = document.getElementById("top-conn-status");
    const pillEl = document.getElementById("top-conn-pill");
    const isOnline = Boolean(navigator.onLine);
    if (qEl) qEl.innerText = String(getPendingQueue().length);
    if (sEl) sEl.innerText = String(Object.keys(sessionStudentsCache).length);
    if (cEl) {
        if (isFlushingQueue) cEl.innerText = "مزامنة...";
        else cEl.innerText = isOnline ? "متصل" : "أوفلاين";
        cEl.style.color = isOnline ? "#10b981" : "#ef4444";
    }
    if (pillEl) {
        pillEl.classList.toggle("is-online", isOnline);
        pillEl.classList.toggle("is-offline", !isOnline);
    }
}

async function flushPendingQueue() {
    if (isFlushingQueue) return;
    if (!isScriptConfigured() || !navigator.onLine) {
        updateTopStatusBar();
        return;
    }
    autoHealLocalStorage();
    const queue = getPendingQueue();
    if (!queue.length) {
        updateTopStatusBar();
        return;
    }
    createLocalBackup("before_sync");
    isFlushingQueue = true;
    updateTopStatusBar();
    try {
        const remaining = [];
        let syncedCount = 0;
        for (let i = 0; i < queue.length; i++) {
            const item = queue[i];
            const res = await sendToSheet(item.action, item.payload, false);
            if (res && res.ok) {
                syncedCount++;
            } else {
                remaining.push(...queue.slice(i));
                break;
            }
        }
        savePendingQueue(remaining, false);
        if (syncedCount > 0) {
            showToast(`تمت مزامنة ${syncedCount} عملية مع الملف بنجاح`, "success");
        }
    } finally {
        isFlushingQueue = false;
        updateTopStatusBar();
    }
}

// ==========================================
// دوال الاتصال مع Google Apps Script (أوفلاين أولاً)
// ==========================================
function isScriptConfigured() {
    return Boolean(
        APPS_SCRIPT_URL &&
        APPS_SCRIPT_URL.startsWith("https://script.google.com/macros/s/")
    );
}

async function sendToSheet(action, payload, allowQueue = true) {
    if (!isScriptConfigured()) {
        if (allowQueue) enqueuePendingOperation(action, payload);
        return { ok: false, skipped: true };
    }
    if (!navigator.onLine) {
        if (allowQueue) enqueuePendingOperation(action, payload);
        return { ok: false, offline: true };
    }
    try {
        const response = await fetch(APPS_SCRIPT_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ action, payload })
        });
        const text = await response.text();
        try {
            const json = JSON.parse(text);
            const ok = json.status !== "error";
            if (!ok && allowQueue) enqueuePendingOperation(action, payload);
            return {
                ok,
                data: json.data,
                message: json.message
            };
        } catch (_) {
            return { ok: true };
        }
    } catch (err) {
        console.error("خطأ في الاتصال مع Google Sheets:", err);
        if (allowQueue) enqueuePendingOperation(action, payload);
        return { ok: false, error: err };
    }
}

async function fetchStudentFromSheet(studentId) {
    const cleanId = String(studentId || "").trim();
    if (!cleanId) return null;
    if (sessionStudentsCache[cleanId]) return sessionStudentsCache[cleanId];
    if (!navigator.onLine || !isScriptConfigured()) {
        return null;
    }
    const res = await sendToSheet("get_student", { id: cleanId }, false);
    if (res && res.ok && res.data && (res.data.name || res.data.id || res.data.number !== undefined)) {
        const record = normalizeStudentRecord(cleanId, res.data);
        cacheStudent(cleanId, record);
        return record;
    }
    return null;
}

async function refreshStudentsListFromSheet() {
    if (!isScriptConfigured() || !navigator.onLine) {
        showToast("أنت في وضع الأوفلاين؛ يتم الاعتماد على الكاش وJSON", "warning");
        return;
    }
    showToast("جاري تحديث قائمة الطلاب...", "success");
    const res = await sendToSheet("get_all_students", {}, false);
    if (res && res.ok && res.data) {
        if (Array.isArray(res.data)) {
            res.data.forEach(st => {
                if (st && st.id) {
                    sessionStudentsCache[String(st.id).trim()] = normalizeStudentRecord(st.id, st);
                }
            });
        } else if (typeof res.data === "object") {
            const parsed = parseStudentsObject(res.data);
            Object.assign(sessionStudentsCache, parsed);
        }
        persistStudentsCache();
        createLocalBackup("students_refresh");
        showToast("تم تحديث قائمة الطلاب بنجاح", "success");
    } else {
        showToast("تعذر جلب قائمة الطلاب من قاعدة البيانات", "error");
    }
}

function exportAllDataAsJson() {
    const payload = {
        exportedAt: new Date().toISOString(),
        students: sessionStudentsCache,
        queue: getPendingQueue(),
        waTemplates: getWaTemplates(),
        waOutbox: getWaOutbox(),
        waBroadcast: getWaBroadcastState(),
        sheetAttendance: getSheetAttendanceCache(),
        mobileAttendance: getMobileAttendanceLog(),
        backups: getStoredBackups()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `al_houda_offline_data_${getTodayDateValue()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("تم تصدير ملف JSON بنجاح", "success");
}

function importDataFromJsonFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        try {
            const parsed = JSON.parse(String(ev.target.result || "{}"));
            if (parsed.students && typeof parsed.students === "object") {
                const normalized = parseStudentsObject(parsed.students);
                Object.assign(sessionStudentsCache, normalized);
                persistStudentsCache();
            }
            if (Array.isArray(parsed.queue)) {
                savePendingQueue(parsed.queue, false);
            }
            if (parsed.waTemplates && typeof parsed.waTemplates === "object") {
                saveWaTemplates(parsed.waTemplates);
            }
            if (Array.isArray(parsed.waOutbox)) {
                saveWaOutbox(parsed.waOutbox);
            }
            if (parsed.waBroadcast && typeof parsed.waBroadcast === "object") {
                saveWaBroadcastState(parsed.waBroadcast);
            }
            if (parsed.sheetAttendance && typeof parsed.sheetAttendance === "object") {
                localStorage.setItem(SHEET_ATTENDANCE_CACHE_KEY, JSON.stringify(parsed.sheetAttendance));
            }
            if (parsed.mobileAttendance && typeof parsed.mobileAttendance === "object") {
                localStorage.setItem(MOBILE_ATTENDANCE_LOG_KEY, JSON.stringify(parsed.mobileAttendance));
            }
            createLocalBackup("json_import");
            updateTopStatusBar();
            showToast("تم استيراد بيانات JSON وحفظها محلياً", "success");
        } catch (err) {
            showToast("ملف JSON غير صالح", "error");
        }
    };
    reader.readAsText(file);
}

// التحديث 1: فتح خانة المزامنة للمساعد والمدير
function openSyncJsonModal() {
    if (currentRole !== "admin" && currentRole !== "assistant") {
        showToast("عذراً، هذا ليس من صلاحياتك!", "error");
        return;
    }
    const overlay = document.getElementById("modal-overlay");
    const title = document.getElementById("modal-title");
    const body = document.getElementById("modal-body");
    if (!overlay || !title || !body) return;
    title.innerText = "المزامنة والطوابير و JSON";
    body.innerHTML = `
        <div style="background:rgba(15,23,42,0.7); padding:14px; border-radius:16px; border:1px solid rgba(255,255,255,0.08); margin-bottom:14px;">
            <p style="margin-bottom:6px;"><strong>في الطابور:</strong> ${getPendingQueue().length}</p>
            <p style="margin-bottom:6px;"><strong>عدد الطلاب:</strong> ${Object.keys(sessionStudentsCache).length}</p>
            <p><strong>الحالة:</strong> ${navigator.onLine ? "متصل" : "أوفلاين"}</p>
        </div>
        <div style="display:flex; flex-direction:column; gap:10px;">
            <button type="button" class="btn-primary" onclick="flushPendingQueue(); openSyncJsonModal();">
                <i class="fa-solid fa-rotate"></i> مزامنة الطابور الآن
            </button>
            <button type="button" class="btn-primary" onclick="refreshStudentsListFromSheet()">
                <i class="fa-solid fa-users-gear"></i> تحديث قائمة الطلاب
            </button>
            <button type="button" class="btn-primary" onclick="exportAllDataAsJson()">
                <i class="fa-solid fa-file-export"></i> تصدير JSON
            </button>
            <label class="btn-primary" style="cursor:pointer;">
                <i class="fa-solid fa-file-import"></i> استيراد JSON
                <input type="file" accept=".json,application/json" style="display:none;" onchange="importDataFromJsonFile(this.files[0])">
            </label>
        </div>
    `;
    overlay.classList.add("active");
}

// ==========================================
// 2. البصمة المستقلة لكل دور (WebAuthn)
// ==========================================
function bufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

function base64ToBuffer(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
}

function getBiometricKey(role) {
    return `biometric_cred_${role}`;
}

function hasBiometricForRole(role) {
    return Boolean(localStorage.getItem(getBiometricKey(role)));
}

function renderBiometricLoginButtons() {
    const loginCard = document.querySelector("#login-screen .login-card");
    if (!loginCard) return;
    let container = document.getElementById("biometric-login-buttons");
    if (!container) {
        container = document.createElement("div");
        container.id = "biometric-login-buttons";
        container.style.cssText = "display:flex; flex-direction:column; gap:10px; margin-top:12px;";
        loginCard.appendChild(container);
    }
    container.innerHTML = "";
    const rolesToCheck = [
        { role: "admin", label: "دخول بالبصمة (مشرف البيانات)" },
        { role: "assistant", label: "دخول بالبصمة (المشرف الإداري)" }
    ];
    rolesToCheck.forEach(item => {
        if (hasBiometricForRole(item.role)) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "btn-primary";
            btn.style.background = "var(--bg-main)";
            btn.style.color = "var(--text-main)";
            btn.style.border = "1px solid var(--accent-border)";
            btn.innerHTML = `<i class="fa-solid fa-fingerprint"></i> ${item.label}`;
            btn.onclick = () => loginWithBiometric(item.role);
            container.appendChild(btn);
        }
    });
}

function promptEnableBiometric(role) {
    if (hasBiometricForRole(role)) return;
    const existingPrompt = document.getElementById("enable-biometric-box");
    if (existingPrompt) existingPrompt.remove();
    const roleTitle = role === "admin" ? "مشرف البيانات" : "المشرف الإداري";
    const box = document.createElement("div");
    box.id = "enable-biometric-box";
    box.style.cssText = "margin:0 auto 14px; max-width:568px; background:var(--bg-surface); padding:12px 16px; border-radius:16px; border:1px solid var(--accent-border); display:flex; justify-content:space-between; align-items:center; gap:12px;";
    box.innerHTML = `
        <span style="font-size:13px; font-weight:700;">تفعيل الدخول بالبصمة لحساب (${roleTitle})؟</span>
        <button type="button" class="btn-primary" style="width:auto; padding:9px 15px; font-size:13px;" onclick="registerBiometric('${role}')">تفعيل</button>
    `;
    const dashboardScreen = document.getElementById("dashboard-screen");
    const grid = dashboardScreen ? dashboardScreen.querySelector(".grid") : null;
    if (dashboardScreen && grid) {
        dashboardScreen.insertBefore(box, grid);
    }
}

async function registerBiometric(role) {
    if (!window.PublicKeyCredential) {
        showToast("المتصفح لا يدعم البصمة", "error");
        return;
    }
    try {
        const challenge = new Uint8Array(32);
        window.crypto.getRandomValues(challenge);
        const credential = await navigator.credentials.create({
            publicKey: {
                challenge: challenge,
                rp: { name: "المساعد الإداري" },
                user: {
                    id: new TextEncoder().encode(role + "_" + Date.now()),
                    name: role,
                    displayName: role === "admin" ? "مشرف البيانات" : "المشرف الإداري"
                },
                pubKeyCredParams: [{ alg: -7, type: "public-key" }, { alg: -257, type: "public-key" }],
                authenticatorSelection: {
                    authenticatorAttachment: "platform",
                    userVerification: "required"
                },
                timeout: 60000
            }
        });
        localStorage.setItem(getBiometricKey(role), bufferToBase64(credential.rawId));
        const box = document.getElementById("enable-biometric-box");
        if (box) box.remove();
        renderBiometricLoginButtons();
        showToast("تم تفعيل البصمة بنجاح!", "success");
    } catch (err) {
        console.error(err);
        showToast("لم يتم تفعيل البصمة", "error");
    }
}

async function loginWithBiometric(role) {
    const savedCredId = localStorage.getItem(getBiometricKey(role));
    if (!savedCredId) {
        showToast("سجّل الدخول بكلمة المرور أولاً لتفعيل البصمة", "error");
        return;
    }
    try {
        const challenge = new Uint8Array(32);
        window.crypto.getRandomValues(challenge);
        await navigator.credentials.get({
            publicKey: {
                challenge: challenge,
                allowCredentials: [{
                    id: base64ToBuffer(savedCredId),
                    type: "public-key"
                }],
                userVerification: "required",
                timeout: 60000
            }
        });
        completeLogin(role, false);
    } catch (err) {
        console.error(err);
        showToast("فشل التحقق من البصمة", "error");
    }
}

// ==========================================
// 3. نظام الواتساب (رقم الأب والأم + حالة المتابعة + الرسالة الجماعية المخصصة + قوائم غير مرسل / مرسل)
// ==========================================
const DEFAULT_WA_TEMPLATES = {
    late: "السلام عليكم ولي أمر الطالب {name}، نود إعلامكم بتأخر الطالب الساعة {time}.",
    present: "السلام عليكم ولي أمر الطالب {name}، تم تسجيل حضور الطالب بنجاح.",
    deduction: "السلام عليكم ولي أمر الطالب {name}، تم تسجيل حسم ({marks}) علامة. السبب: {reason}.",
    early_leave: "السلام عليكم ولي أمر الطالب {name}، نود إعلامكم بانصراف الطالب المبكر الساعة {time}."
};

const WA_KIND_LABELS = {
    late: "تأخير",
    present: "حضور",
    deduction: "حسم",
    early_leave: "انصراف مبكر",
    broadcast: "رسالة جماعية"
};

let waEditTemplatesMode = false;
let waActiveSection = "broadcast"; // "broadcast" | "outbox"
let waListTab = "unsent"; // "unsent" | "sent"
let waHighlightNextId = "";

function getWaTemplates() {
    try {
        const raw = localStorage.getItem(WA_TEMPLATES_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.late && parsed.present && parsed.deduction && parsed.early_leave) {
            return parsed;
        }
    } catch (_) {}
    return null;
}

function saveWaTemplates(templatesObj) {
    try {
        localStorage.setItem(WA_TEMPLATES_KEY, JSON.stringify(templatesObj));
    } catch (_) {}
}

function getWaOutbox() {
    try {
        const list = JSON.parse(localStorage.getItem(WA_OUTBOX_KEY) || "[]");
        return Array.isArray(list) ? list : [];
    } catch (_) {
        return [];
    }
}

function saveWaOutbox(list) {
    try {
        localStorage.setItem(WA_OUTBOX_KEY, JSON.stringify(Array.isArray(list) ? list : []));
    } catch (_) {}
}

function getDefaultWaBroadcastState() {
    return {
        customMessage: "السلام عليكم {name}، نود إعلامكم بتحديث هام بخصوص البرنامج.",
        targetFilter: "ALL", // "ALL" | "ABSENT_TODAY" | "WITH_DEDUCTIONS"
        autoAdvance: true,
        items: []
    };
}

function getWaBroadcastState() {
    try {
        const raw = JSON.parse(localStorage.getItem(WA_BROADCAST_KEY) || "null");
        if (raw && typeof raw === "object") {
            return {
                ...getDefaultWaBroadcastState(),
                ...raw,
                items: Array.isArray(raw.items) ? raw.items : []
            };
        }
    } catch (_) {}
    return getDefaultWaBroadcastState();
}

function saveWaBroadcastState(stateObj) {
    try {
        localStorage.setItem(WA_BROADCAST_KEY, JSON.stringify({
            ...getDefaultWaBroadcastState(),
            ...(stateObj || {})
        }));
    } catch (_) {}
}

function sanitizeWaPhone(rawPhone) {
    const digits = String(rawPhone || "").replace(/[^\d]/g, "");
    if (!digits) return "";
    if (digits.startsWith("00")) return digits.slice(2);
    return digits;
}

function isValidWaPhone(rawPhone) {
    const clean = sanitizeWaPhone(rawPhone);
    return clean.length >= 8 && clean.length <= 15;
}

function getStudentPhones(student) {
    const cached = (student && student.id && sessionStudentsCache[String(student.id).trim()]) || null;
    const fatherRaw = (student && student.fatherPhone) || (cached && cached.fatherPhone) || "";
    const motherRaw = (student && student.motherPhone) || (cached && cached.motherPhone) || "";
    const preferred = normalizePreferredPhoneChoice(
        (student && student.preferredPhone) || (cached && cached.preferredPhone) || "father"
    );
    return {
        father: String(fatherRaw).trim(),
        mother: String(motherRaw).trim(),
        preferred
    };
}

function getPhoneByChoice(phones, choice) {
    const cleanChoice = normalizePreferredPhoneChoice(choice);
    if (cleanChoice === "mother") {
        return phones.mother || phones.father || "";
    }
    return phones.father || phones.mother || "";
}

function replaceMessageVariables(templateText, student, extra = {}) {
    return String(templateText || "")
        .replaceAll("{name}", student?.name || "الطالب")
        .replaceAll("{الاسم}", student?.name || "الطالب")
        .replaceAll("{id}", student?.id || "")
        .replaceAll("{الكود}", student?.id || "")
        .replaceAll("{points}", String(student?.points ?? 0))
        .replaceAll("{النقاط}", String(student?.points ?? 0))
        .replaceAll("{deductions}", String(student?.deductionsCount ?? 0))
        .replaceAll("{عدد_الحسومات}", String(student?.deductionsCount ?? 0))
        .replaceAll("{time}", extra.time || "")
        .replaceAll("{marks}", String(extra.marks ?? ""))
        .replaceAll("{reason}", extra.reason || "");
}

function getFilteredStudentsForBroadcast(filterType = "ALL") {
    const allStudents = Object.values(sessionStudentsCache);
    const todayStr = getTodayDateValue();
    const presentTodayIds = new Set([
        ...Array.from(firstSessionPresentIds),
        ...Object.keys(getMobileAttendanceLog()[todayStr] || {}),
        ...Object.keys(getSheetAttendanceCache()[todayStr] || {})
    ].map(id => String(id).trim()));

    if (filterType === "ABSENT_TODAY") {
        return allStudents.filter(st => !presentTodayIds.has(String(st.id).trim()));
    }
    if (filterType === "WITH_DEDUCTIONS") {
        return allStudents.filter(st => Number(st.deductionsCount || 0) > 0 || Number(st.points || 0) < 0);
    }
    return allStudents;
}

function prepareBroadcastQueueFromUI() {
    const state = getWaBroadcastState();
    const msgInput = document.getElementById("wa-broadcast-message");
    const filterSelect = document.getElementById("wa-broadcast-filter");
    const autoAdvCheck = document.getElementById("wa-broadcast-autoadvance");

    const customMessage = msgInput ? msgInput.value.trim() : state.customMessage;
    if (!customMessage) {
        showToast("اكتب صياغة الرسالة أولاً", "error");
        return;
    }
    const targetFilter = filterSelect ? filterSelect.value : state.targetFilter;
    const autoAdvance = autoAdvCheck ? Boolean(autoAdvCheck.checked) : true;

    const students = getFilteredStudentsForBroadcast(targetFilter);
    if (!students.length) {
        showToast("لا يوجد طلاب مطابقون للفلتر المختار", "warning");
        return;
    }

    const items = students.map(st => {
        const phones = getStudentPhones(st);
        const chosenRaw = getPhoneByChoice(phones, phones.preferred);
        const cleanPhone = sanitizeWaPhone(chosenRaw);
        return {
            id: `bcast_${st.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            studentId: String(st.id).trim(),
            studentName: st.name || "طالب",
            fatherPhone: phones.father,
            motherPhone: phones.mother,
            preferredPhone: phones.preferred,
            phone: cleanPhone,
            status: "غير مرسل",
            sent: false,
            sentAt: "",
            message: replaceMessageVariables(customMessage, st)
        };
    });

    waHighlightNextId = items[0] ? items[0].id : "";
    waListTab = "unsent";
    saveWaBroadcastState({
        ...state,
        customMessage,
        targetFilter,
        autoAdvance,
        items
    });
    showToast(`تم تجهيز ${items.length} طالب بحالة "غير مرسل"`, "success");
    renderWhatsAppCenterContent();
}

function sendBroadcastItemNow(itemId) {
    const state = getWaBroadcastState();
    const idx = state.items.findIndex(x => x.id === itemId);
    if (idx === -1) return;
    const target = state.items[idx];
    const student = sessionStudentsCache[String(target.studentId).trim()] || {
        id: target.studentId,
        name: target.studentName
    };
    const phones = getStudentPhones({ ...student, fatherPhone: target.fatherPhone, motherPhone: target.motherPhone, preferredPhone: target.preferredPhone });
    const rawPhone = getPhoneByChoice(phones, target.preferredPhone || phones.preferred);
    const cleanPhone = sanitizeWaPhone(rawPhone);

    if (!isValidWaPhone(cleanPhone)) {
        showToast(`رقم الهاتف غير مكتمل للطالب: ${target.studentName}`, "error");
        return;
    }

    const messageText = replaceMessageVariables(state.customMessage || target.message, student);
    const url = buildWhatsAppUrl(cleanPhone, messageText);

    const updatedItems = state.items.map((it, i) => {
        if (i !== idx) return it;
        return {
            ...it,
            phone: cleanPhone,
            message: messageText,
            status: "مرسل",
            sent: true,
            sentAt: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })
        };
    });

    const nextUnsent = updatedItems.find(it => !it.sent);
    waHighlightNextId = state.autoAdvance && nextUnsent ? nextUnsent.id : "";

    saveWaBroadcastState({
        ...state,
        items: updatedItems
    });

    const outbox = getWaOutbox();
    outbox.unshift({
        id: `wa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        studentId: target.studentId,
        studentName: target.studentName,
        fatherPhone: phones.father,
        motherPhone: phones.mother,
        preferredPhone: target.preferredPhone || phones.preferred,
        phoneLabel: (target.preferredPhone || phones.preferred) === "mother" ? "الأم" : "الأب",
        phone: cleanPhone,
        kind: "broadcast",
        message: messageText,
        sent: true,
        sentAt: new Date().toISOString(),
        createdAt: new Date().toISOString()
    });
    saveWaOutbox(outbox.slice(0, 400));

    window.open(url, "_blank", "noopener,noreferrer");
    renderWhatsAppCenterContent();
}

function toggleBroadcastItemSent(itemId, forceSent = null) {
    const state = getWaBroadcastState();
    const updatedItems = state.items.map(it => {
        if (it.id !== itemId) return it;
        const nextSent = typeof forceSent === "boolean" ? forceSent : !Boolean(it.sent);
        return {
            ...it,
            sent: nextSent,
            status: nextSent ? "مرسل" : "غير مرسل",
            sentAt: nextSent ? new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }) : ""
        };
    });
    const nextUnsent = updatedItems.find(it => !it.sent);
    waHighlightNextId = nextUnsent ? nextUnsent.id : "";
    saveWaBroadcastState({ ...state, items: updatedItems });
    renderWhatsAppCenterContent();
}

function resetBroadcastStatusesWithConfirm() {
    const state = getWaBroadcastState();
    if (!state.items.length) {
        showToast("لا توجد قائمة إرسال لتصفير حالتها", "warning");
        return;
    }
    const ok = window.confirm("هل أنت متأكد من إعادة جميع الطلاب إلى حالة (غير مرسل)؟");
    if (!ok) return;
    const resetItems = state.items.map(it => ({
        ...it,
        status: "غير مرسل",
        sent: false,
        sentAt: ""
    }));
    waHighlightNextId = resetItems[0] ? resetItems[0].id : "";
    waListTab = "unsent";
    saveWaBroadcastState({ ...state, items: resetItems });
    showToast('تمت إعادة جميع الطلاب إلى حالة "غير مرسل"', "success");
    renderWhatsAppCenterContent();
}

function setStudentPreferredPhone(studentId, choice) {
    const cleanId = String(studentId || "").trim();
    const cleanChoice = normalizePreferredPhoneChoice(choice);
    if (!cleanId) return;
    if (sessionStudentsCache[cleanId]) {
        sessionStudentsCache[cleanId] = normalizeStudentRecord(cleanId, {
            ...sessionStudentsCache[cleanId],
            preferredPhone: cleanChoice
        });
        persistStudentsCache();
    }
    const outbox = getWaOutbox();
    let changed = false;
    const updatedOutbox = outbox.map(item => {
        if (String(item.studentId || "").trim() === cleanId && !item.sent) {
            changed = true;
            const phones = {
                father: item.fatherPhone || "",
                mother: item.motherPhone || "",
                preferred: cleanChoice
            };
            const chosenRaw = getPhoneByChoice(phones, cleanChoice);
            return {
                ...item,
                preferredPhone: cleanChoice,
                phone: sanitizeWaPhone(chosenRaw),
                phoneLabel: cleanChoice === "mother" ? "الأم" : "الأب"
            };
        }
        return item;
    });
    if (changed) {
        saveWaOutbox(updatedOutbox);
    }
    const bState = getWaBroadcastState();
    const updatedBroadcast = bState.items.map(it => {
        if (String(it.studentId || "").trim() === cleanId && !it.sent) {
            const chosenRaw = getPhoneByChoice({ father: it.fatherPhone, mother: it.motherPhone, preferred: cleanChoice }, cleanChoice);
            return {
                ...it,
                preferredPhone: cleanChoice,
                phone: sanitizeWaPhone(chosenRaw)
            };
        }
        return it;
    });
    saveWaBroadcastState({ ...bState, items: updatedBroadcast });
    showToast(`تم اعتماد رقم ${cleanChoice === "mother" ? "الأم" : "الأب"} كرقم مفضل`, "success");
    renderWhatsAppCenterContent();
}

function switchOutboxItemPhone(msgId, choice) {
    const cleanChoice = normalizePreferredPhoneChoice(choice);
    const outbox = getWaOutbox();
    const updated = outbox.map(item => {
        if (item.id !== msgId) return item;
        const student = item.studentId ? sessionStudentsCache[String(item.studentId).trim()] : null;
        const father = item.fatherPhone || (student && student.fatherPhone) || "";
        const mother = item.motherPhone || (student && student.motherPhone) || "";
        const chosenRaw = cleanChoice === "mother" ? (mother || father) : (father || mother);
        const actualChoice = cleanChoice === "mother" && mother ? "mother" : (father ? "father" : "mother");
        return {
            ...item,
            fatherPhone: father,
            motherPhone: mother,
            preferredPhone: actualChoice,
            phone: sanitizeWaPhone(chosenRaw),
            phoneLabel: actualChoice === "mother" ? "الأم" : "الأب"
        };
    });
    saveWaOutbox(updated);
    renderWhatsAppCenterContent();
}

function toggleOutboxSentStatus(msgId, forceSent = null) {
    const outbox = getWaOutbox();
    const updated = outbox.map(item => {
        if (item.id !== msgId) return item;
        const nextSent = typeof forceSent === "boolean" ? forceSent : !Boolean(item.sent);
        return {
            ...item,
            sent: nextSent,
            sentAt: nextSent ? new Date().toISOString() : ""
        };
    });
    saveWaOutbox(updated);
    renderWhatsAppCenterContent();
}

function buildWhatsAppUrl(phoneDigits, messageText) {
    const encodedText = encodeURIComponent(String(messageText || ""));
    if (phoneDigits) {
        return `https://wa.me/${phoneDigits}?text=${encodedText}`;
    }
    return `https://wa.me/?text=${encodedText}`;
}

function sendWhatsAppMessageNow(msgId) {
    const outbox = getWaOutbox();
    const target = outbox.find(item => item.id === msgId);
    if (!target) return;
    const student = target.studentId ? sessionStudentsCache[String(target.studentId).trim()] : null;
    const phones = getStudentPhones(student || target);
    const activeChoice = normalizePreferredPhoneChoice(target.preferredPhone || phones.preferred);
    const rawPhone = getPhoneByChoice(
        { father: phones.father || target.fatherPhone, mother: phones.mother || target.motherPhone },
        activeChoice
    );
    const cleanPhone = sanitizeWaPhone(rawPhone);
    if (!cleanPhone) {
        showToast("لا يوجد رقم هاتف متاح لولي الأمر لهذا الطالب", "error");
        return;
    }
    const url = buildWhatsAppUrl(cleanPhone, target.message || "");
    const updated = outbox.map(item => {
        if (item.id !== msgId) return item;
        return {
            ...item,
            phone: cleanPhone,
            preferredPhone: activeChoice,
            phoneLabel: activeChoice === "mother" ? "الأم" : "الأب",
            sent: true,
            sentAt: new Date().toISOString()
        };
    });
    saveWaOutbox(updated);
    window.open(url, "_blank", "noopener,noreferrer");
    renderWhatsAppCenterContent();
    showToast("تم تجهيز الرسالة على واتساب وتحديث الحالة إلى مُرسلة", "success");
}

function saveInitialWaTemplatesFromForm() {
    if (currentRole !== "admin") {
        showToast("هذا متاح للأدمن فقط", "error");
        return;
    }
    const lateVal = document.getElementById("wa-tpl-late")?.value.trim() || DEFAULT_WA_TEMPLATES.late;
    const presentVal = document.getElementById("wa-tpl-present")?.value.trim() || DEFAULT_WA_TEMPLATES.present;
    const deductionVal = document.getElementById("wa-tpl-deduction")?.value.trim() || DEFAULT_WA_TEMPLATES.deduction;
    const earlyVal = document.getElementById("wa-tpl-early")?.value.trim() || DEFAULT_WA_TEMPLATES.early_leave;
    saveWaTemplates({
        late: lateVal,
        present: presentVal,
        deduction: deductionVal,
        early_leave: earlyVal
    });
    waEditTemplatesMode = false;
    showToast("تم حفظ صياغة رسائل الواتساب للحالات الأربع", "success");
    renderWhatsAppCenterContent();
}

function formatWaTemplate(kind, student, extra = {}) {
    const tpls = getWaTemplates() || DEFAULT_WA_TEMPLATES;
    const tpl = tpls[kind] || DEFAULT_WA_TEMPLATES[kind] || "{name}";
    return tpl
        .replaceAll("{name}", student?.name || "الطالب")
        .replaceAll("{time}", extra.time || "")
        .replaceAll("{marks}", String(extra.marks ?? ""))
        .replaceAll("{reason}", extra.reason || "");
}

function recordWhatsAppNotification(student, kind, extra = {}) {
    const allowedKinds = ["late", "present", "deduction", "early_leave"];
    if (!student || !allowedKinds.includes(kind)) return;
    const message = formatWaTemplate(kind, student, extra);
    const phones = getStudentPhones(student);
    const chosenRaw = getPhoneByChoice(phones, phones.preferred);
    const phone = sanitizeWaPhone(chosenRaw);
    const outbox = getWaOutbox();
    outbox.unshift({
        id: `wa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        studentId: student.id || "",
        studentName: student.name || "",
        fatherPhone: phones.father,
        motherPhone: phones.mother,
        preferredPhone: phones.preferred,
        phoneLabel: phones.preferred === "mother" ? "الأم" : "الأب",
        phone,
        kind,
        message,
        sent: false,
        sentAt: "",
        createdAt: new Date().toISOString()
    });
    saveWaOutbox(outbox.slice(0, 400));
}

function escapeHtmlAttr(str) {
    return String(str || "").replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function applyQuickBroadcastTemplate(text) {
    const bState = getWaBroadcastState();
    saveWaBroadcastState({ ...bState, customMessage: text });
    renderWhatsAppCenterContent();
}

function renderWhatsAppCenterContent() {
    const body = document.getElementById("modal-body");
    if (!body) return;
    const existingTemplates = getWaTemplates();
    if (currentRole === "admin" && (!existingTemplates || waEditTemplatesMode)) {
        const baseTpls = existingTemplates || DEFAULT_WA_TEMPLATES;
        body.innerHTML = `
            <p style="font-size:13px; color:var(--primary); margin-bottom:14px; font-weight:700;">
                أدخل صياغة الكلمات لكل حالة على حدة ({name} و {time} و {marks} و {reason}):
            </p>
            <div class="input-group">
                <label>صياغة حالة: تأخير</label>
                <input type="text" id="wa-tpl-late" value="${escapeHtmlAttr(baseTpls.late)}">
            </div>
            <div class="input-group">
                <label>صياغة حالة: حضور</label>
                <input type="text" id="wa-tpl-present" value="${escapeHtmlAttr(baseTpls.present)}">
            </div>
            <div class="input-group">
                <label>صياغة حالة: حسم</label>
                <input type="text" id="wa-tpl-deduction" value="${escapeHtmlAttr(baseTpls.deduction)}">
            </div>
            <div class="input-group">
                <label>صياغة حالة: انصراف مبكر</label>
                <input type="text" id="wa-tpl-early" value="${escapeHtmlAttr(baseTpls.early_leave)}">
            </div>
            <button type="button" class="btn-primary" onclick="saveInitialWaTemplatesFromForm()">
                حفظ صياغات الواتساب
            </button>
            ${existingTemplates ? `<button type="button" class="btn-primary" style="margin-top:8px; background:var(--bg-main); color:var(--text-main); border:1px solid var(--accent-border);" onclick="waEditTemplatesMode=false; renderWhatsAppCenterContent();">إلغاء</button>` : ""}
        `;
        return;
    }

    const activeTpls = existingTemplates || DEFAULT_WA_TEMPLATES;
    const outbox = getWaOutbox();
    const unsentOutboxCount = outbox.filter(i => !i.sent).length;
    const studentsList = Object.values(sessionStudentsCache);
    const defaultPref = studentsList.length > 0 && studentsList.every(s => normalizePreferredPhoneChoice(s.preferredPhone) === "mother")
        ? "mother"
        : "father";

    const bState = getWaBroadcastState();
    const unsentList = bState.items.filter(it => !it.sent);
    const sentList = bState.items.filter(it => Boolean(it.sent));
    const totalBroadcastCount = bState.items.length;
    const doneBroadcastCount = sentList.length;

    const invalidPhones = bState.items.filter(it => !isValidWaPhone(it.phone));

    const headerControlsHtml = `
        <div style="display:flex; gap:8px; margin-bottom:12px; flex-wrap:wrap;">
            <button type="button" class="btn-primary" style="flex:1; padding:8px 10px; font-size:12.5px; ${waActiveSection === "broadcast" ? "" : "background:var(--bg-main); color:var(--text-main); border:1px solid var(--accent-border);"}" onclick="waActiveSection='broadcast'; renderWhatsAppCenterContent();">
                رسالة جماعية وقائمتا الإرسال (${unsentList.length}/${sentList.length})
            </button>
            <button type="button" class="btn-primary" style="flex:1; padding:8px 10px; font-size:12.5px; ${waActiveSection === "outbox" ? "" : "background:var(--bg-main); color:var(--text-main); border:1px solid var(--accent-border);"}" onclick="waActiveSection='outbox'; renderWhatsAppCenterContent();">
                سجل الحالات التلقائي (${outbox.length})
            </button>
        </div>
        <div style="background:var(--bg-main); padding:12px; border-radius:14px; margin-bottom:12px; border:1px solid rgba(255,255,255,0.06);">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                <span style="font-size:12.5px; font-weight:800; color:var(--primary);">الرقم المفضل الافتراضي للطلاب:</span>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px; ${defaultPref === "father" ? "" : "background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);"}" onclick="applyDefaultParentPhoneToAll('father')">رقم الأب</button>
                    <button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px; ${defaultPref === "mother" ? "" : "background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);"}" onclick="applyDefaultParentPhoneToAll('mother')">رقم الأم</button>
                </div>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <span style="font-size:12px; color:var(--text-muted);">غير مُرسلة في السجل: <strong>${unsentOutboxCount}</strong> | إجمالي السجل: <strong>${outbox.length}</strong></span>
                ${currentRole === "admin" ? `<button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px;" onclick="waEditTemplatesMode=true; renderWhatsAppCenterContent();">تعديل قوالب الحالات</button>` : ""}
            </div>
        </div>
    `;

    if (waActiveSection === "broadcast") {
        const displayedList = waListTab === "sent" ? sentList : unsentList;
        body.innerHTML = `
            ${headerControlsHtml}
            <div style="background:var(--bg-main); padding:12px; border-radius:14px; margin-bottom:12px; border:1px solid rgba(255,255,255,0.08);">
                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
                    <button type="button" class="btn-primary" style="width:auto; padding:5px 10px; font-size:11.5px; background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);" onclick="applyQuickBroadcastTemplate('السلام عليكم {name}، نرجو الالتزام بالحضور والمواعيد المحددة.')">قالب: تنبيه دوام</button>
                    <button type="button" class="btn-primary" style="width:auto; padding:5px 10px; font-size:11.5px; background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);" onclick="applyQuickBroadcastTemplate('السلام عليكم {name}، نذكركم بموعد البرنامج اليوم. نتمنى لكم التوفيق.')">قالب: تذكير عام</button>
                </div>
                <div class="input-group" style="margin-bottom:8px;">
                    <label>صياغة الرسالة الجماعية (يمكن استخدام {name} و {id} و {points})</label>
                    <textarea id="wa-broadcast-message" rows="3" style="width:100%; border-radius:12px; padding:10px; background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);">${escapeHtmlAttr(bState.customMessage)}</textarea>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:10px;">
                    <select id="wa-broadcast-filter" style="flex:1; min-width:150px; padding:8px; border-radius:10px; background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);">
                        <option value="ALL" ${bState.targetFilter === "ALL" ? "selected" : ""}>الكل (${studentsList.length})</option>
                        <option value="ABSENT_TODAY" ${bState.targetFilter === "ABSENT_TODAY" ? "selected" : ""}>الغائبون اليوم فقط</option>
                        <option value="WITH_DEDUCTIONS" ${bState.targetFilter === "WITH_DEDUCTIONS" ? "selected" : ""}>أصحاب الحسومات فقط</option>
                    </select>
                    <label style="display:flex; align-items:center; gap:5px; font-size:12px; cursor:pointer;">
                        <input type="checkbox" id="wa-broadcast-autoadvance" ${bState.autoAdvance ? "checked" : ""}>
                        التالي التلقائي
                    </label>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="btn-primary" style="flex:1;" onclick="prepareBroadcastQueueFromUI()">
                        تجهيز للكل (غير مرسل)
                    </button>
                    <button type="button" class="btn-primary" style="width:auto; padding:10px 14px; background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);" onclick="resetBroadcastStatusesWithConfirm()">
                        إعادة ضبط الحالات
                    </button>
                </div>
            </div>

            ${invalidPhones.length > 0 ? `
                <div style="background:rgba(239,68,68,0.12); border:1px solid rgba(239,68,68,0.4); color:#fca5a5; padding:10px 12px; border-radius:12px; margin-bottom:12px; font-size:12px;">
                    <strong>تنبيه أرقام ناقصة أو غير مكتملة (${invalidPhones.length}):</strong> ${invalidPhones.slice(0, 8).map(x => escapeHtmlAttr(x.studentName)).join("، ")}
                </div>
            ` : ""}

            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; font-size:12.5px;">
                <span>التقدم: <strong>${doneBroadcastCount} / ${totalBroadcastCount}</strong></span>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px; ${waListTab === "unsent" ? "" : "background:var(--bg-main); color:var(--text-main); border:1px solid var(--accent-border);"}" onclick="waListTab='unsent'; renderWhatsAppCenterContent();">
                        غير مرسل (${unsentList.length})
                    </button>
                    <button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px; ${waListTab === "sent" ? "" : "background:var(--bg-main); color:var(--text-main); border:1px solid var(--accent-border);"}" onclick="waListTab='sent'; renderWhatsAppCenterContent();">
                        مرسل (${sentList.length})
                    </button>
                </div>
            </div>

            ${displayedList.length === 0
                ? `<p style="text-align:center; color:var(--text-muted); padding:14px; font-size:13px;">لا يوجد طلاب في قائمة (${waListTab === "sent" ? "مرسل" : "غير مرسل"}).</p>`
                : displayedList.slice(0, 40).map(it => {
                    const isNext = waListTab === "unsent" && it.id === waHighlightNextId;
                    const phoneValid = isValidWaPhone(it.phone);
                    return `
                        <div style="background:var(--bg-main); padding:11px 12px; border-radius:12px; margin-bottom:8px; font-size:12.5px; border:1px solid ${isNext ? "var(--primary)" : "rgba(255,255,255,0.06)"};">
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
                                <strong>${escapeHtmlAttr(it.studentName)} ${isNext ? `<span style="color:var(--primary); font-size:11px;">(التالي)</span>` : ""}</strong>
                                <span style="font-weight:800; color:${it.sent ? "#10b981" : "#f59e0b"};">${escapeHtmlAttr(it.status || (it.sent ? "مرسل" : "غير مرسل"))}</span>
                            </div>
                            <div style="font-size:11.5px; color:${phoneValid ? "var(--text-muted)" : "#f87171"}; margin-bottom:8px;">
                                الرقم: <span dir="ltr">${escapeHtmlAttr(it.phone || "غير متوفر")}</span> ${it.sentAt ? `| وقت الإرسال: ${escapeHtmlAttr(it.sentAt)}` : ""}
                            </div>
                            <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                ${!it.sent ? `
                                    <button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px;" onclick="sendBroadcastItemNow('${it.id}')">
                                        <i class="fa-brands fa-whatsapp"></i> إرسال
                                    </button>
                                ` : `
                                    <button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px; background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);" onclick="toggleBroadcastItemSent('${it.id}', false)">
                                        إرجاع إلى غير مرسل
                                    </button>
                                `}
                            </div>
                        </div>
                    `;
                }).join("")
            }
        `;
        return;
    }

    body.innerHTML = `
        ${headerControlsHtml}
        <div style="background:var(--bg-main); padding:12px; border-radius:14px; margin-bottom:14px; border:1px solid rgba(255,255,255,0.06); font-size:12px;">
            <p style="font-weight:800; color:var(--primary); margin-bottom:6px;">الصياغات المعتمدة (الحالات الأربع):</p>
            <p style="margin-bottom:3px;"><strong>حضور:</strong> ${activeTpls.present}</p>
            <p style="margin-bottom:3px;"><strong>تأخير:</strong> ${activeTpls.late}</p>
            <p style="margin-bottom:3px;"><strong>حسم:</strong> ${activeTpls.deduction}</p>
            <p><strong>انصراف مبكر:</strong> ${activeTpls.early_leave}</p>
        </div>
        <p style="font-size:13px; font-weight:800; margin-bottom:8px;">سجل المتابعة والإرسال (${outbox.length}):</p>
        ${outbox.length === 0
            ? `<p style="text-align:center; color:var(--text-muted); padding:12px;">لا توجد رسائل مسجلة بعد.</p>`
            : outbox.slice(0, 25).map(item => {
                const student = item.studentId ? sessionStudentsCache[String(item.studentId).trim()] : null;
                const fatherPhone = item.fatherPhone || (student && student.fatherPhone) || "";
                const motherPhone = item.motherPhone || (student && student.motherPhone) || "";
                const pref = normalizePreferredPhoneChoice(item.preferredPhone || (student && student.preferredPhone) || "father");
                const activePhoneRaw = pref === "mother" ? (motherPhone || fatherPhone) : (fatherPhone || motherPhone);
                const statusBadge = item.sent
                    ? `<span style="color:#10b981; font-weight:800;">مُرسلة</span>`
                    : `<span style="color:#f59e0b; font-weight:800;">غير مُرسلة</span>`;
                const kindLabel = WA_KIND_LABELS[item.kind] || item.kind;
                return `
                    <div style="background:var(--bg-main); padding:11px 12px; border-radius:12px; margin-bottom:9px; font-size:12.5px; border:1px solid rgba(255,255,255,0.06);">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
                            <strong>${escapeHtmlAttr(item.studentName || "طالب")} (${escapeHtmlAttr(kindLabel)})</strong>
                            ${statusBadge}
                        </div>
                        <div style="font-size:11.5px; color:var(--text-muted); margin-bottom:6px;">
                            الرقم الحالي (${pref === "mother" ? "الأم" : "الأب"}): <span dir="ltr">${escapeHtmlAttr(activePhoneRaw || "غير متوفر")}</span>
                        </div>
                        <div style="color:#cbd5e1; margin-bottom:8px;">${escapeHtmlAttr(item.message)}</div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                            <button type="button" class="btn-primary" style="width:auto; padding:6px 12px; font-size:12px;" onclick="sendWhatsAppMessageNow('${item.id}')">
                                <i class="fa-brands fa-whatsapp"></i> إرسال واتساب
                            </button>
                            ${fatherPhone ? `<button type="button" class="btn-primary" style="width:auto; padding:6px 10px; font-size:11.5px; ${pref === "father" ? "" : "background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);"}" onclick="switchOutboxItemPhone('${item.id}', 'father')">الأب</button>` : ""}
                            ${motherPhone ? `<button type="button" class="btn-primary" style="width:auto; padding:6px 10px; font-size:11.5px; ${pref === "mother" ? "" : "background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);"}" onclick="switchOutboxItemPhone('${item.id}', 'mother')">الأم</button>` : ""}
                            <button type="button" class="btn-primary" style="width:auto; padding:6px 10px; font-size:11.5px; background:var(--bg-surface); color:var(--text-main); border:1px solid var(--accent-border);" onclick="toggleOutboxSentStatus('${item.id}')">
                                ${item.sent ? "تعيين غير مُرسلة" : "تعيين مُرسلة"}
                            </button>
                        </div>
                    </div>
                `;
            }).join("")
        }
    `;
}

function applyDefaultParentPhoneToAll(choice) {
    const cleanChoice = normalizePreferredPhoneChoice(choice);
    Object.keys(sessionStudentsCache).forEach(id => {
        sessionStudentsCache[id] = normalizeStudentRecord(id, {
            ...sessionStudentsCache[id],
            preferredPhone: cleanChoice
        });
    });
    persistStudentsCache();
    const outbox = getWaOutbox().map(item => {
        if (item.sent) return item;
        const student = item.studentId ? sessionStudentsCache[String(item.studentId).trim()] : null;
        const father = item.fatherPhone || (student && student.fatherPhone) || "";
        const mother = item.motherPhone || (student && student.motherPhone) || "";
        const chosenRaw = cleanChoice === "mother" ? (mother || father) : (father || mother);
        return {
            ...item,
            fatherPhone: father,
            motherPhone: mother,
            preferredPhone: cleanChoice,
            phone: sanitizeWaPhone(chosenRaw),
            phoneLabel: cleanChoice === "mother" ? "الأم" : "الأب"
        };
    });
    saveWaOutbox(outbox);
    showToast(`تم ضبط الرقم المفضل الافتراضي إلى رقم ${cleanChoice === "mother" ? "الأم" : "الأب"}`, "success");
    renderWhatsAppCenterContent();
}

// ==========================================
// 3.5 مركز الاطلاع والإحصائيات المحلي الذكي + البحث والفلترة
// ==========================================
function getFilteredAnalyticsStudents(searchQuery = "", statusFilter = "ALL") {
    const studentsList = Object.values(sessionStudentsCache);
    const todayStr = getTodayDateValue();
    const mobileTodayMap = getMobileAttendanceLog()[todayStr] || {};
    const sheetTodayMap = getSheetAttendanceCache()[todayStr] || {};

    const isPresentToday = (st) => {
        const sid = String(st.id || "").trim();
        return firstSessionPresentIds.has(sid) || Boolean(mobileTodayMap[sid]) || Boolean(sheetTodayMap[sid]);
    };
    const hasDeductions = (st) => {
        return Number(st.deductionsCount || 0) > 0 || Number(st.points || 0) < 0;
    };

    const qLower = String(searchQuery || "").trim().toLowerCase();
    return studentsList
        .filter(st => {
            if (statusFilter === "PRESENT_TODAY" && !isPresentToday(st)) return false;
            if (statusFilter === "ABSENT_TODAY" && isPresentToday(st)) return false;
            if (statusFilter === "WITH_DEDUCTIONS" && !hasDeductions(st)) return false;
            if (!qLower) return true;
            const hay = `${st.name || ""} ${st.id || ""} ${st.number || ""} ${st.circle || ""} ${st.notes || ""}`.toLowerCase();
            return hay.includes(qLower);
        })
        .sort((a, b) => Number(b.points || 0) - Number(a.points || 0));
}

function renderInfoAnalyticsContent(searchQuery = "", statusFilter = "ALL") {
    const body = document.getElementById("modal-body");
    if (!body) return;
    const studentsList = Object.values(sessionStudentsCache);
    const totalStudents = studentsList.length;
    const pendingQueueCount = getPendingQueue().length;
    const todayStr = getTodayDateValue();
    const mobileTodayMap = getMobileAttendanceLog()[todayStr] || {};
    const sheetTodayMap = getSheetAttendanceCache()[todayStr] || {};
    const todayScannedCount = Math.max(Object.keys(mobileTodayMap).length, Object.keys(sheetTodayMap).length);
    const notesCount = studentsList.filter(st => st.notes && String(st.notes).trim() !== "").length;
    const totalPoints = studentsList.reduce((acc, st) => acc + Number(st.points || 0), 0);
    const avgPoints = totalStudents > 0 ? (totalPoints / totalStudents).toFixed(1) : "0.0";

    const filtered = getFilteredAnalyticsStudents(searchQuery, statusFilter);

    body.innerHTML = `
        <div class="info-kpi-grid">
            <div class="info-kpi-card">
                <span>إجمالي الطلاب المحفوظين</span>
                <strong>${totalStudents}</strong>
            </div>
            <div class="info-kpi-card">
                <span>حضور اليوم المسجل</span>
                <strong>${todayScannedCount}</strong>
            </div>
            <div class="info-kpi-card">
                <span>عمليات بانتظار المزامنة</span>
                <strong>${pendingQueueCount}</strong>
            </div>
            <div class="info-kpi-card">
                <span>متوسط النقاط / ملاحظات</span>
                <strong>${avgPoints} <span style="font-size:12px; color:var(--text-muted);">(${notesCount} ملاحظة)</span></strong>
            </div>
        </div>
        <div class="info-filter-row">
            <input
                type="text"
                id="info-search-input"
                placeholder="بحث بالاسم أو الرقم أو الكود..."
                value="${escapeHtmlAttr(searchQuery || "")}"
                oninput="updateInfoFilteredList()"
            >
            <select id="info-status-select" onchange="updateInfoFilteredList()">
                <option value="ALL" ${statusFilter === "ALL" ? "selected" : ""}>الكل</option>
                <option value="PRESENT_TODAY" ${statusFilter === "PRESENT_TODAY" ? "selected" : ""}>الحاضرون اليوم</option>
                <option value="ABSENT_TODAY" ${statusFilter === "ABSENT_TODAY" ? "selected" : ""}>الغائبون اليوم</option>
                <option value="WITH_DEDUCTIONS" ${statusFilter === "WITH_DEDUCTIONS" ? "selected" : ""}>أصحاب الحسومات</option>
            </select>
        </div>
        <div id="info-results-count" style="font-size:12.5px; font-weight:800; color:var(--primary); margin-bottom:8px;">
            النتائج: ${filtered.length}
        </div>
        <div id="info-filtered-results">
            ${renderInfoFilteredRows(filtered)}
        </div>
    `;
}

function renderInfoFilteredRows(list) {
    if (!Array.isArray(list) || list.length === 0) {
        return `<p style="text-align:center; color:var(--text-muted); padding:18px; font-size:13px;">لا توجد بيانات مطابقة للعرض حالياً.</p>`;
    }
    const todayStr = getTodayDateValue();
    const mobileTodayMap = getMobileAttendanceLog()[todayStr] || {};
    const sheetTodayMap = getSheetAttendanceCache()[todayStr] || {};

    return list.slice(0, 35).map(st => {
        const sid = String(st.id || "").trim();
        const presentToday = firstSessionPresentIds.has(sid) || Boolean(mobileTodayMap[sid]) || Boolean(sheetTodayMap[sid]);
        const noteBadge = st.notes && String(st.notes).trim() !== ""
            ? `<div style="font-size:11.5px; color:#fde047; margin-top:4px;"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtmlAttr(st.notes)}</div>`
            : "";
        return `
            <div class="info-student-item">
                <div>
                    <div style="font-size:13.5px; font-weight:800;">${escapeHtmlAttr(st.name || "بدون اسم")} <span style="font-size:11px; color:var(--text-muted);">(#${escapeHtmlAttr(st.id)}${st.number ? ` | رقم: ${escapeHtmlAttr(st.number)}` : ""})</span></div>
                    <div class="info-student-meta">الحالة اليوم: <strong style="color:${presentToday ? "#10b981" : "#f59e0b"};">${presentToday ? "حاضر" : "غائب"}</strong> | الحلقة: ${escapeHtmlAttr(st.circle || "-")} | الحسومات: ${Number(st.deductionsCount || 0)}</div>
                    ${noteBadge}
                </div>
                <span class="info-points-badge">${Number(st.points || 0)} نقطة</span>
            </div>
        `;
    }).join("");
}

function updateInfoFilteredList() {
    const q = document.getElementById("info-search-input")?.value || "";
    const statusFilter = document.getElementById("info-status-select")?.value || "ALL";
    const filtered = getFilteredAnalyticsStudents(q, statusFilter);
    const countEl = document.getElementById("info-results-count");
    if (countEl) {
        countEl.innerText = `النتائج: ${filtered.length}`;
    }
    const target = document.getElementById("info-filtered-results");
    if (target) {
        target.innerHTML = renderInfoFilteredRows(filtered);
    }
}

// ==========================================
// 4. دوال الدخول والخروج
// ==========================================
function completeLogin(role, offerBiometric = false) {
    currentRole = role;
    document.getElementById("login-screen").classList.remove("active");
    document.getElementById("dashboard-screen").classList.add("active");
    const welcomeName = document.getElementById("welcome-name");
    const userRole = document.getElementById("user-role");
    if (role === "admin") {
        welcomeName.innerText = "مشرف البيانات";
        userRole.innerText = "صلاحيات كاملة";
    } else {
        welcomeName.innerText = "المشرف الإداري";
        userRole.innerText = "صلاحيات محدودة";
    }
    if (offerBiometric) {
        promptEnableBiometric(role);
    }
    updateTopStatusBar();
    flushPendingQueue();
}

function login() {
    const roleSelect = document.getElementById("role-select");
    const passwordInput = document.getElementById("password-input");
    if (!roleSelect || !passwordInput) return;
    const role = roleSelect.value;
    const pass = passwordInput.value;
    if (pass === PASSWORDS[role]) {
        completeLogin(role, true);
    } else {
        showToast("كلمة المرور غير صحيحة!", "error");
    }
}

function logout() {
    currentRole = "";
    document.getElementById("password-input").value = "";
    const box = document.getElementById("enable-biometric-box");
    if (box) box.remove();
    document.getElementById("dashboard-screen").classList.remove("active");
    document.getElementById("login-screen").classList.add("active");
    renderBiometricLoginButtons();
}

// ==========================================
// 5. إدارة النوافذ والحضور وتأكيد الحضور والمقارنة (قاعدة البيانات / الموبايل)
// ==========================================
function getTodayDateValue() {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, "0");
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const yyyy = today.getFullYear();
    return `${yyyy}-${mm}-${dd}`;
}

function getSheetAttendanceCache() {
    try {
        const raw = JSON.parse(localStorage.getItem(SHEET_ATTENDANCE_CACHE_KEY) || "{}");
        return raw && typeof raw === "object" ? raw : {};
    } catch (_) {
        return {};
    }
}

function saveSheetAttendanceForDate(dateStr, recordsObj) {
    try {
        const cache = getSheetAttendanceCache();
        cache[dateStr] = recordsObj || {};
        localStorage.setItem(SHEET_ATTENDANCE_CACHE_KEY, JSON.stringify(cache));
    } catch (_) {}
}

function getMobileAttendanceLog() {
    try {
        const raw = JSON.parse(localStorage.getItem(MOBILE_ATTENDANCE_LOG_KEY) || "{}");
        return raw && typeof raw === "object" ? raw : {};
    } catch (_) {
        return {};
    }
}

function isStudentAlreadyRecordedOnDate(dateStr, studentId) {
    const cleanId = String(studentId || "").trim();
    const mobileDay = getMobileAttendanceLog()[dateStr] || {};
    const sheetDay = getSheetAttendanceCache()[dateStr] || {};
    return Boolean(mobileDay[cleanId] || sheetDay[cleanId]);
}

function recordMobileAttendance(dateStr, studentId, statusText, value) {
    try {
        const log = getMobileAttendanceLog();
        if (!log[dateStr]) log[dateStr] = {};
        const cleanId = String(studentId).trim();
        if (log[dateStr][cleanId]) return;
        log[dateStr][cleanId] = {
            statusText: statusText || "",
            value: value,
            scannedAt: new Date().toISOString()
        };
        localStorage.setItem(MOBILE_ATTENDANCE_LOG_KEY, JSON.stringify(log));
    } catch (_) {}
}

function hasDateBeenScannedAnywhere(dateStr) {
    const sheetCache = getSheetAttendanceCache();
    const mobileLog = getMobileAttendanceLog();
    const hasInSheet = Boolean(sheetCache[dateStr] && Object.keys(sheetCache[dateStr]).length > 0);
    const hasInMobile = Boolean(mobileLog[dateStr] && Object.keys(mobileLog[dateStr]).length > 0);
    return hasInSheet || hasInMobile;
}

async function syncDateAttendanceFromSheetIfOnline(dateStr) {
    if (!navigator.onLine || !isScriptConfigured()) return;
    const res = await sendToSheet("get_attendance_by_date", { date: dateStr }, false);
    if (res && res.ok && res.data && typeof res.data === "object") {
        saveSheetAttendanceForDate(dateStr, res.data);
    }
}

function getReferenceAttendanceMapForDate(dateStr) {
    const sheetCache = getSheetAttendanceCache();
    const mobileLog = getMobileAttendanceLog();
    const hasSheetData = Boolean(sheetCache[dateStr] && Object.keys(sheetCache[dateStr]).length > 0);
    const hasMobileData = Boolean(mobileLog[dateStr] && Object.keys(mobileLog[dateStr]).length > 0);
    if (hasSheetData) {
        return {
            source: "نسخة قاعدة البيانات",
            records: sheetCache[dateStr]
        };
    }
    if (hasMobileData) {
        return {
            source: "نسخة الموبايل",
            records: mobileLog[dateStr]
        };
    }
    return { source: "none", records: {} };
}

function compareStudentWithDateRecords(dateStr, studentId) {
    const cleanId = String(studentId || "").trim();
    const ref = getReferenceAttendanceMapForDate(dateStr);
    if (ref.source === "none") {
        return { source: "none", found: false, record: null };
    }
    return {
        source: ref.source,
        found: Boolean(ref.records[cleanId]),
        record: ref.records[cleanId] || null
    };
}

function toggleAttendanceTime() {
    const statusSelect = document.getElementById("attendance-status");
    const timeGroup = document.getElementById("attendance-time-group");
    const timeLabel = document.getElementById("attendance-time-label");
    if (!statusSelect || !timeGroup || !timeLabel) return;
    const selectedText = statusSelect.options[statusSelect.selectedIndex].text;
    if (selectedText === "تأخير") {
        timeGroup.style.display = "block";
        timeLabel.innerText = "وقت التأخير";
    } else if (selectedText === "انصراف مبكر") {
        timeGroup.style.display = "block";
        timeLabel.innerText = "وقت الانصراف المبكر";
    } else {
        timeGroup.style.display = "none";
    }
}

async function stopActiveScanner() {
    isContinuousScan = false;
    if (html5QrCode) {
        const scannerInstance = html5QrCode;
        html5QrCode = null;
        try {
            await scannerInstance.stop();
        } catch (_) {}
        try {
            scannerInstance.clear();
        } catch (_) {}
    }
}

async function switchAttendanceMode(mode) {
    await stopActiveScanner();
    attendanceTabMode = mode;
    if (mode === "normal") {
        attendanceConfirmed = false;
    } else if (mode === "repeated") {
        repeatedPresentIds = new Set();
    }
    renderAttendanceModalBody();
}

function confirmAttendanceSelection() {
    attendanceConfirmed = true;
    const box = document.getElementById("attendance-confirm-status");
    if (box) {
        box.innerText = "تم تأكيد الحضور — جاهز للمسح أو البحث بالاسم";
    }
    startScan("attendance", true);
}

async function startRepeatedScanWithCheck() {
    const repDate = document.getElementById("repeated-attendance-date")?.value || getTodayDateValue();
    await syncDateAttendanceFromSheetIfOnline(repDate);
    if (!hasDateBeenScannedAnywhere(repDate)) {
        playBeep("error");
        showToast("هذا التاريخ لم يتم مسح الحضور فيه من قبل", "error");
        setTimeout(() => hideScanAlerts(), 1200);
        return;
    }
    startScan("repeated_attendance", true);
}

async function finishRepeatedAttendanceCheck() {
    const repDate = document.getElementById("repeated-attendance-date")?.value || getTodayDateValue();
    await stopActiveScanner();
    const readerDiv = document.getElementById("reader");
    if (readerDiv) readerDiv.style.display = "none";
    await syncDateAttendanceFromSheetIfOnline(repDate);
    const ref = getReferenceAttendanceMapForDate(repDate);
    if (ref.source === "none") {
        playBeep("error");
        showToast("هذا التاريخ لم يتم مسح الحضور فيه من قبل", "error");
        setTimeout(() => hideScanAlerts(), 1500);
        return;
    }
    const previousIds = Object.keys(ref.records);
    const missingIds = previousIds.filter(id => !repeatedPresentIds.has(String(id).trim()));
    if (missingIds.length === 0) {
        playBeep("success");
        showToast("جميع الطلاب المسجلين تم مسحهم مرة ثانية", "success");
        setTimeout(() => hideScanAlerts(), 1800);
        return;
    }
    const missingNames = missingIds.map(id => {
        const cached = sessionStudentsCache[id];
        const rec = ref.records[id];
        return (cached && cached.name) || (rec && rec.name) || `#${id}`;
    });
    playBeep("error");
    showToast(`طلاب لم يُمسحوا مرة ثانية: ${missingNames.join(" ، ")}`, "error");
}

function renderAttendanceModalBody() {
    const body = document.getElementById("modal-body");
    if (!body) return;
    const tabsHtml = `
        <div class="att-mode-tabs">
            <button type="button" class="att-mode-tab ${attendanceTabMode === "normal" ? "active" : ""}" onclick="switchAttendanceMode('normal')">الحضور</button>
            <button type="button" class="att-mode-tab ${attendanceTabMode === "repeated" ? "active" : ""}" onclick="switchAttendanceMode('repeated')">تأكيد الحضور</button>
        </div>
    `;
    if (attendanceTabMode === "repeated") {
        body.innerHTML = `
            ${tabsHtml}
            <div class="input-group">
                <label>تحديد التاريخ</label>
                <input type="date" id="repeated-attendance-date" lang="en" dir="ltr" style="text-align: left;" onchange="syncDateAttendanceFromSheetIfOnline(this.value)">
            </div>
            <p style="font-size:13px; color:var(--text-muted); margin-bottom:12px;">
                سيتم التحقق من مسح التاريخ مسبقاً ومقارنة الطالب مع نسخة قاعدة البيانات (<span id="repeated-scanned-count">${repeatedPresentIds.size}</span> تم مسحهم).
            </p>
            <button type="button" class="btn-primary" onclick="startRepeatedScanWithCheck()">بدء مسح تأكيد الحضور</button>
            <button type="button" class="btn-primary" style="margin-top:8px;" onclick="finishRepeatedAttendanceCheck()">إنهاء</button>
            <div id="reader" style="width:100%; margin-top:15px; border-radius:12px; overflow:hidden; display:none;"></div>
        `;
        const repDateInput = document.getElementById("repeated-attendance-date");
        if (repDateInput) {
            repDateInput.value = getTodayDateValue();
            syncDateAttendanceFromSheetIfOnline(repDateInput.value);
        }
        return;
    }
    body.innerHTML = `
        ${tabsHtml}
        <div class="input-group">
            <label>التاريخ</label>
            <input type="date" id="attendance-date" lang="en" dir="ltr" style="text-align: left;">
        </div>
        <div class="input-group">
            <label>الحالة</label>
            <select id="attendance-status" onchange="toggleAttendanceTime()">
                <option value="1">حضور كامل</option>
                <option value="0.5">تأخير</option>
                <option value="0.5">انصراف مبكر</option>
            </select>
        </div>
        <div class="input-group" id="attendance-time-group" style="display:none;">
            <label id="attendance-time-label">الوقت</label>
            <input type="time" id="attendance-time" lang="en" dir="ltr" style="text-align: left;">
        </div>
        <div class="input-group" style="margin-top:8px;">
            <label>إضافة حضور بالاسم (بحث سريع)</label>
            <input type="text" id="amazon-att-search" placeholder="اكتب اسم الطالب أو رقمه أو الكود..." oninput="renderAmazonQuickSearchResults('attendance', this.value)">
            <div id="amazon-att-results"></div>
        </div>
        <button type="button" class="btn-primary" style="margin-top:8px;" onclick="confirmAttendanceSelection()">تأكيد الحضور</button>
        <div id="attendance-confirm-status" style="margin-top:8px; font-size:13px; color:var(--primary); text-align:center; font-weight:700;"></div>
        <div id="reader" style="width:100%; margin-top:15px; border-radius:12px; overflow:hidden; display:none;"></div>
    `;
    const dateInput = document.getElementById("attendance-date");
    if (dateInput) dateInput.value = getTodayDateValue();
}

function confirmDeductionSetup() {
    const respInput = document.getElementById("deduction-resp");
    const reasonInput = document.getElementById("deduction-reason");
    const marksInput = document.getElementById("deduction-marks");
    const marks = marksInput ? Number(marksInput.value) : 0;
    if (!marks || marks < 1) {
        showToast("أدخل عدد علامات صحيح (1 أو أكثر)", "error");
        return;
    }
    activeDeductionData = {
        resp: respInput ? respInput.value.trim() : "",
        reason: reasonInput ? reasonInput.value.trim() : "",
        marks: marks
    };
    const statusBox = document.getElementById("deduction-ready-status");
    if (statusBox) {
        statusBox.innerText = `جاهز للحسم (${marks} علامة) — يمكنك مسح الباركود أو البحث بالاسم`;
    }
    startScan("deduction", true);
}

function confirmRewardSetup() {
    const marksInput = document.getElementById("reward-marks");
    const marks = marksInput ? Number(marksInput.value) : 0;
    if (!marks || marks < 1) {
        showToast("أدخل عدد علامات صحيح (1 أو أكثر)", "error");
        return;
    }
    activeRewardMarks = marks;
    const statusBox = document.getElementById("reward-ready-status");
    if (statusBox) {
        statusBox.innerText = `جاهز للإضافة (+${marks} علامة) — المسح المستمر مفعّل`;
    }
    startScan("reward", true);
}

function openModal(type) {
    if (
        currentRole === "assistant" &&
        type !== "attendance" &&
        type !== "deduction" &&
        type !== "reward" &&
        type !== "student"
    ) {
        showToast("عذراً، هذا ليس من صلاحياتك!", "error");
        return;
    }
    activeDeductionData = null;
    activeRewardMarks = null;
    waEditTemplatesMode = false;
    const overlay = document.getElementById("modal-overlay");
    const title = document.getElementById("modal-title");
    const body = document.getElementById("modal-body");
    if (!overlay || !title || !body) return;
    if (type === "attendance") {
        title.innerText = "تسجيل الحضور";
        attendanceTabMode = "normal";
        attendanceConfirmed = false;
        renderAttendanceModalBody();
    } else if (type === "deduction") {
        title.innerText = "تسجيل الحسم";
        body.innerHTML = `
            <div class="input-group"><label>اسم المسؤول</label><input type="text" id="deduction-resp" placeholder="مثال: الشيخ نور الدين"></div>
            <div class="input-group"><label>السبب</label><input type="text" id="deduction-reason" placeholder="سبب الحسم..."></div>
            <div class="input-group"><label>عدد العلامات</label><input type="number" id="deduction-marks" value="1" min="1"></div>
            <button type="button" class="btn-primary" style="margin-top:10px;" onclick="confirmDeductionSetup()">تم</button>
            <div class="input-group" style="margin-top:12px;">
                <label>إضافة حسم بالاسم (بحث سريع)</label>
                <input type="text" id="amazon-ded-search" placeholder="اكتب اسم الطالب أو رقمه أو الكود..." oninput="renderAmazonQuickSearchResults('deduction', this.value)">
                <div id="amazon-ded-results"></div>
            </div>
            <div id="deduction-ready-status" style="margin-top:10px; font-size:13px; color:var(--primary); text-align:center; font-weight:700;"></div>
            <div id="reader" style="width:100%; margin-top:15px; border-radius:12px; overflow:hidden; display:none;"></div>
        `;
    } else if (type === "reward") {
        title.innerText = "إضافة بطاقة مكافأة";
        body.innerHTML = `
            <div class="input-group">
                <label>أدخل عدد العلامات</label>
                <input type="number" id="reward-marks" value="1" min="1">
            </div>
            <button type="button" class="btn-primary" style="margin-top:10px;" onclick="confirmRewardSetup()">تم</button>
            <div id="reward-ready-status" style="margin-top:10px; font-size:13px; color:var(--primary); text-align:center; font-weight:700;"></div>
            <div id="reader" style="width:100%; margin-top:15px; border-radius:12px; overflow:hidden; display:none;"></div>
            <div id="reward-log" style="margin-top:12px; font-size:13px; color:var(--text-muted); text-align:center;"></div>
        `;
    } else if (type === "student") {
        title.innerText = "بيانات الطالب";
        body.innerHTML = `
            <p style="text-align:center; color:var(--text-muted); margin-bottom:20px;">قم بمسح كرت الطالب لعرض بياناته</p>
            <button class="btn-primary" onclick="startScan('student', false)">بدء المسح</button>
            <div id="reader" style="width:100%; margin-top:15px; border-radius:12px; overflow:hidden; display:none;"></div>
            <div id="student-result" style="margin-top:15px;"></div>
        `;
    } else if (type === "custom") {
        title.innerText = "إضافة عمود مخصص";
        body.innerHTML = `
            <div class="input-group"><label>اسم العمود الجديد</label><input type="text" id="custom-name" placeholder="مثال: تقييم الأسبوع"></div>
            <div class="input-group"><label>قيمة الطالب عند المسح (اختياري)</label><input type="text" id="custom-value" placeholder="مثال: ممتاز"></div>
            <button class="btn-primary" onclick="startScan('custom', true)">بدء المسح لإضافة العمود</button>
            <div id="reader" style="width:100%; margin-top:15px; border-radius:12px; overflow:hidden; display:none;"></div>
        `;
    } else if (type === "info") {
        title.innerText = "الاطلاع والإحصائيات";
        renderInfoAnalyticsContent();
    } else if (type === "whatsapp") {
        title.innerText = "واتساب";
        renderWhatsAppCenterContent();
    }
    overlay.classList.add("active");
}

function closeModal(e) {
    if (e && e.target !== e.currentTarget) return;
    document.getElementById("modal-overlay").classList.remove("active");
    hideScanAlerts();
    activeDeductionData = null;
    activeRewardMarks = null;
    waEditTemplatesMode = false;
    stopActiveScanner();
}

// ==========================================
// 6. المسح بالكاميرا وتعديل بيانات الطالب الكاملة للأدمن
// ==========================================
async function startScan(type, continuous = true) {
    if (type === "attendance" && !attendanceConfirmed) {
        showToast("اضغط على زر (تأكيد الحضور) أولاً ثم امسح", "error");
        return;
    }
    if (type === "deduction" && !activeDeductionData) {
        showToast("اضغط على زر (تم) أولاً لتأكيد الحسم ثم امسح", "error");
        return;
    }
    if (type === "reward" && (!activeRewardMarks || activeRewardMarks < 1)) {
        showToast("اضغط على زر (تم) أولاً لتأكيد العلامات ثم امسح", "error");
        return;
    }
    const readerDiv = document.getElementById("reader");
    if (!readerDiv) return;
    readerDiv.style.display = "block";
    readerDiv.style.minHeight = "260px";

    const isBarcodeLibReady = await ensureBarcodeLibraryLoaded();
    if (!isBarcodeLibReady || typeof Html5Qrcode === "undefined") {
        showToast("مكتبة الباركود غير محمّلة محلياً في الكاش — افتح التطبيق بالإنترنت مرة واحدة لحفظها", "error");
        return;
    }

    if (html5QrCode) {
        await stopActiveScanner();
        readerDiv.innerHTML = "";
        readerDiv.style.display = "block";
        readerDiv.style.minHeight = "260px";
    }
    currentScanType = type;
    isContinuousScan = continuous;
    lastScannedCode = "";
    lastScanTimestamp = 0;
    html5QrCode = new Html5Qrcode("reader", { verbose: false });
    const config = { fps: 20, qrbox: { width: 250, height: 250 } };
    try {
        await html5QrCode.start(
            { facingMode: "environment" },
            config,
            (decodedText) => {
                onScanSuccess(decodedText.trim(), currentScanType);
            },
            () => {}
        );
    } catch (err) {
        try {
            const cameras = await Html5Qrcode.getCameras();
            if (cameras && cameras.length > 0) {
                const backCam = cameras.find(c => /back|rear|environment/i.test(c.label)) || cameras[cameras.length - 1];
                await html5QrCode.start(
                    backCam.id,
                    config,
                    (decodedText) => {
                        onScanSuccess(decodedText.trim(), currentScanType);
                    },
                    () => {}
                );
                return;
            }
        } catch (_) {}
        html5QrCode = null;
        isContinuousScan = false;
        showToast("لم نتمكن من فتح الكاميرا. تأكد من إعطاء الصلاحيات.", "error");
        console.error(err);
    }
}

async function saveAllStudentData(oldId) {
    if (currentRole !== "admin") {
        showToast("التعديل متاح لمشرف البيانات فقط!", "error");
        return;
    }
    const existing = sessionStudentsCache[oldId] || normalizeStudentRecord(oldId, {});
    const newIdInput = document.getElementById("edit-student-id");
    const nameInput = document.getElementById("edit-student-name");
    const numberInput = document.getElementById("edit-student-number");
    const circleInput = document.getElementById("edit-student-circle");
    const circleCatInput = document.getElementById("edit-student-circle-cat");
    const quranDayInput = document.getElementById("edit-student-quran-day");
    const groupNumInput = document.getElementById("edit-student-group-num");
    const gradeInput = document.getElementById("edit-student-grade");
    const fatherPhoneInput = document.getElementById("edit-student-father-phone");
    const motherPhoneInput = document.getElementById("edit-student-mother-phone");
    const preferredPhoneSelect = document.getElementById("edit-student-preferred-phone");
    const notesInput = document.getElementById("edit-student-notes");
    const pointsInput = document.getElementById("edit-student-points");
    const newId = newIdInput ? newIdInput.value.trim() : oldId;
    if (!newId) {
        showToast("رقم الباركود لا يمكن أن يكون فارغاً", "error");
        return;
    }
    const sabrData = {};
    for (let i = 1; i <= 10; i++) {
        const el = document.getElementById(`edit-sabr-${i}`);
        sabrData[`sabr${i}`] = el ? el.value.trim() : "";
    }
    const updatedStudent = normalizeStudentRecord(newId, {
        name: nameInput ? nameInput.value.trim() : existing.name,
        number: numberInput ? numberInput.value.trim() : existing.number,
        circle: circleInput ? circleInput.value.trim() : existing.circle,
        circleCat: circleCatInput ? circleCatInput.value.trim() : existing.circleCat,
        quranDay: quranDayInput ? quranDayInput.value.trim() : existing.quranDay,
        groupNum: groupNumInput ? groupNumInput.value.trim() : existing.groupNum,
        grade: gradeInput ? gradeInput.value.trim() : existing.grade,
        fatherPhone: fatherPhoneInput ? fatherPhoneInput.value.trim() : existing.fatherPhone,
        motherPhone: motherPhoneInput ? motherPhoneInput.value.trim() : existing.motherPhone,
        preferredPhone: preferredPhoneSelect ? preferredPhoneSelect.value : existing.preferredPhone,
        notes: notesInput ? notesInput.value.trim() : existing.notes,
        points: pointsInput !== null ? Number(pointsInput.value || 0) : (existing.points || 0),
        deductionsCount: existing.deductionsCount || 0,
        sabr: sabrData
    });
    if (newId !== oldId) {
        removeCachedStudent(oldId);
    }
    cacheStudent(newId, updatedStudent);
    createLocalBackup("student_update");
    const syncRes = await sendToSheet("update_student", {
        id: newId,
        name: updatedStudent.name,
        number: updatedStudent.number,
        circle: updatedStudent.circle,
        circleCat: updatedStudent.circleCat,
        quranDay: updatedStudent.quranDay,
        groupNum: updatedStudent.groupNum,
        grade: updatedStudent.grade,
        fatherPhone: updatedStudent.fatherPhone,
        motherPhone: updatedStudent.motherPhone,
        preferredPhone: updatedStudent.preferredPhone,
        notes: updatedStudent.notes,
        points: updatedStudent.points,
        sabr: sabrData
    });
    if (syncRes.ok) {
        playBeep("success");
        displayStudentData(newId, updatedStudent);
        showToast("تم حفظ جميع بيانات الطالب والسبر العشرة في الملف", "success");
    } else {
        playBeep("success");
        displayStudentData(newId, updatedStudent);
        showToast("تم الحفظ محلياً في الكاش والطابور بأمان", "warning");
    }
}

function renderSabrInputs(sabrObj, editable) {
    const sabr = sabrObj || createEmptySabr();
    const labels = [
        "السبر الأول", "السبر الثاني", "السبر الثالث", "السبر الرابع", "السبر الخامس",
        "السبر السادس", "السبر السابع", "السبر الثامن", "السبر التاسع", "السبر العاشر"
    ];
    let html = `<div style="margin-top:12px; border-top:1px solid rgba(255,255,255,0.08); padding-top:12px;">
        <p style="font-weight:800; color:var(--primary); margin-bottom:10px;">علامات السبر (1 - 10)</p>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">`;
    for (let i = 1; i <= 10; i++) {
        const val = sabr[`sabr${i}`] !== undefined && sabr[`sabr${i}`] !== null ? sabr[`sabr${i}`] : "";
        if (editable) {
            html += `
                <div class="input-group" style="margin-bottom:4px;">
                    <label style="font-size:12px;">${labels[i - 1]}</label>
                    <input type="text" id="edit-sabr-${i}" value="${val}">
                </div>
            `;
        } else {
            html += `
                <div style="background:var(--bg-main); padding:8px 10px; border-radius:10px; font-size:13px;">
                    <strong>${labels[i - 1]}:</strong> ${val !== "" ? val : "-"}
                </div>
            `;
        }
    }
    html += `</div></div>`;
    return html;
}

function displayStudentData(studentId, student) {
    const resultDiv = document.getElementById("student-result");
    if (!resultDiv) return;
    const pref = normalizePreferredPhoneChoice(student.preferredPhone);
    if (currentRole === "admin") {
        resultDiv.innerHTML = `
            <div style="background:var(--bg-main); padding:16px; border-radius:16px; border:1px solid rgba(255,255,255,0.08); text-align:right;">
                <div class="input-group" style="margin-bottom:10px;"><label>ID (رقم الباركود)</label><input type="text" id="edit-student-id" value="${studentId}" dir="ltr" style="text-align:left;"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>الرقم</label><input type="text" id="edit-student-number" value="${student.number || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>اسم الطالب</label><input type="text" id="edit-student-name" value="${student.name || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>الحلقة</label><input type="text" id="edit-student-circle" value="${student.circle || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>فئة الحلقة</label><input type="text" id="edit-student-circle-cat" value="${student.circleCat || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>حلقة يوم القرآن</label><input type="text" id="edit-student-quran-day" value="${student.quranDay || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>رقم المجموعة</label><input type="text" id="edit-student-group-num" value="${student.groupNum || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>الصف</label><input type="text" id="edit-student-grade" value="${student.grade || ""}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>رقم جوال الوالد</label><input type="text" id="edit-student-father-phone" value="${student.fatherPhone || ""}" dir="ltr" style="text-align:left;"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>رقم جوال الوالدة</label><input type="text" id="edit-student-mother-phone" value="${student.motherPhone || ""}" dir="ltr" style="text-align:left;"></div>
                <div class="input-group" style="margin-bottom:10px;">
                    <label>الرقم المفضل للواتساب</label>
                    <select id="edit-student-preferred-phone">
                        <option value="father" ${pref === "father" ? "selected" : ""}>رقم الأب</option>
                        <option value="mother" ${pref === "mother" ? "selected" : ""}>رقم الأم</option>
                    </select>
                </div>
                <div class="input-group" style="margin-bottom:10px;"><label>النقاط / العلامات</label><input type="number" id="edit-student-points" value="${Number(student.points || 0)}"></div>
                <div class="input-group" style="margin-bottom:10px;"><label>ملاحظات خلال الدوام</label><input type="text" id="edit-student-notes" value="${student.notes || ""}" placeholder="أدخل ملاحظات الطالب..."></div>
                ${renderSabrInputs(student.sabr, true)}
                <button type="button" class="btn-primary" style="margin-top:14px;" onclick="saveAllStudentData('${studentId}')">حفظ جميع التعديلات</button>
            </div>
        `;
    } else {
        resultDiv.innerHTML = `
            <div style="background:var(--bg-main); padding:16px; border-radius:16px; border:1px solid rgba(255,255,255,0.08); text-align:right;">
                <p style="margin-bottom:6px;"><strong>الاسم:</strong> ${student.name || ""}</p>
                <p style="margin-bottom:6px;"><strong>ID:</strong> ${studentId}</p>
                <p style="margin-bottom:6px;"><strong>الرقم:</strong> ${student.number || "-"}</p>
                <p style="margin-bottom:6px;"><strong>الحلقة:</strong> ${student.circle || "-"}</p>
                <p style="margin-bottom:6px;"><strong>فئة الحلقة:</strong> ${student.circleCat || "-"}</p>
                <p style="margin-bottom:6px;"><strong>حلقة يوم القرآن:</strong> ${student.quranDay || "-"}</p>
                <p style="margin-bottom:6px;"><strong>رقم المجموعة:</strong> ${student.groupNum || "-"}</p>
                <p style="margin-bottom:6px;"><strong>الصف:</strong> ${student.grade || "-"}</p>
                <p style="margin-bottom:6px;"><strong>رقم جوال الوالد:</strong> ${student.fatherPhone || "-"}</p>
                <p style="margin-bottom:6px;"><strong>رقم جوال الوالدة:</strong> ${student.motherPhone || "-"}</p>
                <p style="margin-bottom:6px;"><strong>الرقم المفضل للواتساب:</strong> ${pref === "mother" ? "رقم الأم" : "رقم الأب"}</p>
                <p style="margin-bottom:6px;"><strong>النقاط:</strong> ${Number(student.points || 0)}</p>
                <p style="margin-bottom:6px;"><strong>ملاحظات خلال الدوام:</strong> ${student.notes ? student.notes : "لا يوجد"}</p>
                ${renderSabrInputs(student.sabr, false)}
            </div>
        `;
    }
}

async function onScanSuccess(decodedText, type) {
    const cleanCode = decodedText.trim();
    if (!cleanCode) return;
    const now = Date.now();
    if (cleanCode === lastScannedCode && (now - lastScanTimestamp) < DUPLICATE_SCAN_WINDOW_MS) {
        return;
    }
    lastScannedCode = cleanCode;
    lastScanTimestamp = now;
    hideScanAlerts();

    if (type === "repeated_attendance") {
        const repDate = document.getElementById("repeated-attendance-date")?.value || getTodayDateValue();
        await syncDateAttendanceFromSheetIfOnline(repDate);
        if (!hasDateBeenScannedAnywhere(repDate)) {
            playBeep("error");
            showToast("هذا التاريخ لم يتم مسح الحضور فيه من قبل", "error");
            setTimeout(() => hideScanAlerts(), 900);
            return;
        }
    }

    const student = sessionStudentsCache[cleanCode] || await fetchStudentFromSheet(cleanCode);
    if (student) {
        if (type === "repeated_attendance") {
            const repDate = document.getElementById("repeated-attendance-date")?.value || getTodayDateValue();
            const comparison = compareStudentWithDateRecords(repDate, cleanCode);
            repeatedPresentIds.add(cleanCode);
            const countSpan = document.getElementById("repeated-scanned-count");
            if (countSpan) countSpan.innerText = String(repeatedPresentIds.size);
            if (comparison.found) {
                playBeep("success");
                showScanAlert("success", "✅ تأكيد الحضور ", student.name);
            } else {
                playBeep("error");
                showScanAlert("error", "❌ خطأ", student.name);
            }
            sendToSheet("sync_repeated_attendance", {
                id: cleanCode,
                name: student.name,
                date: repDate,
                comparedSource: comparison.source,
                confirmedFromFirst: comparison.found
            });
        } else if (type === "attendance") {
            const dateVal = document.getElementById("attendance-date")?.value || getTodayDateValue();
            const alreadyRecordedToday = firstSessionPresentIds.has(cleanCode) || isStudentAlreadyRecordedOnDate(dateVal, cleanCode);

            playBeep("success");
            showScanAlert("success", "✅ تم التعرف", student.name);

            if (!alreadyRecordedToday) {
                firstSessionPresentIds.add(cleanCode);
                const statusSelect = document.getElementById("attendance-status");
                const statusVal = statusSelect ? statusSelect.value : "1";
                const statusText = statusSelect ? statusSelect.options[statusSelect.selectedIndex].text : "";
                const timeVal = (statusText === "تأخير" || statusText === "انصراف مبكر")
                    ? (document.getElementById("attendance-time")?.value || "")
                    : "";
                recordMobileAttendance(dateVal, cleanCode, statusText, statusVal);
                sendToSheet("sync_attendance", {
                    id: cleanCode,
                    name: student.name,
                    date: dateVal,
                    value: statusVal,
                    statusText: statusText,
                    time: timeVal
                });
                if (statusText === "تأخير") {
                    recordWhatsAppNotification(student, "late", { time: timeVal });
                } else if (statusText === "انصراف مبكر") {
                    recordWhatsAppNotification(student, "early_leave", { time: timeVal });
                } else {
                    recordWhatsAppNotification(student, "present", {});
                }
            }
        } else if (type === "deduction") {
            if (!activeDeductionData) {
                playBeep("error");
                showScanAlert("error", "❌ تنبيه", "اضغط على (تم) أولاً قبل المسح");
                setTimeout(() => hideScanAlerts(), 700);
                return;
            }
            playBeep("success");
            const marks = activeDeductionData.marks;
            student.points = Number(student.points || 0) - marks;
            student.deductionsCount = Number(student.deductionsCount || 0) + 1;
            cacheStudent(cleanCode, student);
            showScanAlert("success", "✅ تم التعرف", `${student.name} (-${marks})`);
            sendToSheet("sync_deduction", {
                id: cleanCode,
                name: student.name,
                date: getTodayDateValue(),
                marks: marks,
                reason: activeDeductionData.reason,
                responsible: activeDeductionData.resp
            });
            recordWhatsAppNotification(student, "deduction", {
                marks: marks,
                reason: activeDeductionData.reason
            });
        } else if (type === "reward") {
            if (!activeRewardMarks) {
                playBeep("error");
                showScanAlert("error", "❌ تنبيه", "اضغط على (تم) أولاً قبل المسح");
                setTimeout(() => hideScanAlerts(), 700);
                return;
            }
            playBeep("success");
            const addedMarks = activeRewardMarks;
            student.points = Number(student.points || 0) + addedMarks;
            cacheStudent(cleanCode, student);
            showScanAlert("success", "✅ تم التعرف", `${student.name} (+${addedMarks})`);
            const logDiv = document.getElementById("reward-log");
            if (logDiv) {
                logDiv.innerHTML = `آخر إضافة: <strong>${student.name}</strong> (+${addedMarks}) — المجموع: <strong>${student.points}</strong>`;
            }
            sendToSheet("sync_reward", {
                id: cleanCode,
                name: student.name,
                date: getTodayDateValue(),
                marks: addedMarks
            });
        } else if (type === "custom") {
            playBeep("success");
            const colName = document.getElementById("custom-name")?.value.trim() || "";
            const colVal = document.getElementById("custom-value")?.value.trim() || "";
            if (!colName) {
                showToast("أدخل اسم العمود الجديد أولاً", "error");
            } else {
                showScanAlert("success", "✅ تم التعرف", student.name);
                sendToSheet("sync_custom", {
                    id: cleanCode,
                    name: student.name,
                    columnName: colName,
                    value: colVal
                });
            }
        } else {
            playBeep("success");
            showScanAlert("success", "✅ تم التعرف", student.name);
        }

        if (type === "attendance" && student.notes && student.notes.trim() !== "") {
            setTimeout(() => {
                showScanAlert("warning", "⚠️ ملاحظة هامة", student.notes);
            }, 100);
        }

        if (type === "student") {
            setTimeout(() => {
                hideScanAlerts();
                displayStudentData(cleanCode, student);
            }, 500);
        } else {
            setTimeout(() => hideScanAlerts(), 700);
        }
    } else {
        playBeep("error");
        showScanAlert("error", "❌ خطأ", "لم يتم العثور على الطالب في الملف");
        setTimeout(() => hideScanAlerts(), 700);
    }
}

function showScanAlert(type, title, text) {
    let alertBox = document.getElementById("scan-alert-" + type);
    if (!alertBox) {
        alertBox = document.createElement("div");
        alertBox.id = "scan-alert-" + type;
        alertBox.className = "scan-alert " + type;
        document.body.appendChild(alertBox);
    }
    alertBox.innerHTML = `<h2>${title}</h2><p>${text}</p>`;
    alertBox.classList.add("show");
}

function hideScanAlerts() {
    document.querySelectorAll(".scan-alert").forEach(el => {
        el.classList.remove("show");
        setTimeout(() => el.remove(), 180);
    });
}

function playBeep(type) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    if (type === "success") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(800, ctx.currentTime);
        gainNode.gain.setValueAtTime(0.1, ctx.currentTime);
        osc.start();
        osc.stop(ctx.currentTime + 0.08);
    } else {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(200, ctx.currentTime);
        gainNode.gain.setValueAtTime(0.1, ctx.currentTime);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
    }
}

function showToast(message, type) {
    if (!type) type = "success";
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.innerText = message;
    if (type === "warning") toast.style.borderColor = "var(--warning)";
    else if (type === "error") toast.style.borderColor = "var(--danger)";
    else toast.style.borderColor = "var(--success)";
    toast.className = "toast show " + type;
    setTimeout(function() {
        toast.className = "toast";
        toast.style.borderColor = "";
    }, 2800);
}

window.addEventListener("online", () => {
    updateTopStatusBar();
    flushPendingQueue();
    cacheBarcodeLibraryOnline();
});
window.addEventListener("offline", updateTopStatusBar);

document.addEventListener("DOMContentLoaded", () => {
    autoHealLocalStorage();
    requestPersistentStorage();
    renderBiometricLoginButtons();
    updateTopStatusBar();
    flushPendingQueue();
    ensureBarcodeLibraryLoaded();
    if ("serviceWorker" in navigator) {
        window.addEventListener("load", () => {
            navigator.serviceWorker.register("./sw.js").catch(err => console.log("SW error:", err));
        });
    }
});
