/* ==========================================================================
   MIM89 — «اصنع برجرك بنفسك» (مصمم الوجبة المخصصة)
   ▸ المينيو العام (index.html): بطاقة + نافذة اختيار المكوّنات بسعر لحظي وصورة مجسّمة،
     ثم تُضاف للسلة كسطر واحد «🍔 برجر مخصص» مع ملاحظاته (يمرّ بنفس مسار الطلب الحالي:
     واتساب ← الكاشير ← الفاتورة ← الطباعة).
   ▸ الأدمن (admin.html): تبويب «مصمم البرجر» لتعديل الأقسام والمكوّنات والأسعار وإخفاء/إظهار.
   ▸ التخزين: Firestore  system_settings/burger_builder  (قراءة عامة، كتابة للموظفين فقط).
   ▸ الأمان: كل نص يمرّ على sanitize() وlength caps، والعرض بـ textContent، والسعر يُعاد حسابه
     من الإعدادات عند الإضافة للسلة (لا يُؤخذ من الشاشة). الصور: روابط http(s) أو مسار نسبي فقط.
   ▸ رابط مباشر لفتح المصمم من الإعلان:  https://mim89.com/?build=1
   ========================================================================== */
(function () {
    'use strict';

    var CACHE_KEY = 'mim89_bb_cfg';
    var TTL = 10 * 60 * 1000;

    /* ---------------- أدوات ---------------- */
    function str(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n); }
    function emoji(v) { return Array.from(String(v || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim()).slice(0, 3).join(''); }
    function num(v, max) { var n = Number(v); return isFinite(n) && n >= 0 ? Math.min(n, max || 10000000) : 0; }
    function idOf(v, fb) { v = String(v == null ? '' : v); return /^[\w\-]{1,30}$/.test(v) ? v : fb; }
    function safeUrl(u) {
        u = String(u || '').trim();
        if (!u || u.length > 600) return '';
        if (/^(https?:\/\/|\/|\.\/|[\w\-]+\/)/i.test(u) && !/^\s*javascript:/i.test(u)) return u;
        return '';
    }
    function fmt(n) { try { return Number(n).toLocaleString('ar-IQ'); } catch (_) { return String(n); } }
    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function toast(msg) {
        if (typeof window.mimToast === 'function') { window.mimToast(msg); return; }
        var t = document.getElementById('mmToast');
        if (!t) { t = el('div', 'mm-toast'); t.id = 'mmToast'; document.body.appendChild(t); }
        t.textContent = msg; t.classList.add('show');
        setTimeout(function () { t.classList.remove('show'); }, 2600);
    }

    /* ---------------- تعقيم الإعدادات ---------------- */
    function sanitize(raw) {
        if (!raw || typeof raw !== 'object') return null;
        var cfg = {
            enabled: raw.enabled === true,
            title: str(raw.title, 60) || 'اصنع برجرك بنفسك',
            subtitle: str(raw.subtitle, 140),
            baseLabel: str(raw.baseLabel, 80) || 'الأساس (الخبز)',
            basePrice: num(raw.basePrice),
            itemName: str(raw.itemName, 40) || 'برجر مخصص',
            sections: []
        };
        (Array.isArray(raw.sections) ? raw.sections : []).slice(0, 12).forEach(function (s, si) {
            if (!s || typeof s !== 'object') return;
            var max = Math.min(20, Math.max(1, Math.floor(num(s.max)) || 1));
            var sec = { id: idOf(s.id, 's' + si), title: str(s.title, 50), min: Math.min(max, Math.floor(num(s.min, 20))), max: max, items: [] };
            (Array.isArray(s.items) ? s.items : []).slice(0, 40).forEach(function (it, ii) {
                if (!it || typeof it !== 'object') return;
                var name = str(it.name, 50);
                if (!name) return;
                sec.items.push({ id: idOf(it.id, 'i' + si + '_' + ii), name: name, price: num(it.price, 1000000), emoji: emoji(it.emoji), image: safeUrl(it.image), on: it.on !== false });
            });
            if (sec.title && sec.items.length) cfg.sections.push(sec);
        });
        return cfg;
    }

    /* ---------------- تحميل الإعدادات ---------------- */
    function dbReady() { return typeof db !== 'undefined' && db && typeof db.collection === 'function'; }
    function readCache() { try { var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); return c && c.cfg ? c : null; } catch (_) { return null; } }
    function loadConfig(cb, fresh) {
        var c = readCache();
        if (!fresh && c && Date.now() - c.t < TTL) { cb(sanitize(c.cfg)); return; }
        if (!dbReady()) { cb(c ? sanitize(c.cfg) : null); return; }
        db.collection('system_settings').doc('burger_builder').get().then(function (d) {
            var raw = d && d.exists ? d.data() : null;
            try { if (raw) localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), cfg: raw })); else localStorage.removeItem(CACHE_KEY); } catch (_) {}
            cb(sanitize(raw));
        }).catch(function () { cb(c ? sanitize(c.cfg) : null); });
    }

    /* ======================================================================
       الجزء العام (المينيو)
       ====================================================================== */
    var cfg = null, sel = {}, qty = 1, modal = null;

    function injectStyle() {
        if (document.getElementById('bbStyle')) return;
        var s = document.createElement('style');
        s.id = 'bbStyle';
        s.textContent =
            '.bb-entry{margin:12px 12px 4px;padding:14px 16px;border-radius:18px;border:1px solid rgba(251,191,36,.45);background:linear-gradient(135deg,#1c1407,#0d0d11);display:flex;align-items:center;gap:12px;cursor:pointer;color:#fff;font-family:inherit;width:calc(100% - 24px);text-align:right}' +
            '.bb-entry .bb-e-emoji{font-size:2.2rem}.bb-entry .bb-e-t{font-weight:900;font-size:1.05rem;color:#fbbf24}.bb-entry .bb-e-s{font-size:.8rem;color:#cbd5e1;margin-top:2px}' +
            '.bb-entry .bb-e-go{margin-right:auto;background:#fbbf24;color:#000;border-radius:999px;padding:8px 14px;font-weight:900;font-size:.85rem;white-space:nowrap}' +
            '.bb-ov{position:fixed;inset:0;z-index:100000;background:#0a0a0e;color:#fff;display:flex;flex-direction:column;font-family:inherit;direction:rtl}' +
            '.bb-top{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid #1e1e28}' +
            '.bb-top h3{margin:0;font-size:1.05rem;color:#fbbf24;flex:1}.bb-x{background:#1a1a22;border:none;color:#fff;width:38px;height:38px;border-radius:50%;font-size:1.1rem;cursor:pointer}' +
            '.bb-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:0 14px 20px}' +
            '.bb-sub{color:#9ca3af;font-size:.82rem;padding:10px 0}' +
            '.bb-stage{position:relative;margin:6px auto 14px;width:min(260px,70vw);min-height:150px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}' +
            '.bb-bun-t{width:190px;height:62px;border-radius:95px 95px 14px 14px;background:linear-gradient(#f0a24a,#c9741f);box-shadow:inset 0 -6px 0 rgba(0,0,0,.12)}' +
            '.bb-bun-b{width:190px;height:34px;border-radius:12px 12px 40px 40px;background:linear-gradient(#e5933a,#b9651a)}' +
            '.bb-layer{display:flex;align-items:center;justify-content:center;gap:8px;min-width:150px;max-width:230px;padding:2px 12px;border-radius:12px;background:rgba(255,255,255,.06);font-size:1.55rem;line-height:1.25;animation:bbDrop .28s ease-out}' +
            '.bb-layer small{font-size:.7rem;color:#e5e7eb;font-weight:800}.bb-layer img{height:34px;width:auto;border-radius:8px;object-fit:cover}' +
            '@keyframes bbDrop{from{opacity:0;transform:translateY(-26px) scale(.92)}to{opacity:1;transform:none}}' +
            '.bb-sec{margin:14px 0 6px}.bb-sec-h{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:8px}' +
            '.bb-sec-t{font-weight:900;font-size:1rem}.bb-sec-n{font-size:.75rem;color:#9ca3af}.bb-sec-n.bad{color:#fca5a5}' +
            '.bb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}' +
            '.bb-it{position:relative;border:1.5px solid #262633;background:#111118;border-radius:14px;padding:10px 6px;text-align:center;cursor:pointer;color:#fff;font-family:inherit;min-height:92px}' +
            '.bb-it.on{border-color:#fbbf24;background:#1d1708}.bb-it.off{opacity:.4;cursor:not-allowed}' +
            '.bb-it .e{font-size:1.9rem;display:block}.bb-it img{height:40px;width:auto;border-radius:8px;object-fit:cover}.bb-it .n{font-size:.78rem;font-weight:800;margin-top:4px;display:block}.bb-it .p{font-size:.72rem;color:#fbbf24;display:block;margin-top:2px}' +
            '.bb-it .ck{position:absolute;top:4px;left:4px;width:20px;height:20px;border-radius:50%;background:#fbbf24;color:#000;font-size:.75rem;font-weight:900;display:none;align-items:center;justify-content:center}.bb-it.on .ck{display:flex}' +
            '.bb-foot{padding:10px 14px calc(10px + env(safe-area-inset-bottom));border-top:1px solid #1e1e28;background:#0d0d11;display:flex;gap:10px;align-items:center}' +
            '.bb-qty{display:flex;align-items:center;gap:10px;background:#16161d;border-radius:999px;padding:4px 8px}.bb-qty button{width:34px;height:34px;border-radius:50%;border:none;background:#262633;color:#fff;font-size:1.1rem;cursor:pointer}.bb-qty b{min-width:22px;text-align:center}' +
            '.bb-add{flex:1;border:none;border-radius:999px;background:#fbbf24;color:#000;font-weight:900;font-size:1rem;padding:14px;cursor:pointer;font-family:inherit}';
        document.head.appendChild(s);
    }

    function total() {
        var t = cfg.basePrice;
        cfg.sections.forEach(function (s) { (sel[s.id] || []).forEach(function (id) { var it = s.items.filter(function (x) { return x.id === id; })[0]; if (it) t += it.price; }); });
        return t;
    }

    function renderStack() {
        var st = modal.querySelector('.bb-stage'); st.textContent = '';
        st.appendChild(el('div', 'bb-bun-t'));
        cfg.sections.forEach(function (s) {
            s.items.filter(function (x) { return (sel[s.id] || []).indexOf(x.id) > -1; }).forEach(function (it) {
                var L = el('div', 'bb-layer');
                if (it.image) { var im = document.createElement('img'); im.src = it.image; im.alt = ''; im.referrerPolicy = 'no-referrer'; L.appendChild(im); }
                else L.appendChild(el('span', '', it.emoji || '🍽️'));
                L.appendChild(el('small', '', it.name));
                st.appendChild(L);
            });
        });
        st.appendChild(el('div', 'bb-bun-b'));
    }

    function refresh() {
        renderStack();
        cfg.sections.forEach(function (s) {
            var cnt = (sel[s.id] || []).length;
            var n = modal.querySelector('[data-sec-n="' + s.id + '"]');
            if (n) { n.textContent = cnt + ' / ' + s.max; n.className = 'bb-sec-n' + (cnt < s.min ? ' bad' : ''); }
            modal.querySelectorAll('[data-sec="' + s.id + '"]').forEach(function (b) { b.classList.toggle('on', (sel[s.id] || []).indexOf(b.getAttribute('data-it')) > -1); });
        });
        modal.querySelector('.bb-add').textContent = 'أضف للسلة · ' + fmt(total() * qty) + ' د.ع';
        modal.querySelector('.bb-qty b').textContent = qty;
    }

    function pick(sec, it) {
        if (!it.on) return;
        var cur = sel[sec.id] = sel[sec.id] || [];
        var i = cur.indexOf(it.id);
        if (i > -1) cur.splice(i, 1);
        else if (sec.max === 1) sel[sec.id] = [it.id];
        else if (cur.length >= sec.max) { toast('الحد الأقصى ' + sec.max + ' من «' + sec.title + '»'); return; }
        else cur.push(it.id);
        refresh();
    }

    function closeModal() {
        if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
        modal = null; document.body.style.overflow = '';
    }

    function addToCart() {
        for (var k = 0; k < cfg.sections.length; k++) {
            var s = cfg.sections[k];
            if ((sel[s.id] || []).length < s.min) { toast('اختر على الأقل ' + s.min + ' من «' + s.title + '»'); var h = modal.querySelector('[data-sec-n="' + s.id + '"]'); if (h && h.scrollIntoView) h.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
        }
        // السعر يُعاد حسابه من الإعدادات (لا من الشاشة)
        var price = total(), notes = [];
        cfg.sections.forEach(function (s) {
            var names = s.items.filter(function (x) { return (sel[s.id] || []).indexOf(x.id) > -1; }).map(function (x) { return x.name; });
            if (names.length) notes.push(s.title + ': ' + names.join('، '));
        });
        if (typeof cart === 'undefined' || !Array.isArray(cart)) { toast('تعذّرت الإضافة للسلة، حدّث الصفحة'); return; }
        cart.push({ id: 'BB_' + Date.now(), name: '🍔 ' + cfg.itemName, price: price, qty: qty, hidePrice: false, customNotes: notes.join(' | ') });
        if (typeof updateCartBadge === 'function') updateCartBadge();
        try { if (typeof window.fbq === 'function') window.fbq('track', 'AddToCart', { content_name: cfg.itemName, content_type: 'product', value: price * qty, currency: 'IQD' }); } catch (_) {}
        closeModal();
        toast('✓ انضاف «' + cfg.itemName + '» للسلة');
    }

    function openBuilder() {
        if (!cfg || !cfg.enabled || !cfg.sections.length) return;
        injectStyle(); closeModal();
        sel = {}; qty = 1;
        modal = el('div', 'bb-ov');
        var top = el('div', 'bb-top'); top.appendChild(el('h3', '', '🍔 ' + cfg.title));
        var x = el('button', 'bb-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'إغلاق'); x.onclick = closeModal; top.appendChild(x);
        var body = el('div', 'bb-body');
        if (cfg.subtitle) body.appendChild(el('div', 'bb-sub', cfg.subtitle));
        body.appendChild(el('div', 'bb-sub', cfg.baseLabel + ' — ' + fmt(cfg.basePrice) + ' د.ع'));
        body.appendChild(el('div', 'bb-stage'));
        cfg.sections.forEach(function (s) {
            var sec = el('div', 'bb-sec'), h = el('div', 'bb-sec-h');
            h.appendChild(el('span', 'bb-sec-t', s.title));
            var hint = (s.min > 0 ? 'مطلوب ' + s.min : 'اختياري') + ' · الحد ' + s.max + ' ';
            var n = el('span', 'bb-sec-n', '0 / ' + s.max); n.setAttribute('data-sec-n', s.id); n.title = hint;
            var hs = el('span', 'bb-sec-n', hint); var hw = el('span'); hw.appendChild(hs); hw.appendChild(document.createTextNode(' ')); hw.appendChild(n);
            h.appendChild(hw); sec.appendChild(h);
            var g = el('div', 'bb-grid');
            s.items.forEach(function (it) {
                var b = el('button', 'bb-it' + (it.on ? '' : ' off')); b.type = 'button';
                b.setAttribute('data-sec', s.id); b.setAttribute('data-it', it.id);
                b.appendChild(el('span', 'ck', '✓'));
                if (it.image) { var im = document.createElement('img'); im.src = it.image; im.alt = ''; im.referrerPolicy = 'no-referrer'; b.appendChild(im); }
                else b.appendChild(el('span', 'e', it.emoji || '🍽️'));
                b.appendChild(el('span', 'n', it.name));
                b.appendChild(el('span', 'p', it.on ? (it.price ? '+' + fmt(it.price) : 'مجاناً') : 'غير متوفر'));
                b.onclick = function () { pick(s, it); };
                g.appendChild(b);
            });
            sec.appendChild(g); body.appendChild(sec);
        });
        var foot = el('div', 'bb-foot'), q = el('div', 'bb-qty');
        var minus = el('button', '', '−'), plus = el('button', '', '+'); minus.type = plus.type = 'button';
        minus.onclick = function () { if (qty > 1) { qty--; refresh(); } };
        plus.onclick = function () { if (qty < 20) { qty++; refresh(); } };
        q.appendChild(plus); q.appendChild(el('b', '', '1')); q.appendChild(minus);
        var add = el('button', 'bb-add', 'أضف للسلة'); add.type = 'button'; add.onclick = addToCart;
        foot.appendChild(q); foot.appendChild(add);
        modal.appendChild(top); modal.appendChild(body); modal.appendChild(foot);
        document.body.appendChild(modal); document.body.style.overflow = 'hidden';
        refresh();
        try { if (typeof window.fbq === 'function') window.fbq('track', 'ViewContent', { content_name: cfg.itemName, content_type: 'product', currency: 'IQD', value: cfg.basePrice }); } catch (_) {}
    }
    window.openBurgerBuilder = openBuilder;

    function ensureEntry() {
        if (!cfg || !cfg.enabled || !cfg.sections.length) return;
        if (document.getElementById('bbEntry')) return;
        var nav = document.getElementById('categoriesNav');
        if (!nav || !nav.parentNode) return;
        injectStyle();
        var b = el('button', 'bb-entry'); b.id = 'bbEntry'; b.type = 'button';
        b.appendChild(el('span', 'bb-e-emoji', '🍔'));
        var t = el('span'); t.appendChild(el('div', 'bb-e-t', cfg.title));
        t.appendChild(el('div', 'bb-e-s', cfg.subtitle || ('ابتداءً من ' + fmt(cfg.basePrice) + ' د.ع — اختار مكوّناتك بنفسك')));
        b.appendChild(t); b.appendChild(el('span', 'bb-e-go', 'صمّم الآن'));
        b.onclick = openBuilder;
        nav.parentNode.insertBefore(b, document.getElementById('mmOffers') || nav);
    }

    function initPublic() {
        if (!document.getElementById('categoriesNav') && !/index\.html$|\/$/.test(location.pathname)) return;
        var tries = 0;
        (function wait() {
            if (!dbReady() && tries++ < 40) { setTimeout(wait, 300); return; }
            loadConfig(function (c) {
                cfg = c;
                if (!cfg || !cfg.enabled || !cfg.sections.length) return;
                ensureEntry();
                setInterval(ensureEntry, 2500);      // لو أُعيد رسم المينيو
                try { if (new URLSearchParams(location.search).get('build') === '1') setTimeout(openBuilder, 400); } catch (_) {}
            });
        })();
    }

    /* ======================================================================
       الجزء الإداري
       ====================================================================== */
    var adm = null, admRoot = null;

    function template() {
        function it(n, p, e) { return { name: n, price: p, emoji: e, on: true }; }
        return sanitize({
            enabled: false, title: 'اصنع برجرك بنفسك', subtitle: 'اختار مكوّناتك ونحنا نحضّرها لك طازجة', baseLabel: 'الأساس (خبز + تحضير)', basePrice: 2000, itemName: 'برجر مخصص',
            sections: [
                { title: 'البروتين', min: 1, max: 3, items: [it('لحم عراقي', 3500, '🥩'), it('دجاج كرسبي', 3500, '🍗'), it('دجاج مشوي', 3000, '🍗')] },
                { title: 'الجبن', min: 0, max: 2, items: [it('شيدر', 500, '🧀'), it('موزاريلا', 750, '🧀')] },
                { title: 'الخضار', min: 0, max: 6, items: [it('خس', 250, '🥬'), it('طماطم', 250, '🍅'), it('مخلل', 250, '🥒'), it('بصل', 250, '🧅'), it('هالابينو حار', 500, '🌶️'), it('كول سلو', 500, '🥗')] },
                { title: 'الصوصات', min: 0, max: 3, items: [it('كلاسيك', 500, '🥫'), it('مايو ثوم', 500, '🧄'), it('باربكيو', 500, '🍯'), it('ديناميت', 500, '🔥'), it('عسل وخردل', 500, '🍯')] }
            ]
        });
    }

    function inp(type, val, cb, ph, cls) {
        var i = document.createElement('input'); i.type = type; i.value = val == null ? '' : val; if (ph) i.placeholder = ph; if (cls) i.className = cls;
        i.style.cssText = 'background:#0d0d11;color:#fff;border:1px solid #2a2a35;border-radius:8px;padding:8px;font-family:inherit;min-width:0;';
        if (type === 'number') i.inputMode = 'numeric';
        i.addEventListener('input', function () { cb(i.value); });
        return i;
    }
    function btn(txt, cb, bg) {
        var b = el('button', 'gold-btn', txt); b.type = 'button';
        b.style.cssText = 'width:auto;padding:6px 10px;font-size:.8rem;' + (bg ? 'background:' + bg + ';color:#fff;' : '');
        b.addEventListener('click', cb); return b;
    }
    function move(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    function row() { var d = el('div'); d.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px;'; return d; }
    function lab(txt) { var l = el('label', 'section-label', txt); l.style.minWidth = '90px'; return l; }

    function drawAdmin() {
        var r = admRoot; r.textContent = '';
        var card = el('div', 'card'); card.style.cssText = 'max-width:760px;margin:0 auto 14px;border-color:#fbbf24;';
        card.appendChild(el('h4', '', '🍔 مصمم «اصنع برجرك بنفسك»')).style.cssText = 'color:#fbbf24;margin-bottom:10px;';
        var en = row(); var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = adm.enabled; cb.style.cssText = 'width:20px;height:20px;';
        cb.onchange = function () { adm.enabled = cb.checked; };
        var cl = el('label', '', ' تفعيل المصمم بالمينيو الإلكتروني'); cl.style.cssText = 'font-weight:900;cursor:pointer;'; cl.prepend(cb); en.appendChild(cl); card.appendChild(en);
        [['title', 'العنوان', 'text'], ['subtitle', 'وصف قصير', 'text'], ['baseLabel', 'اسم الأساس', 'text'], ['basePrice', 'سعر الأساس (د.ع)', 'number'], ['itemName', 'اسم الوجبة بالسلة', 'text']].forEach(function (f) {
            var rw = row(); rw.appendChild(lab(f[1])); var i = inp(f[2], adm[f[0]], function (v) { adm[f[0]] = v; }); i.style.flex = '1'; rw.appendChild(i); card.appendChild(rw);
        });
        r.appendChild(card);

        adm.sections.forEach(function (s, si) {
            var sc = el('div', 'card'); sc.style.cssText = 'max-width:760px;margin:0 auto 12px;';
            var h = row();
            var ti = inp('text', s.title, function (v) { s.title = v; }, 'اسم القسم'); ti.style.cssText += 'flex:1;font-weight:900;'; h.appendChild(ti);
            h.appendChild(lab('أقل')); var mn = inp('number', s.min, function (v) { s.min = v; }); mn.style.width = '60px'; h.appendChild(mn);
            h.appendChild(lab('أكثر')); var mx = inp('number', s.max, function (v) { s.max = v; }); mx.style.width = '60px'; h.appendChild(mx);
            h.appendChild(btn('↑', function () { move(adm.sections, si, -1); drawAdmin(); })); h.appendChild(btn('↓', function () { move(adm.sections, si, 1); drawAdmin(); }));
            h.appendChild(btn('🗑️ حذف القسم', function () { if (confirm('حذف قسم «' + (s.title || '') + '» بكل مكوّناته؟')) { adm.sections.splice(si, 1); drawAdmin(); } }, '#7f1d1d'));
            sc.appendChild(h);
            s.items.forEach(function (it, ii) {
                var ir = row(); ir.style.cssText += 'background:#0d0d11;border-radius:10px;padding:6px;';
                var e = inp('text', it.emoji, function (v) { it.emoji = v; }, '🍔'); e.style.width = '54px'; e.style.textAlign = 'center'; ir.appendChild(e);
                var n = inp('text', it.name, function (v) { it.name = v; }, 'اسم المكوّن'); n.style.flex = '1'; n.style.minWidth = '110px'; ir.appendChild(n);
                var p = inp('number', it.price, function (v) { it.price = v; }, 'السعر'); p.style.width = '90px'; ir.appendChild(p);
                var im = inp('text', it.image, function (v) { it.image = v; }, 'رابط صورة (اختياري)'); im.style.width = '150px'; ir.appendChild(im);
                var on = document.createElement('input'); on.type = 'checkbox'; on.checked = it.on !== false; on.onchange = function () { it.on = on.checked; }; on.title = 'متوفر';
                var ol = el('label', '', ' متوفر'); ol.style.fontSize = '.78rem'; ol.prepend(on); ir.appendChild(ol);
                ir.appendChild(btn('↑', function () { move(s.items, ii, -1); drawAdmin(); })); ir.appendChild(btn('↓', function () { move(s.items, ii, 1); drawAdmin(); }));
                ir.appendChild(btn('✕', function () { s.items.splice(ii, 1); drawAdmin(); }, '#7f1d1d'));
                sc.appendChild(ir);
            });
            sc.appendChild(btn('➕ مكوّن', function () { s.items.push({ name: '', price: 0, emoji: '', image: '', on: true }); drawAdmin(); }, '#065f46'));
            r.appendChild(sc);
        });

        var act = row(); act.style.cssText += 'max-width:760px;margin:0 auto 12px;';
        act.appendChild(btn('➕ قسم جديد', function () { adm.sections.push({ title: 'قسم جديد', min: 0, max: 3, items: [{ name: '', price: 0, emoji: '', image: '', on: true }] }); drawAdmin(); }, '#065f46'));
        act.appendChild(btn('📥 قالب جاهز (يستبدل الحالي)', function () { if (confirm('استبدال الإعدادات الحالية بالقالب الجاهز؟ الأسعار فيه أمثلة وتعدّلها أنت.')) { var en0 = adm.enabled; adm = template(); adm.enabled = en0; drawAdmin(); } }, '#1d4ed8'));
        act.appendChild(btn('🔗 نسخ رابط الإعلان', function () {
            var u = location.origin + '/?build=1'; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast('✅ نُسخ: ' + u); }, function () { prompt('انسخ الرابط:', u); });
        }, '#6d28d9'));
        var sv = btn('💾 حفظ ونشر', save); sv.style.cssText += 'font-size:.95rem;padding:10px 18px;background:#10b981;color:#fff;font-weight:900;margin-right:auto;'; act.appendChild(sv);
        r.appendChild(act);
        var tip = el('p', 'hint', 'ملاحظة: السعر النهائي = سعر الأساس + أسعار المكوّنات المختارة. «أقل» = حد أدنى إجباري من القسم (0 = اختياري)، «أكثر» = الحد الأقصى. بعد الحفظ يظهر للزبائن خلال دقائق (تخزين مؤقت 10 دقائق).');
        tip.style.cssText = 'max-width:760px;margin:0 auto;line-height:1.8;'; r.appendChild(tip);
    }

    function save() {
        var clean = sanitize(adm);
        if (!clean || !clean.sections.length) { toast('⚠️ أضف قسماً واحداً على الأقل فيه مكوّن بالاسم'); return; }
        if (!dbReady()) { toast('⚠️ لا يوجد اتصال بالسحابة'); return; }
        var payload = JSON.parse(JSON.stringify(clean)); payload.updatedAt = Date.now();
        db.collection('system_settings').doc('burger_builder').set(payload).then(function () {
            try { localStorage.removeItem(CACHE_KEY); } catch (_) {}
            adm = clean; drawAdmin(); toast('✅ تم الحفظ' + (clean.enabled ? ' — المصمم ظاهر للزبائن' : ' — المصمم معطّل (مخفي عن الزبائن)'));
        }).catch(function (e) { console.warn(e); toast('⚠️ تعذّر الحفظ: ' + (e && e.code === 'permission-denied' ? 'لا صلاحية (سجّل دخول كأدمن)' : 'تحقق من الإنترنت')); });
    }

    function renderAdmin(rootId) {
        admRoot = document.getElementById(rootId); if (!admRoot) return;
        admRoot.textContent = '⏳ جاري التحميل…';
        loadConfig(function (c) { adm = c || template(); if (!c) adm.enabled = false; drawAdmin(); }, true);
    }

    window.MIMBB = { sanitize: sanitize, renderAdmin: renderAdmin, open: openBuilder, _state: function () { return { cfg: cfg, sel: sel, adm: adm }; } };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPublic); else initPublic();
})();
