/* ==========================================
   ✨ تحسينات لوحة الأدمن (MIM89 ADMIN)
   ------------------------------------------
   ينحمّل بآخر admin.html، ويضيف بدون ما يغير منطق اللوحة:
   1) رسائل أنيقة تختفي لحالها بدل نوافذ alert اللي توقف الشغل.
   2) بحث بالقائمة الجانبية: اكتب "فاتورة" أو "سائق" ويطلع القسم.
   3) اللوحة تتذكر آخر قسم فتحته وترجعلك عليه بعد الدخول.
   4) عنوان القسم المفتوح يطلع فوق بالموبايل.
   5) اختصار: Ctrl+K (أو /) للبحث بالأقسام.
   ========================================== */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const TAB_LS = 'mim89_admin_last_tab';

    /* ---------- 1) رسائل أنيقة ---------- */
    if (!window.mimToast) {
        const kindOf = (m) => {
            m = String(m);
            if (/^\s*(⛔|❌|🔴)/.test(m) || /خطأ|فشل|تعذّر|تعذر/.test(m)) return 'err';
            if (/^\s*(⚠️|⚠)/.test(m)) return 'warn';
            if (/^\s*(✅|🎉|🟢)/.test(m)) return 'ok';
            return 'info';
        };
        window.mimToast = function (msg, kind) {
            const text = String(msg == null ? '' : msg);
            const k = kind || kindOf(text);
            let host = $('mimToastHost');
            if (!host) { host = document.createElement('div'); host.id = 'mimToastHost'; document.body.appendChild(host); }
            const t = document.createElement('div');
            t.className = 'mim-toast mim-toast-' + k;
            t.setAttribute('role', k === 'err' || k === 'warn' ? 'alert' : 'status');
            t.textContent = text;
            const x = document.createElement('button');
            x.className = 'mim-toast-x'; x.textContent = '✕'; x.onclick = () => t.remove();
            t.appendChild(x);
            host.appendChild(t);
            const ms = Math.min(15000, (k === 'err' || k === 'warn' ? 6000 : 3500) + text.length * 40);
            setTimeout(() => t.classList.add('mim-toast-out'), ms);
            setTimeout(() => t.remove(), ms + 400);
            while (host.children.length > 4) host.firstChild.remove();
        };
        const nativeAlert = window.alert.bind(window);
        window.mimNativeAlert = nativeAlert;
        window.alert = function (msg) { try { window.mimToast(msg); } catch (_) { nativeAlert(msg); } };
    }

    /* ---------- 2) البحث بالأقسام ---------- */
    const norm = (s) => String(s || '').toLowerCase()
        .replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
        .replace(/[^\p{L}\p{N}\s]/gu, '').trim();
    // كلمات إضافية حتى البحث يلگي القسم حتى لو كتبت كلمة ثانية
    const ALIASES = {
        tabDailyOpsControl: 'صرفيات رواتب شيفت تقفيل درج ذمه منصات بلي طلبات',
        tabInvoiceManager: 'فاتوره فواتير الغاء تعديل بحث رقم',
        tabMenuControl: 'صنف اصناف وجبه سعر اسعار صوره نافذ',
        tabCategoriesControl: 'قسم اقسام تصنيف',
        tabComboDealsControl: 'عرض عروض بوكس',
        tabQuickOffers: 'عروض سريعة عرض اعلان صورة سعر بوكس وجبات',
        tabBurgerBuilder: 'برجر مصمم اصنع بنفسك مكونات صوص جبن بناء',
        tabAnnouncementControl: 'اعلان مينيو اسعار دوام اوقات ساعات فتح اغلاق',
        tabAreasControl: 'منطقه مناطق توصيل اجره',
        tabCustomersControl: 'زبون زباين رقم هاتف',
        tabDriversControl: 'سائق سواق دليفري',
        tabCashiersControl: 'كاشير حساب دخول',
        tabEmployeesControl: 'موظف موظفين حضور راتب',
        tabVipControl: 'vip نقاط ولاء',
        tabInvoiceDesignControl: 'تصميم فاتوره شعار',
        tabPrintersControl: 'طابعه طابعات جسر',
        tabSecurityControl: 'حمايه رمز باسورد',
        tabAuditControl: 'تدقيق سجل',
        tabBackupControl: 'نسخ احتياطي تنظيف ذاكره',
    };
    function buildSearch() {
        const nav = document.querySelector('.admin-sidebar .sidebar-nav');
        if (!nav || $('mimNavSearch')) return;
        const wrap = document.createElement('div');
        wrap.className = 'mim-nav-search';
        wrap.innerHTML = '<input id="mimNavSearch" type="search" placeholder="🔍 دوّر على قسم... (Ctrl+K)" autocomplete="off">';
        nav.parentNode.insertBefore(wrap, nav);
        const input = $('mimNavSearch');
        input.addEventListener('input', () => filterNav(input.value));
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const first = [...nav.querySelectorAll('.sidebar-item')].find((b) => b.style.display !== 'none');
                if (first) { first.click(); input.value = ''; filterNav(''); input.blur(); }
            } else if (e.key === 'Escape') { input.value = ''; filterNav(''); input.blur(); }
        });
    }
    function tabIdOf(btn) {
        const m = String(btn.getAttribute('onclick') || '').match(/switchAdminTab\('([^']+)'/);
        return m ? m[1] : '';
    }
    function filterNav(q) {
        const nav = document.querySelector('.admin-sidebar .sidebar-nav');
        if (!nav) return;
        const n = norm(q);
        nav.classList.toggle('sb-searching', !!n);
        nav.querySelectorAll('.sidebar-item').forEach((b) => {
            const hay = norm(b.textContent + ' ' + (ALIASES[tabIdOf(b)] || ''));
            b.style.display = !n || n.split(/\s+/).every((w) => hay.includes(w)) ? '' : 'none';
        });
        // أثناء البحث: نخفي المجموعات الفارغة ونفتح الباقية
        nav.querySelectorAll('.sb-group').forEach((g) => {
            const any = [...g.querySelectorAll('.sidebar-item')].some((b) => b.style.display !== 'none');
            g.style.display = !n || any ? '' : 'none';
        });
    }

    /* ---------- مجموعات القائمة القابلة للطي ---------- */
    const SB_LS = 'mim89_sb_groups';
    function sbState() { try { return JSON.parse(localStorage.getItem(SB_LS) || '{}') || {}; } catch (_) { return {}; } }
    function sbSave(k, open) { try { const m = sbState(); m[k] = open ? 1 : 0; localStorage.setItem(SB_LS, JSON.stringify(m)); } catch (_) {} }
    function sbSet(g, open, remember) {
        g.classList.toggle('sb-open', open);
        const h = g.querySelector('.sb-head'); if (h) h.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (remember) sbSave(g.getAttribute('data-sb'), open);
    }
    window.mimSbToggle = (g) => sbSet(g, !g.classList.contains('sb-open'), true);
    function initGroups() {
        const nav = document.querySelector('.admin-sidebar .sidebar-nav');
        if (!nav || nav.getAttribute('data-sb-init')) return;
        nav.setAttribute('data-sb-init', '1');
        const st = sbState();
        nav.querySelectorAll('.sb-group').forEach((g) => {
            const k = g.getAttribute('data-sb');
            if (k in st) sbSet(g, !!st[k], false);
        });
        nav.addEventListener('click', (e) => {
            const h = e.target.closest('.sb-head');
            if (h && nav.contains(h)) window.mimSbToggle(h.closest('.sb-group'));
        });
    }
    function openGroupOf(btn) {
        const g = btn && btn.closest ? btn.closest('.sb-group') : null;
        if (g && !g.classList.contains('sb-open')) sbSet(g, true, false);
    }

    /* ---------- مؤشر المزامنة ---------- */
    function ago(ms) {
        const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
        if (s < 60) return 'قبل ' + s + ' ث';
        if (s < 3600) return 'قبل ' + Math.round(s / 60) + ' د';
        return 'قبل ' + Math.round(s / 3600) + ' س';
    }
    function updateSyncChip() {
        const c = $('mimSyncChip'); if (!c) return;
        const last = Number(localStorage.getItem('mim89_last_pull') || 0);
        let cls = 'ok', txt;
        if (!navigator.onLine) { cls = 'bad'; txt = '🔴 بدون إنترنت'; }
        else if (!last) { cls = 'warn'; txt = '🟡 لم تتم مزامنة بعد — اضغط'; }
        else {
            const age = Date.now() - last;
            cls = age < 5 * 60e3 ? 'ok' : age < 20 * 60e3 ? 'warn' : 'bad';
            txt = (cls === 'ok' ? '🟢' : cls === 'warn' ? '🟡' : '🔴') + ' آخر مزامنة ' + ago(last);
        }
        c.className = 'mim-sync-chip mim-sync-' + cls;
        c.textContent = txt;
    }
    function bindSyncChip() {
        const c = $('mimSyncChip'); if (!c || c.getAttribute('data-bound')) return;
        c.setAttribute('data-bound', '1');
        c.addEventListener('click', async () => {
            if (typeof window.pullLatestFromCloud !== 'function') return;
            c.textContent = '⏳ جاري المزامنة…';
            try {
                const r = await window.pullLatestFromCloud();
                if (typeof window.refreshActiveUI === 'function' && r && r.changed) window.refreshActiveUI(true);
                window.mimToast && window.mimToast(r && r.ok ? '✅ تمت المزامنة مع السحابة' + (r.changed ? ' (وصلت تحديثات جديدة)' : ' (لا جديد)') : '⚠️ تعذّرت المزامنة، تحقق من الإنترنت');
            } catch (_) { window.mimToast && window.mimToast('⚠️ تعذّرت المزامنة'); }
            updateSyncChip();
        });
        updateSyncChip();
        setInterval(updateSyncChip, 15000);
        window.addEventListener('online', updateSyncChip);
        window.addEventListener('offline', updateSyncChip);
    }
    document.addEventListener('keydown', (e) => {
        const app = $('adminMainApp');
        if (!app || app.style.display === 'none') return;
        const typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '');
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' || (e.key === '/' && !typing)) {
            e.preventDefault();
            const sb = $('adminSidebar');
            if (sb && getComputedStyle(sb).position === 'fixed' && !sb.classList.contains('open') && typeof toggleAdminSidebar === 'function') toggleAdminSidebar();
            $('mimNavSearch')?.focus();
        }
    });


    /* ---------- أوقات دوام المينيو الإلكتروني ---------- */
    function wh() {
        const v = typeof window.getData === 'function' ? window.getData('sys_working_hours') : null;
        return v && typeof v === 'object' && !Array.isArray(v) && v.open ? v : { open: '10:00', close: '23:59', enabled: false };
    }
    window.loadAdminWorkingHours = function () {
        const s = wh();
        if ($('admWorkHoursOpen')) $('admWorkHoursOpen').value = s.open;
        if ($('admWorkHoursClose')) $('admWorkHoursClose').value = s.close;
        if ($('admWorkHoursEnabled')) $('admWorkHoursEnabled').checked = !!s.enabled;
        const st = $('workHoursStatusNow');
        if (st && typeof window.isRestaurantCurrentlyOpen === 'function') {
            const open = window.isRestaurantCurrentlyOpen();
            st.textContent = !s.enabled ? '🟢 التقييد غير مفعّل: المينيو يستقبل الطلبات طول الوقت'
                : (open ? '🟢 المينيو مفتوح الآن للطلبات' : '🔴 المينيو مغلق الآن (خارج أوقات الدوام)');
            st.style.color = !s.enabled || open ? '#6ee7b7' : '#fca5a5';
        }
    };
    window.saveAdminWorkingHours = function () {
        const open = $('admWorkHoursOpen') ? $('admWorkHoursOpen').value : '';
        const close = $('admWorkHoursClose') ? $('admWorkHoursClose').value : '';
        const enabled = !!($('admWorkHoursEnabled') && $('admWorkHoursEnabled').checked);
        if (enabled && (!open || !close)) { window.mimToast('⚠️ حدّد وقت الفتح ووقت الإغلاق'); return; }
        window.setData('sys_working_hours', { open: open || '10:00', close: close || '23:59', enabled });
        window.mimToast('✅ تم حفظ أوقات الدوام (تصل المينيو خلال ثواني)');
        window.loadAdminWorkingHours();
    };

    /* ---------- 3 و 4) آخر قسم + عنوانه ---------- */
    function titleFor(btn) {
        return btn ? btn.textContent.replace(/\s+/g, ' ').trim() : '';
    }
    if (typeof window.switchAdminTab === 'function') {
        const orig = window.switchAdminTab;
        window.switchAdminTab = function (tabId, btn) {
            const r = orig.apply(this, arguments);
            try {
                localStorage.setItem(TAB_LS, tabId);
                const b = btn || [...document.querySelectorAll('.admin-sidebar .sidebar-item')].find((x) => tabIdOf(x) === tabId);
                openGroupOf(b);
                if (tabId === 'tabAnnouncementControl') window.loadAdminWorkingHours();
                const badge = document.querySelector('.admin-mobile-topbar .brand-badge');
                if (badge) badge.textContent = titleFor(b) || 'MIM89 ADMIN';
                document.title = (titleFor(b) ? titleFor(b) + ' • ' : '') + 'MIM89 ADMIN';
            } catch (_) {}
            return r;
        };
    }
    function restoreTab() {
        const id = localStorage.getItem(TAB_LS);
        if (!id || id === 'tabDashboardHome' || !$(id)) return;
        const btn = [...document.querySelectorAll('.admin-sidebar .sidebar-item')].find((x) => tabIdOf(x) === id);
        if (!btn) return;
        openGroupOf(btn);
        window.switchAdminTab(id, btn);
    }
    if (typeof window.loadAdminTabsData === 'function') {
        const origLoad = window.loadAdminTabsData;
        window.loadAdminTabsData = function () {
            const r = origLoad.apply(this, arguments);
            setTimeout(restoreTab, 0);
            return r;
        };
    }

    function start() {
        document.body.classList.add('mim-modern');
        buildSearch();
        initGroups();
        bindSyncChip();
        const brand = document.querySelector('.admin-sidebar .brand-badge');
        if (brand) brand.textContent = 'MIM89 ADMIN';
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
