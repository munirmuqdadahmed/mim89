/* ==========================================================================
   MIM89 — روابط مباشرة من الإنستا/الإعلانات + بكسل ميتا + مصدر الطلب
   يُحمَّل بالمينيو العام (index.html) فقط.

   ▸ الروابط (ضعها بزر «اطلب الآن» بالإعلان/الإنستا):
       https://mim89.com/?add=ID              يضيف الصنف للسلة ويفتح السلة مباشرة
       https://mim89.com/?add=ID:2            نفس الشي بكمية 2
       https://mim89.com/?add=12,15:2         أكثر من صنف
       https://mim89.com/?item=ID             يفتح تفاصيل الصنف (حجم/إضافات) ثم يضيف الزبون
     ID = رقم الصنف (يظهر بالأدمن ← الأصناف). أضف للرابط ما تريد من:
       &utm_source=instagram&utm_campaign=اسم_الحملة
     حتى يُسجَّل مصدر الطلب.

   ▸ بكسل ميتا: ضع رقم البكسل بالمتغير PIXEL_ID أدناه (أرقام فقط). فارغ = معطّل تماماً
     ولا يُحمَّل أي سكربت خارجي.

   ▸ أمان: لا يُنفَّذ أي كود قادم من الرابط. المعرّفات تُفحص بنمط صارم، والكمية 1-20،
     وبحد أقصى 6 أصناف. الأصناف الناقدة (out of stock) لا تُضاف.
   ========================================================================== */
