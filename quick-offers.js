/* ⚡ عروض سريعة - إضافة عرض (صورة + اسم + سعر) خلال ثواني من الأدمن
   - كل عرض يُحفظ كصنف حقيقي بقسم «🔥 عروض سريعة» (يُنشأ تلقائياً)
   - يظهر بشريط «عروض اليوم» بالمينيو الإلكتروني وبالكاشير
   - لا يحتاج أي تعديل بقواعد Firebase (نفس مسار الأصناف العادية) */
(function () {
    'use strict';
    var CAT_NAME = '🔥 عروض سريعة';
    var TEMPLATE = [
        { name: 'عرض الكنتاكي', price: 15000, note: 'الـ 10 قطع' },
        { name: 'ربع شاورمه دجاج', price: 5000, note: '' },
        { name: '5 لفات همبركر', price: 12000, note: '' },
        { name: 'لفة الطاج دجاج', price: 1000, note: '' },
        { name: '4 وجبات شاورمه عادي', price: 10000, note: '' },
        { name: '4 وجبات هنبركر', price: 15000, note: '' },
        { name: '4 وجبات ميتي زنجر', price: 15000, note: '' }
    ];

    /* ===== صور مرسومة جاهزة (رسم أصلي بسيط) تُستعمل لحين رفع صورك الحقيقية ===== */
    function burger(x, y, sc, crispy) {
        var g = '<g transform="translate(' + x + ' ' + y + ') scale(' + sc + ')">';
        g += '<ellipse cx="0" cy="46" rx="48" ry="7" fill="#000" opacity=".25"/>';
        g += '<path d="M-46 8 C-46 -34 -20 -40 0 -40 C20 -40 46 -34 46 8Z" fill="#d98a36"/><path d="M-36 -6 C-30 -26 -14 -32 0 -32" stroke="#f2b768" stroke-width="5" fill="none" stroke-linecap="round" opacity=".8"/>';
        g += '<ellipse cx="-14" cy="-22" rx="3.5" ry="1.8" fill="#fde9b8"/><ellipse cx="6" cy="-28" rx="3.5" ry="1.8" fill="#fde9b8"/><ellipse cx="20" cy="-16" rx="3.5" ry="1.8" fill="#fde9b8"/>';
        g += '<path d="M-48 10 q8 -9 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 V16 H-48Z" fill="#5faa2e"/>';
        g += '<path d="M-46 16 H46 L40 24 L28 20 L22 30 L10 20 H-40Z" fill="#f5b82e"/>';
        g += crispy ? '<rect x="-46" y="22" width="92" height="14" rx="7" fill="#c98a3c"/><circle cx="-20" cy="28" r="2" fill="#9a5f22"/><circle cx="6" cy="30" r="2" fill="#e8b866"/><circle cx="28" cy="27" r="2" fill="#9a5f22"/>' : '<rect x="-46" y="22" width="92" height="14" rx="7" fill="#4a2a1c"/>';
        g += '<path d="M-46 36 H46 Q46 50 30 50 H-30 Q-46 50 -46 36Z" fill="#c9741f"/></g>';
        return g;
    }
    function wrap(x, y, sc, rot) {
        return '<g transform="translate(' + x + ' ' + y + ') rotate(' + rot + ') scale(' + sc + ')"><ellipse cx="0" cy="26" rx="62" ry="7" fill="#000" opacity=".22"/><rect x="-60" y="-18" width="120" height="42" rx="21" fill="#ead3a2"/><rect x="-60" y="-18" width="120" height="14" rx="7" fill="#f4e3bd"/><ellipse cx="58" cy="3" rx="9" ry="19" fill="#f0c36a"/><circle cx="58" cy="-5" r="4" fill="#5faa2e"/><circle cx="56" cy="6" r="4" fill="#e0a64e"/><circle cx="60" cy="12" r="3" fill="#d9362a"/><path d="M-40 -10 l12 28 M-12 -14 l12 32 M16 -14 l12 32" stroke="#c9a46a" stroke-width="3" opacity=".6"/></g>';
    }
    function fries(x, y, sc) {
        var i, f = '';
        for (i = 0; i < 9; i++) f += '<rect x="' + (-20 + i * 5) + '" y="' + (-34 - (i % 3) * 6) + '" width="4.5" height="40" rx="2" fill="#f6c443" transform="rotate(' + ((i - 4) * 4) + ' ' + (-18 + i * 5) + ' 6)"/>';
        return '<g transform="translate(' + x + ' ' + y + ') scale(' + sc + ')">' + f + '<path d="M-26 0 H26 L20 40 H-20Z" fill="#d62d20"/><path d="M-26 0 H26 L24 10 H-24Z" fill="#f04b3a"/></g>';
    }
    function bucket(x, y, sc) {
        var i, d = '', pos = [[-34, -38, 0], [-6, -50, 20], [26, -40, -25], [-20, -22, 40], [14, -26, -10], [40, -24, 30]];
        for (i = 0; i < pos.length; i++) d += '<g transform="translate(' + pos[i][0] + ' ' + pos[i][1] + ') rotate(' + pos[i][2] + ')"><ellipse cx="0" cy="0" rx="22" ry="15" fill="#d98a2b"/><ellipse cx="-4" cy="-4" rx="14" ry="7" fill="#f0b559" opacity=".8"/><rect x="14" y="-4" width="20" height="8" rx="4" fill="#f4ecd2"/></g>';
        return '<g transform="translate(' + x + ' ' + y + ') scale(' + sc + ')">' + d + '<path d="M-50 -8 H50 L38 72 H-38Z" fill="#fff"/><path d="M-30 -8 H-14 L-12 72 H-24Z M10 -8 H26 L24 72 H12Z" fill="#d62d20" transform="translate(0 0)"/><path d="M-50 -8 H50 V2 H-50Z" fill="#d62d20"/></g>';
    }
    function cone(x, y, sc) {
        return '<g transform="translate(' + x + ' ' + y + ') scale(' + sc + ')"><rect x="-2" y="-70" width="4" height="150" fill="#9ca3af"/><path d="M-20 -50 Q-30 0 -14 60 H14 Q30 0 20 -50Z" fill="#d99a4a"/><path d="M-14 -40 Q-22 0 -10 50" stroke="#f0c07a" stroke-width="5" fill="none" opacity=".7"/><path d="M-18 -20 H18 M-20 5 H20 M-16 30 H16" stroke="#b9772c" stroke-width="3" opacity=".6"/></g>';
    }
    var ARTS = {
        'عرض الكنتاكي': function () { return bucket(150, 150, 1.7); },
        'ربع شاورمه دجاج': function () { return cone(238, 150, 1.1) + wrap(110, 120, 1.05, -8) + wrap(120, 200, 1.05, 6); },
        '5 لفات همبركر': function () { return burger(80, 120, .9) + burger(165, 110, .9) + burger(235, 130, .9) + burger(120, 200, .9) + burger(205, 205, .9); },
        'لفة الطاج دجاج': function () { return wrap(150, 150, 2, -10); },
        '4 وجبات شاورمه عادي': function () { return fries(70, 170, 1.1) + wrap(170, 110, .95, -6) + wrap(180, 170, .95, 4) + wrap(170, 230, .95, -4); },
        '4 وجبات هنبركر': function () { return fries(65, 170, 1.1) + burger(160, 115, .95) + burger(235, 150, .95) + burger(165, 210, .95); },
        '4 وجبات ميتي زنجر': function () { return fries(65, 170, 1.1) + burger(160, 115, .95, 1) + burger(235, 150, .95, 1) + burger(165, 210, .95, 1); }
    };
    function artUri(name) {
        var f = ARTS[name]; if (!f) return '';
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><radialGradient id="g" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#ffcf4a"/><stop offset="1" stop-color="#e2561b"/></radialGradient></defs><rect width="300" height="300" fill="url(#g)"/><ellipse cx="150" cy="258" rx="120" ry="16" fill="#5a2a12" opacity=".45"/><rect x="30" y="240" width="240" height="26" rx="13" fill="#7a4a24"/>' + f() + '</svg>';
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
    var draftImg = '';

    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function num(v) { return (typeof cleanPrice === 'function') ? cleanPrice(v) : (parseInt(String(v).replace(/[^\d]/g, ''), 10) || 0); }
    function fmt(n) { try { return Number(n).toLocaleString('en-US'); } catch (_) { return String(n); } }
    function msg(t) { alert(t); }

    function compress(file, cb) {
        if (!file || !/^image\//.test(file.type)) { msg('⚠️ اختر صورة.'); return; }
        var r = new FileReader();
        r.onload = function (e) {
            var img = new Image();
            img.onload = function () {
                var MAX = 480, ratio = Math.min(MAX / img.width, MAX / img.height, 1);
                var w = Math.round(img.width * ratio), h = Math.round(img.height * ratio);
                var c = document.createElement('canvas'); c.width = w; c.height = h;
                var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
                var q = 0.78, out = c.toDataURL('image/jpeg', q);
                while (out.length > 60 * 1024 * 1.37 && q > 0.35) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
                cb(out);
            };
            img.onerror = function () { msg('⚠️ تعذّر قراءة الصورة.'); };
            img.src = e.target.result;
        };
        r.readAsDataURL(file);
    }
    function pickPhoto(cb) {
        var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
        inp.onchange = function () { compress(inp.files && inp.files[0], cb); };
        inp.click();
    }

    async function ensureCategory() {
        var cats = (typeof fetchFreshCategoriesFromCloud === 'function') ? await fetchFreshCategoriesFromCloud() : (getData('sys_categories') || []);
        var c = cats.filter(function (x) { return x && x.name === CAT_NAME; })[0];
        if (!c) {
            var mx = cats.reduce(function (m, x) { return Math.max(m, num(x.id)); }, 0);
            c = { id: mx + 1, name: CAT_NAME };
            cats.push(c);
            if (typeof saveCategoriesToCloud === 'function') await saveCategoriesToCloud(cats);
            else setData('sys_categories', cats);
        }
        return c;
    }

    function allItems() { return getData('sys_items') || []; }
    function offers() { return allItems().filter(function (i) { return i && i.isQuickOffer; }); }

    async function saveOffer(o) {
        var cat = await ensureCategory();
        var id = o.id || ('QO_' + Date.now() + '_' + Math.floor(Math.random() * 1000));
        var data = {
            id: id, docId: id, name: String(o.name).slice(0, 80), price: num(o.price),
            categoryId: cat.id, catId: cat.id, category: cat.id,
            image: o.image || '', ingredients: String(o.note || '').slice(0, 120),
            isQuickOffer: true, isPaused: !!o.isPaused, updatedAt: Date.now(), _imageUploaded: !!o.image
        };
        var items = allItems(), idx = items.findIndex(function (i) { return String(i.id) === String(id); });
        if (idx > -1) items[idx] = Object.assign({}, items[idx], data); else items.unshift(data);
        try { localStorage.setItem('sys_items', JSON.stringify(items)); } catch (_) { /* الذاكرة ممتلئة: السحابة هي المرجع */ }
        if (typeof db !== 'undefined' && db) {
            try { await db.collection('menu_items').doc(String(id)).set(data, { merge: true }); }
            catch (e) { if (typeof showCloudErrorBanner === 'function') showCloudErrorBanner(translateFirestoreError(e)); throw e; }
        }
        if (typeof notifyMenuUpdated === 'function') notifyMenuUpdated();
        return data;
    }

    async function removeOffer(id) {
        var items = allItems().filter(function (i) { return String(i.id) !== String(id); });
        try { localStorage.setItem('sys_items', JSON.stringify(items)); } catch (_) {}
        if (typeof db !== 'undefined' && db) { try { await db.collection('menu_items').doc(String(id)).delete(); } catch (e) { if (typeof showCloudErrorBanner === 'function') showCloudErrorBanner(translateFirestoreError(e)); } }
        if (typeof notifyMenuUpdated === 'function') notifyMenuUpdated();
    }

    function injectStyle() {
        if (document.getElementById('qoStyle')) return;
        var s = document.createElement('style'); s.id = 'qoStyle';
        s.textContent =
            '.qo-card{background:#111118;border:1px solid #262633;border-radius:16px;padding:14px;margin-bottom:12px;color:#fff}' +
            '.qo-card h3{margin:0 0 4px;color:#fbbf24;font-size:1.05rem}.qo-hint{font-size:.78rem;color:#9ca3af;margin-bottom:10px;line-height:1.6}' +
            '.qo-form{display:flex;gap:10px;align-items:flex-start}.qo-ph{flex:none;width:92px;height:92px;border-radius:14px;border:2px dashed #3a3a4a;background:#0d0d11 center/cover no-repeat;color:#9ca3af;display:flex;align-items:center;justify-content:center;text-align:center;font-size:.72rem;cursor:pointer;font-family:inherit}' +
            '.qo-f{flex:1;display:flex;flex-direction:column;gap:6px;min-width:0}.qo-in{width:100%;box-sizing:border-box;background:#0d0d11;border:1px solid #2a2a38;border-radius:10px;color:#fff;padding:10px;font-size:.95rem;font-family:inherit}' +
            '.qo-btn{border:none;border-radius:10px;padding:11px 14px;font-weight:900;cursor:pointer;font-family:inherit;font-size:.9rem}.qo-go{background:#fbbf24;color:#000;width:100%;margin-top:10px}.qo-sec{background:#1d1d27;color:#fff}.qo-del{background:#3b1219;color:#fca5a5;padding:8px 10px}' +
            '.qo-row{display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid #1e1e28}.qo-row.off{opacity:.5}' +
            '.qo-th{flex:none;width:52px;height:52px;border-radius:12px;background:#0d0d11 center/cover no-repeat;border:1px solid #2a2a38;cursor:pointer;color:#6b7280;display:flex;align-items:center;justify-content:center;font-size:.65rem;text-align:center}' +
            '.qo-mid{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}.qo-ed{width:100%;box-sizing:border-box;background:transparent;border:1px solid transparent;border-bottom:1px dashed #3a3a4a;border-radius:6px;color:#fff;font-family:inherit;padding:4px 6px}.qo-ed:focus{outline:none;border-color:#fbbf24;background:#0d0d11}.qo-nm{font-weight:800;font-size:.92rem;font-size:.92rem}.qo-nt{font-size:.78rem;color:#cbd5e1;font-weight:400}' +
            '.qo-pr{width:74px;box-sizing:border-box;background:#0d0d11;border:1px solid #2a2a38;border-radius:8px;color:#fbbf24;padding:8px;font-weight:900;font-family:inherit;text-align:center}' +
            '.qo-acts{display:flex;flex-direction:column;gap:4px;flex:none}.qo-acts .qo-btn{padding:6px 9px}.qo-row{gap:8px}';
        document.head.appendChild(s);
    }

    function render(rootId) {
        var root = document.getElementById(rootId); if (!root) return;
        injectStyle(); root.textContent = '';
        draftImg = '';

        var card = el('div', 'qo-card');
        card.appendChild(el('h3', '', '⚡ عروض سريعة'));
        card.appendChild(el('div', 'qo-hint', 'أضف عرض بثواني: صورة + اسم + سعر. يظهر مباشرة في «عروض اليوم» بالمينيو الإلكتروني وبالكاشير.'));
        var form = el('div', 'qo-form');
        var ph = el('button', 'qo-ph', '📷 اضغط لإضافة صورة'); ph.type = 'button';
        ph.onclick = function () { pickPhoto(function (d) { draftImg = d; ph.textContent = ''; ph.style.backgroundImage = 'url("' + d + '")'; ph.style.borderStyle = 'solid'; }); };
        var f = el('div', 'qo-f');
        var nm = el('input', 'qo-in'); nm.placeholder = 'اسم العرض (مثال: عرض الكنتاكي)'; nm.maxLength = 80;
        var pr = el('input', 'qo-in'); pr.placeholder = 'السعر (مثال: 15000)'; pr.inputMode = 'numeric';
        var nt = el('input', 'qo-in'); nt.placeholder = 'وصف قصير (اختياري) مثل: الـ 10 قطع'; nt.maxLength = 120;
        f.appendChild(nm); f.appendChild(pr); f.appendChild(nt);
        form.appendChild(ph); form.appendChild(f); card.appendChild(form);
        var go = el('button', 'qo-btn qo-go', '➕ إضافة العرض'); go.type = 'button';
        go.onclick = async function () {
            var name = nm.value.trim(), price = num(pr.value);
            if (!name || !price) return msg('⚠️ اكتب اسم العرض والسعر.');
            go.disabled = true; go.textContent = '⏳ جاري الحفظ...';
            try { await saveOffer({ name: name, price: price, note: nt.value.trim(), image: draftImg }); render(rootId); }
            catch (e) { go.disabled = false; go.textContent = '➕ إضافة العرض'; msg('⚠️ تعذّر الحفظ بالسحابة، راجع الاتصال.'); }
        };
        card.appendChild(go);
        var tpl = el('button', 'qo-btn qo-sec', '📥 عروض الإعلان الجاهزة (7) مع صور مرسومة'); tpl.type = 'button'; tpl.style.cssText = 'width:100%;margin-top:8px';
        tpl.onclick = async function () {
            var cur = offers(), added = 0, filled = 0;
            tpl.disabled = true;
            try {
                for (var i = 0; i < TEMPLATE.length; i++) {
                    var t = TEMPLATE[i], ex = cur.filter(function (o) { return o.name === t.name; })[0];
                    if (!ex) { await saveOffer({ name: t.name, price: t.price, note: t.note, image: artUri(t.name) }); added++; }
                    else if (!ex.image) { await saveOffer({ id: ex.id, name: ex.name, price: ex.price, note: ex.ingredients || t.note, image: artUri(t.name), isPaused: ex.isPaused }); filled++; }
                }
            } catch (e) { msg('⚠️ تعذّر الحفظ بالسحابة.'); }
            msg(added || filled ? '✅ انضاف ' + added + ' عرض، وانحطت صور لـ ' + filled + ' عرض. تكدر تغيّر أي صورة بصورتك الحقيقية بالضغط عليها.' : 'كلها موجودة وبصورها.');
            render(rootId);
        };
        card.appendChild(tpl);
        root.appendChild(card);

        var list = el('div', 'qo-card'), arr = offers();
        list.appendChild(el('h3', '', '📋 عروضك الحالية (' + arr.length + ')'));
        if (!arr.length) list.appendChild(el('div', 'qo-hint', 'ماكو عروض بعد.'));
        arr.forEach(function (o) {
            var row = el('div', 'qo-row' + (o.isPaused ? ' off' : ''));
            var th = el('div', 'qo-th', o.image ? '' : '📷 صورة'); if (o.image && /^(data:image\/|https?:\/\/)/i.test(o.image)) th.style.backgroundImage = 'url("' + o.image + '")';
            th.onclick = function () { pickPhoto(function (d) { saveOffer({ id: o.id, name: o.name, price: o.price, note: o.ingredients, image: d, isPaused: o.isPaused }).then(function () { render(rootId); }).catch(function () { msg('⚠️ تعذّر الحفظ.'); }); }); };
            var mid = el('div', 'qo-mid');
            var ni = el('input', 'qo-ed qo-nm'); ni.value = o.name; ni.maxLength = 80; ni.setAttribute('aria-label', 'اسم العرض');
            var ti = el('input', 'qo-ed qo-nt'); ti.value = o.ingredients || ''; ti.maxLength = 120; ti.placeholder = '✏️ اكتب وصف (مثل: الـ 10 قطع)'; ti.setAttribute('aria-label', 'الوصف');
            var p = el('input', 'qo-pr'); p.value = o.price; p.inputMode = 'numeric'; p.setAttribute('aria-label', 'السعر');
            function commit() {
                var nm = ni.value.trim(), v = num(p.value);
                if (!nm) { ni.value = o.name; return; }
                if (!v) { p.value = o.price; return; }
                if (nm === o.name && v === num(o.price) && ti.value.trim() === (o.ingredients || '')) return;
                saveOffer({ id: o.id, name: nm, price: v, note: ti.value.trim(), image: o.image, isPaused: o.isPaused })
                    .then(function (d) { o.name = d.name; o.price = d.price; o.ingredients = d.ingredients; p.style.outline = '2px solid #10b981'; setTimeout(function () { p.style.outline = ''; }, 900); })
                    .catch(function () { msg('⚠️ تعذّر الحفظ.'); });
            }
            ni.onchange = ti.onchange = p.onchange = commit;
            mid.appendChild(ni); mid.appendChild(ti);
            var acts = el('div', 'qo-acts');
            var tg = el('button', 'qo-btn qo-sec', o.isPaused ? '▶️' : '⏸️'); tg.type = 'button'; tg.title = o.isPaused ? 'تفعيل' : 'إيقاف مؤقت';
            tg.onclick = function () { saveOffer({ id: o.id, name: o.name, price: o.price, note: o.ingredients, image: o.image, isPaused: !o.isPaused }).then(function () { render(rootId); }); };
            var dl = el('button', 'qo-btn qo-del', '🗑️'); dl.type = 'button'; dl.title = 'حذف';
            dl.onclick = function () { if (confirm('حذف عرض «' + o.name + '» نهائياً؟')) removeOffer(o.id).then(function () { render(rootId); }); };
            acts.appendChild(tg); acts.appendChild(dl);
            row.appendChild(th); row.appendChild(mid); row.appendChild(p); row.appendChild(acts);
            list.appendChild(row);
        });
        root.appendChild(list);
    }

    window.MIMQO = { render: render };
})();
