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
        tabAnnouncementControl: 'اعلان مينيو اسعار',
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
        const sys = $('sidebarSystemGroup');
        if (n && sys) sys.style.display = 'block';
        nav.querySelectorAll('.sidebar-item').forEach((b) => {
            const hay = norm(b.textContent + ' ' + (ALIASES[tabIdOf(b)] || ''));
            b.style.display = !n || n.split(/\s+/).every((w) => hay.includes(w)) ? '' : 'none';
        });
        nav.querySelectorAll('.sidebar-group-label').forEach((l) => { l.style.display = n ? 'none' : ''; });
        if (!n && sys) sys.style.display = 'none';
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
        if (btn.closest('#sidebarSystemGroup')) $('sidebarSystemGroup').style.display = 'block';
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
        const brand = document.querySelector('.admin-sidebar .brand-badge');
        if (brand) brand.textContent = 'MIM89 ADMIN';
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