(function () {
    'use strict';

    var PIXEL_ID = '';            // ← رقم Pixel ID (مثال: '1234567890123456'). اتركه فارغاً لتعطيل البكسل.
    var CURRENCY = 'IQD';

    // ---------------------------------------------------------------
    // 1) مصدر الزيارة (أول لمسة، 7 أيام)
    // ---------------------------------------------------------------
    function clean(v, n) { return String(v == null ? '' : v).replace(/[^\w\-\.؀-ۿ ]/g, '').slice(0, n || 40); }
    var params = new URLSearchParams(location.search);

    function captureAttribution() {
        try {
            var src = clean(params.get('utm_source') || params.get('src'));
            var camp = clean(params.get('utm_campaign') || params.get('campaign'));
            var med = clean(params.get('utm_medium'));
            if (!src && /instagram|facebook|fb\./i.test(document.referrer || '')) src = /instagram/i.test(document.referrer) ? 'instagram' : 'facebook';
            if (!src && params.get('fbclid')) src = 'meta-ad';
            if (!src && !camp) return;
            var old = null;
            try { old = JSON.parse(localStorage.getItem('mim89_attr') || 'null'); } catch (_) {}
            if (old && old.t && Date.now() - old.t < 7 * 864e5) return;   // أول لمسة تبقى
            localStorage.setItem('mim89_attr', JSON.stringify({ s: src, c: camp, m: med, t: Date.now() }));
        } catch (_) {}
    }
    window.mim89Attribution = function () {
        try {
            var a = JSON.parse(localStorage.getItem('mim89_attr') || 'null');
            if (!a || Date.now() - a.t > 7 * 864e5) return '';
            return [a.s, a.c, a.m].filter(Boolean).join(' / ').slice(0, 100);
        } catch (_) { return ''; }
    };
    captureAttribution();

    // ---------------------------------------------------------------
    // 2) بكسل ميتا
    // ---------------------------------------------------------------
    var pixelOn = /^\d{8,20}$/.test(PIXEL_ID);
    window.mim89PixelOn = pixelOn;
    if (pixelOn) {
        /* eslint-disable */
        !function (f, b, e, v, n, t, s) {
            if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) };
            if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0;
            t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s)
        }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
        /* eslint-enable */
        try { fbq('init', PIXEL_ID); fbq('track', 'PageView'); } catch (_) {}
    }
    function track(name, data, eventId) {
        if (!pixelOn || typeof window.fbq !== 'function') return;
        try { eventId ? fbq('track', name, data || {}, { eventID: eventId }) : fbq('track', name, data || {}); } catch (_) {}
    }
    window.mim89TrackPurchase = function (order) {
        if (!order) return;
        track('Purchase', {
            value: Number(order.totalAmount) || 0, currency: CURRENCY,
            content_type: 'product',
            contents: (order.items || []).map(function (i) { return { id: String(i.id || i.name), quantity: Number(i.qty) || 1, item_price: Number(i.price) || 0 }; }),
            num_items: (order.items || []).reduce(function (s, i) { return s + (Number(i.qty) || 0); }, 0)
        }, String(order.orderId || order.id || ''));
    };

    function wrap(name, after) {
        var orig = window[name];
        if (typeof orig !== 'function' || orig.__mmL) return;
        var w = function () { var r = orig.apply(this, arguments); try { after.apply(this, arguments); } catch (_) {} return r; };
        w.__mmL = true;
        window[name] = w;
    }
    function hookEvents() {
        wrap('openItemCustomizationModal', function () {
            var it = (typeof currentDetailItem !== 'undefined') ? currentDetailItem : null;
            if (it) track('ViewContent', { content_ids: [String(it.id)], content_name: it.name, content_type: 'product', value: Number(it.price) || 0, currency: CURRENCY });
        });
        var origAdd = window.addCustomizedItemToCart;
        if (typeof origAdd === 'function' && !origAdd.__mmL) {
            var wa = function () {
                var before = (typeof cart !== 'undefined' && cart) ? cart.length : 0;
                var r = origAdd.apply(this, arguments);
                try {
                    var line = (typeof cart !== 'undefined' && cart.length > before) ? cart[cart.length - 1] : null;
                    if (line) track('AddToCart', { content_ids: [String(line.id)], content_name: line.name, content_type: 'product', value: Number(line.price) || 0, currency: CURRENCY });
                } catch (_) {}
                return r;
            };
            wa.__mmL = true; window.addCustomizedItemToCart = wa;
        }
        wrap('openCartModal', function () {
            if (typeof cart === 'undefined' || !cart || !cart.length) return;
            var total = cart.reduce(function (s, i) { return s + (Number(i.price) || 0) * (Number(i.qty) || 1); }, 0);
            track('InitiateCheckout', { value: total, currency: CURRENCY, num_items: cart.length });
        });
    }

    // ---------------------------------------------------------------
    // 3) الرابط المباشر ?add= / ?item=
    // ---------------------------------------------------------------
    function parseAdd(raw) {
        var out = [];
        String(raw || '').split(',').slice(0, 6).forEach(function (p) {
            var m = /^([\w\-]{1,40})(?::(\d{1,2}))?$/.exec(p.trim());
            if (!m) return;
            var q = Math.min(20, Math.max(1, parseInt(m[2] || '1', 10)));
            out.push({ id: m[1], qty: q });
        });
        return out;
    }
    function toast(msg) {
        var t = document.getElementById('mmToast');
        if (!t) { t = document.createElement('div'); t.id = 'mmToast'; t.className = 'mm-toast'; document.body.appendChild(t); }
        t.textContent = msg; t.classList.add('show');
        setTimeout(function () { t.classList.remove('show'); }, 2600);
    }
    function menuReady() {
        var c = window.mim89PublicMenuItemsCache;
        var has = (Array.isArray(c) && c.length) || (typeof getData === 'function' && (getData('sys_items') || []).length);
        return has && typeof window.openItemCustomizationModal === 'function' && typeof cart !== 'undefined' && typeof closeModal === 'function';
    }
    function cleanUrl() {
        try {
            ['add', 'item'].forEach(function (k) { params.delete(k); });
            var qs = params.toString();
            history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
        } catch (_) {}
    }
    function runDeepLink() {
        var addRaw = params.get('add'), itemRaw = params.get('item');
        if (!addRaw && !itemRaw) return;
        var sig = 'dl:' + (addRaw || '') + '|' + (itemRaw || '');
        try { if (sessionStorage.getItem('mim89_dl') === sig) { cleanUrl(); return; } } catch (_) {}   // لا تتكرر عند الريفرش

        var tries = 0;
        var timer = setInterval(function () {
            tries++;
            if (!menuReady()) { if (tries > 70) { clearInterval(timer); cleanUrl(); } return; }   // ~21 ثانية
            clearInterval(timer);
            try { sessionStorage.setItem('mim89_dl', sig); } catch (_) {}
            try {
                if (addRaw) {
                    var added = 0, blocked = 0;
                    parseAdd(addRaw).forEach(function (e) {
                        if (typeof isItemOutOfStock === 'function' && isItemOutOfStock(e.id)) { blocked++; return; }
                        window.openItemCustomizationModal(e.id);
                        var cur = (typeof currentDetailItem !== 'undefined') ? currentDetailItem : null;
                        if (!cur || String(cur.id) !== String(e.id)) { blocked++; return; }
                        var before = cart.length;
                        window.addCustomizedItemToCart();
                        if (cart.length > before) { cart[cart.length - 1].qty = e.qty; added++; }
                    });
                    if (typeof updateCartBadge === 'function') updateCartBadge();
                    closeModal('itemDetailModal');
                    if (added && typeof openCartModal === 'function') { openCartModal(); }
                    else if (blocked) toast('هذا الصنف غير متوفر حالياً');
                } else if (itemRaw && /^[\w\-]{1,40}$/.test(itemRaw)) {
                    window.openItemCustomizationModal(itemRaw);
                }
            } catch (e) { console.warn('deep link:', e); }
            cleanUrl();
        }, 300);
    }

    function start() { hookEvents(); runDeepLink(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
