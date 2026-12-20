/* Delight Focus — интерфейс сайта: шапка, каталог, корзина, заказ, личный кабинет. */
(function () {
  'use strict';

  var DF = window.DF;
  if (!DF) return;

  /* ========================================================================
     Утилиты
     ======================================================================== */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function money(n) {
    var num = Math.round(Number(n) || 0);
    return String(num).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₽';
  }

  function digits(str) { return String(str || '').replace(/\D/g, ''); }
  function normEmail(str) { return String(str || '').trim().toLowerCase(); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function formatDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear() + ', ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function formatDateLong(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  function initials(name) {
    return String(name || '').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase() || 'DF';
  }
  function safeNext(next) {
    if (!next) return '';
    var s = String(next).trim();
    if (/^[a-z0-9_-]+\.html(\?[a-z0-9_=&%.-]*)?(#[a-z0-9_-]*)?$/i.test(s) && s.indexOf('//') === -1) return s;
    return '';
  }
  function qsParam(name) {
    try { return new URLSearchParams(window.location.search).get(name) || ''; } catch (e) { return ''; }
  }

  var store = {
    get: function (key, fallback) {
      try {
        var raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    },
    remove: function (key) {
      try { localStorage.removeItem(key); } catch (e) { /* noop */ }
    }
  };

  var KEYS = {
    users: 'df_users_v1',
    session: 'df_session_v1',
    cart: 'df_cart_v1',
    favorites: 'df_favorites_v1',
    orders: 'df_orders_v1',
    leads: 'df_leads_v1',
    promo: 'df_promo_v1',
    compare: 'df_compare_v1',
    reviews: 'df_reviews_v1'
  };

  var COMPARE_MAX = DF.compareMax || 4;

  function getUsers() { var v = store.get(KEYS.users, []); return Array.isArray(v) ? v : []; }
  function saveUsers(users) { store.set(KEYS.users, users); }
  function getSession() { return store.get(KEYS.session, null); }
  function setSession(email) { store.set(KEYS.session, { email: email, at: new Date().toISOString() }); }
  function clearSession() { store.remove(KEYS.session); }
  function currentUser() {
    var session = getSession();
    if (!session || !session.email) return null;
    return getUsers().filter(function (u) { return u.email === session.email; })[0] || null;
  }
  function getProduct(id) {
    return DF.products.filter(function (p) { return p.id === id; })[0] || null;
  }
  function getProject(id) {
    return DF.projects.filter(function (p) { return p.id === id; })[0] || null;
  }
  function getOrders() { var v = store.get(KEYS.orders, []); return Array.isArray(v) ? v : []; }
  function saveOrders(orders) { store.set(KEYS.orders, orders); }
  function getKit(id) {
    return (DF.kits || []).filter(function (k) { return k.id === id; })[0] || null;
  }
  function getPost(id) {
    return (DF.posts || []).filter(function (p) { return p.id === id; })[0] || null;
  }

  /* --- B2B: партнёрский прайс ------------------------------------------- */

  function partnerInfo() {
    var u = state.user;
    if (u && u.partner && u.partner.code && Number(u.partner.discount) > 0) return u.partner;
    return null;
  }

  /* Цена, по которой товар реально попадает в корзину: розница или партнёрский прайс. */
  function unitPrice(product) {
    if (!product) return 0;
    var p = partnerInfo();
    return p ? Math.round(product.price * (1 - p.discount / 100)) : product.price;
  }

  function partnerSaving(product) {
    return Math.max(0, product.price - unitPrice(product));
  }

  /* ========================================================================
     Состояние
     ======================================================================== */

  var state = {
    cart: [],
    favorites: [],
    promo: '',
    compare: [],
    user: null
  };

  function loadState() {
    var rawCart = store.get(KEYS.cart, []);
    state.cart = [];
    if (Array.isArray(rawCart)) {
      rawCart.forEach(function (item) {
        if (!item || !getProduct(item.id)) return;
        var qty = Math.max(1, Math.min(getProduct(item.id).stock || 99, parseInt(item.qty, 10) || 1));
        var existing = state.cart.filter(function (c) { return c.id === item.id; })[0];
        if (existing) existing.qty = Math.min(getProduct(item.id).stock || 99, existing.qty + qty);
        else state.cart.push({ id: item.id, qty: qty });
      });
    }
    var rawFav = store.get(KEYS.favorites, []);
    state.favorites = Array.isArray(rawFav) ? rawFav.filter(function (id) { return !!getProduct(id); }) : [];
    var rawPromo = store.get(KEYS.promo, '');
    state.promo = rawPromo && DF.promos[rawPromo] ? rawPromo : '';
    var rawCompare = store.get(KEYS.compare, []);
    state.compare = Array.isArray(rawCompare)
      ? rawCompare.filter(function (id, i, arr) { return !!getProduct(id) && arr.indexOf(id) === i; }).slice(0, COMPARE_MAX)
      : [];
    state.user = currentUser();
  }

  function saveCart() { store.set(KEYS.cart, state.cart); }
  function saveFavorites() { store.set(KEYS.favorites, state.favorites); }
  function savePromo() { if (state.promo) store.set(KEYS.promo, state.promo); else store.remove(KEYS.promo); }
  function saveCompare() { store.set(KEYS.compare, state.compare); }

  function cartCount() {
    return state.cart.reduce(function (sum, item) { return sum + item.qty; }, 0);
  }

  /* Скидка комплекта: применяется, если в корзине есть все позиции комплекта в нужном количестве. */
  function kitForCart(cartItems) {
    var best = null;
    (DF.kits || []).forEach(function (kit) {
      var ok = true;
      var sum = 0;
      kit.items.forEach(function (ki) {
        var line = cartItems.filter(function (it) { return it.id === ki.id; })[0];
        var product = getProduct(ki.id);
        if (!product || !line || line.qty < ki.qty) { ok = false; return; }
        sum += unitPrice(product) * ki.qty;
      });
      if (!ok || sum <= 0) return;
      var disc = Math.round(sum * kit.discount / 100);
      if (!best || disc > best.discount) best = { id: kit.id, name: kit.name, percent: kit.discount, discount: disc };
    });
    return best;
  }

  function cartDetails() {
    var items = state.cart.map(function (item) {
      var product = getProduct(item.id);
      return product ? { id: item.id, qty: item.qty, product: product, unit: unitPrice(product) } : null;
    }).filter(Boolean);
    var subtotal = items.reduce(function (sum, item) { return sum + item.unit * item.qty; }, 0);
    var retailSubtotal = items.reduce(function (sum, item) { return sum + item.product.price * item.qty; }, 0);
    var promo = state.promo && DF.promos[state.promo] ? DF.promos[state.promo] : null;
    var promoEligible = !!(promo && subtotal >= (promo.min || 0));
    var promoDiscount = promoEligible ? Math.round(subtotal * promo.value / 100) : 0;
    var kit = kitForCart(state.cart);
    var discount = 0, discountLabel = '', discountKind = '';
    if (kit && kit.discount >= promoDiscount) {
      discount = kit.discount;
      discountLabel = 'Комплект «' + kit.name + '» · −' + kit.percent + '%';
      discountKind = 'kit';
    } else if (promoDiscount > 0) {
      discount = promoDiscount;
      discountLabel = 'Промокод ' + state.promo;
      discountKind = 'promo';
    }
    return {
      items: items,
      count: items.reduce(function (sum, item) { return sum + item.qty; }, 0),
      subtotal: subtotal,
      retailSubtotal: retailSubtotal,
      partnerDiscount: Math.max(0, retailSubtotal - subtotal),
      promo: promo,
      promoCode: state.promo,
      promoEligible: promoEligible,
      promoDiscount: promoDiscount,
      kit: kit,
      discount: discount,
      discountLabel: discountLabel,
      discountKind: discountKind
    };
  }

  var FREE_DELIVERY_FROM = 50000;
  var DELIVERY_PRICE = 990;

  function computeTotals(delivery, details) {
    var d = details || cartDetails();
    var deliveryCost = delivery === 'pickup' ? 0 : ((d.subtotal - d.discount) >= FREE_DELIVERY_FROM ? 0 : (d.items.length ? DELIVERY_PRICE : 0));
    return {
      subtotal: d.subtotal,
      discount: d.discount,
      deliveryCost: deliveryCost,
      total: Math.max(0, d.subtotal - d.discount + deliveryCost)
    };
  }

  /* ========================================================================
     Иконки и логотип
     ======================================================================== */

  var ICONS = {
    arrowUpRight: '<path d="M6 18 18 6M8 6h10v10"/>',
    arrowRight: '<path d="M4 12h15M13 6l6 6-6 6"/>',
    arrowDown: '<path d="M12 4v15M6 13l6 6 6-6"/>',
    arrowUp: '<path d="M12 20V5M6 11l6-6 6 6"/>',
    chevronLeft: '<path d="m14 6-6 6 6 6"/>',
    chevronRight: '<path d="m10 6 6 6-6 6"/>',
    account: '<circle cx="12" cy="8" r="3.4"/><path d="M4.5 20c.8-3.4 3.6-5.3 7.5-5.3s6.7 1.9 7.5 5.3"/>',
    cart: '<path d="M3 4h2.2l2.2 11.2h10.9L20.5 7H6.1"/><circle cx="9" cy="19.4" r="1.3"/><circle cx="17" cy="19.4" r="1.3"/>',
    cartPlus: '<path d="M3 4h2.2l2.2 11.2h10.9L20.5 7H6.1"/><circle cx="9" cy="19.4" r="1.3"/><circle cx="17" cy="19.4" r="1.3"/><path d="M12 8.2v4.6M9.7 10.5h4.6"/>',
    close: '<path d="M5 5l14 14M19 5 5 19"/>',
    heart: '<path d="M12 20.3S4 15.1 4 9.4C4 6.7 6.1 4.8 8.6 4.8c1.5 0 2.7.7 3.4 1.8.7-1.1 1.9-1.8 3.4-1.8C17.9 4.8 20 6.7 20 9.4c0 5.7-8 10.9-8 10.9Z"/>',
    check: '<path d="m5 12.6 4.5 4.5L19 6.6"/>',
    star: '<path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8L12 3Z" fill="currentColor" stroke="none"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4.5 4.5"/>',
    shield: '<path d="M12 3 5 6v5.5c0 4.2 2.8 7.4 7 9.5 4.2-2.1 7-5.3 7-9.5V6l-7-3Z"/><path d="m8.8 12 2.2 2.2 4.4-4.6"/>',
    truck: '<path d="M3 6h11v10H3zM14 9h4l3 3.5V16h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/>',
    chat: '<path d="M4 5h16v11H9l-5 4V5Z"/><path d="M8 9.5h8M8 12.8h5"/>',
    eye: '<path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l.9 13h9.2l.9-13M10 11v5.5M14 11v5.5"/>',
    compare: '<rect x="4" y="5" width="6" height="14" rx="1"/><rect x="14" y="5" width="6" height="14" rx="1"/><path d="M10 12h4"/>',
    calculator: '<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01"/>',
    printer: '<path d="M7 8V4h10v4M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="6"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    repeat: '<path d="M4 12a8 8 0 0 1 13.6-5.7L20 8M20 4v4h-4M20 12a8 8 0 0 1-13.6 5.7L4 16M4 20v-4h4"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5ZM3 13l9 5 9-5M3 17l9 5 9-5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    menu: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
    building: '<path d="M4 21V8l8-5 8 5v13M9 21v-5h6v5M8 11h.01M12 11h.01M16 11h.01M8 14h.01M16 14h.01"/>'
  };

  function icon(name, cls) {
    return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  function logoSvg(cls) {
    return '<svg class="' + (cls || '') + '" viewBox="0 0 64 64" aria-hidden="true">' +
      '<path d="M9 6h17v52H9z" fill="#F4F0E8"/>' +
      '<path d="M26 6c14.9 0 27 11.6 27 26S40.9 58 26 58V46.5c8.8 0 15.5-6.4 15.5-14.5S34.8 17.5 26 17.5V6z" fill="#E07A45"/>' +
      '<circle cx="28.5" cy="32" r="9.5" fill="none" stroke="#E07A45" stroke-width="1.6"/>' +
      '<circle cx="28.5" cy="32" r="4.2" fill="#E07A45"/>' +
      '</svg>';
  }

  function logoHTML(cls) {
    return '<a class="logo ' + (cls || '') + '" href="index.html" aria-label="Delight Focus — на главную">' +
      logoSvg('logo__mark') +
      '<span class="logo__text"><span class="logo__name">DE<em>LIGHT</em></span><span class="logo__sub">Focus</span></span>' +
      '</a>';
  }

  function reticleSvg(cls) {
    return '<svg class="' + (cls || '') + '" viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">' +
      '<circle cx="100" cy="100" r="78"/><circle cx="100" cy="100" r="52" stroke-dasharray="3 7"/><circle cx="100" cy="100" r="24"/>' +
      '<path d="M100 0v58M100 142v58M0 100h58M142 100h58"/>' +
      '<circle cx="100" cy="100" r="4.5" fill="currentColor" stroke="none"/>' +
      '<path d="M100 100 162 38" stroke-opacity=".55"/><path d="M100 100 38 38" stroke-opacity=".25"/>' +
      '</svg>';
  }

  /* ========================================================================
     Шапка, мобильное меню, футер
     ======================================================================== */

  var PAGE = document.body.getAttribute('data-page') || '';

  function activeNavId() {
    if (PAGE === 'product') return 'catalog';
    if (SERVICE_PAGES.indexOf(PAGE) !== -1) return 'services';
    return PAGE;
  }

  var SERVICE_PAGES = ['calculator', 'tryon', 'kits', 'compare', 'blog', 'article', 'reviews', 'warranty'];

  function tryCurrentHref(href) {
    var parts = String(href || '').split('#');
    var page = window.location.pathname.split('/').pop() || 'index.html';
    var hash = window.location.hash || '';
    if (parts[0] !== page) return false;
    return parts[1] ? hash === '#' + parts[1] : !hash;
  }

  function quickMenuGroupsHTML() {
    return (DF.quickMenu || []).map(function (g, gi) {
      return '<section class="quick-menu__group' + (g.id === 'services' ? ' quick-menu__group--services' : '') + '">' +
        '<p class="quick-menu__title"><span>' + pad2(gi + 1) + '</span>' + esc(g.label) + '</p>' +
        '<ul class="quick-menu__list">' +
          (g.items || []).map(function (it) {
            var on = tryCurrentHref(it.href);
            return '<li><a class="quick-menu__link' + (on ? ' is-active' : '') + '" href="' + esc(it.href) + '"' + (on ? ' aria-current="page"' : '') + '>' +
              '<b>' + esc(it.label) + '</b>' + (it.note ? '<small>' + esc(it.note) + '</small>' : '') +
            '</a></li>';
          }).join('') +
        '</ul>' +
      '</section>';
    }).join('');
  }

  function mobileMenuGroupsHTML() {
    return (DF.quickMenu || []).map(function (g, gi) {
      return '<div class="mobile-menu__group' + (g.id === 'services' ? ' mobile-menu__group--services' : '') + '">' +
        '<span class="mobile-menu__group-title"><span>' + pad2(gi + 1) + '</span>' + esc(g.label) + '</span>' +
        '<div class="mobile-menu__group-links">' +
          (g.items || []).map(function (it) {
            var on = tryCurrentHref(it.href);
            return '<a href="' + esc(it.href) + '"' + (on ? ' aria-current="page"' : '') + '>' + esc(it.label) + '</a>';
          }).join('') +
        '</div>' +
      '</div>';
    }).join('');
  }

  function siteNavHTML(active) {
    var html = '';
    var inserted = false;
    function servicesBtn() {
      return '<button class="site-nav__link site-nav__btn' + (active === 'services' ? ' is-active' : '') + '" type="button" data-action="toggle-quick-menu" data-quick-focus="services" aria-expanded="false" aria-controls="quickMenu" title="Калькулятор, примерка на фото, комплекты, блог">Сервисы' + icon('arrowDown', 'site-nav__chev') + '</button>';
    }
    DF.nav.forEach(function (item) {
      html += '<a class="site-nav__link' + (item.id === active ? ' is-active' : '') + '" href="' + item.href + '"' + (item.id === active ? ' aria-current="page"' : '') + '>' + esc(item.label) + '</a>';
      if (item.id === 'catalog' && !inserted) { html += servicesBtn(); inserted = true; }
    });
    if (!inserted) html += servicesBtn();
    return html;
  }

  function headerActionsHTML() {
    var user = state.user;
    var count = cartCount();
    var accountLabel = user ? (user.name.split(/\s+/)[0] || 'Кабинет') : 'Личный кабинет';
    return '' +
      '<a class="header-phone" href="' + esc(DF.brand.phoneHref) + '">' + esc(DF.brand.phone) + '</a>' +
      '<a class="header-pill" href="account.html" data-account-pill aria-label="' + (user ? 'Личный кабинет' : 'Войти в личный кабинет') + '" title="' + (user ? 'Личный кабинет' : 'Личный кабинет') + '">' +
        icon('account') +
        '<span class="header-pill__label">' + esc(accountLabel) + '</span>' +
      '</a>' +
      '<a class="header-pill header-cart" href="cart.html" aria-label="Корзина, товаров: ' + count + '" title="Корзина">' +
        icon('cart') +
        '<span class="cart-count"' + (count ? '' : ' hidden') + '>' + count + '</span>' +
      '</a>' +
      '<button class="header-pill header-menu-btn" type="button" data-action="toggle-quick-menu" aria-label="Открыть меню разделов" aria-expanded="false" aria-controls="quickMenu" title="Все разделы сайта">' +
        icon('menu') +
        '<span class="header-pill__label">Меню</span>' +
      '</button>' +
      '<button class="burger" id="burger" type="button" data-action="toggle-menu" aria-label="Открыть меню" aria-expanded="false" aria-controls="mobileMenu">' +
        '<span></span><span></span><span></span>' +
      '</button>';
  }

  function renderHeader() {
    var host = document.getElementById('site-header');
    if (!host) return;
    var active = activeNavId();
    host.innerHTML = '<header class="site-header" id="headerBar">' +
      '<div class="container container--wide header-inner">' +
        logoHTML('') +
        '<nav class="site-nav" aria-label="Основная навигация">' +
          siteNavHTML(active) +
        '</nav>' +
        '<div class="header-actions" id="headerActions">' + headerActionsHTML() + '</div>' +
      '</div>' +
    '</header>' +
    '<div class="quick-menu__scrim" id="quickMenuScrim" data-action="close-quick-menu" aria-hidden="true"></div>' +
    '<nav class="quick-menu" id="quickMenu" aria-label="Все разделы сайта" aria-hidden="true">' +
      '<div class="container container--wide">' +
        '<div class="quick-menu__top">' +
          '<span class="quick-menu__eyebrow">Быстрый доступ · все разделы</span>' +
          '<span class="quick-menu__tools"><span class="quick-menu__esc mono">Esc — закрыть</span>' +
            '<button class="quick-menu__close" type="button" data-action="close-quick-menu">Закрыть ' + icon('close') + '</button></span>' +
        '</div>' +
        '<div class="quick-menu__grid">' + quickMenuGroupsHTML() + '</div>' +
        '<div class="quick-menu__foot">' +
          '<a href="' + esc(DF.brand.phoneHref) + '">' + esc(DF.brand.phone) + '</a>' +
          '<a href="mailto:' + esc(DF.brand.email) + '">' + esc(DF.brand.email) + '</a>' +
          '<a href="' + esc(DF.brand.telegram) + '" target="_blank" rel="noopener">Telegram ' + esc(DF.brand.telegramLabel) + '</a>' +
          '<a class="quick-menu__cta" href="contacts.html">Задать вопрос ' + icon('arrowUpRight') + '</a>' +
        '</div>' +
      '</div>' +
    '</nav>' +
    '<div class="mobile-menu" id="mobileMenu" aria-hidden="true">' +
      '<div class="mobile-menu__head">' +
        logoHTML('') +
        '<button class="mobile-menu__close" type="button" data-action="close-menu" aria-label="Закрыть меню">' + icon('close') + '</button>' +
      '</div>' +
      '<nav class="mobile-menu__nav" aria-label="Мобильная навигация">' +
        DF.nav.map(function (item, i) {
          return '<a class="mobile-menu__link' + (item.id === active ? ' is-active' : '') + '" href="' + item.href + '"><span>' + pad2(i + 1) + '</span>' + esc(item.label) + '</a>';
        }).join('') +
      '</nav>' +
      '<div class="mobile-menu__groups" aria-label="Все разделы сайта">' + mobileMenuGroupsHTML() + '</div>' +
      '<div class="mobile-menu__meta">' +
        '<a href="' + esc(DF.brand.phoneHref) + '">' + esc(DF.brand.phone) + '</a>' +
        '<a href="mailto:' + esc(DF.brand.email) + '">' + esc(DF.brand.email) + '</a>' +
        '<span class="mono">' + esc(DF.brand.city) + ' · ' + esc(DF.brand.hours) + '</span>' +
        '<a class="btn btn--primary" href="account.html">' + (state.user ? 'Личный кабинет' : 'Войти в личный кабинет') + icon('arrowUpRight', 'btn__icon') + '</a>' +
      '</div>' +
    '</div>';
    syncHeaderScroll();
  }

  function refreshHeaderActions() {
    var host = document.getElementById('headerActions');
    if (host) {
      host.innerHTML = headerActionsHTML();
      var btn = host.querySelector('.header-menu-btn');
      if (btn && document.body.classList.contains('qm-open')) btn.setAttribute('aria-expanded', 'true');
    }
  }

  function syncHeaderScroll() {
    var bar = document.getElementById('headerBar');
    if (!bar) return;
    bar.classList.toggle('is-scrolled', window.scrollY > 24);
  }

  function setMenu(open) {
    var menu = document.getElementById('mobileMenu');
    if (!menu) return;
    if (open && document.body.classList.contains('qm-open')) setQuickMenu(false);
    menu.classList.toggle('is-open', open);
    menu.setAttribute('aria-hidden', open ? 'false' : 'true');
    document.body.classList.toggle('menu-open', open);
    var burger = document.getElementById('burger');
    if (burger) {
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
      burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    }
    if (open) {
      window.setTimeout(function () { var first = menu.querySelector('.mobile-menu__link'); if (first) first.focus(); }, 120);
    } else if (burger) {
      burger.focus();
    }
  }

  function setQuickMenu(open, focusGroup) {
    var panel = document.getElementById('quickMenu');
    if (!panel) return;
    if (open && document.body.classList.contains('menu-open')) setMenu(false);
    var scrim = document.getElementById('quickMenuScrim');
    var wasServices = panel.classList.contains('is-services');
    panel.classList.toggle('is-open', open);
    panel.classList.toggle('is-services', !!open && focusGroup === 'services');
    panel.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (scrim) scrim.classList.toggle('is-open', open);
    document.body.classList.toggle('qm-open', open);
    $$('[data-action="toggle-quick-menu"]').forEach(function (b) {
      b.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    var menuBtn = document.querySelector('.header-menu-btn');
    if (menuBtn) menuBtn.setAttribute('aria-label', open ? 'Закрыть меню разделов' : 'Открыть меню разделов');
    if (open) {
      var scope = focusGroup === 'services' ? panel.querySelector('.quick-menu__group--services') : panel;
      var first = scope ? scope.querySelector('.quick-menu__link') : null;
      window.setTimeout(function () { if (first) first.focus(); }, 120);
    } else {
      var active = document.activeElement;
      var navBtn = document.querySelector('.site-nav__btn');
      if (panel.contains(active)) {
        if (wasServices && navBtn) navBtn.focus();
        else if (menuBtn) menuBtn.focus();
      }
    }
  }

  function renderFooter() {
    var host = document.getElementById('site-footer');
    if (!host) return;
    var year = new Date().getFullYear();
    host.innerHTML = '<footer class="site-footer">' +
      '<div class="container">' +
        '<div class="footer-top">' +
          '<div class="footer-brand">' +
            logoHTML('logo--footer') +
            '<p class="footer-tagline">Архитектурное освещение полного цикла: концепция, светотехнический расчёт, проект, поставка, монтаж и сервис. Махачкала — работаем по России.</p>' +
          '</div>' +
          '<div class="footer-grid">' +
            '<div class="footer-col">' +
              '<span class="footer-col__title">Навигация</span>' +
              '<nav class="footer-nav" aria-label="Навигация в подвале">' +
                DF.nav.map(function (i) { return '<a href="' + i.href + '">' + esc(i.label) + '</a>'; }).join('') +
              '</nav>' +
            '</div>' +
            '<div class="footer-col">' +
              '<span class="footer-col__title">Сервисы</span>' +
              '<a href="calculator.html">Калькулятор подсветки</a>' +
              '<a href="tryon.html">Примерка подсветки на фото</a>' +
              '<a href="kits.html">Готовые комплекты</a>' +
              '<a href="compare.html">Сравнение товаров</a>' +
              '<a href="blog.html">Блог о подсветке</a>' +
            '</div>' +
            '<div class="footer-col">' +
              '<span class="footer-col__title">Клиентам</span>' +
              '<a href="account.html">Личный кабинет</a>' +
              '<a href="cart.html">Корзина и заказ</a>' +
              '<a href="reviews.html">Отзывы</a>' +
              '<a href="warranty.html">Гарантия и сертификаты</a>' +
              '<a href="partners.html">Стать партнёром</a>' +
              '<span>' + esc(DF.brand.hours) + '</span>' +
            '</div>' +
            '<div class="footer-col">' +
              '<span class="footer-col__title">Контакты</span>' +
              '<a href="' + esc(DF.brand.phoneHref) + '">' + esc(DF.brand.phone) + '</a>' +
              '<a href="mailto:' + esc(DF.brand.email) + '">' + esc(DF.brand.email) + '</a>' +
              '<a href="' + esc(DF.brand.telegram) + '" target="_blank" rel="noopener">Telegram ' + esc(DF.brand.telegramLabel) + '</a>' +
              '<span>' + esc(DF.brand.address) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="footer-bottom">' +
          '<p>© ' + year + ' Delight Focus · Архитектурное освещение</p>' +
          '<p><a href="privacy.html">Политика конфиденциальности</a> · <a href="consent.html">Согласие на обработку данных</a> · <a href="brand.html">Айдентика</a></p>' +
          '<a class="to-top" href="#top">Наверх ' + icon('arrowUp') + '</a>' +
        '</div>' +
      '</div>' +
    '</footer>';
  }

  /* ========================================================================
     Тост, валидация, маска телефона, появление секций
     ======================================================================== */

  function toast(message) {
    var stack = document.getElementById('toastStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'toast-stack';
      stack.id = 'toastStack';
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    var node = document.createElement('div');
    node.className = 'toast';
    node.innerHTML = icon('check') + '<span>' + esc(message) + '</span>';
    stack.appendChild(node);
    window.setTimeout(function () {
      node.classList.add('is-leaving');
      window.setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 320);
    }, 3000);
  }

  function fieldWrap(input) {
    return input ? input.closest('.field') : null;
  }

  function setFieldError(input, message) {
    if (!input) return;
    var wrap = fieldWrap(input);
    if (wrap) {
      wrap.classList.add('is-invalid');
      var err = wrap.querySelector('.field__error');
      if (err) err.textContent = message;
    }
    input.setAttribute('aria-invalid', 'true');
  }

  function clearFieldError(input) {
    if (!input) return;
    var wrap = fieldWrap(input);
    if (wrap) wrap.classList.remove('is-invalid');
    input.removeAttribute('aria-invalid');
  }

  function clearFormErrors(form) {
    if (!form) return;
    $$('.field.is-invalid', form).forEach(function (f) { f.classList.remove('is-invalid'); });
    $$('.checkbox.is-invalid', form).forEach(function (f) { f.classList.remove('is-invalid'); });
    $$('[aria-invalid="true"]', form).forEach(function (el) { el.removeAttribute('aria-invalid'); });
  }

  function setFormStatus(form, text, type) {
    var status = form ? form.querySelector('.form-status') : null;
    if (!status) return;
    status.textContent = text;
    status.className = 'form-status is-visible ' + (type === 'success' ? 'is-success' : 'is-error');
  }

  function clearFormStatus(form) {
    var status = form ? form.querySelector('.form-status') : null;
    if (!status) return;
    status.textContent = '';
    status.className = 'form-status';
  }

  function focusFirstInvalid(form) {
    var first = form ? form.querySelector('.is-invalid input, .is-invalid select, .is-invalid textarea, .is-invalid .checkbox__box') : null;
    if (first && first.focus) first.focus();
  }

  function attachPhoneMask(input) {
    if (!input || input.dataset.maskAttached === '1') return;
    input.dataset.maskAttached = '1';
    input.setAttribute('inputmode', 'tel');
    input.setAttribute('autocomplete', 'tel');
    if (!input.getAttribute('placeholder')) input.setAttribute('placeholder', '+7 (___) ___-__-__');
    input.addEventListener('input', function () {
      var raw = input.value.replace(/[^\d+]/g, '');
      var d = raw.replace(/\D/g, '');
      if (!d) { input.value = ''; return; }
      if (d.charAt(0) === '8') d = '7' + d.slice(1);
      if (d.charAt(0) !== '7') d = '7' + d;
      d = d.slice(0, 11);
      var res = '+7';
      if (d.length > 1) res += ' (' + d.slice(1, 4);
      if (d.length >= 5) res += ') ' + d.slice(4, 7);
      if (d.length >= 8) res += '-' + d.slice(7, 9);
      if (d.length >= 10) res += '-' + d.slice(9, 11);
      input.value = res;
    });
  }

  function initPhoneMasks(root) {
    $$('input[data-phone]', root || document).forEach(attachPhoneMask);
  }

  function initReveal(root) {
    var nodes = $$('.reveal:not(.is-visible)', root || document);
    if (!nodes.length) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !('IntersectionObserver' in window)) {
      nodes.forEach(function (n) { n.classList.add('is-visible'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.06, rootMargin: '0px 0px -36px 0px' });
    nodes.forEach(function (n) { io.observe(n); });
  }

  /* ========================================================================
     Корзина и избранное: действия
     ======================================================================== */

  function addToCart(id, qty) {
    var product = getProduct(id);
    if (!product) return false;
    var amount = Math.max(1, parseInt(qty, 10) || 1);
    var existing = state.cart.filter(function (c) { return c.id === id; })[0];
    var max = product.stock > 0 ? product.stock : 99;
    if (existing) {
      if (existing.qty >= max) {
        toast('В корзине уже максимальное количество: ' + max + ' шт.');
        return false;
      }
      existing.qty = Math.min(max, existing.qty + amount);
    } else {
      state.cart.push({ id: id, qty: Math.min(max, amount) });
    }
    saveCart();
    refreshHeaderActions();
    toast(product.name + ' — добавлено в корзину');
    return true;
  }

  function setCartQty(id, qty) {
    var product = getProduct(id);
    if (!product) return;
    var idx = -1;
    state.cart.forEach(function (c, i) { if (c.id === id) idx = i; });
    if (idx === -1) return;
    var max = product.stock > 0 ? product.stock : 99;
    var next = parseInt(qty, 10);
    if (isNaN(next) || next < 1) {
      state.cart.splice(idx, 1);
    } else {
      state.cart[idx].qty = Math.min(max, next);
    }
    saveCart();
    refreshHeaderActions();
  }

  function removeCartItem(id) {
    var product = getProduct(id);
    state.cart = state.cart.filter(function (c) { return c.id !== id; });
    saveCart();
    refreshHeaderActions();
    if (product) toast(product.name + ' — удалено из корзины');
  }

  function toggleFavorite(id) {
    var product = getProduct(id);
    if (!product) return;
    var exists = state.favorites.indexOf(id) !== -1;
    if (exists) state.favorites = state.favorites.filter(function (f) { return f !== id; });
    else state.favorites.push(id);
    saveFavorites();
    $$('[data-toggle-fav="' + id + '"]').forEach(function (btn) {
      btn.classList.toggle('is-active', !exists);
      btn.setAttribute('aria-pressed', !exists ? 'true' : 'false');
    });
    toast(exists ? product.name + ' — удалено из избранного' : product.name + ' — в избранном');
    if (PAGE === 'account' && state.user) renderAccountPage();
  }

  /* Добавляет в корзину список позиций [{id, qty}] без отдельных уведомлений. */
  function addItemsToCart(list) {
    var added = 0;
    var limited = 0;
    (list || []).forEach(function (it) {
      var product = getProduct(it.id);
      if (!product) return;
      var max = product.stock > 0 ? product.stock : 99;
      var amount = Math.max(1, parseInt(it.qty, 10) || 1);
      var existing = state.cart.filter(function (c) { return c.id === it.id; })[0];
      var cur = existing ? existing.qty : 0;
      var next = Math.min(max, cur + amount);
      if (next > cur) added += next - cur;
      if (next - cur < amount) limited++;
      if (existing) existing.qty = next;
      else state.cart.push({ id: it.id, qty: next });
    });
    saveCart();
    refreshHeaderActions();
    return { added: added, limited: limited };
  }

  /* ========================================================================
     Сравнение товаров
     ======================================================================== */

  function isCompared(id) { return state.compare.indexOf(id) !== -1; }

  function toggleCompare(id) {
    var product = getProduct(id);
    if (!product) return;
    var exists = isCompared(id);
    if (exists) {
      state.compare = state.compare.filter(function (c) { return c !== id; });
    } else {
      if (state.compare.length >= COMPARE_MAX) {
        toast('Можно сравнить не более ' + COMPARE_MAX + ' товаров. Уберите одну позицию из списка.');
        return;
      }
      state.compare.push(id);
    }
    saveCompare();
    syncCompareUI();
    toast(exists ? product.name + ' — убрано из сравнения' : product.name + ' — добавлено к сравнению');
  }

  function removeCompare(id) {
    state.compare = state.compare.filter(function (c) { return c !== id; });
    saveCompare();
    syncCompareUI();
  }

  function clearCompare() {
    state.compare = [];
    saveCompare();
    syncCompareUI();
  }

  function compareTrayHTML() {
    if (!state.compare.length || PAGE === 'compare') return '';
    var items = state.compare.map(getProduct).filter(Boolean);
    return '<div class="compare-tray__inner">' +
      '<span class="compare-tray__title">' + icon('compare') + ' Сравнение <b>' + items.length + '</b> / ' + COMPARE_MAX + '</span>' +
      '<ul class="compare-tray__items">' +
        items.map(function (p) {
          return '<li><img src="' + p.image + '" alt="" width="40" height="30"><span>' + esc(p.name) + '</span>' +
            '<button type="button" data-compare-remove="' + p.id + '" aria-label="Убрать из сравнения: ' + esc(p.name) + '">' + icon('close') + '</button></li>';
        }).join('') +
      '</ul>' +
      '<div class="compare-tray__actions">' +
        '<button class="btn btn--ghost btn--sm" type="button" data-compare-clear>Очистить</button>' +
        '<a class="btn btn--primary btn--sm" href="compare.html?ids=' + encodeURIComponent(state.compare.join(',')) + '">Сравнить</a>' +
      '</div>' +
    '</div>';
  }

  function syncCompareUI() {
    $$('[data-toggle-compare]').forEach(function (btn) {
      var on = isCompared(btn.getAttribute('data-toggle-compare'));
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var lbl = btn.querySelector('[data-compare-label]');
      if (lbl) lbl.textContent = on ? 'В сравнении' : 'Сравнить';
    });
    var tray = document.getElementById('compareTray');
    if (PAGE === 'compare') {
      if (tray) tray.hidden = true;
      document.body.classList.remove('has-compare-tray');
    } else if (state.compare.length) {
      if (!tray) {
        tray = document.createElement('div');
        tray.id = 'compareTray';
        tray.className = 'compare-tray';
        tray.setAttribute('role', 'region');
        tray.setAttribute('aria-label', 'Сравнение товаров');
        document.body.appendChild(tray);
      }
      tray.innerHTML = compareTrayHTML();
      tray.hidden = false;
      document.body.classList.add('has-compare-tray');
    } else {
      if (tray) tray.hidden = true;
      document.body.classList.remove('has-compare-tray');
    }
    var link = document.getElementById('catalogCompareLink');
    if (link) {
      link.hidden = !state.compare.length;
      link.setAttribute('href', 'compare.html?ids=' + encodeURIComponent(state.compare.join(',')));
      var cnt = document.getElementById('catalogCompareCount');
      if (cnt) cnt.textContent = state.compare.length;
    }
  }

  /* ========================================================================
     Разметка: проекты и товары
     ======================================================================== */

  function projectImageClass(project) {
    return project.id === 'meridian' ? ' project-card__img--portrait' : '';
  }

  function projectCardHTML(project, opts) {
    opts = opts || {};
    var index = opts.index || '01';
    var chip = opts.chip === false ? '' : '<span class="project-card__tag">' + esc(project.type) + '</span>';
    var desc = opts.main ? '<p class="project-card__desc">' + esc(project.tagline) + '</p>' : '';
    var attrs = opts.linkToModal
      ? 'href="#' + project.id + '" data-project-open="' + project.id + '"'
      : 'href="case.html?id=' + project.id + '"';
    return '<a class="project-card reveal" ' + attrs + (opts.delay ? ' data-delay="' + opts.delay + '"' : '') + ' aria-label="' + esc(project.title) + ' — открыть проект">' +
      '<span class="project-card__media">' +
        '<img class="project-card__img' + projectImageClass(project) + '" src="' + project.image + '" alt="' + esc(project.title + ', ' + project.city + ' — архитектурная подсветка') + '" loading="lazy" width="1280" height="853">' +
      '</span>' +
      '<span class="project-card__shade"></span>' +
      '<span class="project-card__top">' +
        '<span class="project-card__index">' + esc(index) + '</span>' + chip +
      '</span>' +
      '<span class="project-card__body">' +
        '<span class="project-card__meta"><span>' + esc(project.city) + '</span><span>' + esc(project.year) + '</span><span>' + esc(project.temp) + '</span></span>' +
        '<span class="project-card__title">' + esc(project.title) + '</span>' +
        desc +
        '<span class="project-card__more">Смотреть кейс ' + icon('arrowUpRight') + '</span>' +
      '</span>' +
    '</a>';
  }

  function productCardHTML(product) {
    var fav = state.favorites.indexOf(product.id) !== -1;
    var cmp = isCompared(product.id);
    var partner = partnerInfo();
    var price = unitPrice(product);
    var discount = product.oldPrice ? Math.round((1 - product.price / product.oldPrice) * 100) : 0;
    var badges = '';
    if (product.badge) badges += '<span class="badge">' + esc(product.badge) + '</span>';
    if (partner) badges += '<span class="badge badge--partner">Партнёрская цена</span>';
    else if (discount > 0) badges += '<span class="badge badge--muted">−' + discount + '%</span>';
    var low = product.stock > 0 && product.stock <= 10;
    var stockText = product.stock > 0 ? 'В наличии: ' + product.stock + ' шт.' : 'Под заказ';
    var priceHTML = partner
      ? '<span class="price__old">' + money(product.price) + '</span><span class="price__partner">' + money(price) + '</span>'
      : (product.oldPrice ? '<span class="price__old">' + money(product.oldPrice) + '</span>' : '') + '<span>' + money(price) + '</span>';
    return '<article class="product-card" data-product-id="' + product.id + '">' +
      '<div class="product-card__media">' +
        '<a href="product.html?id=' + product.id + '" aria-label="' + esc(product.name) + ' — подробнее">' +
          '<img class="product-card__img" src="' + product.image + '" alt="' + esc(product.name + ' — ' + product.category.toLowerCase()) + '" loading="lazy" width="1100" height="733">' +
        '</a>' +
        (badges ? '<div class="product-card__badges">' + badges + '</div>' : '') +
      '</div>' +
      '<div class="product-card__tools">' +
        '<button class="fav-btn' + (fav ? ' is-active' : '') + '" type="button" data-toggle-fav="' + product.id + '" aria-pressed="' + (fav ? 'true' : 'false') + '" aria-label="Добавить в избранное: ' + esc(product.name) + '">' + icon('heart') + '</button>' +
        '<button class="cmp-btn' + (cmp ? ' is-active' : '') + '" type="button" data-toggle-compare="' + product.id + '" aria-pressed="' + (cmp ? 'true' : 'false') + '" aria-label="Добавить к сравнению: ' + esc(product.name) + '" title="К сравнению">' + icon('compare') + '</button>' +
      '</div>' +
      '<div class="product-card__body">' +
        '<span class="product-card__cat">' + esc(product.category) + '</span>' +
        '<h3 class="product-card__title"><a href="product.html?id=' + product.id + '">' + esc(product.name) + '</a></h3>' +
        '<p class="product-card__tagline">' + esc(product.tagline) + '</p>' +
        '<ul class="product-card__specs">' + product.shortSpecs.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' +
        '<div class="product-card__foot">' +
          '<div>' +
            '<div class="price">' + priceHTML + '</div>' +
            '<span class="product-card__stock' + (low ? ' product-card__stock--low' : '') + '">' + stockText + '</span>' +
          '</div>' +
          '<button class="add-btn" type="button" data-add-cart="' + product.id + '" aria-label="Добавить в корзину: ' + esc(product.name) + '">' + icon('cartPlus') + '</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  /* ========================================================================
     Модальное окно проекта
     ======================================================================== */

  var modalState = { lastFocus: null, onClose: null, onKey: null, open: false };

  function ensureModalRoot() {
    var root = document.getElementById('modalRoot');
    if (!root) {
      root = document.createElement('div');
      root.id = 'modalRoot';
      document.body.appendChild(root);
    }
    return root;
  }

  function openModal(html, label, onClose, onKey) {
    var root = ensureModalRoot();
    if (!modalState.open) modalState.lastFocus = document.activeElement;
    modalState.onClose = onClose || null;
    modalState.onKey = onKey || null;
    modalState.open = true;
    root.innerHTML = '<div class="modal is-open" role="dialog" aria-modal="true" aria-label="' + esc(label || 'Диалог') + '">' +
      '<div class="modal__backdrop" data-modal-close></div>' +
      '<div class="modal__dialog" role="document">' + html + '</div>' +
    '</div>';
    document.body.classList.add('modal-open');
    window.setTimeout(function () {
      var closeBtn = root.querySelector('.modal__close');
      if (closeBtn) closeBtn.focus();
    }, 30);
  }

  function closeModal() {
    if (!modalState.open) return;
    var root = document.getElementById('modalRoot');
    if (root) root.innerHTML = '';
    document.body.classList.remove('modal-open');
    modalState.open = false;
    modalState.onKey = null;
    if (typeof modalState.onClose === 'function') {
      var cb = modalState.onClose;
      modalState.onClose = null;
      cb();
    }
    if (modalState.lastFocus && modalState.lastFocus.focus) modalState.lastFocus.focus();
  }

  function modalKeydown(e) {
    if (!modalState.open) return;
    if (typeof modalState.onKey === 'function' && modalState.onKey(e)) return;
    if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
    if (e.key !== 'Tab') return;
    var root = document.getElementById('modalRoot');
    var dialog = root ? root.querySelector('.modal__dialog') : null;
    if (!dialog) return;
    var items = $$('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])', dialog).filter(function (el) {
      return el.offsetParent !== null;
    });
    if (!items.length) return;
    var first = items[0];
    var last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function projectModalHTML(project) {
    var equip = project.equipment.map(function (id) { return getProduct(id); }).filter(Boolean);
    return '<button class="modal__close" type="button" data-modal-close aria-label="Закрыть окно проекта">' + icon('close') + '</button>' +
      '<div class="pm-hero">' +
        '<img src="' + project.image + '" alt="' + esc(project.title + ' — ' + project.type.toLowerCase()) + '">' +
        '<div class="pm-hero__grad"></div>' +
        '<div class="pm-hero__content">' +
          '<div class="pm-kicker"><span>' + esc(project.category) + '</span><span>' + esc(project.city) + '</span><span>' + esc(project.year) + '</span></div>' +
          '<h2 class="pm-title" id="pmTitle">' + esc(project.title) + '</h2>' +
        '</div>' +
      '</div>' +
      '<div class="pm-body">' +
        '<p class="pm-lead">' + esc(project.tagline) + '</p>' +
        '<div class="pm-facts">' +
          project.facts.map(function (f) { return '<div class="pm-fact"><b>' + esc(f[1]) + '</b><span>' + esc(f[0]) + '</span></div>'; }).join('') +
        '</div>' +
        '<div class="pm-grid">' +
          '<div class="pm-section">' +
            '<h3>Задача</h3>' +
            '<p>' + esc(project.challenge) + '</p>' +
            '<h3 style="margin-top:10px">Решение</h3>' +
            '<ul class="pm-list">' + project.solution.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' +
          '</div>' +
          '<div class="pm-section">' +
            '<h3>Объект</h3>' +
            '<p>' + esc(project.description) + '</p>' +
            '<h3 style="margin-top:10px">Результат</h3>' +
            '<div class="pm-result">' + esc(project.result) + '</div>' +
          '</div>' +
        '</div>' +
        (equip.length ? '<div class="pm-section"><h3>Оборудование в проекте</h3><div class="pm-equipment">' +
          equip.map(function (p) { return '<a href="product.html?id=' + p.id + '">' + esc(p.name) + '</a>'; }).join('') +
        '</div></div>' : '') +
        '<div class="pm-cta">' +
          '<p>Хотите такой же свет для своего объекта? Подготовим концепцию и расчёт под вашу задачу.</p>' +
          '<div class="pm-cta__actions">' +
            '<a class="btn btn--outline" href="case.html?id=' + project.id + '">Страница кейса: до и после</a>' +
            '<a class="btn btn--primary" href="contacts.html?project=' + encodeURIComponent(project.title) + '">Обсудить похожий проект ' + icon('arrowUpRight', 'btn__icon') + '</a>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function openProjectModal(id, updateHash) {
    var project = getProject(id);
    if (!project) return;
    openModal(projectModalHTML(project), project.title, function () {
      if (updateHash !== false && PAGE === 'projects') {
        try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) { /* noop */ }
      }
    });
    if (updateHash !== false && PAGE === 'projects') {
      try { history.replaceState(null, '', window.location.pathname + window.location.search + '#' + id); } catch (e) { /* noop */ }
    }
  }

  /* ========================================================================
     Главная
     ======================================================================== */

  function initHome() {
    var main = getProject('severny-fasad');
    var side = [getProject('gelios'), getProject('astra')];
    var bento = document.getElementById('homeProjects');
    if (bento && main) {
      bento.innerHTML = '<div class="projects-bento__main">' + projectCardHTML(main, { index: '01', main: true }) + '</div>' +
        '<div class="projects-bento__side">' + side.map(function (p, i) {
          return p ? projectCardHTML(p, { index: pad2(i + 2), delay: i + 1, chip: true }) : '';
        }).join('') + '</div>';
    }

    var rail = document.getElementById('homeRail');
    if (rail) {
      var featured = ['focus-m12', 'liniya-l600', 'volna-w60', 'liniya-l1200-rgbw', 'beam-g48'].map(getProduct).filter(Boolean);
      rail.innerHTML = featured.map(productCardHTML).join('');
    }

    var prev = document.getElementById('railPrev');
    var next = document.getElementById('railNext');
    if (rail && prev && next) {
      var step = function () {
        var card = rail.querySelector('.product-card');
        return card ? card.getBoundingClientRect().width + 18 : 320;
      };
      var sync = function () {
        prev.disabled = rail.scrollLeft <= 4;
        next.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 4;
      };
      prev.addEventListener('click', function () { rail.scrollBy({ left: -step() * 1.5, behavior: 'smooth' }); });
      next.addEventListener('click', function () { rail.scrollBy({ left: step() * 1.5, behavior: 'smooth' }); });
      rail.addEventListener('scroll', sync, { passive: true });
      window.addEventListener('resize', sync);
      window.setTimeout(sync, 60);
    }

    var kitsHost = document.getElementById('homeKits');
    if (kitsHost) kitsHost.innerHTML = (DF.kits || []).map(function (k) { return kitCardHTML(k, { compact: true }); }).join('');
    initLightTypes();
    initHeroFx();

    bindLeadForm(document.getElementById('leadForm'), 'Заявка с главной');
  }

  /* Прицел в hero слегка следует за курсором — «наводится на фокус». */
  function initHeroFx() {
    var hero = document.querySelector('.hero');
    var side = hero ? hero.querySelector('.hero__side') : null;
    if (!hero || !side) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (reduce || !fine) return;
    var raf = 0, tx = 0, ty = 0;
    var apply = function () {
      raf = 0;
      side.style.setProperty('--rx', tx.toFixed(1) + 'px');
      side.style.setProperty('--ry', ty.toFixed(1) + 'px');
    };
    var queue = function () { if (!raf) raf = window.requestAnimationFrame(apply); };
    hero.addEventListener('mousemove', function (e) {
      var r = hero.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var nx = (e.clientX - r.left) / r.width - 0.5;
      var ny = (e.clientY - r.top) / r.height - 0.5;
      tx = Math.max(-14, Math.min(14, nx * 28));
      ty = Math.max(-14, Math.min(14, ny * 28));
      queue();
    });
    hero.addEventListener('mouseleave', function () { tx = 0; ty = 0; queue(); });
  }

  /* ========================================================================
     Страница проектов
     ======================================================================== */

  var projectsFilter = { category: 'Все' };

  function renderProjectsGrid() {
    var grid = document.getElementById('projectsGrid');
    if (!grid) return;
    var list = DF.projects.filter(function (p) {
      return projectsFilter.category === 'Все' || p.category === projectsFilter.category;
    });
    grid.innerHTML = list.map(function (p, i) {
      return projectCardHTML(p, { index: pad2(i + 1), linkToModal: true });
    }).join('');
    var count = document.getElementById('projectsCount');
    if (count) count.textContent = list.length + ' ' + plural(list.length, ['проект', 'проекта', 'проектов']);
    var empty = document.getElementById('projectsEmpty');
    if (empty) empty.hidden = list.length > 0;
    initReveal(grid);
  }

  function initProjectsPage() {
    var fromUrl = qsParam('category');
    if (fromUrl && DF.projectCategories.indexOf(fromUrl) !== -1) projectsFilter.category = fromUrl;
    var filters = document.getElementById('projectFilters');
    if (filters) {
      filters.innerHTML = DF.projectCategories.map(function (cat) {
        var n = cat === 'Все' ? DF.projects.length : DF.projects.filter(function (p) { return p.category === cat; }).length;
        return '<button class="chip' + (cat === projectsFilter.category ? ' is-active' : '') + '" type="button" data-project-filter="' + esc(cat) + '">' + esc(cat) + ' <small>' + n + '</small></button>';
      }).join('');
    }
    var count = document.getElementById('projectsCount');
    if (count) count.textContent = DF.projects.length + ' ' + plural(DF.projects.length, ['проект', 'проекта', 'проектов']);
    renderProjectsGrid();

    var hash = window.location.hash.replace('#', '');
    if (hash && getProject(hash)) {
      window.setTimeout(function () { openProjectModal(hash, false); }, 80);
    }
    window.addEventListener('hashchange', function () {
      var id = window.location.hash.replace('#', '');
      if (id && getProject(id) && !modalState.open) openProjectModal(id, false);
    });
  }

  function plural(n, forms) {
    var a = Math.abs(n) % 100;
    var b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  }

  /* ========================================================================
     Страница каталога
     ======================================================================== */

  var catalogState = { category: 'Все', sort: 'popular', query: '', attrs: { power: [], temp: [], ip: [], beam: [], length: [] } };

  function productMatchesFacet(p, key, values) {
    if (!values || !values.length) return true;
    var a = p.attrs || {};
    if (key === 'power') {
      var w = Number(a.power) || 0;
      return values.some(function (v) {
        if (v === 'lt20') return w > 0 && w < 20;
        if (v === '20-50') return w >= 20 && w <= 50;
        if (v === '50-100') return w > 50 && w <= 100;
        if (v === 'gt100') return w > 100;
        return false;
      });
    }
    if (key === 'temp') return values.some(function (v) { return (a.temps || []).indexOf(v) !== -1; });
    if (key === 'ip') return values.indexOf(a.ip) !== -1;
    if (key === 'beam') return values.some(function (v) { return (a.beam || []).indexOf(v) !== -1; });
    if (key === 'length') return values.some(function (v) { return String(a.length || 0) === String(v); });
    return true;
  }

  function facetsApplied() {
    return Object.keys(catalogState.attrs).some(function (k) { return catalogState.attrs[k].length > 0; });
  }

  function filteredProducts() {
    var q = catalogState.query.trim().toLowerCase();
    var list = DF.products.filter(function (p) {
      var inCat = catalogState.category === 'Все' || p.category === catalogState.category;
      if (!inCat) return false;
      var keys = Object.keys(catalogState.attrs);
      for (var i = 0; i < keys.length; i++) {
        if (!productMatchesFacet(p, keys[i], catalogState.attrs[keys[i]])) return false;
      }
      if (!q) return true;
      var hay = [p.name, p.category, p.tagline, p.description, p.shortSpecs.join(' '), p.badge].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    if (catalogState.sort === 'price-asc') list.sort(function (a, b) { return unitPrice(a) - unitPrice(b); });
    else if (catalogState.sort === 'price-desc') list.sort(function (a, b) { return unitPrice(b) - unitPrice(a); });
    else if (catalogState.sort === 'rating') list.sort(function (a, b) { return b.rating - a.rating || b.reviews - a.reviews; });
    else if (catalogState.sort === 'new') {
      list.sort(function (a, b) {
        var an = a.badge === 'Новинка' ? 0 : 1;
        var bn = b.badge === 'Новинка' ? 0 : 1;
        return an - bn;
      });
    }
    return list;
  }

  function facetLabel(groupKey, value) {
    var group = (DF.facets || []).filter(function (g) { return g.key === groupKey; })[0];
    if (!group) return value;
    var opt = group.options.filter(function (o) { return o.value === value; })[0];
    return opt ? opt.label : value;
  }

  function renderFacets() {
    var host = document.getElementById('catalogFacets');
    if (!host) return;
    host.innerHTML = (DF.facets || []).map(function (group) {
      var opts = group.options.map(function (o) {
        var n = DF.products.filter(function (p) { return productMatchesFacet(p, group.key, [o.value]); }).length;
        if (!n) return '';
        return '<button class="facet-chip" type="button" data-facet-group="' + group.key + '" data-facet-value="' + esc(o.value) + '" aria-pressed="false">' + esc(o.label) + ' <small>' + n + '</small></button>';
      }).join('');
      return '<div class="facet-group"><span class="facet-group__label">' + esc(group.label) + '</span><div class="facet-group__opts">' + opts + '</div></div>';
    }).join('');
    var active = document.getElementById('catalogActiveFilters');
    if (active) {
      active.addEventListener('click', function (e) {
        var rm = e.target.closest('[data-facet-remove]');
        if (rm) {
          var parts = rm.getAttribute('data-facet-remove').split('|');
          toggleFacet(parts[0], parts[1], false);
          return;
        }
        if (e.target.closest('#catalogFacetReset')) resetFacets();
      });
    }
  }

  function syncFacetUI() {
    $$('[data-facet-group]').forEach(function (btn) {
      var on = catalogState.attrs[btn.getAttribute('data-facet-group')].indexOf(btn.getAttribute('data-facet-value')) !== -1;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var active = document.getElementById('catalogActiveFilters');
    if (active) {
      var chips = [];
      Object.keys(catalogState.attrs).forEach(function (key) {
        catalogState.attrs[key].forEach(function (val) {
          chips.push('<button class="chip chip--active-filter" type="button" data-facet-remove="' + key + '|' + esc(val) + '" aria-label="Убрать фильтр: ' + esc(facetLabel(key, val)) + '">' + esc(facetLabel(key, val)) + ' ' + icon('close') + '</button>');
        });
      });
      active.hidden = !chips.length;
      if (chips.length) {
        active.innerHTML = '<span class="facet-active__label">Выбранные параметры:</span>' + chips.join('') + '<button class="link-btn facet-reset" type="button" id="catalogFacetReset">Сбросить параметры</button>';
      } else {
        active.innerHTML = '';
      }
    }
    var toggle = document.getElementById('catalogFacetToggle');
    if (toggle) {
      var count = Object.keys(catalogState.attrs).reduce(function (s, k) { return s + catalogState.attrs[k].length; }, 0);
      var cnt = toggle.querySelector('small');
      if (cnt) cnt.textContent = count ? count : '';
      toggle.classList.toggle('is-active', count > 0);
    }
  }

  function toggleFacet(key, value, force) {
    var arr = catalogState.attrs[key];
    if (!arr) return;
    var idx = arr.indexOf(value);
    var on = typeof force === 'boolean' ? force : idx === -1;
    if (on && idx === -1) arr.push(value);
    else if (!on && idx !== -1) arr.splice(idx, 1);
    renderCatalog();
  }

  function resetFacets() {
    Object.keys(catalogState.attrs).forEach(function (k) { catalogState.attrs[k] = []; });
    renderCatalog();
  }

  function resetCatalogFilters() {
    catalogState.category = 'Все';
    catalogState.query = '';
    if (catalogState.sort !== 'popular') {
      catalogState.sort = 'popular';
      var sortEl = document.getElementById('catalogSort');
      if (sortEl) sortEl.value = 'popular';
    }
    resetFacets();
    var searchInput = document.getElementById('catalogSearch');
    if (searchInput) searchInput.value = '';
  }

  function renderCatalog() {
    var grid = document.getElementById('catalogGrid');
    if (!grid) return;
    var list = filteredProducts();
    grid.innerHTML = list.map(productCardHTML).join('');
    var count = document.getElementById('catalogCount');
    if (count) count.innerHTML = 'Показано <b>' + list.length + '</b> из ' + DF.products.length + ' ' + plural(DF.products.length, ['позиции', 'позиций', 'позиций']);
    var empty = document.getElementById('catalogEmpty');
    if (empty) empty.hidden = list.length > 0;
    var chips = $$('[data-catalog-category]');
    chips.forEach(function (chip) { chip.classList.toggle('is-active', chip.getAttribute('data-catalog-category') === catalogState.category); });
    syncFacetUI();
    syncCompareUI();
  }

  function initCatalogPage() {
    var fromUrl = qsParam('category');
    if (fromUrl && DF.categories.indexOf(fromUrl) !== -1) catalogState.category = fromUrl;
    var fromQuery = qsParam('q');
    if (fromQuery) catalogState.query = fromQuery;
    var filters = document.getElementById('catalogFilters');
    if (filters) {
      filters.innerHTML = DF.categories.map(function (cat) {
        var n = cat === 'Все' ? DF.products.length : DF.products.filter(function (p) { return p.category === cat; }).length;
        return '<button class="chip' + (cat === catalogState.category ? ' is-active' : '') + '" type="button" data-catalog-category="' + esc(cat) + '">' + esc(cat) + ' <small>' + n + '</small></button>';
      }).join('');
    }
    renderFacets();
    var search = document.getElementById('catalogSearch');
    if (search) {
      search.value = catalogState.query;
      search.addEventListener('input', function () {
        catalogState.query = search.value;
        renderCatalog();
      });
    }
    var sort = document.getElementById('catalogSort');
    if (sort) {
      sort.addEventListener('change', function () {
        catalogState.sort = sort.value;
        renderCatalog();
      });
    }
    var facetToggle = document.getElementById('catalogFacetToggle');
    var facetPanel = document.getElementById('catalogFacetPanel');
    if (facetToggle && facetPanel) {
      facetToggle.addEventListener('click', function () {
        var open = facetPanel.hidden;
        facetPanel.hidden = !open;
        facetToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        facetPanel.classList.toggle('is-open', open);
      });
    }
    renderCatalog();
  }

  /* ========================================================================
     Страница товара
     ======================================================================== */

  function initProductPage() {
    var root = document.getElementById('productRoot');
    if (!root) return;
    var id = qsParam('id');
    var product = getProduct(id);
    if (!product) {
      root.innerHTML = '<div class="container"><div class="empty-state"><div class="empty-state__icon">' + icon('search') + '</div><h3>Товар не найден</h3><p>Возможно, ссылка устарела. Откройте каталог и выберите оборудование из актуальной линейки.</p><a class="btn btn--primary" href="catalog.html">Перейти в каталог ' + icon('arrowUpRight', 'btn__icon') + '</a></div></div>';
      return;
    }
    document.title = product.name + ' — купить в каталоге Delight Focus';
    var metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', product.name + ' — ' + product.tagline + ' Цена ' + money(product.price) + ', гарантия 5 лет, доставка по России.');
    var discount = product.oldPrice ? Math.round((1 - product.price / product.oldPrice) * 100) : 0;
    var fav = state.favorites.indexOf(product.id) !== -1;
    var cmp = isCompared(product.id);
    var partner = partnerInfo();
    var price = unitPrice(product);
    var priceHTML = '<div class="product-price">' +
        '<span class="product-price__now">' + money(price) + '</span>' +
        (partner
          ? '<span class="product-price__old">' + money(product.price) + '</span><span class="product-price__save">партнёрский прайс −' + partner.discount + '%</span>'
          : (product.oldPrice ? '<span class="product-price__old">' + money(product.oldPrice) + '</span><span class="product-price__save">выгода ' + discount + '%</span>' : '')) +
      '</div>';
    var related = DF.products.filter(function (p) { return p.id !== product.id && p.category === product.category; })
      .concat(DF.products.filter(function (p) { return p.id !== product.id && p.category !== product.category; })).slice(0, 3);

    root.innerHTML = '<div class="product-page"><div class="container">' +
      '<nav class="breadcrumbs product-breadcrumbs" aria-label="Хлебные крошки">' +
        '<a href="index.html">Главная</a><span aria-hidden="true">/</span>' +
        '<a href="catalog.html">Каталог</a><span aria-hidden="true">/</span>' +
        '<a href="catalog.html?category=' + encodeURIComponent(product.category) + '">' + esc(product.category) + '</a><span aria-hidden="true">/</span>' +
        '<span aria-current="page">' + esc(product.name) + '</span>' +
      '</nav>' +
      '<div class="product-detail">' +
        '<div class="product-gallery">' +
          '<div class="product-gallery__main">' +
            '<img src="' + product.image + '" alt="' + esc(product.name + ' — ' + product.category.toLowerCase()) + '" width="1100" height="733">' +
            (product.badge ? '<span class="badge product-gallery__badge">' + esc(product.badge) + '</span>' : '') +
          '</div>' +
          '<div class="product-gallery__caption"><span>DF / ' + esc(product.id.toUpperCase()) + '</span><span>Серия Delight Focus · ' + esc(product.category) + '</span></div>' +
        '</div>' +
        '<div class="product-info" data-buy-scope>' +
          '<div class="product-info__top">' +
            '<span class="product-info__cat">' + esc(product.category) + ' · арт. ' + esc(product.id.toUpperCase()) + '</span>' +
            '<span class="product-rating">' + icon('star') + '<b>' + product.rating.toFixed(1) + '</b> · ' + product.reviews + ' ' + plural(product.reviews, ['отзыв', 'отзыва', 'отзывов']) + '</span>' +
          '</div>' +
          '<h1 class="product-info__title">' + esc(product.name) + '</h1>' +
          '<p class="product-info__tagline">' + esc(product.tagline) + '</p>' +
          priceHTML +
          '<ul class="product-short-specs">' + product.shortSpecs.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' +
          '<p class="product-info__desc">' + esc(product.description) + '</p>' +
          '<div class="buy-row">' +
            '<div class="qty" aria-label="Количество">' +
              '<button class="qty__btn" type="button" data-qty-action="dec" aria-label="Уменьшить количество">−</button>' +
              '<input class="qty__input" type="number" id="productQty" value="1" min="1" max="' + Math.max(1, product.stock) + '" inputmode="numeric" aria-label="Количество">' +
              '<button class="qty__btn" type="button" data-qty-action="inc" aria-label="Увеличить количество">+</button>' +
            '</div>' +
            '<button class="btn btn--primary" type="button" data-add-cart="' + product.id + '" data-use-qty="true" data-label="В корзину">' + icon('cartPlus', 'btn__icon') + '<span>В корзину</span></button>' +
            '<button class="btn btn--outline" type="button" id="buyNowBtn">Купить сразу ' + icon('arrowRight', 'btn__icon') + '</button>' +
            '<button class="fav-btn' + (fav ? ' is-active' : '') + '" type="button" data-toggle-fav="' + product.id + '" aria-pressed="' + (fav ? 'true' : 'false') + '" aria-label="Добавить в избранное" style="position:static;width:52px;height:52px;background:transparent">' + icon('heart') + '</button>' +
            '<button class="btn btn--ghost cmp-toggle' + (cmp ? ' is-active' : '') + '" type="button" data-toggle-compare="' + product.id + '" aria-pressed="' + (cmp ? 'true' : 'false') + '">' + icon('compare', 'btn__icon') + '<span data-compare-label>' + (cmp ? 'В сравнении' : 'Сравнить') + '</span></button>' +
          '</div>' +
          '<div class="product-perks">' +
            '<div class="perk">' + icon('truck') + '<span>Доставка по России<br>бесплатно от ' + money(FREE_DELIVERY_FROM) + '</span></div>' +
            '<div class="perk">' + icon('shield') + '<span>Гарантия<br>до 5 лет</span></div>' +
            '<div class="perk">' + icon('chat') + '<span>Помощь инженера<br>с подбором и расчётом</span></div>' +
          '</div>' +
          '<div class="product-links">' +
            '<a class="arrow-link" href="calculator.html">Рассчитать комплект на фасад ' + icon('arrowUpRight') + '</a>' +
            '<a class="arrow-link" href="kits.html">Готовые комплекты ' + icon('arrowUpRight') + '</a>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="product-sections">' +
        '<div class="product-block">' +
          '<h2>Особенности</h2>' +
          '<ul class="feature-list">' + product.features.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' +
          '<h2 style="margin-top:32px">Комплект поставки</h2>' +
          '<ul class="included-list">' + product.included.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' +
        '</div>' +
        '<div class="product-block">' +
          '<h2>Технические характеристики</h2>' +
          '<dl class="spec-table">' + product.specs.map(function (row) { return '<div class="spec-row"><dt>' + esc(row[0]) + '</dt><dd>' + esc(row[1]) + '</dd></div>'; }).join('') + '</dl>' +
        '</div>' +
      '</div>' +
      '<section class="related">' +
        '<div class="section-head"><div class="section-head__main"><span class="section-head__index">Ещё из каталога</span><h2 class="h2 section-head__title">С этим часто <em>смотрят</em></h2></div><div class="section-head__aside"><a class="arrow-link" href="catalog.html">Весь каталог ' + icon('arrowUpRight') + '</a></div></div>' +
        '<div class="product-grid">' + related.map(productCardHTML).join('') + '</div>' +
      '</section>' +
    '</div></div>';

    var qtyInput = document.getElementById('productQty');
    var buyScope = root.querySelector('[data-buy-scope]');
    if (qtyInput && buyScope) {
      buyScope.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-qty-action]');
        if (!btn) return;
        var maxVal = parseInt(qtyInput.max, 10) || 99;
        var cur = parseInt(qtyInput.value, 10) || 1;
        qtyInput.value = btn.getAttribute('data-qty-action') === 'inc' ? Math.min(maxVal, cur + 1) : Math.max(1, cur - 1);
      });
      qtyInput.addEventListener('change', function () {
        var maxVal = parseInt(qtyInput.max, 10) || 99;
        qtyInput.value = Math.max(1, Math.min(maxVal, parseInt(qtyInput.value, 10) || 1));
      });
    }
    var buyNow = document.getElementById('buyNowBtn');
    if (buyNow) {
      buyNow.addEventListener('click', function () {
        var qty = qtyInput ? parseInt(qtyInput.value, 10) || 1 : 1;
        if (addToCart(product.id, qty)) window.location.href = 'cart.html';
      });
    }
    initReveal(root);
  }

  /* ========================================================================
     Проверка полей и пароли
     ======================================================================== */

  function validEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim()); }
  function validName(v) { return String(v || '').trim().length >= 2; }
  function validPhone(v) { var d = digits(v); return d.length === 11 && d.charAt(0) === '7'; }
  function firstName(name) { return String(name || '').trim().split(/\s+/)[0] || 'друг'; }

  function validateField(input, condition, message) {
    if (!input) return true;
    if (!condition) { setFieldError(input, message); return false; }
    clearFieldError(input);
    return true;
  }

  function bytesToHex(buffer) {
    var bytes = new Uint8Array(buffer);
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += ('0' + bytes[i].toString(16)).slice(-2);
    return out;
  }

  /* Резервный хеш для окружений без crypto.subtle (например, file://). */
  function fallbackHash(str) {
    var h1 = 0x811c9dc5;
    var h2 = 0xc2b2ae35;
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ c, 0x85ebca6b) ^ (h2 >>> 13);
    }
    function hex(n) { return ('00000000' + (n >>> 0).toString(16)).slice(-8); }
    return hex(h1) + hex(h2) + hex(h1 ^ h2) + hex(Math.imul(h1, h2));
  }

  function randomHex(len) {
    var out = '';
    try {
      var arr = new Uint8Array(Math.ceil(len / 2));
      (window.crypto || window.msCrypto).getRandomValues(arr);
      for (var i = 0; i < arr.length; i++) out += ('0' + arr[i].toString(16)).slice(-2);
    } catch (e) {
      for (var j = 0; j < len; j++) out += Math.floor(Math.random() * 16).toString(16);
    }
    return out.slice(0, len);
  }

  function hashPassword(password, salt) {
    var data = salt + ':' + password + ':delight-focus';
    try {
      if (window.crypto && window.crypto.subtle && window.TextEncoder) {
        return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)).then(bytesToHex, function () { return fallbackHash(data); });
      }
    } catch (e) { /* переходим к резервному хешу */ }
    return Promise.resolve(fallbackHash(data));
  }

  /* ========================================================================
     Формы заявок
     ======================================================================== */

  function bindLeadForm(form, source) {
    if (!form || form.dataset.leadBound === '1') return;
    form.dataset.leadBound = '1';
    initPhoneMasks(form);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      clearFormErrors(form);
      clearFormStatus(form);
      var name = form.querySelector('[name="name"]');
      var phone = form.querySelector('[name="phone"]');
      var email = form.querySelector('[name="email"]');
      var message = form.querySelector('[name="message"]');
      var topic = form.querySelector('[name="topic"]');
      var company = form.querySelector('[name="company"]');
      var consent = form.querySelector('[name="consent"]');
      var ok = true;
      if (name && !validateField(name, validName(name.value), 'Укажите имя — минимум 2 символа')) ok = false;
      if (phone && !validateField(phone, validPhone(phone.value), 'Введите телефон в формате +7 (___) ___-__-__')) ok = false;
      if (email && email.value.trim() && !validateField(email, validEmail(email.value), 'Проверьте формат e-mail, например name@company.ru')) ok = false;
      if (consent && !consent.checked) {
        var box = consent.closest('.checkbox');
        if (box) box.classList.add('is-invalid');
        ok = false;
      }
      if (!ok) {
        setFormStatus(form, 'Проверьте выделенные поля и попробуйте ещё раз.', 'error');
        focusFirstInvalid(form);
        return;
      }
      var leads = store.get(KEYS.leads, []);
      if (!Array.isArray(leads)) leads = [];
      leads.push({
        id: 'L-' + Date.now().toString(36) + '-' + randomHex(4),
        source: source || 'Форма на сайте',
        name: name ? name.value.trim().replace(/\s+/g, ' ') : '',
        phone: phone ? phone.value.trim() : '',
        email: email ? email.value.trim() : '',
        company: company ? company.value.trim() : '',
        topic: topic ? topic.value : '',
        message: message ? message.value.trim() : '',
        page: window.location.pathname,
        createdAt: new Date().toISOString()
      });
      store.set(KEYS.leads, leads);
      form.reset();
      clearFormErrors(form);
      setFormStatus(form, (name && name.value.trim() ? '' : '') + 'Заявка отправлена. Спасибо! Менеджер Delight Focus свяжется с вами в течение рабочего дня.', 'success');
      toast('Заявка отправлена — мы свяжемся с вами');
    });
  }

  function initContactsPage() {
    var form = document.getElementById('contactForm');
    bindLeadForm(form, 'Страница контактов');
    var project = qsParam('project');
    if (project && form) {
      var msg = form.querySelector('[name="message"]');
      if (msg && !msg.value) msg.value = 'Здравствуйте! Хочу обсудить проект, похожий на «' + project + '». Расскажите, пожалуйста, о стоимости и сроках.';
      var topic = form.querySelector('[name="topic"]');
      if (topic) {
        var opt = topic.querySelector('option[value="project"]');
        if (opt) topic.value = 'project';
      }
    }
  }

  /* ========================================================================
     Корзина: разметка и сценарии
     ======================================================================== */

  var cartUI = { bound: false, placedOrder: null };
  var checkoutState = { delivery: 'delivery', payment: 'card' };
  var PAYMENT_LABELS = { card: 'Картой онлайн', invoice: 'Счёт для юрлица', manager: 'Обсудить с менеджером' };

  function cartHeadHTML(count) {
    return '<div class="cart-head"><span class="eyebrow">Корзина · ' + count + ' ' + plural(count, ['товар', 'товара', 'товаров']) + '</span>' +
      '<h1 class="h1 cart-head__title">Ваш <em>заказ</em></h1>' +
      '<p class="lead">Проверьте состав и количество. Промокод, доставку и способ оплаты можно выбрать ниже.</p></div>';
  }

  function cartItemsHTML() {
    var d = cartDetails();
    return d.items.map(function (it) {
      var p = it.product;
      return '<article class="cart-item">' +
        '<a href="product.html?id=' + p.id + '" aria-label="' + esc(p.name) + ' — открыть товар"><img class="cart-item__img" src="' + p.image + '" alt="' + esc(p.name) + '" width="104" height="78"></a>' +
        '<div class="cart-item__info">' +
          '<span class="cart-item__cat">' + esc(p.category) + '</span>' +
          '<a class="cart-item__title" href="product.html?id=' + p.id + '">' + esc(p.name) + '</a>' +
          '<span class="cart-item__meta">' + esc(p.shortSpecs.join(' · ')) + '</span>' +
          '<div class="cart-item__controls">' +
            '<div class="qty qty--sm">' +
              '<button class="qty__btn" type="button" data-cart-qty="dec" aria-label="Уменьшить количество: ' + esc(p.name) + '">−</button>' +
              '<input class="qty__input" type="number" inputmode="numeric" min="1" max="' + Math.max(1, p.stock) + '" value="' + it.qty + '" data-cart-qty-input="' + p.id + '" aria-label="Количество: ' + esc(p.name) + '">' +
              '<button class="qty__btn" type="button" data-cart-qty="inc" aria-label="Увеличить количество: ' + esc(p.name) + '">+</button>' +
            '</div>' +
            '<button class="cart-item__remove" type="button" data-cart-remove="' + p.id + '">Удалить</button>' +
          '</div>' +
        '</div>' +
        '<div class="cart-item__price"><span>' + money(it.unit * it.qty) + '</span><small>' + money(it.unit) + ' / шт.' + (it.unit !== p.price ? ' · розница ' + money(p.price) : '') + '</small></div>' +
      '</article>';
    }).join('');
  }

  function cartSummaryHTML() {
    var details = cartDetails();
    var totals = computeTotals(checkoutState.delivery, details);
    var promoBlock;
    if (details.promoCode && details.promo) {
      var note = details.promoEligible
        ? esc(details.promoCode) + ' · ' + esc(details.promo.label) + (details.kit && details.discountKind === 'kit' ? ' — уступает скидке комплекта' : '')
        : esc(details.promoCode) + ' · ' + esc(details.promo.label) + ' — пока не применён: минимальная сумма заказа ' + money(details.promo.min);
      promoBlock = '<div class="promo-applied' + (details.promoEligible && details.discountKind === 'promo' ? '' : ' promo-applied--off') + '"><span>' + note + '</span><button type="button" data-promo-remove>Убрать</button></div>';
    } else {
      promoBlock = '<div class="promo-form">' +
          '<input class="input" id="promoInput" type="text" placeholder="Промокод" aria-label="Промокод" autocomplete="off" maxlength="20">' +
          '<button class="btn btn--outline btn--sm" type="button" data-promo-apply>Применить</button>' +
        '</div>' +
        '<p class="summary-note" id="promoHint">Есть промокод? Введите его здесь — скидка пересчитается сразу.</p>';
    }
    var rows = '';
    if (details.partnerDiscount > 0) {
      var pInfo = partnerInfo();
      rows += '<div class="summary-row"><span>Товары по рознице (' + details.count + ')</span><b>' + money(details.retailSubtotal) + '</b></div>';
      rows += '<div class="summary-row summary-row--discount"><span>Партнёрский прайс −' + (pInfo ? pInfo.discount : 0) + '%</span><b>−' + money(details.partnerDiscount) + '</b></div>';
    } else {
      rows += '<div class="summary-row"><span>Товары (' + details.count + ')</span><b>' + money(details.subtotal) + '</b></div>';
    }
    if (details.discount > 0) {
      rows += '<div class="summary-row summary-row--discount"><span>' + esc(details.discountLabel) + '</span><b>−' + money(details.discount) + '</b></div>';
    }
    rows += '<div class="summary-row"><span>Доставка</span><b>' + (checkoutState.delivery === 'pickup' ? 'Самовывоз' : (totals.deliveryCost === 0 ? 'Бесплатно' : money(totals.deliveryCost))) + '</b></div>';
    rows += '<div class="summary-row summary-row--total"><span>К оплате</span><b>' + money(totals.total) + '</b></div>';

    return '<div class="summary-card">' +
      '<h2>Итого</h2>' +
      '<div class="summary-rows">' + rows + '</div>' +
      promoBlock +
      (details.kit && details.discountKind !== 'kit' && details.discount > 0 && details.kit.discount > details.promoDiscount
        ? '<p class="summary-note">В корзине собран комплект «' + esc(details.kit.name) + '» — его скидка ' + details.kit.percent + '% выгоднее промокода и применится автоматически, если убрать промокод.</p>'
        : '') +
      '<p class="summary-note">Бесплатная доставка по России при заказе от ' + money(FREE_DELIVERY_FROM) + '. Самовывоз из Махачкалы — бесплатно.</p>' +
      '<a class="btn btn--outline btn--block" href="offer.html?cart=1&print=1" target="_blank" rel="noopener">' + icon('download', 'btn__icon') + 'Скачать КП (PDF)</a>' +
      '<p class="summary-note">Откроется печатная форма коммерческого предложения. В диалоге печати выберите «Сохранить как PDF».</p>' +
    '</div>';
  }

  function renderSummary() {
    var host = document.getElementById('cartSummary');
    if (host) host.innerHTML = cartSummaryHTML();
    var totalEl = document.getElementById('checkoutTotal');
    if (totalEl) totalEl.textContent = money(computeTotals(checkoutState.delivery).total);
  }

  function renderCartItems() {
    var host = document.getElementById('cartItems');
    if (host) host.innerHTML = cartItemsHTML();
  }

  function applyPromo() {
    var input = document.getElementById('promoInput');
    if (!input) return;
    var hint = document.getElementById('promoHint');
    var code = input.value.trim().toUpperCase();
    if (!code) {
      if (hint) { hint.textContent = 'Введите промокод.'; hint.style.color = 'var(--danger)'; }
      input.focus();
      return;
    }
    var promo = DF.promos[code];
    var details = cartDetails();
    if (!promo) {
      if (hint) { hint.textContent = 'Промокод «' + code + '» не найден. Проверьте написание.'; hint.style.color = 'var(--danger)'; }
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    if (details.subtotal < (promo.min || 0)) {
      if (hint) { hint.textContent = 'Промокод ' + code + ' действует при заказе от ' + money(promo.min) + '. Добавьте товаров ещё на ' + money(promo.min - details.subtotal) + '.'; hint.style.color = 'var(--danger)'; }
      input.focus();
      return;
    }
    state.promo = code;
    savePromo();
    renderSummary();
    toast('Промокод ' + code + ' применён: ' + promo.label);
  }

  function authRequiredHTML() {
    return '<section class="auth-required" id="checkout">' +
      '<span class="auth-required__icon" aria-hidden="true">' + icon('lock') + '</span>' +
      '<h2>Войдите, чтобы оформить заказ</h2>' +
      '<p>Оформление доступно зарегистрированным клиентам: так вы сможете отслеживать статус заказа, хранить историю покупок и повторять заказы в пару кликов. Регистрация занимает меньше минуты.</p>' +
      '<div class="auth-required__actions">' +
        '<a class="btn btn--primary" href="account.html?tab=login&next=cart.html%23checkout">Войти ' + icon('arrowUpRight', 'btn__icon') + '</a>' +
        '<a class="btn btn--outline" href="account.html?tab=register&next=cart.html%23checkout">Зарегистрироваться</a>' +
      '</div>' +
    '</section>';
  }

  function checkoutHTML() {
    var u = state.user;
    var totals = computeTotals(checkoutState.delivery, cartDetails());
    var isPickup = checkoutState.delivery === 'pickup';
    var freeDelivery = computeTotals('delivery', cartDetails()).deliveryCost === 0;
    return '<section class="checkout-block" id="checkout">' +
      '<div class="checkout-block__head"><h2>Оформление заказа</h2><p>Проверьте контактные данные и выберите способ доставки и оплаты. Поля со звёздочкой обязательны.</p></div>' +
      '<form class="checkout-form" id="checkoutForm" novalidate>' +
        '<div class="form-section"><span class="form-section__title">01 · Получатель</span><div class="form-grid">' +
          '<div class="field"><label for="coName">Имя и фамилия <span class="req">*</span></label><input class="input" id="coName" name="name" type="text" autocomplete="name" value="' + esc(u.name) + '"><span class="field__error" role="alert"></span></div>' +
          '<div class="field"><label for="coPhone">Телефон <span class="req">*</span></label><input class="input" id="coPhone" name="phone" type="tel" data-phone value="' + esc(u.phone || '') + '"><span class="field__error" role="alert"></span></div>' +
          '<div class="field field--full"><label for="coEmail">E-mail</label><input class="input" id="coEmail" type="email" value="' + esc(u.email) + '" readonly aria-readonly="true"><span class="field__hint">Это ваш логин. На этот адрес менеджер пришлёт счёт и документы по заказу.</span></div>' +
        '</div></div>' +
        '<div class="form-section"><span class="form-section__title">02 · Доставка</span>' +
          '<div class="radio-cards">' +
            '<label class="radio-card"><input type="radio" name="delivery" value="delivery"' + (isPickup ? '' : ' checked') + '><b>Доставка по России</b><small>Транспортной компанией, 3–7 дней · ' + (freeDelivery ? 'бесплатно' : money(DELIVERY_PRICE)) + '</small></label>' +
            '<label class="radio-card"><input type="radio" name="delivery" value="pickup"' + (isPickup ? ' checked' : '') + '><b>Самовывоз</b><small>' + esc(DF.brand.city) + ', ' + esc(DF.brand.addressShort) + ' · бесплатно</small></label>' +
          '</div>' +
          '<div id="deliveryFields"' + (isPickup ? ' hidden' : '') + '><div class="form-grid">' +
            '<div class="field"><label for="coCity">Город <span class="req">*</span></label><input class="input" id="coCity" name="city" type="text" autocomplete="address-level2" value="' + esc(u.city || '') + '" placeholder="Москва"><span class="field__error" role="alert"></span></div>' +
            '<div class="field"><label for="coAddress">Адрес доставки <span class="req">*</span></label><input class="input" id="coAddress" name="address" type="text" autocomplete="street-address" placeholder="Улица, дом, корпус, офис"><span class="field__error" role="alert"></span></div>' +
          '</div></div>' +
        '</div>' +
        '<div class="form-section"><span class="form-section__title">03 · Оплата</span>' +
          '<div class="radio-cards radio-cards--three">' +
            '<label class="radio-card"><input type="radio" name="payment" value="card"' + (checkoutState.payment === 'card' ? ' checked' : '') + '><b>Картой онлайн</b><small>Карта или СБП · ссылку пришлёт менеджер</small></label>' +
            '<label class="radio-card"><input type="radio" name="payment" value="invoice"' + (checkoutState.payment === 'invoice' ? ' checked' : '') + '><b>Счёт для юрлица</b><small>Оплата по счёту, закрывающие документы</small></label>' +
            '<label class="radio-card"><input type="radio" name="payment" value="manager"' + (checkoutState.payment === 'manager' ? ' checked' : '') + '><b>Обсудить с менеджером</b><small>Подбор, скидка на объём, этапы</small></label>' +
          '</div>' +
          '<div id="companyFields"' + (checkoutState.payment === 'invoice' ? '' : ' hidden') + '><div class="form-grid">' +
            '<div class="field"><label for="coCompany">Название организации <span class="req">*</span></label><input class="input" id="coCompany" name="company" type="text" autocomplete="organization" placeholder="ООО «Пример»"><span class="field__error" role="alert"></span></div>' +
            '<div class="field"><label for="coInn">ИНН <span class="req">*</span></label><input class="input" id="coInn" name="inn" type="text" inputmode="numeric" maxlength="12" placeholder="10 или 12 цифр"><span class="field__error" role="alert"></span></div>' +
          '</div></div>' +
        '</div>' +
        '<div class="form-section"><span class="form-section__title">04 · Подтверждение</span>' +
          '<label class="checkbox"><input type="checkbox" id="coConsent" name="consent"><span class="checkbox__box"></span><span>Я согласен с <a href="privacy.html" target="_blank" rel="noopener">политикой конфиденциальности</a> и даю согласие на обработку персональных данных <span style="color:var(--accent)">*</span></span></label>' +
          '<label class="checkbox"><input type="checkbox" id="coNews" name="news"><span class="checkbox__box"></span><span>Хочу получать новости о новых светильниках, проектах и спецпредложениях</span></label>' +
          '<div class="form-status" role="status" aria-live="polite"></div>' +
          '<button class="btn btn--primary btn--block" type="submit">Подтвердить заказ · <span id="checkoutTotal">' + money(totals.total) + '</span></button>' +
          '<p class="form-note">Оплата на сайте не проводится: менеджер Delight Focus свяжется с вами в течение рабочего дня, подтвердит наличие и сроки, пришлёт счёт или ссылку на оплату. Заказ сохранится в личном кабинете.</p>' +
        '</div>' +
      '</form>' +
    '</section>';
  }

  function orderSuccessHTML(order) {
    var st = STATUS[order.status] || STATUS.awaiting;
    var places = order.items.reduce(function (sum, it) { return sum + it.qty; }, 0);
    var goodsTotal = order.total - (order.deliveryCost || 0);
    return '<div class="order-success" role="status">' +
      '<span class="order-success__icon" aria-hidden="true">' + icon('check') + '</span>' +
      '<span class="order-success__number">Заказ № ' + esc(order.id) + '</span>' +
      '<h2>Заказ оформлен</h2>' +
      '<p>Спасибо, ' + esc(firstName(order.customer.name)) + '! Менеджер Delight Focus свяжется с вами по телефону ' + esc(order.customer.phone) + ' в течение рабочего дня, подтвердит наличие и сроки, пришлёт счёт или ссылку на оплату.</p>' +
      '<div class="order-success__details">' +
        '<div><span>Состав заказа</span><b>' + places + ' ' + plural(places, ['товар', 'товара', 'товаров']) + ' на ' + money(goodsTotal) + '</b></div>' +
        '<div><span>Доставка</span><b>' + esc(order.deliveryLabel) + (order.deliveryMethod === 'delivery' && order.customer.city ? ', ' + esc(order.customer.city) : '') + '</b></div>' +
        '<div><span>Оплата</span><b>' + esc(order.paymentLabel) + ' · ' + esc(st.label) + '</b></div>' +
      '</div>' +
      '<div class="order-success__actions">' +
        '<a class="btn btn--primary" href="account.html#orders">Личный кабинет ' + icon('arrowUpRight', 'btn__icon') + '</a>' +
        '<a class="btn btn--outline" href="offer.html?order=' + encodeURIComponent(order.id) + '&print=1" target="_blank" rel="noopener">' + icon('download', 'btn__icon') + 'КП (PDF)</a>' +
        '<a class="btn btn--outline" href="docs.html?order=' + encodeURIComponent(order.id) + '&type=invoice">Счёт для оплаты</a>' +
        '<a class="btn btn--ghost" href="catalog.html">Продолжить покупки</a>' +
      '</div>' +
    '</div>';
  }

  function renderCartPage() {
    var root = document.getElementById('cartRoot');
    if (!root) return;
    if (cartUI.placedOrder) {
      root.innerHTML = orderSuccessHTML(cartUI.placedOrder);
      return;
    }
    var details = cartDetails();
    if (!details.items.length) {
      root.innerHTML = '<div class="cart-head"><span class="eyebrow">Корзина</span><h1 class="h1 cart-head__title">Пока <em>пусто</em></h1></div>' +
        '<div class="empty-state"><div class="empty-state__icon">' + icon('cart') + '</div>' +
          '<h3>В корзине нет товаров</h3>' +
          '<p>Загляните в каталог: прожекторы, линейные светильники, заливающие приборы и системы управления для архитектурного света.</p>' +
          '<div class="empty-state__actions"><a class="btn btn--primary" href="catalog.html">Перейти в каталог ' + icon('arrowUpRight', 'btn__icon') + '</a>' +
          (state.favorites.length ? '<a class="btn btn--outline" href="account.html#favorites">Избранное (' + state.favorites.length + ')</a>' : '') + '</div>' +
        '</div>';
      return;
    }
    root.innerHTML = cartHeadHTML(details.count) +
      '<div class="cart-layout">' +
        '<div class="cart-main">' +
          '<div class="cart-items" id="cartItems">' + cartItemsHTML() + '</div>' +
          (state.user ? checkoutHTML() : authRequiredHTML()) +
        '</div>' +
        '<aside class="cart-aside" id="cartSummary">' + cartSummaryHTML() + '</aside>' +
      '</div>';
    var form = document.getElementById('checkoutForm');
    if (form) bindCheckoutForm(form);
  }

  function cartRootClick(e) {
    var t = e.target.closest('[data-cart-qty]');
    if (t) {
      var wrap = t.closest('.qty');
      var input = wrap ? wrap.querySelector('.qty__input') : null;
      if (!input) return;
      var id = input.getAttribute('data-cart-qty-input');
      var cur = parseInt(input.value, 10) || 1;
      setCartQty(id, t.getAttribute('data-cart-qty') === 'inc' ? cur + 1 : cur - 1);
      renderCartItems();
      renderSummary();
      var again = document.querySelector('[data-cart-qty-input="' + id + '"]');
      if (again && document.activeElement === document.body) { /* фокус остаётся на кнопке через делегирование */ }
      return;
    }
    t = e.target.closest('[data-cart-remove]');
    if (t) {
      removeCartItem(t.getAttribute('data-cart-remove'));
      renderCartPage();
      return;
    }
    if (e.target.closest('[data-promo-apply]')) { applyPromo(); return; }
    t = e.target.closest('[data-promo-remove]');
    if (t) {
      state.promo = '';
      savePromo();
      renderSummary();
      toast('Промокод убран');
    }
  }

  function bindCheckoutForm(form) {
    initPhoneMasks(form);
    form.addEventListener('change', function (e) {
      var el = e.target;
      if (el.name === 'delivery') {
        checkoutState.delivery = el.value;
        var df = document.getElementById('deliveryFields');
        if (df) df.hidden = checkoutState.delivery !== 'delivery';
        renderSummary();
      } else if (el.name === 'payment') {
        checkoutState.payment = el.value;
        var cf = document.getElementById('companyFields');
        if (cf) cf.hidden = checkoutState.payment !== 'invoice';
        clearFormErrors(form);
      }
      if (el.matches && el.matches('.checkbox input')) {
        var box = el.closest('.checkbox');
        if (box) box.classList.remove('is-invalid');
      }
      if (el.matches && el.matches('.input')) clearFieldError(el);
    });
    form.addEventListener('input', function (e) {
      if (e.target.matches && e.target.matches('.input')) clearFieldError(e.target);
    });
    form.addEventListener('submit', handleCheckout);
  }

  function nextOrderId() {
    var d = new Date();
    var stamp = String(d.getFullYear()).slice(2) + pad2(d.getMonth() + 1) + pad2(d.getDate());
    var existing = getOrders().map(function (o) { return o.id; });
    var id;
    do { id = 'DF-' + stamp + '-' + Math.floor(1000 + Math.random() * 9000); } while (existing.indexOf(id) !== -1);
    return id;
  }

  function handleCheckout(e) {
    e.preventDefault();
    var form = e.currentTarget;
    clearFormErrors(form);
    clearFormStatus(form);
    var name = document.getElementById('coName');
    var phone = document.getElementById('coPhone');
    var city = document.getElementById('coCity');
    var address = document.getElementById('coAddress');
    var company = document.getElementById('coCompany');
    var inn = document.getElementById('coInn');
    var consent = document.getElementById('coConsent');
    var news = document.getElementById('coNews');
    var isDelivery = checkoutState.delivery === 'delivery';
    var isInvoice = checkoutState.payment === 'invoice';
    var ok = true;
    if (!validateField(name, validName(name.value), 'Укажите имя и фамилию получателя')) ok = false;
    if (!validateField(phone, validPhone(phone.value), 'Введите телефон в формате +7 (___) ___-__-__')) ok = false;
    if (isDelivery) {
      if (!validateField(city, String(city.value).trim().length >= 2, 'Укажите город доставки')) ok = false;
      if (!validateField(address, String(address.value).trim().length >= 5, 'Укажите улицу, дом, корпус или офис')) ok = false;
    }
    if (isInvoice) {
      if (!validateField(company, String(company.value).trim().length >= 2, 'Укажите название организации')) ok = false;
      var innDigits = digits(inn.value);
      if (!validateField(inn, innDigits.length === 10 || innDigits.length === 12, 'ИНН состоит из 10 или 12 цифр')) ok = false;
    }
    if (!consent.checked) {
      var box = consent.closest('.checkbox');
      if (box) box.classList.add('is-invalid');
      ok = false;
    }
    if (!ok) {
      setFormStatus(form, 'Проверьте выделенные поля — без них мы не сможем принять заказ.', 'error');
      focusFirstInvalid(form);
      return;
    }
    var details = cartDetails();
    var user = state.user;
    if (!details.items.length || !user) { renderCartPage(); return; }
    var totals = computeTotals(checkoutState.delivery, details);
    var pInfo = partnerInfo();
    var order = {
      id: nextOrderId(),
      email: user.email,
      items: details.items.map(function (it) {
        return { id: it.product.id, name: it.product.name, price: it.unit, retail: it.product.price, qty: it.qty, image: it.product.image };
      }),
      subtotal: totals.subtotal,
      retailSubtotal: details.retailSubtotal,
      partnerDiscount: details.partnerDiscount,
      partner: pInfo ? { code: pInfo.code, discount: pInfo.discount } : null,
      discount: totals.discount,
      discountLabel: details.discountLabel,
      discountKind: details.discountKind,
      promo: details.discount > 0 && details.discountKind === 'promo' ? details.promoCode : '',
      kit: details.discount > 0 && details.discountKind === 'kit' && details.kit ? { id: details.kit.id, name: details.kit.name, percent: details.kit.percent } : null,
      deliveryCost: totals.deliveryCost,
      total: totals.total,
      deliveryMethod: checkoutState.delivery,
      deliveryLabel: isDelivery ? 'Транспортной компанией' : 'Самовывоз, ' + DF.brand.city,
      payment: checkoutState.payment,
      paymentLabel: PAYMENT_LABELS[checkoutState.payment] || 'Картой онлайн',
      status: checkoutState.payment === 'manager' ? 'manager' : 'awaiting',
      customer: {
        name: name.value.trim().replace(/\s+/g, ' '),
        phone: phone.value.trim(),
        email: user.email,
        city: isDelivery ? city.value.trim() : DF.brand.city,
        address: isDelivery ? address.value.trim() : DF.brand.address,
        company: isInvoice ? company.value.trim() : '',
        inn: isInvoice ? digits(inn.value) : '',
        newsletter: !!(news && news.checked)
      },
      createdAt: new Date().toISOString(),
      paidAt: null
    };
    var orders = getOrders();
    orders.push(order);
    saveOrders(orders);
    state.cart = [];
    saveCart();
    state.promo = '';
    savePromo();
    refreshHeaderActions();
    cartUI.placedOrder = order;
    try { history.replaceState(null, '', 'cart.html?order=' + encodeURIComponent(order.id)); } catch (err) { /* noop */ }
    renderCartPage();
    toast('Заказ ' + order.id + ' оформлен');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function initCartPage() {
    var root = document.getElementById('cartRoot');
    if (!root) return;
    var orderParam = qsParam('order');
    if (orderParam && state.user) {
      var found = getOrders().filter(function (o) { return o.id === orderParam && o.email === state.user.email; })[0];
      if (found) cartUI.placedOrder = found;
    }
    if (!cartUI.bound) {
      cartUI.bound = true;
      root.addEventListener('click', cartRootClick);
      root.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.target && e.target.id === 'promoInput') { e.preventDefault(); applyPromo(); }
      });
      root.addEventListener('change', function (e) {
        var inp = e.target.closest('[data-cart-qty-input]');
        if (!inp) return;
        setCartQty(inp.getAttribute('data-cart-qty-input'), inp.value);
        renderCartItems();
        renderSummary();
      });
    }
    renderCartPage();
  }

  /* ========================================================================
     Личный кабинет
     ======================================================================== */

  var STATUS = {
    awaiting: { label: 'Ожидает оплаты', cls: '' },
    paid: { label: 'Оплачен', cls: 'status-chip--paid' },
    manager: { label: 'Согласование с менеджером', cls: 'status-chip--accent' }
  };

  var accountState = { tab: 'profile', authTab: 'login', next: '' };

  function userOrders() {
    if (!state.user) return [];
    return getOrders().filter(function (o) { return o.email === state.user.email; }).reverse();
  }

  function fieldHTML(id, label, type, value, required, extra) {
    return '<div class="field"><label for="' + id + '">' + esc(label) + (required ? ' <span class="req">*</span>' : '') + '</label>' +
      '<input class="input" id="' + id + '" type="' + type + '" value="' + esc(value) + '"' + (extra ? ' ' + extra : '') + '>' +
      '<span class="field__error" role="alert"></span></div>';
  }

  function orderCardHTML(order) {
    var st = STATUS[order.status] || STATUS.awaiting;
    var canPay = order.status === 'awaiting';
    var items = order.items.map(function (it) {
      return '<div class="order-item"><span><a class="order-item__link" href="product.html?id=' + it.id + '">' + esc(it.name) + '</a> <b>× ' + it.qty + '</b></span><b>' + money(it.price * it.qty) + '</b></div>';
    }).join('');
    var discountText = order.discountLabel || (order.promo ? 'Промокод ' + order.promo : (order.discount ? 'Скидка' : ''));
    var meta = '<span>Доставка: ' + esc(order.deliveryLabel) + (order.deliveryMethod === 'delivery' && order.customer.city ? ', ' + esc(order.customer.city) : '') + '</span>' +
      '<span>Оплата: ' + esc(order.paymentLabel) + '</span>' +
      (order.partner ? '<span>Партнёрский прайс: −' + order.partner.discount + '%</span>' : '') +
      (order.discount ? '<span>' + esc(discountText) + ': −' + money(order.discount) + '</span>' : '');
    var payLabel = order.payment === 'card' ? 'Оплатить · демо' : 'Отметить оплату · демо';
    var oid = encodeURIComponent(order.id);
    var docs = '<div class="order-card__docs">' +
      '<span class="order-card__docs-label">Документы:</span>' +
      '<a class="doc-link" href="offer.html?order=' + oid + '&print=1" target="_blank" rel="noopener">' + icon('download') + 'КП</a>' +
      '<a class="doc-link" href="docs.html?order=' + oid + '&type=invoice">' + icon('file') + 'Счёт</a>' +
      '<a class="doc-link" href="docs.html?order=' + oid + '&type=spec">' + icon('file') + 'Спецификация</a>' +
      '<a class="doc-link" href="docs.html?order=' + oid + '&type=upd">' + icon('file') + 'УПД (образец)</a>' +
    '</div>';
    return '<article class="order-card" data-order-id="' + esc(order.id) + '">' +
      '<div class="order-card__head">' +
        '<div><div class="order-card__num">Заказ № ' + esc(order.id) + '</div><div class="order-card__date">' + esc(formatDate(order.createdAt)) + '</div></div>' +
        '<span class="status-chip ' + st.cls + '">' + esc(st.label) + '</span>' +
      '</div>' +
      '<div class="order-card__items">' + items + '</div>' +
      docs +
      '<div class="order-card__foot">' +
        '<div class="order-card__meta">' + meta + '</div>' +
        '<div class="order-card__pay"><span class="order-card__total">' + money(order.total) + '</span>' +
          '<button class="btn btn--outline btn--sm" type="button" data-repeat-order="' + esc(order.id) + '">' + icon('repeat', 'btn__icon') + 'Повторить заказ</button>' +
          (canPay ? '<button class="btn btn--ghost btn--sm" type="button" data-pay-order="' + esc(order.id) + '" title="Демо-режим: имитация оплаты, деньги не списываются">' + payLabel + '</button>' : '') +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function repeatOrder(id) {
    if (!state.user) return;
    var order = getOrders().filter(function (o) { return o.id === id && o.email === state.user.email; })[0];
    if (!order) return;
    var res = addItemsToCart(order.items.map(function (it) { return { id: it.id, qty: it.qty }; }));
    if (!res.added) { toast('Все позиции заказа уже в корзине в максимальном количестве'); return; }
    if (res.limited) toast('Часть позиций добавлена в пределах наличия на складе');
    window.location.href = 'cart.html';
  }

  function profilePanelHTML(tab) {
    var u = state.user;
    return '<section class="account-panel' + (tab === 'profile' ? ' is-active' : '') + '" data-account-panel="profile">' +
      '<div class="panel">' +
        '<div class="panel-head"><div><h2>Профиль</h2><p>Контактные данные для оформления заказов и связи с вами.</p></div></div>' +
        '<form id="profileForm" novalidate>' +
          '<div class="form-grid">' +
            fieldHTML('pfName', 'Имя и фамилия', 'text', u.name, true, 'autocomplete="name"') +
            fieldHTML('pfPhone', 'Телефон', 'tel', u.phone || '', true, 'data-phone') +
            '<div class="field"><label for="pfEmail">E-mail</label><input class="input" id="pfEmail" type="email" value="' + esc(u.email) + '" readonly aria-readonly="true"><span class="field__hint">E-mail — это ваш логин. Для смены напишите менеджеру.</span></div>' +
            fieldHTML('pfCity', 'Город', 'text', u.city || '', false, 'autocomplete="address-level2" placeholder="Махачкала"') +
          '</div>' +
          '<div class="form-actions"><button class="btn btn--primary" type="submit">Сохранить изменения</button><div class="form-status" role="status" aria-live="polite"></div></div>' +
        '</form>' +
      '</div>' +
      '<div class="panel">' +
        '<div class="panel-head"><div><h2>Безопасность</h2><p>Смена пароля. Минимальная длина — 6 символов.</p></div></div>' +
        '<form id="passwordForm" novalidate>' +
          '<div class="form-grid">' +
            '<div class="field"><label for="pwCurrent">Текущий пароль <span class="req">*</span></label><div class="input-wrap"><input class="input" id="pwCurrent" type="password" autocomplete="current-password"><button class="input-toggle" type="button" data-toggle-pass="pwCurrent" aria-label="Показать пароль">' + icon('eye') + '</button></div><span class="field__error" role="alert"></span></div>' +
            '<div class="field"><label for="pwNew">Новый пароль <span class="req">*</span></label><div class="input-wrap"><input class="input" id="pwNew" type="password" autocomplete="new-password"><button class="input-toggle" type="button" data-toggle-pass="pwNew" aria-label="Показать пароль">' + icon('eye') + '</button></div><span class="field__error" role="alert"></span></div>' +
          '</div>' +
          '<div class="form-actions"><button class="btn btn--outline" type="submit">Изменить пароль</button><div class="form-status" role="status" aria-live="polite"></div></div>' +
        '</form>' +
      '</div>' +
    '</section>';
  }

  function ordersPanelHTML(tab, orders) {
    var body = orders.length
      ? orders.map(orderCardHTML).join('')
      : '<div class="account-empty"><h3>Заказов пока нет</h3><p>Выберите оборудование в каталоге — после оформления заказ появится здесь вместе с составом и статусом оплаты.</p><a class="btn btn--primary" href="catalog.html">Перейти в каталог ' + icon('arrowUpRight', 'btn__icon') + '</a></div>';
    return '<section class="account-panel' + (tab === 'orders' ? ' is-active' : '') + '" data-account-panel="orders">' +
      '<div class="panel-head panel-head--flush"><div><h2>Мои заказы</h2><p>История заказов, состав и статусы оплаты.</p></div></div>' +
      body +
    '</section>';
  }

  function favoritesPanelHTML(tab) {
    var favs = state.favorites.map(getProduct).filter(Boolean);
    var body = favs.length
      ? '<div class="product-grid">' + favs.map(productCardHTML).join('') + '</div>'
      : '<div class="account-empty"><h3>В избранном пусто</h3><p>Нажимайте на сердечко в карточке товара, чтобы сохранить оборудование и вернуться к нему позже.</p><a class="btn btn--primary" href="catalog.html">Перейти в каталог ' + icon('arrowUpRight', 'btn__icon') + '</a></div>';
    return '<section class="account-panel' + (tab === 'favorites' ? ' is-active' : '') + '" data-account-panel="favorites">' +
      '<div class="panel-head panel-head--flush"><div><h2>Избранное</h2><p>Оборудование, которое вы отметили. Цены и наличие всегда актуальны.</p></div></div>' +
      body +
    '</section>';
  }

  function b2bPanelHTML(tab) {
    var p = partnerInfo();
    var orders = userOrders();
    var head = '<div class="panel-head panel-head--flush"><div><h2>B2B-раздел</h2><p>Партнёрский прайс, персональные скидки, счета и закрывающие документы, повторный заказ.</p></div></div>';
    if (!p) {
      var codes = Object.keys(DF.partnerCodes || {}).map(function (code) {
        var c = DF.partnerCodes[code];
        return '<li><code>' + esc(code) + '</code><span>−' + c.discount + '% · ' + esc(c.label) + '</span></li>';
      }).join('');
      return '<section class="account-panel' + (tab === 'b2b' ? ' is-active' : '') + '" data-account-panel="b2b">' + head +
        '<div class="b2b-lock">' +
          '<span class="b2b-lock__icon" aria-hidden="true">' + icon('building') + '</span>' +
          '<h3>Активируйте партнёрский доступ</h3>' +
          '<p>Введите партнёрский код, который выдаёт менеджер после заключения договора или регистрации проекта. После активации цены в каталоге и корзине пересчитаются по партнёрскому прайсу, а в заказах появятся документы.</p>' +
          '<form id="partnerActivateForm" class="b2b-form" novalidate>' +
            '<div class="field"><label for="partnerCodeInput">Партнёрский код <span class="req">*</span></label>' +
              '<div class="b2b-form__row"><input class="input" id="partnerCodeInput" name="code" type="text" autocomplete="off" spellcheck="false" placeholder="Например, FOCUS-B2B" maxlength="24"><button class="btn btn--primary" type="submit">Активировать</button></div>' +
              '<span class="field__error" role="alert"></span></div>' +
            '<div class="form-status" role="status" aria-live="polite"></div>' +
          '</form>' +
          '<div class="b2b-demo"><span class="mono">Демо-коды для проверки:</span><ul>' + codes + '</ul></div>' +
          '<p class="summary-note">Нет кода? <a class="arrow-link" href="partners.html">Оставить партнёрскую заявку ' + icon('arrowUpRight') + '</a></p>' +
        '</div>' +
      '</section>';
    }
    var priceRows = DF.products.map(function (pr) {
      var u = unitPrice(pr);
      return '<tr><td><a href="product.html?id=' + pr.id + '">' + esc(pr.name) + '</a></td><td>' + esc(pr.category) + '</td><td class="mono">' + money(pr.price) + '</td><td class="mono b2b-price">' + money(u) + '</td><td class="mono b2b-save">−' + Math.round((pr.price - u) / pr.price * 100) + '%</td></tr>';
    }).join('');
    var docOrders = orders.slice(0, 6);
    var docsBody = docOrders.length
      ? '<div class="b2b-docs">' + docOrders.map(function (o) {
          var oid = encodeURIComponent(o.id);
          return '<div class="b2b-doc-row"><div><b>Заказ № ' + esc(o.id) + '</b><span>' + esc(formatDate(o.createdAt)) + ' · ' + money(o.total) + '</span></div>' +
            '<div class="b2b-doc-row__links">' +
              '<a class="doc-link" href="offer.html?order=' + oid + '&print=1" target="_blank" rel="noopener">' + icon('download') + 'КП</a>' +
              '<a class="doc-link" href="docs.html?order=' + oid + '&type=invoice">' + icon('file') + 'Счёт</a>' +
              '<a class="doc-link" href="docs.html?order=' + oid + '&type=spec">' + icon('file') + 'Спецификация</a>' +
              '<a class="doc-link" href="docs.html?order=' + oid + '&type=upd">' + icon('file') + 'УПД</a>' +
              '<button class="btn btn--outline btn--sm" type="button" data-repeat-order="' + esc(o.id) + '">' + icon('repeat', 'btn__icon') + 'Повторить</button>' +
            '</div></div>';
        }).join('') + '</div>'
      : '<div class="b2b-docs-empty"><p>Заказов пока нет. Оформите первый заказ — счёт, спецификация и УПД появятся здесь автоматически.</p><a class="btn btn--primary btn--sm" href="catalog.html">Каталог по партнёрскому прайсу ' + icon('arrowUpRight', 'btn__icon') + '</a></div>';
    return '<section class="account-panel' + (tab === 'b2b' ? ' is-active' : '') + '" data-account-panel="b2b">' + head +
      '<div class="b2b-card">' +
        '<div class="b2b-card__main">' +
          '<span class="eyebrow eyebrow--accent">Партнёрский доступ активен</span>' +
          '<h3>Код <code>' + esc(p.code) + '</code> · скидка <em>−' + p.discount + '%</em></h3>' +
          '<p>' + esc(p.label || 'Партнёр') + '. Скидка действует на весь каталог и суммируется с комплектами только по правилу большей скидки. С ' + esc(formatDateLong(p.since || new Date().toISOString())) + '</p>' +
        '</div>' +
        '<div class="b2b-card__side"><button class="btn btn--ghost btn--sm" type="button" data-partner-off>Отключить партнёрский прайс</button><span class="mono">Демо-режим · без серверной проверки</span></div>' +
      '</div>' +
      '<div class="panel"><div class="panel-head"><div><h3>Партнёрский прайс</h3><p>Цены, которые применяются в каталоге и корзине, пока активен доступ.</p></div></div>' +
        '<div class="table-scroll"><table class="b2b-table"><thead><tr><th>Товар</th><th>Категория</th><th>Розница</th><th>Ваша цена</th><th>Выгода</th></tr></thead><tbody>' + priceRows + '</tbody></table></div>' +
      '</div>' +
      '<div class="panel"><div class="panel-head"><div><h3>Документы по заказам</h3><p>Коммерческое предложение, счёт на оплату, спецификация и образец УПД. Все документы — печатные шаблоны: сохраняются в PDF через диалог печати браузера.</p></div></div>' + docsBody + '</div>' +
    '</section>';
  }

  function handlePartnerActivate(e) {
    e.preventDefault();
    var form = e.currentTarget;
    var input = document.getElementById('partnerCodeInput');
    clearFieldError(input);
    clearFormStatus(form);
    var code = String(input.value || '').trim().toUpperCase();
    if (!code) { setFieldError(input, 'Введите партнёрский код'); setFormStatus(form, 'Проверьте выделенные поля.', 'error'); input.focus(); return; }
    var info = (DF.partnerCodes || {})[code];
    if (!info) {
      setFieldError(input, 'Код не найден или просрочен');
      setFormStatus(form, 'Код «' + code + '» не найден. Уточните код у менеджера или оставьте заявку на странице «Партнёрам».', 'error');
      input.focus();
      return;
    }
    var users = getUsers();
    var user = users.filter(function (u) { return u.email === state.user.email; })[0];
    if (!user) return;
    user.partner = { code: code, discount: info.discount, label: info.label, since: new Date().toISOString() };
    saveUsers(users);
    state.user = user;
    syncCompareUI();
    renderAccountPage('b2b');
    toast('Партнёрский доступ активирован: скидка ' + info.discount + '% на весь каталог');
  }

  function partnerOff() {
    var users = getUsers();
    var user = users.filter(function (u) { return u.email === state.user.email; })[0];
    if (!user) return;
    delete user.partner;
    saveUsers(users);
    state.user = user;
    renderAccountPage('b2b');
    toast('Партнёрский прайс отключён');
  }

  function dashboardHTML(tab) {
    var user = state.user;
    if (!user) return '';
    var orders = userOrders();
    var ordersSum = orders.reduce(function (sum, o) { return sum + (Number(o.total) || 0); }, 0);
    var favCount = state.favorites.length;
    var p = partnerInfo();
    var navBtn = function (id, label, count) {
      return '<button class="account-nav__btn' + (tab === id ? ' is-active' : '') + '" type="button" data-account-tab="' + id + '"' + (tab === id ? ' aria-current="true"' : '') + '>' + label + '<span>' + count + '</span></button>';
    };
    return '<div class="account-head"><span class="eyebrow">Личный кабинет</span><h1 class="h2 account-head__title">Здравствуйте, <em>' + esc(firstName(user.name)) + '</em></h1></div>' +
      '<div class="account-layout">' +
        '<aside class="account-side">' +
          '<div class="account-user">' +
            '<span class="account-avatar" aria-hidden="true">' + esc(initials(user.name)) + '</span>' +
            '<div><div class="account-user__name">' + esc(user.name) + '</div><div class="account-user__email">' + esc(user.email) + '</div></div>' +
            (p ? '<span class="badge badge--partner b2b-badge">Партнёр · −' + p.discount + '%</span>' : '') +
            '<span class="mono">Клиент с ' + esc(formatDateLong(user.createdAt)) + '</span>' +
          '</div>' +
          '<nav class="account-nav" aria-label="Разделы личного кабинета">' +
            navBtn('profile', 'Профиль', '') +
            navBtn('orders', 'Мои заказы', orders.length) +
            navBtn('favorites', 'Избранное', favCount) +
            navBtn('b2b', p ? 'B2B-раздел' : 'B2B-доступ', p ? '−' + p.discount + '%' : '') +
            '<button class="account-nav__btn account-nav__btn--exit" type="button" data-account-action="logout"><span>Выйти из аккаунта</span>' + icon('arrowRight') + '</button>' +
          '</nav>' +
        '</aside>' +
        '<div class="account-main">' +
          '<div class="account-stats">' +
            '<div class="account-stat"><b>' + orders.length + '</b><span>' + plural(orders.length, ['заказ', 'заказа', 'заказов']) + '</span></div>' +
            '<div class="account-stat"><b>' + money(ordersSum) + '</b><span>сумма заказов</span></div>' +
            '<div class="account-stat"><b>' + favCount + '</b><span>в избранном</span></div>' +
          '</div>' +
          profilePanelHTML(tab) +
          ordersPanelHTML(tab, orders) +
          favoritesPanelHTML(tab) +
          b2bPanelHTML(tab) +
        '</div>' +
      '</div>';
  }

  function loginFormHTML() {
    return '<div class="auth-form__head"><h2>Вход в кабинет</h2><p>Рады видеть вас снова. Введите e-mail и пароль.</p></div>' +
      '<div class="field"><label for="loginEmail">E-mail <span class="req">*</span></label><input class="input" id="loginEmail" name="email" type="email" autocomplete="email" placeholder="name@company.ru"><span class="field__error" role="alert"></span></div>' +
      '<div class="field"><label for="loginPass">Пароль <span class="req">*</span></label><div class="input-wrap"><input class="input" id="loginPass" name="password" type="password" autocomplete="current-password" placeholder="Минимум 6 символов"><button class="input-toggle" type="button" data-toggle-pass="loginPass" aria-label="Показать пароль">' + icon('eye') + '</button></div><span class="field__error" role="alert"></span></div>' +
      '<div class="form-status" role="status" aria-live="polite"></div>' +
      '<button class="btn btn--primary btn--block" type="submit">Войти в кабинет ' + icon('arrowUpRight', 'btn__icon') + '</button>' +
      '<p class="form-note">Впервые у нас? <button class="link-btn" type="button" data-auth-tab="register">Создайте аккаунт</button> — это займёт меньше минуты.</p>';
  }

  function registerFormHTML() {
    return '<div class="auth-form__head"><h2>Создать аккаунт</h2><p>Один аккаунт — для заказов, избранного и истории покупок.</p></div>' +
      '<div class="field"><label for="regName">Имя и фамилия <span class="req">*</span></label><input class="input" id="regName" name="name" type="text" autocomplete="name" placeholder="Иван Петров"><span class="field__error" role="alert"></span></div>' +
      '<div class="form-grid">' +
        '<div class="field"><label for="regEmail">E-mail <span class="req">*</span></label><input class="input" id="regEmail" name="email" type="email" autocomplete="email" placeholder="name@company.ru"><span class="field__error" role="alert"></span></div>' +
        '<div class="field"><label for="regPhone">Телефон <span class="req">*</span></label><input class="input" id="regPhone" name="phone" type="tel" data-phone autocomplete="tel"><span class="field__error" role="alert"></span></div>' +
      '</div>' +
      '<div class="field"><label for="regPass">Пароль <span class="req">*</span></label><div class="input-wrap"><input class="input" id="regPass" name="password" type="password" autocomplete="new-password" placeholder="Минимум 6 символов"><button class="input-toggle" type="button" data-toggle-pass="regPass" aria-label="Показать пароль">' + icon('eye') + '</button></div><span class="field__error" role="alert"></span></div>' +
      '<label class="checkbox"><input type="checkbox" id="regConsent" name="consent"><span class="checkbox__box"></span><span>Я принимаю <a href="privacy.html" target="_blank" rel="noopener">политику конфиденциальности</a> и даю согласие на обработку персональных данных <span style="color:var(--accent)">*</span></span></label>' +
      '<div class="form-status" role="status" aria-live="polite"></div>' +
      '<button class="btn btn--primary btn--block" type="submit">Зарегистрироваться ' + icon('arrowUpRight', 'btn__icon') + '</button>' +
      '<p class="form-note">Уже есть аккаунт? <button class="link-btn" type="button" data-auth-tab="login">Войдите</button>.</p>';
  }

  function authViewHTML(active) {
    var isReg = active === 'register';
    return '<div class="auth-wrap">' +
      '<aside class="auth-aside">' +
        '<span class="eyebrow eyebrow--accent">Личный кабинет</span>' +
        '<h1 class="auth-aside__title">Свет <em>под контролем</em></h1>' +
        '<p>Личный кабинет Delight Focus — история заказов и статусы оплаты, сохранённые контакты, избранное оборудование и быстрый повторный заказ.</p>' +
        '<ul class="auth-list">' +
          ['История заказов и статусы оплаты', 'Избранное оборудование для вашего объекта', 'Повторный заказ в пару кликов', 'Персональные условия для партнёров и проектировщиков'].map(function (t) { return '<li>' + icon('check') + '<span>' + t + '</span></li>'; }).join('') +
        '</ul>' +
        '<span class="mono">DF · Client area · ' + esc(DF.brand.city) + '</span>' +
      '</aside>' +
      '<div class="auth-card">' +
        '<div class="auth-tabs" role="tablist" aria-label="Вход и регистрация">' +
          '<button class="auth-tab' + (isReg ? '' : ' is-active') + '" type="button" role="tab" aria-selected="' + (isReg ? 'false' : 'true') + '" data-auth-tab="login">Вход</button>' +
          '<button class="auth-tab' + (isReg ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (isReg ? 'true' : 'false') + '" data-auth-tab="register">Регистрация</button>' +
        '</div>' +
        '<form class="auth-form' + (isReg ? '' : ' is-active') + '" id="loginForm" novalidate>' + loginFormHTML() + '</form>' +
        '<form class="auth-form' + (isReg ? ' is-active' : '') + '" id="registerForm" novalidate>' + registerFormHTML() + '</form>' +
      '</div>' +
    '</div>';
  }

  function attachAuthForms() {
    var login = document.getElementById('loginForm');
    var register = document.getElementById('registerForm');
    if (login) login.addEventListener('submit', handleLogin);
    if (register) { register.addEventListener('submit', handleRegister); initPhoneMasks(register); }
  }

  function bindDashboardForms() {
    var profile = document.getElementById('profileForm');
    if (profile) profile.addEventListener('submit', handleProfileSave);
    var password = document.getElementById('passwordForm');
    if (password) password.addEventListener('submit', handlePasswordChange);
  }

  function switchAuthTab(name) {
    if (name !== 'login' && name !== 'register') return;
    accountState.authTab = name;
    var root = document.getElementById('accountRoot');
    if (!root) return;
    $$('.auth-tab', root).forEach(function (b) {
      var on = b.getAttribute('data-auth-tab') === name;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.auth-form', root).forEach(function (f) { f.classList.toggle('is-active', f.id === (name === 'login' ? 'loginForm' : 'registerForm')); });
    clearFormErrors(root);
    $$('.form-status', root).forEach(function (s) { s.className = 'form-status'; s.textContent = ''; });
    var first = root.querySelector('.auth-form.is-active .input');
    if (first) first.focus();
  }

  var ACCOUNT_TABS = ['profile', 'orders', 'favorites', 'b2b'];

  function switchAccountTab(id) {
    if (ACCOUNT_TABS.indexOf(id) === -1) return;
    accountState.tab = id;
    $$('[data-account-tab]').forEach(function (b) {
      var on = b.getAttribute('data-account-tab') === id;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    $$('[data-account-panel]').forEach(function (p) { p.classList.toggle('is-active', p.getAttribute('data-account-panel') === id); });
    try { history.replaceState(null, '', window.location.pathname + window.location.search + (id === 'profile' ? '' : '#' + id)); } catch (e) { /* noop */ }
  }

  function renderAccountPage(tab) {
    var root = document.getElementById('accountRoot');
    if (!root) return;
    if (!state.user) {
      if (tab === 'login' || tab === 'register') accountState.authTab = tab;
      root.innerHTML = authViewHTML(accountState.authTab);
      attachAuthForms();
      return;
    }
    if (ACCOUNT_TABS.indexOf(tab) !== -1) accountState.tab = tab;
    root.innerHTML = dashboardHTML(accountState.tab);
    bindDashboardForms();
    var pf = document.getElementById('partnerActivateForm');
    if (pf) pf.addEventListener('submit', handlePartnerActivate);
    initPhoneMasks(root);
  }

  function initAccountPage() {
    accountState.next = safeNext(qsParam('next'));
    accountState.authTab = qsParam('tab') === 'register' ? 'register' : 'login';
    var hash = window.location.hash.replace('#', '');
    accountState.tab = ACCOUNT_TABS.indexOf(hash) !== -1 ? hash : 'profile';
    renderAccountPage();
    window.addEventListener('hashchange', function () {
      if (!state.user) return;
      var h = window.location.hash.replace('#', '');
      switchAccountTab(ACCOUNT_TABS.indexOf(h) !== -1 ? h : 'profile');
    });
  }

  function finishLogin(user, prefix) {
    setSession(user.email);
    state.user = user;
    refreshHeaderActions();
    toast(prefix ? prefix + firstName(user.name) + '!' : 'С возвращением, ' + firstName(user.name) + '!');
    if (accountState.next) { window.location.href = accountState.next; return; }
    try { history.replaceState(null, '', 'account.html'); } catch (e) { /* noop */ }
    accountState.tab = 'profile';
    renderAccountPage('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleLogin(e) {
    e.preventDefault();
    var form = e.currentTarget;
    clearFormErrors(form);
    clearFormStatus(form);
    var emailEl = document.getElementById('loginEmail');
    var passEl = document.getElementById('loginPass');
    var ok = true;
    if (!validateField(emailEl, validEmail(emailEl.value), 'Введите корректный e-mail, например name@company.ru')) ok = false;
    if (!validateField(passEl, passEl.value.length >= 6, 'Пароль должен содержать минимум 6 символов')) ok = false;
    if (!ok) {
      setFormStatus(form, 'Проверьте выделенные поля.', 'error');
      focusFirstInvalid(form);
      return;
    }
    var email = normEmail(emailEl.value);
    var user = getUsers().filter(function (u) { return u.email === email; })[0];
    var fail = function () {
      setFieldError(passEl, 'Неверный e-mail или пароль');
      setFormStatus(form, 'Неверный e-mail или пароль. Проверьте раскладку клавиатуры или зарегистрируйте новый аккаунт.', 'error');
      passEl.focus();
      passEl.select();
    };
    if (!user) { fail(); return; }
    var btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    hashPassword(passEl.value, user.salt).then(function (hash) {
      if (btn) btn.disabled = false;
      if (hash !== user.passHash) { fail(); return; }
      finishLogin(user);
    });
  }

  function handleRegister(e) {
    e.preventDefault();
    var form = e.currentTarget;
    clearFormErrors(form);
    clearFormStatus(form);
    var nameEl = document.getElementById('regName');
    var emailEl = document.getElementById('regEmail');
    var phoneEl = document.getElementById('regPhone');
    var passEl = document.getElementById('regPass');
    var consentEl = document.getElementById('regConsent');
    var email = normEmail(emailEl.value);
    var existing = getUsers().filter(function (u) { return u.email === email; })[0];
    var ok = true;
    if (!validateField(nameEl, validName(nameEl.value), 'Укажите имя — минимум 2 символа')) ok = false;
    if (!validateField(emailEl, validEmail(emailEl.value), 'Введите корректный e-mail, например name@company.ru')) ok = false;
    else if (existing) { setFieldError(emailEl, 'Аккаунт с таким e-mail уже существует. Войдите или укажите другой адрес.'); ok = false; }
    if (!validateField(phoneEl, validPhone(phoneEl.value), 'Введите телефон в формате +7 (___) ___-__-__')) ok = false;
    if (!validateField(passEl, passEl.value.length >= 6, 'Пароль должен содержать минимум 6 символов')) ok = false;
    if (!consentEl.checked) {
      var box = consentEl.closest('.checkbox');
      if (box) box.classList.add('is-invalid');
      ok = false;
    }
    if (!ok) {
      setFormStatus(form, 'Проверьте выделенные поля — осталось совсем немного.', 'error');
      focusFirstInvalid(form);
      return;
    }
    var btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    var salt = randomHex(16);
    hashPassword(passEl.value, salt).then(function (hash) {
      var users = getUsers();
      if (users.some(function (u) { return u.email === email; })) {
        if (btn) btn.disabled = false;
        setFieldError(emailEl, 'Аккаунт с таким e-mail уже существует. Войдите или укажите другой адрес.');
        setFormStatus(form, 'Аккаунт с таким e-mail уже существует.', 'error');
        emailEl.focus();
        return;
      }
      var user = {
        name: nameEl.value.trim().replace(/\s+/g, ' '),
        email: email,
        phone: phoneEl.value.trim(),
        city: '',
        salt: salt,
        passHash: hash,
        createdAt: new Date().toISOString()
      };
      users.push(user);
      saveUsers(users);
      finishLogin(user, 'Аккаунт создан — добро пожаловать, ');
    });
  }

  function handleProfileSave(e) {
    e.preventDefault();
    var form = e.currentTarget;
    clearFormErrors(form);
    clearFormStatus(form);
    var name = document.getElementById('pfName');
    var phone = document.getElementById('pfPhone');
    var city = document.getElementById('pfCity');
    var ok = true;
    if (!validateField(name, validName(name.value), 'Укажите имя — минимум 2 символа')) ok = false;
    if (!validateField(phone, validPhone(phone.value), 'Введите телефон в формате +7 (___) ___-__-__')) ok = false;
    if (!ok) {
      setFormStatus(form, 'Проверьте выделенные поля.', 'error');
      focusFirstInvalid(form);
      return;
    }
    var users = getUsers();
    var user = users.filter(function (u) { return u.email === state.user.email; })[0];
    if (!user) { setFormStatus(form, 'Не удалось сохранить. Войдите в аккаунт заново.', 'error'); return; }
    user.name = name.value.trim().replace(/\s+/g, ' ');
    user.phone = phone.value.trim();
    user.city = city.value.trim();
    saveUsers(users);
    state.user = user;
    refreshHeaderActions();
    renderAccountPage('profile');
    toast('Профиль обновлён');
  }

  function handlePasswordChange(e) {
    e.preventDefault();
    var form = e.currentTarget;
    clearFormErrors(form);
    clearFormStatus(form);
    var cur = document.getElementById('pwCurrent');
    var nw = document.getElementById('pwNew');
    var ok = true;
    if (!cur.value) { setFieldError(cur, 'Введите текущий пароль'); ok = false; }
    if (nw.value.length < 6) { setFieldError(nw, 'Новый пароль должен содержать минимум 6 символов'); ok = false; }
    if (!ok) {
      setFormStatus(form, 'Проверьте выделенные поля.', 'error');
      focusFirstInvalid(form);
      return;
    }
    var users = getUsers();
    var user = users.filter(function (u) { return u.email === state.user.email; })[0];
    if (!user) { setFormStatus(form, 'Не удалось сохранить. Войдите в аккаунт заново.', 'error'); return; }
    hashPassword(cur.value, user.salt).then(function (hash) {
      if (hash !== user.passHash) {
        setFieldError(cur, 'Текущий пароль указан неверно');
        setFormStatus(form, 'Проверьте выделенные поля.', 'error');
        cur.focus();
        return;
      }
      var salt = randomHex(16);
      hashPassword(nw.value, salt).then(function (newHash) {
        user.salt = salt;
        user.passHash = newHash;
        saveUsers(users);
        cur.value = '';
        nw.value = '';
        setFormStatus(form, 'Пароль изменён. Используйте его при следующем входе.', 'success');
      });
    });
  }

  function logout() {
    clearSession();
    state.user = null;
    accountState.next = '';
    refreshHeaderActions();
    try { history.replaceState(null, '', 'account.html'); } catch (e) { /* noop */ }
    renderAccountPage('login');
    toast('Вы вышли из аккаунта');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function payOrderDemo(id) {
    if (!state.user) return;
    var orders = getOrders();
    var order = orders.filter(function (o) { return o.id === id && o.email === state.user.email; })[0];
    if (!order || order.status !== 'awaiting') return;
    order.status = 'paid';
    order.paidAt = new Date().toISOString();
    saveOrders(orders);
    renderAccountPage('orders');
    toast('Заказ ' + order.id + ': оплата отмечена (демо-режим, деньги не списываются)');
  }

  /* ========================================================================
     Готовые комплекты
     ======================================================================== */

  function kitPricing(kit) {
    var retail = 0, total = 0;
    kit.items.forEach(function (it) {
      var p = getProduct(it.id);
      if (!p) return;
      retail += p.price * it.qty;
      total += unitPrice(p) * it.qty;
    });
    var price = Math.round(total * (1 - kit.discount / 100));
    return { retail: retail, total: total, price: price, saving: Math.max(0, retail - price) };
  }

  function kitCardHTML(kit, opts) {
    opts = opts || {};
    var pr = kitPricing(kit);
    var itemsHTML = kit.items.map(function (it) {
      var p = getProduct(it.id);
      if (!p) return '';
      return '<li><a href="product.html?id=' + p.id + '">' + esc(p.name) + '</a><span>× ' + it.qty + '</span><b class="mono">' + money(unitPrice(p) * it.qty) + '</b></li>';
    }).join('');
    var img = '<div class="kit-card__media"><img src="' + kit.image + '" alt="' + esc(kit.name) + ' — пример объекта" loading="lazy" width="720" height="480"><span class="kit-card__badge">' + esc(kit.badge) + '</span><span class="kit-card__discount">−' + kit.discount + '%</span></div>';
    var title = opts.compact
      ? '<a href="kits.html#kit-' + kit.id + '">' + esc(kit.name) + '</a>'
      : esc(kit.name);
    var suits = opts.compact ? '' : '<div class="kit-card__suits">' + kit.suits.map(function (s) { return '<span class="chip chip--static">' + esc(s) + '</span>'; }).join('') + '</div>';
    return '<article class="kit-card' + (opts.compact ? ' kit-card--compact' : '') + (opts.highlight ? ' is-highlight' : '') + '"' + (opts.compact ? '' : ' id="kit-' + kit.id + '"') + ' data-kit="' + kit.id + '">' +
      img +
      '<div class="kit-card__body">' +
        '<h3 class="kit-card__title">' + title + '</h3>' +
        '<p class="kit-card__tagline">' + esc(kit.tagline) + '</p>' +
        (opts.compact ? '' : '<p class="kit-card__desc">' + esc(kit.description) + '</p>') +
        suits +
        '<ul class="kit-card__items">' + itemsHTML + '</ul>' +
        '<div class="kit-card__price">' +
          '<div class="kit-card__price-main"><span class="kit-card__price-label">Цена комплекта</span><b>' + money(pr.price) + '</b>' +
            '<small>розница ' + money(pr.retail) + ' · выгода ' + money(pr.saving) + '</small></div>' +
          '<button class="btn btn--primary btn--sm" type="button" data-add-kit="' + kit.id + '">' + icon('cartPlus', 'btn__icon') + '<span>В корзину комплектом</span></button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function addKitToCart(id) {
    var kit = getKit(id);
    if (!kit) return;
    var res = addItemsToCart(kit.items);
    if (!res.added) { toast('Комплект «' + kit.name + '» уже в корзине'); return; }
    toast('Комплект «' + kit.name + '» добавлен в корзину' + (res.limited ? ' (часть позиций — в пределах наличия)' : '') + '. Скидка ' + kit.discount + '% применится автоматически.');
  }

  function initKitsPage() {
    var host = document.getElementById('kitsList');
    if (!host) return;
    var hash = window.location.hash.replace('#', '').replace(/^kit-/, '');
    host.innerHTML = (DF.kits || []).map(function (k) { return kitCardHTML(k, { highlight: k.id === hash }); }).join('');
    initReveal(host);
  }

  /* ========================================================================
     Калькулятор подсветки
     ======================================================================== */

  var CALC = {
    contourPerM2: 0.045,
    l600Len: 0.6,
    accentDiv: 10,
    accentDivCombined: 18,
    floodW60Div: 15,
    floodW120Div: 30,
    reserve: 1.25,
    perGroup: 20,
    perController: 4,
    cableContour: 1.3,
    cablePoint: 6,
    coil: 10,
    minArea: 30,
    maxArea: 50000
  };
  var VOLTAGE_24 = ['focus-m12', 'beam-g48', 'liniya-l600', 'kontur-mini', 'liniya-l1200-rgbw'];
  var calcUI = { last: null };
  var calcState = { area: 600, facade: 'residential', type: 'contour' };

  function calcFindFacade(id) {
    return (DF.calc.facadeTypes.filter(function (f) { return f.id === id; })[0]) || DF.calc.facadeTypes[0];
  }
  function calcFindType(id) {
    return (DF.calc.lightTypes.filter(function (t) { return t.id === id; })[0]) || DF.calc.lightTypes[0];
  }

  /* Укрупнённый расчёт: площадь фасада, тип здания и приём освещения → состав комплекта и бюджет. */
  function calcLighting(area, facadeId, typeId) {
    area = Math.max(CALC.minArea, Math.min(CALC.maxArea, Math.round(Number(area) || 0)));
    var facade = calcFindFacade(facadeId);
    var type = calcFindType(typeId);
    var coef = facade.coef || 1;
    var isCombined = type.id === 'combined';
    var fixtures = [];
    var contourM = 0;
    var pointCount = 0;

    if (type.id === 'contour' || isCombined) {
      var needM = area * CALC.contourPerM2 * coef * (isCombined ? 0.6 : 1);
      var lCount = Math.max(1, Math.ceil(needM / CALC.l600Len));
      contourM = lCount * CALC.l600Len;
      fixtures.push({ id: 'liniya-l600', qty: lCount, note: '≈ ' + Math.round(contourM) + ' пог. м контура' });
    }
    if (type.id === 'accent' || isCombined) {
      var aCount = Math.max(1, Math.ceil(area * coef / (isCombined ? CALC.accentDivCombined : CALC.accentDiv)));
      fixtures.push({ id: 'focus-m12', qty: aCount, note: 'акцентные группы' });
      pointCount += aCount;
    }
    if (type.id === 'flood') {
      var heavy = facade.id === 'business' || facade.id === 'heritage';
      var fId = heavy ? 'focus-w120' : 'volna-w60';
      var fCount = Math.max(1, Math.ceil(area * coef / (heavy ? CALC.floodW120Div : CALC.floodW60Div)));
      fixtures.push({ id: fId, qty: fCount, note: 'равномерная заливка' });
      pointCount += fCount;
    }

    var power = 0, load24 = 0, load48 = 0, fixtureCount = 0;
    fixtures.forEach(function (f) {
      var p = getProduct(f.id);
      if (!p) return;
      var w = (p.attrs && p.attrs.power) || 0;
      fixtureCount += f.qty;
      power += w * f.qty;
      if (VOLTAGE_24.indexOf(f.id) !== -1) load24 += w * f.qty; else load48 += w * f.qty;
    });

    var items = fixtures.map(function (f) { return { id: f.id, qty: f.qty, note: f.note }; });
    var psuCount = 0;
    if (load24 > 0) {
      var n240 = Math.max(1, Math.ceil(load24 * CALC.reserve / 240));
      psuCount += n240;
      items.push({ id: 'bp-p240', qty: n240, note: '24 В · запас 25%' });
    }
    if (load48 > 0) {
      var n480 = Math.max(1, Math.ceil(load48 * CALC.reserve / 480));
      psuCount += n480;
      items.push({ id: 'bp-p480', qty: n480, note: '48 В · запас 25%' });
    }
    var groups = Math.max(1, Math.ceil(fixtureCount / CALC.perGroup));
    var controllers = Math.max(1, Math.ceil(groups / CALC.perController));
    items.push({ id: 'dmx-c4', qty: controllers, note: groups + ' ' + plural(groups, ['группа', 'группы', 'групп']) + ' управления' });

    var cableM = contourM * CALC.cableContour + pointCount * CALC.cablePoint;
    var coils = Math.max(1, Math.ceil(cableM / CALC.coil));
    items.push({ id: 'kabel-k10', qty: coils, note: '≈ ' + Math.round(cableM) + ' м трассы' });

    var total = 0, retail = 0;
    var rows = items.map(function (it) {
      var p = getProduct(it.id);
      var unit = unitPrice(p);
      total += unit * it.qty;
      retail += p.price * it.qty;
      return { id: it.id, name: p.name, spec: (p.shortSpecs || []).join(' · '), note: it.note, qty: it.qty, unit: unit, sum: unit * it.qty };
    }).filter(Boolean);

    return {
      area: area, facade: facade, type: type, coef: coef,
      items: rows,
      fixtureCount: fixtureCount, power: power, psuCount: psuCount, controllerCount: controllers,
      groups: groups, coils: coils, cableM: cableM, contourM: contourM,
      total: total, retail: retail
    };
  }

  function calcResultHTML(res) {
    var rows = res.items.map(function (it, i) {
      return '<tr><td class="mono">' + pad2(i + 1) + '</td>' +
        '<td><a href="product.html?id=' + it.id + '">' + esc(it.name) + '</a><small>' + esc(it.spec) + ' · ' + esc(it.note) + '</small></td>' +
        '<td class="mono">' + it.qty + ' шт.</td><td class="mono">' + money(it.unit) + '</td><td class="mono">' + money(it.sum) + '</td></tr>';
    }).join('');
    var tiles = [
      { label: 'Светильников', value: res.fixtureCount, unit: 'шт.' },
      { label: 'Мощность', value: res.power, unit: 'Вт' },
      { label: 'Блоков питания', value: res.psuCount, unit: 'шт.' },
      { label: 'Контроллеров DMX', value: res.controllerCount, unit: 'шт.' },
      { label: 'Кабеля К10', value: res.coils, unit: plural(res.coils, ['бухта', 'бухты', 'бухт']) },
      { label: 'Ориентировочный бюджет', value: money(res.total), unit: '', main: true }
    ].map(function (t) {
      return '<div class="calc-tile' + (t.main ? ' calc-tile--main' : '') + '"><span>' + esc(t.label) + '</span><b>' + esc(String(t.value)) + (t.unit ? ' <small>' + esc(t.unit) + '</small>' : '') + '</b></div>';
    }).join('');
    var partner = partnerInfo();
    return '<div class="calc-result__head">' +
        '<span class="eyebrow eyebrow--accent">Предварительный расчёт</span>' +
        '<h2 class="h3">' + esc(res.type.label) + ' подсветка · ' + esc(res.facade.label.toLowerCase()) + '</h2>' +
        '<p>Площадь фасада <b>' + res.area + ' м²</b> · коэффициент сложности <b>' + String(res.coef).replace('.', ',') + '</b>' + (partner ? ' · применён партнёрский прайс −' + partner.discount + '%' : '') + '</p>' +
      '</div>' +
      '<div class="calc-tiles">' + tiles + '</div>' +
      '<div class="table-scroll"><table class="calc-table">' +
        '<thead><tr><th>№</th><th>Позиция</th><th>Кол-во</th><th>Цена</th><th>Сумма</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
        '<tfoot><tr><td colspan="4">Итого по комплекту' + (partner ? ' (розница ' + money(res.retail) + ')' : '') + '</td><td class="mono">' + money(res.total) + '</td></tr></tfoot>' +
      '</table></div>' +
      '<div class="calc-actions">' +
        '<button class="btn btn--primary" type="button" data-calc-add>' + icon('cartPlus', 'btn__icon') + 'Добавить комплект в корзину</button>' +
        '<button class="btn btn--outline" type="button" data-calc-send>' + icon('chat', 'btn__icon') + 'Отправить расчёт инженеру</button>' +
        '<button class="btn btn--outline" type="button" data-calc-pdf>' + icon('download', 'btn__icon') + 'Скачать расчёт PDF</button>' +
      '</div>' +
      '<p class="calc-note">Расчёт укрупнённый, точность ±15%: он не учитывает архитектурные детали, высоту установки и конкретные условия объекта. В стоимость не входят монтаж, проектирование и доставка. Точную спецификацию инженер подготовит после осмотра фасада или по вашим чертежам.</p>';
  }

  function calcSummaryText(res) {
    return [
      'Расчёт подсветки: площадь фасада ' + res.area + ' м², тип здания — ' + res.facade.label.toLowerCase() + ', приём — ' + res.type.label.toLowerCase() + '.',
      'Светильников: ' + res.fixtureCount + ' шт., суммарная мощность ' + res.power + ' Вт, блоков питания: ' + res.psuCount + ' шт., контроллеров: ' + res.controllerCount + ' шт., кабеля К10: ' + res.coils + ' бухт.',
      'Состав: ' + res.items.map(function (it) { return it.name + ' × ' + it.qty; }).join(', ') + '.',
      'Ориентировочный бюджет: ' + money(res.total) + '. Прошу уточнить расчёт для моего объекта.'
    ].join('\n');
  }

  /* Число с разрядами и запятой: 19710 → «19 710», 1.08 → «1,08». */
  function fmtNum(value, decimals) {
    var n = Number(value) || 0;
    var parts = n.toFixed(decimals || 0).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return parts.join(',');
  }

  /* Окупаемость LED: комплект из расчёта против старых ламп той же численности. */
  function paybackCalc(res, oldW, hours, tariff) {
    var n = res ? res.fixtureCount || 0 : 0;
    var h = Math.max(1, Math.min(24, Number(hours) || 8));
    var t = Math.max(0.5, Math.min(50, Number(tariff) || 6.5));
    var w = Math.max(1, Number(oldW) || 150);
    var ledKw = res ? (res.power * 1.1) / 1000 : 0;
    var oldKw = (n * w) / 1000;
    var oldKwh = oldKw * h * 365;
    var ledKwh = ledKw * h * 365;
    var saveKwh = oldKwh - ledKwh;
    var saveMoney = Math.max(0, saveKwh * t);
    var invest = res ? res.total : 0;
    return {
      n: n, oldW: w, hours: h, tariff: t,
      ledKw: ledKw, oldKw: oldKw, oldKwh: oldKwh, ledKwh: ledKwh,
      saveKwh: saveKwh, saveMoney: saveMoney, invest: invest,
      years: saveMoney > 0 ? invest / saveMoney : 0
    };
  }

  var paybackState = { oldW: 150, hours: 8, tariff: 6.5 };

  function renderPayback(res) {
    var host = document.getElementById('pbResult');
    if (!host) return;
    if (!res) { host.innerHTML = ''; return; }
    var p = paybackCalc(res, paybackState.oldW, paybackState.hours, paybackState.tariff);
    var maxKwh = Math.max(p.oldKwh, p.ledKwh, 1);
    var oldPct = Math.max(2, Math.round(p.oldKwh / maxKwh * 100));
    var ledPct = Math.max(2, Math.round(p.ledKwh / maxKwh * 100));
    var hasSave = p.saveKwh > 0 && p.saveMoney > 0;
    var yearsTxt = hasSave ? fmtNum(p.years, 1) : '—';
    var tile = function (label, value, unit, main) {
      return '<div class="calc-tile' + (main ? ' calc-tile--main' : '') + '"><span>' + esc(label) + '</span><b>' + esc(String(value)) + (unit ? ' <small>' + esc(unit) + '</small>' : '') + '</b></div>';
    };
    var bars = '<div class="pb-bars">' +
      '<div class="pb-bar pb-bar--old"><div class="pb-bar__head"><span>Старый свет · ' + p.n + ' × ' + p.oldW + ' Вт</span><b>' + fmtNum(p.oldKwh, 0) + ' кВт·ч/год</b></div><div class="pb-bar__track"><div class="pb-bar__fill" style="width:' + oldPct + '%"></div></div></div>' +
      '<div class="pb-bar pb-bar--led"><div class="pb-bar__head"><span>LED-комплект из расчёта</span><b>' + fmtNum(p.ledKwh, 0) + ' кВт·ч/год</b></div><div class="pb-bar__track"><div class="pb-bar__fill" style="width:' + ledPct + '%"></div></div></div>' +
      '</div>';
    host.innerHTML = '<div class="calc-result__head">' +
        '<span class="eyebrow eyebrow--accent">Расчёт окупаемости</span>' +
        '<h3 class="h3">Экономия против старого света</h3>' +
        '<p>Комплект из расчёта: <b>' + p.n + ' шт. · ' + fmtNum(p.ledKw, 2) + ' кВт</b> · старые светильники: <b>' + p.n + ' × ' + p.oldW + ' Вт = ' + fmtNum(p.oldKw, 2) + ' кВт</b> · режим <b>' + p.hours + ' ч/сутки</b></p>' +
      '</div>' +
      bars +
      '<div class="calc-tiles">' +
        tile('Потребление старого света', fmtNum(p.oldKwh, 0), 'кВт·ч/год') +
        tile('Потребление LED', fmtNum(p.ledKwh, 0), 'кВт·ч/год') +
        tile('Экономия в год', money(p.saveMoney), '') +
        tile('Окупаемость по стоимости оборудования', yearsTxt, hasSave ? 'года' : 'экономии нет', true) +
      '</div>' +
      (hasSave ? '' : '<p class="calc-note">При таком сравнении LED-комплект не экономит энергию: выберите более мощный старый светильник — например, галоген или МГЛ 150–250 Вт.</p>');
  }

  function initPayback() {
    var oldSel = document.getElementById('pbOld');
    var hoursInput = document.getElementById('pbHours');
    var hoursRange = document.getElementById('pbHoursRange');
    var tariffInput = document.getElementById('pbTariff');
    if (!oldSel) return;
    var refresh = function () { renderPayback(calcUI.last); };
    oldSel.addEventListener('change', function () {
      paybackState.oldW = parseInt(oldSel.value, 10) || 150;
      refresh();
    });
    var setHours = function (value, fromRange) {
      var n = parseInt(value, 10);
      if (isNaN(n)) return;
      n = Math.max(1, Math.min(24, n));
      paybackState.hours = n;
      if (hoursRange) hoursRange.value = n;
      if (hoursInput && !fromRange) hoursInput.value = n;
      refresh();
    };
    if (hoursRange) hoursRange.addEventListener('input', function () { setHours(hoursRange.value, true); if (hoursInput) hoursInput.value = paybackState.hours; });
    if (hoursInput) {
      hoursInput.addEventListener('input', function () { setHours(hoursInput.value, false); });
      hoursInput.addEventListener('change', function () { hoursInput.value = paybackState.hours; });
    }
    if (tariffInput) {
      var setTariff = function (commit) {
        var v = parseFloat(String(tariffInput.value).replace(',', '.'));
        if (isNaN(v)) return;
        paybackState.tariff = Math.max(0.5, Math.min(50, v));
        if (commit) tariffInput.value = String(paybackState.tariff).replace('.', ',');
        refresh();
      };
      tariffInput.addEventListener('input', function () { setTariff(false); });
      tariffInput.addEventListener('change', function () { setTariff(true); });
    }
  }

  function calcPdfUrl() {
    var res = calcUI.last;
    if (!res) return '';
    var params = new URLSearchParams();
    params.set('calc', '1');
    params.set('area', String(res.area));
    params.set('facade', res.facade.id);
    params.set('type', res.type.id);
    params.set('old', String(paybackState.oldW));
    params.set('hours', String(paybackState.hours));
    params.set('tariff', String(paybackState.tariff));
    params.set('print', '1');
    return 'offer.html?' + params.toString();
  }

  function openCalcPdf() {
    var url = calcPdfUrl();
    if (!url) return;
    window.location.href = url;
  }

  function addCalcToCart() {
    var res = calcUI.last;
    if (!res) return;
    var out = addItemsToCart(res.items.map(function (it) { return { id: it.id, qty: it.qty }; }));
    if (!out.added) { toast('Позиции расчёта уже в корзине'); return; }
    toast('Расчёт добавлен в корзину: ' + res.items.length + ' ' + plural(res.items.length, ['позиция', 'позиции', 'позиций']));
  }

  function sendCalcToForm() {
    var res = calcUI.last;
    if (!res) return;
    var msg = document.getElementById('calcLeadMessage');
    if (msg) msg.value = calcSummaryText(res);
    var form = document.getElementById('calcLeadForm');
    if (form) {
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      var first = form.querySelector('[name="name"]');
      if (first) window.setTimeout(function () { first.focus(); }, 350);
      setFormStatus(form, 'Расчёт перенесён в поле сообщения — заполните контакты и отправьте заявку.', 'success');
    }
  }

  function initCalculatorPage() {
    var root = document.getElementById('calcRoot');
    if (!root) return;
    var areaInput = document.getElementById('calcArea');
    var areaRange = document.getElementById('calcAreaRange');
    var facadeSel = document.getElementById('calcFacade');
    var typesHost = document.getElementById('calcTypes');
    var resultHost = document.getElementById('calcResult');
    if (!areaInput || !typesHost || !resultHost) return;

    calcState.facade = calcFindFacade(qsParam('facade')).id;
    calcState.type = calcFindType(qsParam('type')).id;
    var areaParam = parseInt(qsParam('area'), 10);
    calcState.area = areaParam ? Math.max(CALC.minArea, Math.min(CALC.maxArea, areaParam)) : 600;

    if (facadeSel) {
      facadeSel.innerHTML = DF.calc.facadeTypes.map(function (f) {
        return '<option value="' + f.id + '">' + esc(f.label) + ' — ' + esc(f.hint) + '</option>';
      }).join('');
      facadeSel.value = calcState.facade;
    }
    typesHost.innerHTML = DF.calc.lightTypes.map(function (t) {
      return '<label class="radio-card"><input type="radio" name="calcType" value="' + t.id + '"' + (t.id === calcState.type ? ' checked' : '') + '><b>' + esc(t.label) + '</b><small>' + esc(t.hint) + '</small></label>';
    }).join('');

    var syncInputs = function () {
      areaInput.value = calcState.area;
      if (areaRange) areaRange.value = Math.min(20000, calcState.area);
    };
    var recalc = function () {
      calcUI.last = calcLighting(calcState.area, calcState.facade, calcState.type);
      resultHost.innerHTML = calcResultHTML(calcUI.last);
      renderPayback(calcUI.last);
    };
    var setArea = function (value) {
      var n = parseInt(value, 10);
      if (isNaN(n)) return;
      calcState.area = Math.max(CALC.minArea, Math.min(CALC.maxArea, n));
      recalc();
    };

    syncInputs();
    recalc();

    areaInput.addEventListener('input', function () {
      var n = parseInt(areaInput.value, 10);
      if (isNaN(n)) return;
      calcState.area = Math.max(CALC.minArea, Math.min(CALC.maxArea, n));
      if (areaRange) areaRange.value = Math.min(20000, calcState.area);
      recalc();
    });
    areaInput.addEventListener('change', function () { setArea(areaInput.value); syncInputs(); });
    if (areaRange) {
      areaRange.addEventListener('input', function () {
        calcState.area = parseInt(areaRange.value, 10) || CALC.minArea;
        areaInput.value = calcState.area;
        recalc();
      });
    }
    if (facadeSel) {
      facadeSel.addEventListener('change', function () {
        calcState.facade = calcFindFacade(facadeSel.value).id;
        recalc();
      });
    }
    typesHost.addEventListener('change', function (e) {
      if (e.target && e.target.name === 'calcType') {
        calcState.type = calcFindType(e.target.value).id;
        recalc();
      }
    });
    bindLeadForm(document.getElementById('calcLeadForm'), 'Калькулятор подсветки');
    initPayback();
  }

  /* ========================================================================
     Интерактивная схема типов подсветки
     ======================================================================== */

  var lightTypeState = { active: 'flood' };

  function lightTypeById(id) {
    return (DF.lightTypes || []).filter(function (t) { return t.id === id; })[0] || null;
  }

  function facadeSvg() {
    return '<svg class="lt-svg" data-active="' + lightTypeState.active + '" viewBox="0 0 640 420" role="img" aria-label="Схема фасада здания: заливка, контур и акцент">' +
      '<defs>' +
        '<linearGradient id="ltFloodGrad" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#e07a45" stop-opacity=".85"/><stop offset=".5" stop-color="#e07a45" stop-opacity=".32"/><stop offset="1" stop-color="#e07a45" stop-opacity="0"/></linearGradient>' +
        '<linearGradient id="ltBeamGrad" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#f4a87d" stop-opacity=".95"/><stop offset="1" stop-color="#e07a45" stop-opacity="0"/></linearGradient>' +
        '<radialGradient id="ltGlowGrad"><stop offset="0" stop-color="#ffe9dd" stop-opacity="1"/><stop offset=".35" stop-color="#e07a45" stop-opacity=".7"/><stop offset="1" stop-color="#e07a45" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<line x1="30" y1="366" x2="610" y2="366" stroke="currentColor" stroke-opacity=".35" stroke-width="1"/>' +
      '<g fill="none" stroke="currentColor" stroke-opacity=".45" stroke-width="1.3" stroke-linejoin="round">' +
        '<path d="M196 366V92h248v274"/><path d="M176 92h288"/>' +
        '<path d="M210 112h44v52h-44zM298 112h44v52h-44zM386 112h44v52h-44z"/>' +
        '<path d="M210 190h44v52h-44zM298 190h44v52h-44zM386 190h44v52h-44z"/>' +
        '<path d="M210 268h44v52h-44zM386 268h44v52h-44z"/><path d="M298 286h44v80h-44z"/>' +
        '<path d="M96 366v-58h448v58"/><path d="M96 308h448"/>' +
        '<path d="M132 308v58M180 308v58M460 308v58M508 308v58"/>' +
        '<path d="M50 366v-32h46v32M544 366v-32h46v32"/>' +
      '</g>' +
      '<g data-layer="flood">' +
        '<rect x="196" y="92" width="248" height="274" fill="url(#ltFloodGrad)"/>' +
        '<rect x="96" y="308" width="448" height="58" fill="url(#ltFloodGrad)"/>' +
        '<g fill="url(#ltGlowGrad)" opacity=".85"><ellipse cx="120" cy="356" rx="44" ry="12"/><ellipse cx="220" cy="356" rx="44" ry="12"/><ellipse cx="320" cy="356" rx="44" ry="12"/><ellipse cx="420" cy="356" rx="44" ry="12"/><ellipse cx="520" cy="356" rx="44" ry="12"/></g>' +
        '<g fill="#ffd8c4"><circle cx="120" cy="362" r="3.5"/><circle cx="220" cy="362" r="3.5"/><circle cx="320" cy="362" r="3.5"/><circle cx="420" cy="362" r="3.5"/><circle cx="520" cy="362" r="3.5"/></g>' +
      '</g>' +
      '<g data-layer="contour" fill="none" stroke="#e07a45" stroke-opacity=".3" stroke-width="9" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M176 92h288M196 92v274M444 92v274M96 308h448M96 308v58M544 308v58M50 334h46M544 334h46M298 366v-80M342 366v-80"/>' +
      '</g>' +
      '<g data-layer="contour" fill="none" stroke="#e07a45" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M176 92h288M196 92v274M444 92v274M96 308h448M96 308v58M544 308v58M50 334h46M544 334h46M298 366v-80M342 366v-80"/>' +
      '</g>' +
      '<g data-layer="accent">' +
        '<g fill="url(#ltBeamGrad)"><path d="M132 362 L120 308 L138 308 Z"/><path d="M180 362 L168 308 L186 308 Z"/><path d="M460 362 L448 308 L466 308 Z"/><path d="M508 362 L496 308 L514 308 Z"/></g>' +
        '<g fill="url(#ltBeamGrad)" opacity=".85"><path d="M238 362 L226 92 L260 92 Z"/><path d="M384 362 L372 92 L406 92 Z"/></g>' +
        '<g fill="url(#ltGlowGrad)"><circle cx="129" cy="306" r="17"/><circle cx="177" cy="306" r="17"/><circle cx="457" cy="306" r="17"/><circle cx="505" cy="306" r="17"/><circle cx="243" cy="94" r="22"/><circle cx="389" cy="94" r="22"/></g>' +
      '</g>' +
    '</svg>';
  }

  function lightTypesHTML() {
    var types = DF.lightTypes || [];
    var active = lightTypeById(lightTypeState.active) || types[0];
    var tabs = types.map(function (t) {
      var on = active && t.id === active.id;
      return '<button class="lt-tab' + (on ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" data-light-type="' + t.id + '"><span class="lt-tab__dot" aria-hidden="true"></span>' + esc(t.label) + '</button>';
    }).join('');
    var panels = types.map(function (t) {
      var products = (t.products || []).map(getProduct).filter(Boolean).map(function (p) {
        return '<a class="lt-product" href="product.html?id=' + p.id + '"><img src="' + p.image + '" alt="" width="56" height="42"><span><b>' + esc(p.name) + '</b><small>' + esc((p.shortSpecs || []).join(' · ')) + '</small></span><em class="mono">' + money(unitPrice(p)) + '</em></a>';
      }).join('');
      return '<div class="lt-panel' + (active && t.id === active.id ? ' is-active' : '') + '" data-lt-panel="' + t.id + '" role="tabpanel">' +
        '<span class="lt-panel__tag">' + esc(t.tagline) + '</span>' +
        '<h3 class="lt-panel__title">' + esc(t.label) + '</h3>' +
        '<p class="lt-panel__text">' + esc(t.text) + '</p>' +
        '<div class="lt-panel__cols">' +
          '<div><span class="lt-panel__label">Где уместно</span><ul class="lt-list">' + t.where.map(function (w) { return '<li>' + icon('check') + '<span>' + esc(w) + '</span></li>'; }).join('') + '</ul></div>' +
          '<div><span class="lt-panel__label">Норма расчёта</span><b class="lt-panel__norm">' + esc(t.norm) + '</b>' +
            '<span class="lt-panel__label lt-panel__label--gap">Оборудование</span><div class="lt-products">' + products + '</div></div>' +
        '</div>' +
        '<div class="lt-panel__actions">' +
          '<a class="btn btn--primary btn--sm" href="calculator.html?type=' + t.id + '">Рассчитать на свой фасад ' + icon('arrowUpRight', 'btn__icon') + '</a>' +
          '<a class="btn btn--outline btn--sm" href="tryon.html?type=' + t.id + '">Примерить на фото</a>' +
          '<a class="btn btn--outline btn--sm" href="catalog.html">Оборудование в каталоге</a>' +
        '</div>' +
      '</div>';
    }).join('');
    return '<div class="lt-tabs" role="tablist" aria-label="Типы подсветки">' + tabs + '</div>' +
      '<div class="lt-stage">' +
        '<div class="lt-stage__scheme">' + facadeSvg() + '<span class="lt-stage__caption mono">Схема фасада · активный тип: <b id="ltActiveLabel">' + esc(active ? active.label : '') + '</b></span></div>' +
        '<div class="lt-stage__panel">' + panels + '</div>' +
      '</div>';
  }

  function setLightType(id) {
    var t = lightTypeById(id);
    if (!t) return;
    lightTypeState.active = t.id;
    var host = document.getElementById('lightTypes');
    if (!host) return;
    $$('[data-light-type]', host).forEach(function (b) {
      var on = b.getAttribute('data-light-type') === t.id;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('[data-lt-panel]', host).forEach(function (p) { p.classList.toggle('is-active', p.getAttribute('data-lt-panel') === t.id); });
    var svg = host.querySelector('.lt-svg');
    if (svg) svg.setAttribute('data-active', t.id);
    var lbl = document.getElementById('ltActiveLabel');
    if (lbl) lbl.textContent = t.label;
  }

  function initLightTypes() {
    var host = document.getElementById('lightTypes');
    if (!host) return;
    host.innerHTML = lightTypesHTML();
  }

  /* ========================================================================
     Примерка подсветки на фото фасада
     ======================================================================== */

  var TRY_DEMO = {
    src: 'assets/img/tryon/mechet-magas-evening.jpg',
    mask: 'assets/img/tryon/mechet-magas-mask.png',
    label: 'Пример: соборная мечеть «Магас» · вечер'
  };
  var TRY_TEMPS = [
    { k: 2700, rgb: [255, 176, 107], hint: '2700K — тёплый белый: исторические здания, камень, дерево, классическая архитектура.' },
    { k: 3000, rgb: [255, 205, 150], hint: '3000K — тёплый нейтральный: универсальный свет для жилых и общественных зданий.' },
    { k: 4000, rgb: [255, 236, 214], hint: '4000K — нейтральный белый: стекло, бетон, металл, современные бизнес-центры.' }
  ];
  var TRY_W = 1200, TRY_H = 750;
  var TRY_MODEL_URL = 'assets/models/u2netp.onnx';
  var TRY_ORT_URL = 'assets/models/ort/ort.wasm.min.js';
  var TRY_ORT_PATH = 'assets/models/ort/';
  /* Как светильник работает на фасаде: mounting — способ установки и характер потока.
     flood: spread — расширение луча (полуширина на единицу высоты), reach — высота потока
            в долях кадра, gapK — шаг расстановки в долях высоты фасада;
     accent: spread — полуширина узкого луча, reach — дальность;
     contour: bar — длина линейного светильника в долях ширины кадра. */
  var TRY_GEAR = {
    'volna-w60': { mode: 'flood', spread: 0.46, reach: 0.68, gapK: 1.25 },
    'focus-w120': { mode: 'flood', spread: 0.60, reach: 0.92, gapK: 1.8 },
    'focus-m12': { mode: 'accent', spread: 0.075, reach: 0.90 },
    'beam-g48': { mode: 'accent', spread: 0.140, reach: 1.00 },
    'kontur-mini': { mode: 'contour', bar: 0.018 },
    'liniya-l600': { mode: 'contour', bar: 0.032 },
    'liniya-l1200-rgbw': { mode: 'contour', bar: 0.060 }
  };
  var TRY_MODE_HINT = {
    flood: 'Прожекторы ставятся у основания фасада и светят вверх.',
    accent: 'По прожектору у основания каждой башни и выступа, узкий луч вверх.',
    contour: 'Линейные светильники по карнизам и верхнему контуру здания.'
  };
  var tryState = {
    type: 'flood', product: '', temp: 0, bright: 70, on: true,
    canvas: null, base: null, mask: null, maskInfo: null, edges: null, plan: null,
    token: 0, session: null, sessionPromise: null, ortPromise: null
  };

  function tryCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function tryCoverRect(iw, ih, W, H) {
    var s = Math.max(W / iw, H / ih);
    var dw = iw * s, dh = ih * s;
    return { x: (W - dw) / 2, y: (H - dh) / 2, w: dw, h: dh };
  }

  function tryDrawCover(ctx, img, W, H) {
    var iw = img.naturalWidth || img.width || 1;
    var ih = img.naturalHeight || img.height || 1;
    var r = tryCoverRect(iw, ih, W, H);
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
  }

  function tryClamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function trySmooth(t) { t = tryClamp(t, 0, 1); return t * t * (3 - 2 * t); }

  /* --- анализ маски здания: линия основания, верхний профиль, «пики» --- */
  function tryAnalyzeMask(maskCanvas) {
    var W = maskCanvas.width, H = maskCanvas.height;
    var data = maskCanvas.getContext('2d').getImageData(0, 0, W, H).data;
    var alpha = new Uint8ClampedArray(W * H);
    for (var i = 0; i < W * H; i++) alpha[i] = data[i * 4 + 3];
    var baseY = new Int16Array(W), topY = new Int16Array(W);
    var xMin = W, xMax = -1;
    for (var x = 0; x < W; x++) {
      var by = -1, ty = -1, y;
      for (y = H - 1; y >= 0; y--) { if (alpha[y * W + x] > 128) { by = y; break; } }
      for (y = 0; y < H; y++) { if (alpha[y * W + x] > 128) { ty = y; break; } }
      baseY[x] = by; topY[x] = ty;
      if (by >= 0) { if (x < xMin) xMin = x; if (x > xMax) xMax = x; }
    }
    if (xMax < 0) return null;
    var last = -1;
    for (x = 0; x < W; x++) { if (baseY[x] >= 0) last = baseY[x]; else if (last >= 0) baseY[x] = last; }
    last = -1;
    for (x = W - 1; x >= 0; x--) { if (baseY[x] >= 0) last = baseY[x]; else if (last >= 0) baseY[x] = last; }
    var fallback = Math.round(H * 0.9);
    for (x = 0; x < W; x++) if (baseY[x] < 0) baseY[x] = fallback;
    var m = new Float32Array(W * H);
    for (var j = 0; j < W * H; j++) m[j] = alpha[j] / 255;
    // сглаженный верхний профиль: min-фильтр по окну
    var tprof = new Int32Array(W), tsm = new Int32Array(W);
    var roofline = [];
    for (x = 0; x < W; x++) {
      tprof[x] = topY[x] >= 0 ? topY[x] : H;
      if (topY[x] >= 0) roofline.push(topY[x]);
    }
    var hr = Math.max(8, Math.round(W * 0.021));
    for (x = 0; x < W; x++) {
      var mn = H;
      for (var k = Math.max(0, x - hr); k <= Math.min(W - 1, x + hr); k++) if (tprof[k] < mn) mn = tprof[k];
      tsm[x] = mn;
    }
    roofline.sort(function (p, q) { return p - q; });
    var medianTop = roofline.length ? roofline[Math.floor(roofline.length / 2)] : H;
    var peaks = tryFindPeaks(tsm, tprof, medianTop, xMin, xMax, W, H);
    var axes = [];
    for (var pk = 0; pk < peaks.length; pk++) {
      var ptop = tsm[peaks[pk]] < H ? tsm[peaks[pk]] : topY[peaks[pk]];
      axes.push(tryTowerAxis(alpha, baseY, peaks[pk], ptop, W, H));
    }
    return {
      alpha: alpha, m: m, baseY: baseY, topY: topY, tsm: tsm, tprof: tprof,
      xMin: xMin, xMax: xMax, medianTop: medianTop,
      peaks: peaks, axes: axes, w: W, h: H, full: false
    };
  }

  /* Ось башни: тянем силуэт вниз от вершины, пока он остаётся узким (ствол башни),
     затем продлеваем ось до линии основания. Из-за перспективы высокие башни
     наклонены, поэтому прожектор встаёт к подножию, а луч идёт вдоль ствола. */
  function tryTowerAxis(alpha, baseY, px, top, W, H) {
    var samples = [];
    var cx = px, wide = Math.round(W * 0.115);
    var y0 = Math.max(0, Math.round(top));
    for (var y = y0; y < H; y += 4) {
      var hit = -1;
      for (var d = 0; d <= 40; d++) {
        var xa = cx - d, xb = cx + d;
        if (xa >= 0 && alpha[y * W + xa] > 128) { hit = xa; break; }
        if (xb < W && alpha[y * W + xb] > 128) { hit = xb; break; }
      }
      if (hit < 0) continue;
      var lo = hit, hi = hit;
      while (lo > 0 && alpha[y * W + lo - 1] > 128) lo--;
      while (hi < W - 1 && alpha[y * W + hi + 1] > 128) hi++;
      if (hi - lo + 1 > wide) break;
      var c = (lo + hi) / 2;
      samples.push([y, c]);
      cx = Math.round(c);
    }
    if (samples.length < 4) return null;
    var n = samples.length, sy = 0, sx = 0, syy = 0, sxy = 0;
    for (var i = 0; i < n; i++) {
      var yy = samples[i][0], xx = samples[i][1];
      sy += yy; sx += xx; syy += yy * yy; sxy += xx * yy;
    }
    var den = n * syy - sy * sy;
    if (!den) return null;
    var a = (n * sxy - sy * sx) / den;
    var b = (sx - a * sy) / n;
    if (Math.abs(a) > 0.6) return null;
    var yb = baseY[tryClamp(Math.round(px), 0, W - 1)];
    if (yb <= 0) return null;
    var bx = a * yb + b;
    for (var k = 0; k < 2; k++) {
      var bxi = tryClamp(Math.round(bx), 0, W - 1);
      if (baseY[bxi] <= 0) break;
      yb = baseY[bxi];
      bx = a * yb + b;
    }
    var baseX = Math.round(bx);
    if (baseX < 0 || baseX >= W || baseY[baseX] <= 0) return null;
    return { x: px, top: top, baseX: baseX, baseY: baseY[baseX] };
  }

  function tryFindPeaks(tsm, tprof, medianTop, xMin, xMax, W, H) {
    var r = Math.max(8, Math.round(W * 0.021));
    var win = r * 2;
    var cand = [];
    for (var x = 1; x < W - 1; x++) {
      var isMin = true;
      for (var k = Math.max(0, x - win); k <= Math.min(W - 1, x + win); k++) if (tsm[k] < tsm[x]) { isMin = false; break; }
      if (!isMin || tsm[x - 1] === tsm[x]) continue;
      var xe = x;
      while (xe + 1 < W && xe - x < win && tsm[xe + 1] === tsm[x]) xe++;
      cand.push(Math.round((x + xe) / 2));
    }
    var valley = Math.max(20, Math.round(W * 0.068));
    var spacing = Math.max(24, Math.round(W * 0.047));
    var edge = Math.max(4, Math.round(r * 0.4));
    var chosen = [];
    for (var i = 0; i < cand.length; i++) {
      var cx = cand[i];
      if (tsm[cx] > medianTop - H * 0.018) continue;
      var lv = 0, rv = 0;
      for (k = Math.max(0, cx - valley); k < cx - edge; k++) if (tprof[k] < H && tprof[k] > lv) lv = tprof[k];
      for (k = cx + edge + 1; k <= Math.min(W - 1, cx + valley); k++) if (tprof[k] < H && tprof[k] > rv) rv = tprof[k];
      if (Math.min(lv, rv) - tsm[cx] < H * 0.028) continue;
      if (chosen.length && cx - chosen[chosen.length - 1] < spacing) {
        if (tsm[cx] < tsm[chosen[chosen.length - 1]]) chosen[chosen.length - 1] = cx;
      } else chosen.push(cx);
    }
    if (chosen.length < 3) {
      chosen = [];
      for (var j = 0; j < 5; j++) chosen.push(Math.round(xMin + (j + 0.5) * (xMax - xMin) / 5));
    }
    return chosen.slice(0, 6);
  }

  function tryFullInfo(W, H) {
    var baseY = new Int16Array(W), topY = new Int16Array(W);
    for (var x = 0; x < W; x++) { baseY[x] = H - 1; topY[x] = 0; }
    var peaks = [];
    for (var k = 0; k < 5; k++) peaks.push(Math.round((k + 0.5) * W / 5));
    return { alpha: null, baseY: baseY, topY: topY, xMin: 0, xMax: W - 1, peaks: peaks, w: W, h: H, full: true };
  }

  /* --- оборудование: список приборов для приёма и выбранный прибор --- */
  function tryTypeProducts(t) {
    return ((t && t.products) || []).map(getProduct).filter(Boolean);
  }

  function tryCurrentProduct(t) {
    t = t || lightTypeById(tryState.type) || (DF.lightTypes || [])[0];
    var list = tryTypeProducts(t);
    for (var i = 0; i < list.length; i++) if (list[i].id === tryState.product) return list[i];
    return list[0] || null;
  }

  /* --- расстановка светильников: где их поставить для наилучшего освещения ---
     Заливка: прожекторы у основания фасада (шаг — по высоте фасада и оптике прибора)
     плюс по прибору у основания каждой башни/выступа.
     Акцент: по узкому прожектору у основания каждой башни/выступа, луч вверх.
     Контур: линейные светильники по пологим участкам верхнего силуэта (карнизы). */
  function tryPlanFixtures(info, type, product) {
    var W = info.w, H = info.h, baseY = info.baseY;
    var pid = product && product.id;
    var gear = TRY_GEAR[pid] || TRY_GEAR[type === 'contour' ? 'liniya-l600' : (type === 'accent' ? 'focus-m12' : 'volna-w60')];
    var plan = { kind: gear.mode, gear: gear, productId: pid || '', spots: [], bars: [] };
    var xMin = Math.max(0, info.xMin), xMax = Math.min(W - 1, info.xMax);
    var x, y, k;
    if (xMax - xMin < 8) return plan;

    if (gear.mode === 'contour') {
      var tsm = info.tsm;
      if (!tsm) return plan;
      var len = Math.max(10, Math.round(gear.bar * W));
      var step = len * 1.45;
      var acc = step * 0.55;
      for (x = xMin + 2; x + len <= xMax; x++) {
        y = tsm[x];
        var y2 = tsm[x + len];
        if (y >= H || y2 >= H || y < 0) continue;
        if (baseY[x] <= 0) continue;
        // только пологие участки силуэта — карнизы, парапеты, скаты; стороны башен пропускаем
        if (Math.abs(y2 - y) / len > 0.32) continue;
        if (Math.abs(tsm[Math.min(W - 1, x + 2)] - tsm[Math.max(0, x - 2)]) > 5) continue;
        acc += 1;
        if (acc >= step) {
          acc = 0;
          plan.bars.push({ x0: x + 1, y0: y + 1, x1: x + len - 1, y1: y2 + 1 });
        }
      }
      return plan;
    }

    var picks = [];
    var peaks = info.peaks || [];
    var axes = info.axes || [];
    if (gear.mode === 'accent') {
      for (k = 0; k < peaks.length; k++) {
        var ax = axes[k] || null;
        x = ax ? ax.baseX : peaks[k];
        if (x >= 0 && x < W && baseY[x] > 0) {
          // основание башни + точка прицеливания (вершина) для луча вдоль ствола
          picks.push({ x: x, peak: true, ax: ax ? ax.x : null, ay: ax ? ax.top : null });
        }
      }
      if (!picks.length) {
        for (k = 0; k < 3; k++) picks.push({ x: Math.round(xMin + (k + 0.5) * (xMax - xMin) / 3), peak: false, ax: null, ay: null });
      }
      picks.sort(function (a, b) { return a.x - b.x; });
      var aded = [], agap = Math.max(10, Math.round(W * 0.025));
      for (k = 0; k < picks.length; k++) {
        if (aded.length && picks[k].x - aded[aded.length - 1].x < agap) continue;
        aded.push(picks[k]);
      }
      picks = aded;
    } else {
      // медианная высота фасада по колонкам здания
      var hs = [];
      for (x = xMin; x <= xMax; x++) {
        var by = baseY[x];
        if (by <= 0) continue;
        var tp = (info.tprof && info.tprof[x] < H) ? info.tprof[x] : by;
        var hh = by - tp;
        if (hh > H * 0.04) hs.push(hh);
      }
      hs.sort(function (a, b) { return a - b; });
      var hMed = hs.length ? hs[Math.floor(hs.length / 2)] : H * 0.35;
      var spacing = tryClamp(gear.spread * hMed * gear.gapK, W * 0.04, W * 0.2);
      var width = xMax - xMin;
      var n = Math.max(3, Math.round(width / spacing));
      for (k = 0; k < n; k++) picks.push({ x: Math.round(xMin + (k + 0.5) * width / n), peak: false });
      // прожекторы у основания башен и выступов — приоритетнее равномерной сетки
      for (k = 0; k < peaks.length; k++) {
        var fax = axes[k] || null;
        x = fax ? fax.baseX : peaks[k];
        if (x >= 0 && x < W && baseY[x] > 0) picks.push({ x: x, peak: true });
      }
      picks.sort(function (a, b) { return a.x - b.x; });
      var minGap = Math.max(8, spacing * 0.42);
      var ded = [];
      for (k = 0; k < picks.length; k++) {
        var cur = picks[k];
        if (ded.length && cur.x - ded[ded.length - 1].x < minGap) {
          if (cur.peak && !ded[ded.length - 1].peak) ded[ded.length - 1] = cur;
          continue;
        }
        ded.push(cur);
      }
      picks = ded;
      if (picks.length > 16) {
        var thin = [], every = picks.length / 16;
        for (k = 0; k < 16; k++) thin.push(picks[Math.round(k * every)]);
        picks = thin;
      }
    }
    for (k = 0; k < picks.length; k++) {
      x = picks[k].x;
      if (baseY[x] > 0) plan.spots.push({ x: x, y: baseY[x], peak: picks[k].peak, ax: picks[k].ax != null ? picks[k].ax : null, ay: picks[k].ay != null ? picks[k].ay : null });
    }
    return plan;
  }

  /* --- вечерний вид: синие сумерки для фона, приглушённый фасад --- */
  function tryGradeEvening(baseCanvas, maskCanvas) {
    var W = baseCanvas.width, H = baseCanvas.height;
    var ctx = baseCanvas.getContext('2d');
    var img = ctx.getImageData(0, 0, W, H);
    var d = img.data;
    var alpha = null, baseY = null;
    if (maskCanvas) {
      var md = maskCanvas.getContext('2d').getImageData(0, 0, W, H).data;
      alpha = new Uint8ClampedArray(W * H);
      for (var i = 0; i < W * H; i++) alpha[i] = md[i * 4 + 3];
      baseY = new Int16Array(W);
      for (var x = 0; x < W; x++) {
        var by = -1;
        for (var y = H - 1; y >= 0; y--) { if (alpha[y * W + x] > 128) { by = y; break; } }
        baseY[x] = by;
      }
      var last = -1;
      for (x = 0; x < W; x++) { if (baseY[x] >= 0) last = baseY[x]; else if (last >= 0) baseY[x] = last; }
      last = -1;
      for (x = W - 1; x >= 0; x--) { if (baseY[x] >= 0) last = baseY[x]; else if (last >= 0) baseY[x] = last; }
      for (x = 0; x < W; x++) if (baseY[x] < 0) baseY[x] = Math.round(H * 0.9);
    }
    // если фото уже вечернее/ночное — тонируем мягче
    var sum = 0, cnt = 0;
    for (var yy = 0; yy < Math.floor(H * 0.6); yy += 6) {
      for (var xx = 0; xx < W; xx += 6) {
        var k = (yy * W + xx) * 4;
        sum += (0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2]) / 255;
        cnt++;
      }
    }
    var strength = (cnt && sum / cnt < 0.3) ? 0.45 : 1;
    var glowSigma = H * 0.102;
    var horizon = Math.round(H * 0.9);
    for (var y2 = 0; y2 < H; y2++) {
      for (x = 0; x < W; x++) {
        var idx = y2 * W + x, p = idx * 4;
        var r0 = d[p], g0 = d[p + 1], b0 = d[p + 2];
        var m = alpha ? alpha[idx] / 255 : 0;
        var dist = (baseY ? baseY[x] : horizon) - y2;
        var sr = r0 * 0.20 + 6, sg = g0 * 0.27 + 8, sb = b0 * 0.42 + 14;
        var glow = Math.exp(-(dist * dist) / (2 * glowSigma * glowSigma));
        sr += 16 * glow; sg += 22 * glow; sb += 34 * glow;
        var gr = r0 * 0.10 + 2, gg = g0 * 0.12 + 3, gb = b0 * 0.16 + 5;
        var gm = trySmooth((-dist + 4) / 14);
        var br = sr * (1 - gm) + gr * gm, bg = sg * (1 - gm) + gg * gm, bb = sb * (1 - gm) + gb * gm;
        var er = r0 * 0.70, eg = g0 * 0.74, eb = b0 * 0.84;
        var or = br * (1 - m) + er * m, og = bg * (1 - m) + eg * m, ob = bb * (1 - m) + eb * m;
        d[p] = r0 + (or - r0) * strength;
        d[p + 1] = g0 + (og - g0) * strength;
        d[p + 2] = b0 + (ob - b0) * strength;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /* --- кромки для «контура»: силуэт из маски + внутренние рёбра фасада --- */
  function tryBuildEdges(info, baseCanvas) {
    var W = info.w, H = info.h, alpha = info.alpha, baseY = info.baseY;
    var edge = new Float32Array(W * H), inner = new Float32Array(W * H);
    var x, y, i;
    if (alpha) {
      for (y = 2; y < H - 2; y++) {
        for (x = 2; x < W - 2; x++) {
          i = y * W + x;
          if (alpha[i] < 8 && alpha[i + 2] < 8 && alpha[i - 2] < 8 && alpha[i + 2 * W] < 8 && alpha[i - 2 * W] < 8) continue;
          var gx = (alpha[i + 2] + 2 * alpha[i + 1] + alpha[i + W + 2]) - (alpha[i - 2] + 2 * alpha[i - 1] + alpha[i + W - 2]);
          var gy = (alpha[i + 2 * W] + 2 * alpha[i + W] + alpha[i + 2 * W + 1]) - (alpha[i - 2 * W] + 2 * alpha[i - W] + alpha[i - 2 * W + 1]);
          var e = tryClamp(Math.sqrt(gx * gx + gy * gy) / 255 * 0.5, 0, 1);
          if (baseY[x] > 0 && y > baseY[x] - 10) e = 0;
          edge[i] = e;
        }
      }
    }
    var bd = baseCanvas.getContext('2d').getImageData(0, 0, W, H).data;
    var lum = new Float32Array(W * H);
    for (i = 0; i < W * H; i++) {
      var p = i * 4;
      lum[i] = (0.114 * bd[p + 2] + 0.587 * bd[p + 1] + 0.299 * bd[p]) / 255;
    }
    for (y = 3; y < H - 3; y++) {
      for (x = 3; x < W - 3; x++) {
        i = y * W + x;
        if (alpha && alpha[i] < 128) continue;
        var sx = -lum[i - W - 1] - 2 * lum[i - 1] - lum[i + W - 1] + lum[i - W + 1] + 2 * lum[i + 1] + lum[i + W + 1];
        var sy = -lum[i - W - 1] - 2 * lum[i - W] - lum[i - W + 1] + lum[i + W - 1] + 2 * lum[i + W] + lum[i + W + 1];
        inner[i] = trySmooth((Math.sqrt(sx * sx + sy * sy) - 0.25) / 0.5);
      }
    }
    return { edge: edge, inner: inner };
  }

  /* --- световые поля: заливка, контур, акцент (только по маске здания) --- */
  function tryBoxBlur(arr, W, H, r) {
    var t1 = new Float32Array(W * H), t2 = new Float32Array(W * H);
    var x, y, k, sum, cnt, xa, xb, ya, yb;
    for (y = 0; y < H; y++) {
      sum = 0; cnt = 0;
      for (k = -r; k <= r; k++) { sum += arr[y * W + tryClamp(k, 0, W - 1)]; cnt++; }
      for (x = 0; x < W; x++) {
        t1[y * W + x] = sum / cnt;
        xa = tryClamp(x - r, 0, W - 1); xb = tryClamp(x + r + 1, 0, W - 1);
        sum += arr[y * W + xb] - arr[y * W + xa];
      }
    }
    for (x = 0; x < W; x++) {
      sum = 0; cnt = 0;
      for (k = -r; k <= r; k++) { sum += t1[tryClamp(k, 0, H - 1) * W + x]; cnt++; }
      for (y = 0; y < H; y++) {
        t2[y * W + x] = sum / cnt;
        ya = tryClamp(y - r, 0, H - 1); yb = tryClamp(y + r + 1, 0, H - 1);
        sum += t1[yb * W + x] - t1[ya * W + x];
      }
    }
    return t2;
  }

  /* заливка: поток от каждого прожектора у основания — конус вверх, расширяющийся с высотой */
  function tryFieldFlood(W, H, info, m, plan) {
    var L = new Float32Array(W * H);
    var gear = plan.gear;
    var reach = Math.max(H * 0.25, gear.reach * H);
    var spread = gear.spread;
    var s = W / 1200;
    var spots = plan.spots;
    for (var k = 0; k < spots.length; k++) {
      var px = spots[k].x, by = spots[k].y;
      if (by <= 0) continue;
      var yTop = Math.max(0, Math.floor(by - reach * 1.5));
      for (var y = yTop; y <= by; y++) {
        var h = by - y;
        var fall = Math.pow(tryClamp(1 - h / reach, 0, 1), 1.25);
        var tail = 0.16 * Math.pow(tryClamp(1 - h / (reach * 1.5), 0, 1), 1.2);
        if (tail > fall) fall = tail;
        if (fall <= 0.002) continue;
        var hw = 7 * s + h * spread;
        var span = Math.ceil(hw * 2.2);
        var x0 = Math.max(0, px - span), x1 = Math.min(W - 1, px + span);
        for (var x = x0; x <= x1; x++) {
          var i = y * W + x;
          if (m && m[i] < 0.01) continue;
          var dx = (x - px) / hw;
          var v = Math.exp(-dx * dx * 1.7) * fall;
          // яркое ядро потока у линзы
          if (h < H * 0.16) v += 0.28 * Math.exp(-dx * dx * 3.5) * Math.pow(1 - h / (H * 0.16), 2);
          // соседние потоки складываются мягко — фасад освещён ровно, без провалов
          if (v > 0.004) L[i] = 1 - (1 - L[i]) * (1 - tryClamp(v, 0, 1));
        }
      }
    }
    return L;
  }

  function tryFieldContour(W, H, info) {
    if (!tryState.edges) tryState.edges = tryBuildEdges(info, tryState.base);
    var e = tryState.edges;
    var s = W / 1920;
    var glow1 = tryBoxBlur(e.edge, W, H, Math.max(1, Math.round(18 * s)));
    var glow2 = tryBoxBlur(e.edge, W, H, Math.max(1, Math.round(6 * s)));
    var glowIn = tryBoxBlur(e.inner, W, H, Math.max(1, Math.round(2 * s)));
    var L = new Float32Array(W * H);
    for (var i = 0; i < W * H; i++) {
      L[i] = tryClamp(e.edge[i] * 0.95 + glow1[i] * 1.6 + glow2[i] * 1.1 + e.inner[i] * 0.32 + glowIn[i] * 0.18, 0, 1.2);
    }
    return L;
  }

  /* акцент: узкий луч от прожектора у подножия башни/выступа вверх,
     вдоль оси башни (на фото высокие башни наклонены перспективой) */
  function tryFieldAccent(W, H, info, m, plan) {
    var L = new Float32Array(W * H);
    var baseY = info.baseY, tsm = info.tsm;
    var s = W / 1200;
    var gear = plan.gear;
    var beamH = 0.80 * H * gear.reach;
    var spots = plan.spots;
    for (var ci = 0; ci < spots.length; ci++) {
      var px = spots[ci].x;
      var by = spots[ci].y;
      if (by <= 0) by = Math.round(H * 0.9);
      var aimX = spots[ci].ax != null ? spots[ci].ax : px;
      var top = spots[ci].ay != null ? spots[ci].ay : ((tsm && tsm[px] < H) ? tsm[px] : by - beamH);
      top = Math.min(by, top);
      var hMax = by - top;
      if (hMax < H * 0.05) hMax = beamH;
      var slope = (aimX - px) / Math.max(1, hMax);
      var yStart = Math.max(0, Math.round(top));
      for (var y = yStart; y <= by; y++) {
        var h = by - y;
        var cx = px + slope * h;
        var halfW = 6 * s + h * gear.spread;
        var x0 = Math.max(0, Math.round(cx - halfW * 2.2)), x1 = Math.min(W - 1, Math.round(cx + halfW * 2.2));
        var fall = Math.pow(tryClamp(1 - h / hMax, 0, 1), 0.9) * 0.85 + 0.15 * tryClamp(1 - h / (hMax * 1.6), 0, 1);
        for (var x = x0; x <= x1; x++) {
          var i = y * W + x;
          if (m && m[i] < 0.01) continue;
          var dx = Math.abs(x - cx) / halfW;
          var v = Math.exp(-dx * dx * 1.1) * fall;
          if (v > L[i]) L[i] = v;
        }
      }
      // блик линзы у основания
      var r = Math.max(4, Math.round(26 * s));
      for (var dy = Math.max(0, by - r); dy <= Math.min(H - 1, by + r); dy++) {
        for (var dx2 = Math.max(0, px - r); dx2 <= Math.min(W - 1, px + r); dx2++) {
          var ii = dy * W + dx2;
          var dd = Math.sqrt((dx2 - px) * (dx2 - px) + (dy - by) * (dy - by)) / r;
          var dot = Math.exp(-dd * dd * 2.5);
          if (dot > L[ii]) L[ii] = dot;
        }
      }
    }
    return L;
  }

  function tryComposite(frame, W, H, L, m, rgb, a, glowK) {
    var d = frame.data;
    var C = [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255];
    for (var i = 0; i < W * H; i++) {
      var l = L[i];
      if (l <= 0.001) continue;
      var mv = m ? m[i] : 1;
      if (mv <= 0.01) continue;
      var lv = tryClamp(l, 0, 1.2) * a * mv;
      var p = i * 4;
      var er = d[p] / 255, eg = d[p + 1] / 255, eb = d[p + 2] / 255;
      // тонировка (multiply) + свечение (screen)
      var tint = tryClamp(lv * 1.15, 0, 1);
      var r1 = er * (1 - tint * (1 - C[0]));
      var g1 = eg * (1 - tint * (1 - C[1]));
      var b1 = eb * (1 - tint * (1 - C[2]));
      var add = lv * glowK;
      var r2 = 1 - (1 - r1) * (1 - C[0] * add);
      var g2 = 1 - (1 - g1) * (1 - C[1] * add);
      var b2 = 1 - (1 - b1) * (1 - C[2] * add);
      d[p] = tryClamp(r2, 0, 1) * 255;
      d[p + 1] = tryClamp(g2, 0, 1) * 255;
      d[p + 2] = tryClamp(b2, 0, 1) * 255;
    }
  }

  /* --- оборудование на фото: корпуса и линзы прожекторов, линейные светильники --- */
  function tryDrawFixtures(ctx, W, H, plan, rgb, a) {
    if (!plan) return;
    var s = W / 1200;
    var cr = rgb[0], cg = rgb[1], cb = rgb[2];
    var col = function (al) { return 'rgba(' + cr + ',' + cg + ',' + cb + ',' + al + ')'; };
    ctx.save();
    if (plan.kind === 'contour') {
      // линейные светильники на карнизах: светящаяся полоса в корпусе
      ctx.lineCap = 'round';
      for (var i = 0; i < plan.bars.length; i++) {
        var b = plan.bars[i];
        ctx.strokeStyle = col(0.16 + 0.22 * a);
        ctx.lineWidth = 8 * s;
        ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke();
        ctx.strokeStyle = 'rgba(14,13,12,0.9)';
        ctx.lineWidth = 4.2 * s;
        ctx.beginPath(); ctx.moveTo(b.x0 - 1.5 * s, b.y0); ctx.lineTo(b.x1 + 1.5 * s, b.y1); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,244,228,' + (0.62 + 0.33 * a) + ')';
        ctx.lineWidth = 2.1 * s;
        ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke();
      }
      ctx.restore();
      return;
    }
    // прожекторы у основания
    var spots = plan.spots;
    for (var k = 0; k < spots.length; k++) {
      var x = spots[k].x;
      var y = Math.min(H - 5 * s, spots[k].y + 3 * s);
      // направление блика: у башен — вдоль оси ствола
      var dirX = 0, dirY = -1;
      if (spots[k].ax != null && spots[k].ay != null) {
        var vx = spots[k].ax - x, vy = spots[k].ay - y;
        var vl = Math.sqrt(vx * vx + vy * vy) || 1;
        dirX = vx / vl; dirY = vy / vl;
      }
      var nx = -dirY, ny = dirX;
      var bl = 46 * s, bw = 13 * s;
      var bx0 = x + dirX * 4 * s, by0 = y - 5 * s + dirY * 4 * s;
      // блик луча от линзы вверх (вдоль оси)
      var grd = ctx.createLinearGradient(bx0, by0, bx0 + dirX * bl, by0 + dirY * bl);
      grd.addColorStop(0, col(0.40 * a));
      grd.addColorStop(1, col(0));
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(bx0 + nx * 4.5 * s, by0 + ny * 4.5 * s);
      ctx.lineTo(bx0 - nx * 4.5 * s, by0 - ny * 4.5 * s);
      ctx.lineTo(bx0 - nx * bw + dirX * bl, by0 - ny * bw + dirY * bl);
      ctx.lineTo(bx0 + nx * bw + dirX * bl, by0 + ny * bw + dirY * bl);
      ctx.closePath();
      ctx.fill();
      // ореол линзы
      var lx = x, ly = y - 6 * s;
      var halo = ctx.createRadialGradient(lx, ly, 0, lx, ly, 20 * s);
      halo.addColorStop(0, 'rgba(255,247,234,' + (0.80 + 0.2 * a) + ')');
      halo.addColorStop(0.22, col(0.62 * a));
      halo.addColorStop(1, col(0));
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(lx, ly, 20 * s, 0, Math.PI * 2); ctx.fill();
      // корпус прожектора на кронштейне
      ctx.fillStyle = 'rgba(12,12,13,0.96)';
      ctx.beginPath();
      ctx.moveTo(x - 8.5 * s, y + 3 * s);
      ctx.lineTo(x - 7 * s, y - 5.5 * s);
      ctx.lineTo(x + 7 * s, y - 5.5 * s);
      ctx.lineTo(x + 8.5 * s, y + 3 * s);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(224,122,69,0.55)';
      ctx.lineWidth = 1 * s;
      ctx.stroke();
      // светящаяся линза
      ctx.fillStyle = 'rgba(255,243,226,' + (0.72 + 0.28 * a) + ')';
      ctx.beginPath(); ctx.ellipse(x, y - 5.2 * s, 5.2 * s, 2.1 * s, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function tryUpdatePlanNote(plan, product) {
    var el = document.querySelector('[data-try-plan]');
    if (!el) return;
    if (!plan || !product) { el.textContent = ''; return; }
    var n = plan.kind === 'contour' ? plan.bars.length : plan.spots.length;
    var where;
    if (plan.kind === 'contour') where = 'линейные светильники по верхнему контуру здания — ' + n + ' шт.';
    else if (plan.kind === 'accent') where = 'прожекторы у основания башен и выступов — ' + n + ' шт., лучи вверх';
    else where = 'прожекторы у основания фасада — ' + n + ' шт., поток вверх';
    el.innerHTML = '<b>На фото:</b> ' + esc(product.name) + ' — ' + esc(where) + (/[.!?]$/.test(where) ? '' : '.');
  }

  function tryRender() {
    var canvas = tryState.canvas;
    if (!canvas || !canvas.getContext || !tryState.base) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var W = canvas.width, H = canvas.height;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.drawImage(tryState.base, 0, 0);
    var info = tryState.maskInfo || tryFullInfo(W, H);
    var product = tryCurrentProduct();
    var plan = tryPlanFixtures(info, tryState.type, product);
    tryState.plan = plan;
    tryUpdatePlanNote(plan, product);
    if (!tryState.on) return;
    var t = TRY_TEMPS[tryState.temp] || TRY_TEMPS[0];
    var a = tryClamp(tryState.bright / 100, 0.2, 1);
    var m = info.m || null;
    var frame = ctx.getImageData(0, 0, W, H);
    if (tryState.type === 'contour') {
      tryComposite(frame, W, H, tryFieldContour(W, H, info), m, t.rgb, a, 1.0);
    } else if (plan.kind === 'accent') {
      tryComposite(frame, W, H, tryFieldAccent(W, H, info, m, plan), m, t.rgb, a, 1.1);
    } else {
      tryComposite(frame, W, H, tryFieldFlood(W, H, info, m, plan), m, t.rgb, a, 0.9);
    }
    ctx.putImageData(frame, 0, 0);
    tryDrawFixtures(ctx, W, H, plan, t.rgb, a);
  }

  var TRY_TITLES = { flood: 'Заливная подсветка', contour: 'Контурная подсветка', accent: 'Акцентная подсветка' };

  function tryResultHTML(t) {
    var picked = tryCurrentProduct(t);
    var products = (picked ? [picked] : []).map(function (p) {
      return '<a class="lt-product" href="product.html?id=' + p.id + '"><img src="' + p.image + '" alt="" width="56" height="42"><span><b>' + esc(p.name) + '</b><small>' + esc((p.shortSpecs || []).join(' · ')) + '</small></span><em class="mono">' + money(unitPrice(p)) + '</em></a>';
    }).join('');
    return '<div class="try-result__head">' +
        '<span class="eyebrow eyebrow--accent">Ориентировочный комплект</span>' +
        '<h2 class="h3">' + esc(TRY_TITLES[t.id] || (t.label + ' подсветка')) + '</h2>' +
        '<p>' + esc(t.tagline) + '. Норма расчёта: ' + esc(t.norm) + '.</p>' +
      '</div>' +
      '<p class="try-result__note" data-try-plan></p>' +
      '<div class="lt-products">' + products + '</div>' +
      '<div class="calc-actions">' +
        '<a class="btn btn--primary" href="calculator.html?type=' + t.id + '">Рассчитать на свой фасад' + icon('arrowUpRight', 'btn__icon') + '</a>' +
        '<a class="btn btn--outline" href="contacts.html">Обсудить с инженером</a>' +
      '</div>';
  }

  function trySetStatus(text) {
    var el = document.getElementById('tryStatus');
    if (el) el.textContent = text;
  }

  function trySetError(text) {
    var el = document.getElementById('tryError');
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? 'block' : 'none';
  }

  /* --- определение здания на загруженном фото: U²-Net (u2netp) через ONNX Runtime Web --- */
  function tryEnsureOrt() {
    if (window.ort && window.ort.InferenceSession) return Promise.resolve(window.ort);
    if (tryState.ortPromise) return tryState.ortPromise;
    tryState.ortPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = TRY_ORT_URL;
      s.async = true;
      s.onload = function () {
        if (!window.ort || !window.ort.InferenceSession) { reject(new Error('ort')); return; }
        try {
          // wasm-модуль подключается через dynamic import — нужен абсолютный URL
          window.ort.env.wasm.wasmPaths = new URL(TRY_ORT_PATH, document.baseURI).href;
          window.ort.env.wasm.numThreads = 1;
          window.ort.env.wasm.proxy = false;
        } catch (e) {}
        resolve(window.ort);
      };
      s.onerror = function () { reject(new Error('ort')); };
      document.head.appendChild(s);
    });
    tryState.ortPromise.catch(function () { tryState.ortPromise = null; });
    return tryState.ortPromise;
  }

  function tryEnsureSession() {
    if (tryState.session) return Promise.resolve(tryState.session);
    if (tryState.sessionPromise) return tryState.sessionPromise;
    tryState.sessionPromise = tryEnsureOrt().then(function (ort) {
      return ort.InferenceSession.create(TRY_MODEL_URL, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    }).then(function (sess) {
      tryState.session = sess;
      return sess;
    });
    tryState.sessionPromise.catch(function () { tryState.sessionPromise = null; });
    return tryState.sessionPromise;
  }

  function trySegment(session, baseCanvas) {
    var ort = window.ort;
    var S = 320, plane = S * S;
    var small = tryCanvas(S, S);
    var sctx = small.getContext('2d');
    sctx.drawImage(baseCanvas, 0, 0, S, S);
    var px = sctx.getImageData(0, 0, S, S).data;
    var mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
    var data = new Float32Array(3 * plane);
    for (var i = 0; i < plane; i++) {
      var q = i * 4;
      data[i] = (px[q] / 255 - mean[0]) / std[0];
      data[plane + i] = (px[q + 1] / 255 - mean[1]) / std[1];
      data[2 * plane + i] = (px[q + 2] / 255 - mean[2]) / std[2];
    }
    var inName = (session.inputNames && session.inputNames[0]) || 'input.1';
    var outName = (session.outputNames && session.outputNames[0]) || '1959';
    var feeds = {};
    feeds[inName] = new ort.Tensor('float32', data, [1, 3, S, S]);
    return session.run(feeds).then(function (results) {
      var out = results[outName] || results[Object.keys(results)[0]];
      var src = out.data;
      var mn = Infinity, mx = -Infinity, k, v;
      for (k = 0; k < plane; k++) { v = src[k]; if (v < mn) mn = v; if (v > mx) mx = v; }
      var span = (mx - mn) || 1;
      var alpha = new Uint8ClampedArray(plane);
      for (k = 0; k < plane; k++) alpha[k] = Math.round((src[k] - mn) / span * 255);
      return alpha;
    });
  }

  function tryBoxFilter(src, W, H, r) {
    var integral = new Float64Array((W + 1) * (H + 1));
    var x, y;
    for (y = 0; y < H; y++) {
      var row = 0;
      for (x = 0; x < W; x++) {
        row += src[y * W + x];
        integral[(y + 1) * (W + 1) + x + 1] = integral[y * (W + 1) + x + 1] + row;
      }
    }
    var dst = new Float32Array(W * H);
    for (y = 0; y < H; y++) {
      var y0 = Math.max(0, y - r), y1 = Math.min(H - 1, y + r);
      for (x = 0; x < W; x++) {
        var x0 = Math.max(0, x - r), x1 = Math.min(W - 1, x + r);
        var s = integral[(y1 + 1) * (W + 1) + x1 + 1] - integral[y0 * (W + 1) + x1 + 1] - integral[(y1 + 1) * (W + 1) + x0] + integral[y0 * (W + 1) + x0];
        dst[y * W + x] = s / ((x1 - x0 + 1) * (y1 - y0 + 1));
      }
    }
    return dst;
  }

  // маска 320×320 → полный кадр + guided filter по яркости фото (уточнение краёв)
  function tryGuidedMask(smallAlpha, baseCanvas) {
    var W = baseCanvas.width, H = baseCanvas.height, S = 320, n = W * H;
    var p = new Float32Array(n);
    var x, y, i;
    for (y = 0; y < H; y++) {
      var sy = (y + 0.5) * S / H - 0.5;
      var y0 = Math.max(0, Math.floor(sy)), y1 = Math.min(S - 1, y0 + 1), fy = Math.max(0, Math.min(1, sy - y0));
      for (x = 0; x < W; x++) {
        var sx = (x + 0.5) * S / W - 0.5;
        var x0 = Math.max(0, Math.floor(sx)), x1 = Math.min(S - 1, x0 + 1), fx = Math.max(0, Math.min(1, sx - x0));
        var a = (smallAlpha[y0 * S + x0] * (1 - fx) + smallAlpha[y0 * S + x1] * fx) * (1 - fy) +
                (smallAlpha[y1 * S + x0] * (1 - fx) + smallAlpha[y1 * S + x1] * fx) * fy;
        p[y * W + x] = trySmooth((a / 255 - 0.25) / 0.5);
      }
    }
    var bd = baseCanvas.getContext('2d').getImageData(0, 0, W, H).data;
    var I = new Float32Array(n), II = new Float32Array(n), Ip = new Float32Array(n);
    for (i = 0; i < n; i++) {
      var q = i * 4;
      I[i] = (0.114 * bd[q + 2] + 0.587 * bd[q + 1] + 0.299 * bd[q]) / 255;
      II[i] = I[i] * I[i];
      Ip[i] = I[i] * p[i];
    }
    var r = 8, eps = 0.0008;
    var mI = tryBoxFilter(I, W, H, r), mp = tryBoxFilter(p, W, H, r);
    var mII = tryBoxFilter(II, W, H, r), mIp = tryBoxFilter(Ip, W, H, r);
    var ca = new Float32Array(n), cb = new Float32Array(n);
    for (i = 0; i < n; i++) {
      var varI = mII[i] - mI[i] * mI[i];
      var covIp = mIp[i] - mI[i] * mp[i];
      ca[i] = covIp / (varI + eps);
      cb[i] = mp[i] - ca[i] * mI[i];
    }
    var ma = tryBoxFilter(ca, W, H, r), mb = tryBoxFilter(cb, W, H, r);
    var out = new Float32Array(n);
    for (i = 0; i < n; i++) out[i] = tryClamp(ma[i] * I[i] + mb[i], 0, 1);
    return out;
  }

  function tryMaskFromAlpha(alpha, W, H) {
    var c = tryCanvas(W, H);
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(W, H);
    var d = img.data;
    for (var i = 0; i < W * H; i++) {
      d[i * 4] = 255; d[i * 4 + 1] = 255; d[i * 4 + 2] = 255;
      d[i * 4 + 3] = Math.round(tryClamp(alpha[i], 0, 1) * 255);
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function tryLoadImageSrc(src, name, token) {
    var img = new Image();
    img.onload = function () {
      if (token !== tryState.token) return;
      var W = TRY_W, H = TRY_H;
      var raw = tryCanvas(W, H);
      tryDrawCover(raw.getContext('2d'), img, W, H);
      tryState.base = raw;
      tryState.mask = null;
      tryState.maskInfo = null;
      tryState.edges = null;
      trySetStatus('Определяем здание на фото…');
      tryRender();
      var shortName = name && name.length > 34 ? name.slice(0, 31) + '…' : (name || 'фото');
      tryEnsureSession().then(function (session) {
        if (token !== tryState.token) return null;
        return trySegment(session, raw);
      }).then(function (smallAlpha) {
        if (!smallAlpha || token !== tryState.token) return;
        var alpha = tryGuidedMask(smallAlpha, raw);
        var maskC = tryMaskFromAlpha(alpha, W, H);
        var info = tryAnalyzeMask(maskC);
        tryState.mask = maskC;
        tryState.maskInfo = info;
        tryState.edges = null;
        tryGradeEvening(raw, maskC);
        trySetStatus('Ваше фото: ' + shortName + ' · вечерний вид');
        tryRender();
      }).catch(function (err) {
        if (window.console && console.warn) console.warn('tryon segment failed:', err && (err.stack || err.message || err));
        if (token !== tryState.token) return;
        tryState.mask = null;
        tryState.maskInfo = null;
        tryState.edges = null;
        tryGradeEvening(raw, null);
        trySetStatus('Ваше фото: ' + shortName + ' · вечерний вид');
        trySetError('Не удалось автоматически выделить здание на фото — подсветка показана на весь кадр. Попробуйте снимок, где здание занимает большую часть кадра.');
        tryRender();
      });
    };
    img.onerror = function () { if (token === tryState.token) trySetError('Не удалось открыть файл. Попробуйте JPG или PNG.'); };
    img.src = src;
  }

  function tryLoadFile(file) {
    if (!file) return;
    if (!/^image\//.test(file.type || '')) { trySetError('Это не изображение. Выберите файл JPG или PNG.'); return; }
    if (file.size > 25 * 1024 * 1024) { trySetError('Файл больше 25 МБ — уменьшите фото и попробуйте снова.'); return; }
    trySetError('');
    var token = ++tryState.token;
    var reader = new FileReader();
    reader.onload = function () { tryLoadImageSrc(reader.result, file.name, token); };
    reader.onerror = function () { if (token === tryState.token) trySetError('Не удалось прочитать файл. Попробуйте ещё раз.'); };
    reader.readAsDataURL(file);
  }

  function tryLoadDemo() {
    trySetError('');
    var token = ++tryState.token;
    trySetStatus('Загружаем пример…');
    var img = new Image();
    var maskImg = new Image();
    var loaded = 0, failed = false;
    var done = function () {
      if (failed || token !== tryState.token) return;
      loaded++;
      if (loaded < 2) return;
      var W = TRY_W, H = TRY_H;
      var base = tryCanvas(W, H);
      tryDrawCover(base.getContext('2d'), img, W, H);
      var maskC = tryCanvas(W, H);
      tryDrawCover(maskC.getContext('2d'), maskImg, W, H);
      tryState.base = base;
      tryState.mask = maskC;
      tryState.maskInfo = tryAnalyzeMask(maskC);
      tryState.edges = null;
      trySetStatus(TRY_DEMO.label);
      tryRender();
    };
    var fail = function () {
      if (token !== tryState.token) return;
      failed = true;
      trySetStatus('');
      trySetError('Не удалось загрузить пример. Обновите страницу или загрузите своё фото.');
    };
    img.onload = done; img.onerror = fail;
    maskImg.onload = done; maskImg.onerror = fail;
    img.src = TRY_DEMO.src;
    maskImg.src = TRY_DEMO.mask;
  }

  function initTryonPage() {
    var canvas = document.getElementById('tryCanvas');
    var typesHost = document.getElementById('tryTypes');
    var resultHost = document.getElementById('tryResult');
    if (!canvas || !typesHost || !resultHost) return;
    tryState.canvas = canvas;
    var typeParam = qsParam('type');
    if (typeParam && lightTypeById(typeParam)) tryState.type = typeParam;

    var types = (DF.lightTypes || []).slice(0, 3);
    typesHost.innerHTML = types.map(function (t) {
      return '<label class="radio-card"><input type="radio" name="tryType" value="' + t.id + '"' + (t.id === tryState.type ? ' checked' : '') + '><b>' + esc(t.label) + '</b><small>' + esc(t.tagline) + '</small></label>';
    }).join('');

    var productInput = document.getElementById('tryProduct');
    var productParam = qsParam('product');
    if (productParam) tryState.product = productParam;
    var syncProductHint = function () {
      var hint = document.getElementById('tryProductHint');
      if (!hint) return;
      var p = tryCurrentProduct();
      if (!p) { hint.textContent = ''; return; }
      var gear = TRY_GEAR[p.id];
      var where = gear && TRY_MODE_HINT[gear.mode] ? TRY_MODE_HINT[gear.mode] : '';
      hint.textContent = where + ' ' + (p.shortSpecs || []).join(' · ') + ' · ' + money(unitPrice(p));
    };
    var syncProducts = function () {
      var t = lightTypeById(tryState.type) || types[0];
      var list = tryTypeProducts(t);
      var cur = tryCurrentProduct(t);
      tryState.product = cur ? cur.id : '';
      if (productInput) {
        productInput.innerHTML = list.map(function (p) {
          return '<option value="' + esc(p.id) + '">' + esc(p.name) + ' — ' + esc((p.shortSpecs || []).join(' · ')) + ' · ' + money(unitPrice(p)) + '</option>';
        }).join('');
        if (cur) productInput.value = cur.id;
      }
      syncProductHint();
    };

    var syncResult = function () {
      var t = lightTypeById(tryState.type) || types[0];
      if (t) resultHost.innerHTML = tryResultHTML(t);
    };
    var syncTempHint = function () {
      var hint = document.getElementById('tryTempHint');
      if (hint) hint.textContent = (TRY_TEMPS[tryState.temp] || TRY_TEMPS[0]).hint;
    };
    var syncToggle = function () {
      var btn = document.querySelector('[data-try-toggle]');
      if (!btn) return;
      btn.setAttribute('aria-pressed', tryState.on ? 'true' : 'false');
      btn.textContent = tryState.on ? 'Свет включён' : 'Свет выключен';
      btn.classList.toggle('is-active', tryState.on);
    };

    var tempInput = document.getElementById('tryTemp');
    var brightInput = document.getElementById('tryBright');
    if (tempInput) tempInput.addEventListener('input', function () {
      tryState.temp = Math.max(0, Math.min(2, parseInt(tempInput.value, 10) || 0));
      syncTempHint();
      tryRender();
    });
    if (brightInput) brightInput.addEventListener('input', function () {
      tryState.bright = Math.max(20, Math.min(100, parseInt(brightInput.value, 10) || 70));
      tryRender();
    });
    typesHost.addEventListener('change', function (e) {
      if (e.target && e.target.name === 'tryType') {
        tryState.type = e.target.value;
        tryState.product = '';
        syncProducts();
        syncResult();
        tryRender();
      }
    });
    if (productInput) productInput.addEventListener('change', function () {
      tryState.product = productInput.value;
      syncProductHint();
      syncResult();
      tryRender();
    });

    var toggle = document.querySelector('[data-try-toggle]');
    if (toggle) toggle.addEventListener('click', function () {
      tryState.on = !tryState.on;
      syncToggle();
      tryRender();
    });
    var demoBtn = document.querySelector('[data-try-demo]');
    if (demoBtn) demoBtn.addEventListener('click', function () {
      var input = document.getElementById('tryPhoto');
      if (input) input.value = '';
      tryLoadDemo();
    });

    var photoInput = document.getElementById('tryPhoto');
    if (photoInput) photoInput.addEventListener('change', function () {
      if (photoInput.files && photoInput.files[0]) tryLoadFile(photoInput.files[0]);
    });

    var wrap = document.getElementById('tryCanvasWrap');
    if (wrap) {
      var over = function (on) { wrap.classList.toggle('is-dragover', on); };
      wrap.addEventListener('dragover', function (e) { e.preventDefault(); over(true); });
      wrap.addEventListener('dragleave', function () { over(false); });
      wrap.addEventListener('drop', function (e) {
        e.preventDefault(); over(false);
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) tryLoadFile(f);
      });
    }

    syncTempHint();
    syncToggle();
    syncProducts();
    syncResult();
    var photoParam = qsParam('photo');
    if (photoParam && /^assets\/[A-Za-z0-9_\-./]+\.(jpe?g|png|webp)$/i.test(photoParam) && photoParam.indexOf('..') < 0) {
      trySetError('');
      var pToken = ++tryState.token;
      tryLoadImageSrc(photoParam, photoParam.split('/').pop(), pToken);
    } else {
      tryLoadDemo();
    }
  }

  /* ========================================================================
     Сравнение товаров: страница
     ======================================================================== */

  function compareIdsFromUrl() {
    var raw = qsParam('ids');
    if (!raw) return null;
    return String(raw).split(',').map(function (s) { return s.trim(); }).filter(function (id, i, arr) {
      return !!getProduct(id) && arr.indexOf(id) === i;
    }).slice(0, COMPARE_MAX);
  }

  function renderComparePage() {
    var root = document.getElementById('compareRoot');
    if (!root) return;
    var products = state.compare.map(getProduct).filter(Boolean);
    if (!products.length) {
      root.innerHTML = '<div class="empty-state"><div class="empty-state__icon">' + icon('compare') + '</div>' +
        '<h3>Список сравнения пуст</h3>' +
        '<p>Добавьте от двух до четырёх товаров кнопкой «Сравнить» в каталоге или на странице товара — покажем характеристики рядом и подсветим отличия.</p>' +
        '<div class="empty-state__actions"><a class="btn btn--primary" href="catalog.html">Перейти в каталог ' + icon('arrowUpRight', 'btn__icon') + '</a></div></div>';
      return;
    }
    var partner = partnerInfo();
    var labels = [];
    products.forEach(function (p) {
      (p.specs || []).forEach(function (row) { if (labels.indexOf(row[0]) === -1) labels.push(row[0]); });
    });
    var rowHTML = function (label, rawValues, htmlValues) {
      var diff = rawValues.some(function (v) { return v !== rawValues[0]; });
      return '<tr class="' + (diff ? 'is-diff' : '') + '"><th scope="row">' + esc(label) + '</th>' + htmlValues.map(function (h) { return '<td>' + (h === '' || h == null ? '—' : h) + '</td>'; }).join('') + '</tr>';
    };
    var heads = products.map(function (p) {
      var price = unitPrice(p);
      return '<th class="compare-head" scope="col">' +
        '<img class="compare-head__img" src="' + p.image + '" alt="' + esc(p.name) + '" width="280" height="180">' +
        '<a class="compare-head__name" href="product.html?id=' + p.id + '">' + esc(p.name) + '</a>' +
        '<span class="compare-head__cat">' + esc(p.category) + '</span>' +
        '<div class="compare-head__price"><b>' + money(price) + '</b>' + (price !== p.price ? '<small>розница ' + money(p.price) + '</small>' : '') + '</div>' +
        '<div class="compare-head__actions">' +
          '<button class="btn btn--primary btn--sm btn--block" type="button" data-add-cart="' + p.id + '">' + icon('cartPlus', 'btn__icon') + '<span>В корзину</span></button>' +
          '<button class="link-btn" type="button" data-compare-remove="' + p.id + '">Убрать из сравнения</button>' +
        '</div>' +
      '</th>';
    }).join('');
    var priceRow = rowHTML('Цена', products.map(function (p) { return unitPrice(p) + '|' + p.price; }), products.map(function (p) {
      var price = unitPrice(p);
      return '<b class="compare-price">' + money(price) + '</b>' + (price !== p.price ? ' <small class="compare-old">' + money(p.price) + '</small>' : '') + (partner ? '' : '<span class="compare-unit">за шт. с НДС</span>');
    }));
    var stockRow = rowHTML('Наличие', products.map(function (p) { return p.stock > 0 ? 'in:' + p.stock : 'order'; }), products.map(function (p) {
      return p.stock > 0 ? '<span class="compare-in">В наличии: ' + p.stock + ' шт.</span>' : '<span class="compare-order">Под заказ</span>';
    }));
    var catRow = rowHTML('Категория', products.map(function (p) { return p.category; }), products.map(function (p) { return esc(p.category); }));
    var shortRow = rowHTML('Кратко', products.map(function (p) { return (p.shortSpecs || []).join(' · '); }), products.map(function (p) { return esc((p.shortSpecs || []).join(' · ')); }));
    var specRows = labels.map(function (label) {
      var values = products.map(function (p) {
        var row = (p.specs || []).filter(function (r) { return r[0] === label; })[0];
        return row ? String(row[1]) : '—';
      });
      return rowHTML(label, values, values.map(esc));
    }).join('');
    root.innerHTML = '<div class="compare-toolbar">' +
        '<span class="compare-toolbar__count">В сравнении: <b>' + products.length + '</b> из ' + COMPARE_MAX + '</span>' +
        '<div class="compare-toolbar__actions">' +
          '<button class="chip chip--toggle" type="button" data-compare-diff aria-pressed="false">' + icon('layers') + 'Только отличия</button>' +
          '<button class="btn btn--ghost btn--sm" type="button" data-compare-clear>Очистить список</button>' +
        '</div>' +
      '</div>' +
      '<div class="compare-scroll"><table class="compare-table" id="compareTable">' +
        '<thead><tr><th class="compare-table__corner" scope="col">Характеристика</th>' + heads + '</tr></thead>' +
        '<tbody>' + priceRow + stockRow + catRow + shortRow + specRows + '</tbody>' +
      '</table></div>' +
      '<p class="compare-note">Строки, где товары отличаются, отмечены медной меткой. Кнопка «Только отличия» скрывает совпадающие характеристики. Цены указаны с НДС' + (partner ? '; для вас действует партнёрский прайс −' + partner.discount + '%' : '') + '.</p>';
  }

  function initComparePage() {
    var root = document.getElementById('compareRoot');
    if (!root) return;
    var ids = compareIdsFromUrl();
    if (ids) {
      state.compare = ids;
      saveCompare();
    }
    syncCompareUI();
    renderComparePage();
  }

  /* ========================================================================
     Страница кейса
     ======================================================================== */

  function buyProjectEquipment(id) {
    var project = getProject(id);
    if (!project) return;
    var list = (project.equipment || []).map(function (pid) { return { id: pid, qty: 1 }; });
    var res = addItemsToCart(list);
    if (res.added) toast('Оборудование проекта добавлено в корзину: ' + res.added + ' ' + plural(res.added, ['позиция', 'позиции', 'позиций']) + '. Количество можно изменить в корзине.');
    else toast('Оборудование проекта уже в корзине');
  }

  var caseGallery = { list: [], project: null, index: 0 };

  function openCaseLightbox(index) {
    var list = caseGallery.list;
    if (!list.length) return;
    var i = Math.max(0, Math.min(list.length - 1, index));
    caseGallery.index = i;
    var g = list[i];
    var project = caseGallery.project || { title: '' };
    var many = list.length > 1;
    var html = '<button class="modal__close" type="button" data-modal-close aria-label="Закрыть фотографию">' + icon('close') + '</button>' +
      '<figure class="lightbox">' +
        '<img class="lightbox__img" src="' + g.src + '" alt="' + esc(g.alt || g.caption || project.title) + '" width="' + g.w + '" height="' + g.h + '">' +
        '<figcaption class="lightbox__bar">' +
          '<span class="lightbox__count mono">' + pad2(i + 1) + ' / ' + pad2(list.length) + '</span>' +
          '<span class="lightbox__cap">' + esc(g.caption || project.title) + '</span>' +
        '</figcaption>' +
      '</figure>' +
      (many ? '<button class="lightbox__nav lightbox__nav--prev" type="button" data-gallery-nav="-1" aria-label="Предыдущее фото">' + icon('chevronLeft') + '</button>' +
        '<button class="lightbox__nav lightbox__nav--next" type="button" data-gallery-nav="1" aria-label="Следующее фото">' + icon('chevronRight') + '</button>' : '');
    openModal(html, 'Фотография: ' + (g.caption || project.title), null, function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); openCaseLightbox(i - 1); return true; }
      if (e.key === 'ArrowRight') { e.preventDefault(); openCaseLightbox(i + 1); return true; }
      return false;
    });
  }

  function initCasePage() {
    var root = document.getElementById('caseRoot');
    if (!root) return;
    var project = getProject(qsParam('id'));
    if (!project) {
      root.innerHTML = '<div class="container"><div class="empty-state" style="padding:90px 0"><div class="empty-state__icon">' + icon('building') + '</div><h3>Кейс не найден</h3><p>Возможно, ссылка устарела. Посмотрите все реализованные проекты в портфолио.</p><div class="empty-state__actions"><a class="btn btn--primary" href="projects.html">Все проекты ' + icon('arrowUpRight', 'btn__icon') + '</a><a class="btn btn--outline" href="catalog.html">Каталог</a></div></div></div>';
      return;
    }
    document.title = project.title + ' — кейс Delight Focus';
    var metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', project.title + ', ' + project.city + ': задача, решение, оборудование и результат архитектурной подсветки фасада. Фото до и после.');
    var equipment = (project.equipment || []).map(getProduct).filter(Boolean);
    var kit = project.kit ? getKit(project.kit) : null;
    var calcType = project.kit === 'accent' ? 'accent' : (project.kit === 'highrise' ? 'flood' : 'contour');
    var others = DF.projects.filter(function (p) { return p.id !== project.id; }).slice(0, 3);
    var facts = [['Тип подсветки', project.type], ['Цветовая температура', project.temp]].concat(project.facts || []).concat([['Город', project.city], ['Год', String(project.year)]]);
    var factsHTML = facts.map(function (f) { return '<div class="case-fact"><span>' + esc(f[0]) + '</span><b>' + esc(f[1]) + '</b></div>'; }).join('');
    var solutionHTML = (project.solution || []).map(function (s) { return '<li>' + icon('check') + '<span>' + esc(s) + '</span></li>'; }).join('');
    var gallery = project.gallery || [];
    caseGallery = { list: gallery, project: project, index: 0 };
    var galleryHTML = gallery.length
      ? '<section class="section section--tight">' +
          '<div class="container">' +
            '<div class="section-head">' +
              '<div class="section-head__main"><span class="section-head__index">Галерея</span><h2 class="h2 section-head__title">Световые <em>сценарии</em></h2><p class="section-head__desc">Кадры с объекта: цветовые сценарии, крупные планы минаретов и куполов, отражения после дождя. Нажмите на фотографию, чтобы открыть её крупно.</p></div>' +
              '<div class="section-head__aside"><span class="case-gallery__count mono">' + pad2(gallery.length) + ' фото</span></div>' +
            '</div>' +
            '<div class="case-gallery">' +
              gallery.map(function (g, i) {
                return '<button class="case-gallery__item reveal" type="button" data-gallery-open="' + i + '" aria-label="Открыть фото крупно: ' + esc(g.caption || project.title) + '">' +
                  '<img src="' + g.src + '" alt="' + esc(g.alt || g.caption || project.title) + '" loading="lazy" width="' + g.w + '" height="' + g.h + '">' +
                  '<span class="case-gallery__cap"><span class="case-gallery__num mono">' + pad2(i + 1) + '</span><span>' + esc(g.caption || '') + '</span></span>' +
                '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</section>'
      : '';

    root.innerHTML =
      '<section class="case-hero">' +
        '<div class="case-hero__media"><img src="' + project.image + '" alt="' + esc(project.title) + ' — архитектурная подсветка фасада" width="1400" height="800"' + (project.heroPos ? ' style="object-position:' + project.heroPos + '"' : '') + '></div>' +
        '<div class="case-hero__overlay" aria-hidden="true"></div>' +
        '<div class="container case-hero__inner">' +
          '<nav class="breadcrumbs" aria-label="Хлебные крошки"><a href="index.html">Главная</a><span aria-hidden="true">/</span><a href="projects.html">Проекты</a><span aria-hidden="true">/</span><span aria-current="page">' + esc(project.title) + '</span></nav>' +
          '<span class="eyebrow eyebrow--accent">' + esc(project.category) + ' · ' + esc(project.city) + ' · ' + project.year + '</span>' +
          '<h1 class="h1 case-hero__title">' + esc(project.title) + '</h1>' +
          '<p class="lead case-hero__lead">' + esc(project.tagline) + '</p>' +
        '</div>' +
      '</section>' +
      '<div class="container"><div class="case-facts">' + factsHTML + '</div></div>' +

      '<section class="section section--tight">' +
        '<div class="container">' +
          '<div class="section-head"><div class="section-head__main"><span class="section-head__index">До и после</span><h2 class="h2 section-head__title">Фасад <em>вечером</em> и ночью</h2><p class="section-head__desc">Потяните ползунок, чтобы сравнить, как здание выглядит без подсветки и с включённым сценарием.</p></div></div>' +
          '<div class="ba" style="--ba:50">' +
            '<div class="ba__frame">' +
              '<img class="ba__img" src="' + (project.before || project.image) + '" alt="' + esc(project.title) + ' до подсветки" width="1400" height="800">' +
              '<div class="ba__after"><img class="ba__img" src="' + project.image + '" alt="' + esc(project.title) + ' с архитектурной подсветкой" width="1400" height="800"></div>' +
              '<span class="ba__label ba__label--before">До</span>' +
              '<span class="ba__label ba__label--after">После</span>' +
              '<div class="ba__handle" aria-hidden="true"><span></span></div>' +
              '<input class="ba__range" type="range" min="0" max="100" value="50" step="0.5" aria-label="Сравнение: до и после подсветки">' +
            '</div>' +
            '<p class="ba__hint mono">← потяните ползунок →</p>' +
          '</div>' +
        '</div>' +
      '</section>' +

      galleryHTML +

      '<section class="section section--tight">' +
        '<div class="container case-story">' +
          '<article class="case-block"><span class="eyebrow">Задача</span><h2 class="h3">Что нужно было сделать</h2><p>' + esc(project.challenge) + '</p><p>' + esc(project.description) + '</p></article>' +
          '<article class="case-block"><span class="eyebrow">Решение</span><h2 class="h3">Как мы это решили</h2><ul class="auth-list case-list">' + solutionHTML + '</ul></article>' +
          '<article class="case-block"><span class="eyebrow">Результат</span><h2 class="h3">Что получил объект</h2><p>' + esc(project.result) + '</p></article>' +
        '</div>' +
      '</section>' +

      '<section class="section section--tight section--band">' +
        '<div class="container">' +
          '<div class="section-head">' +
            '<div class="section-head__main"><span class="section-head__index">Оборудование проекта</span><h2 class="h2 section-head__title">Купить оборудование <em>из этого проекта</em></h2><p class="section-head__desc">Те же светильники, блоки питания и управление, что работают на объекте. Добавьте весь комплект в корзину или соберите свой под другой фасад.</p></div>' +
            '<div class="section-head__aside"><button class="btn btn--primary" type="button" data-buy-project="' + project.id + '">' + icon('cartPlus', 'btn__icon') + '<span>Купить оборудование из проекта</span></button></div>' +
          '</div>' +
          '<div class="product-grid">' + equipment.map(productCardHTML).join('') + '</div>' +
          '<div class="case-links">' +
            '<a class="arrow-link" href="calculator.html?type=' + calcType + '&facade=' + (project.category === 'Бизнес-центры' ? 'business' : (project.category === 'Гостиницы' ? 'hotel' : (project.category === 'Общественные здания' || project.category === 'Городская среда' ? 'public' : 'residential'))) + '">Рассчитать похожий комплект ' + icon('arrowUpRight') + '</a>' +
            '<a class="arrow-link" href="contacts.html?project=' + encodeURIComponent(project.title) + '">Обсудить похожий проект ' + icon('arrowUpRight') + '</a>' +
            '<a class="arrow-link" href="kits.html">Готовые комплекты ' + icon('arrowUpRight') + '</a>' +
          '</div>' +
        '</div>' +
      '</section>' +

      (kit ? '<section class="section section--tight"><div class="container"><div class="section-head"><div class="section-head__main"><span class="section-head__index">Комплект под фасад</span><h2 class="h2 section-head__title">Готовый комплект <em>для похожего объекта</em></h2></div><div class="section-head__aside"><a class="arrow-link" href="kits.html#kit-' + kit.id + '">Все комплекты ' + icon('arrowUpRight') + '</a></div></div>' + kitCardHTML(kit, { compact: false }) + '</div></section>' : '') +

      '<section class="section section--tight">' +
        '<div class="container">' +
          '<div class="section-head"><div class="section-head__main"><span class="section-head__index">Ещё проекты</span><h2 class="h2 section-head__title">Другие <em>объекты</em></h2></div><div class="section-head__aside"><a class="arrow-link" href="projects.html">Все проекты ' + icon('arrowUpRight') + '</a></div></div>' +
          '<div class="project-grid">' + others.map(function (p, i) { return projectCardHTML(p, { index: pad2(i + 1) }); }).join('') + '</div>' +
        '</div>' +
      '</section>';

    var ba = root.querySelector('.ba');
    var baFrame = root.querySelector('.ba__frame');
    var range = root.querySelector('.ba__range');
    if (ba && range) {
      var syncBa = function () {
        ba.style.setProperty('--ba', range.value);
        if (baFrame) baFrame.style.setProperty('--ba', range.value);
      };
      range.addEventListener('input', syncBa);
      range.addEventListener('change', syncBa);
    }
    initReveal(root);
  }

  /* ========================================================================
     Коммерческое предложение и документы (печатные формы)
     ======================================================================== */

  function docCompanyHTML() {
    return '<div class="doc-company">' + logoSvg('doc-logo') + '<div><b>Delight Focus</b><span>Архитектурное освещение полного цикла</span></div></div>';
  }

  function docContactsLine() {
    var b = DF.brand;
    return esc(b.phone) + ' · ' + esc(b.email) + ' · ' + esc(b.address) + ' · ' + esc(b.telegramLabel);
  }

  function offerFromOrder(order) {
    return {
      number: order.id,
      isDraft: false,
      items: order.items.map(function (it) {
        var p = getProduct(it.id);
        return { name: it.name, spec: p ? (p.shortSpecs || []).join(' · ') : '', qty: it.qty, price: it.price, retail: it.retail || it.price };
      }),
      subtotal: order.subtotal,
      discount: order.discount || 0,
      discountLabel: order.discountLabel || (order.promo ? 'Промокод ' + order.promo : ''),
      deliveryCost: order.deliveryCost || 0,
      total: order.total,
      customer: order.customer || {},
      createdAt: order.createdAt
    };
  }

  function offerFromCart() {
    var details = cartDetails();
    if (!details.items.length) return null;
    var totals = computeTotals('delivery', details);
    var u = state.user;
    var d = new Date();
    return {
      number: 'ЧЕРНОВИК-' + pad2(d.getDate()) + pad2(d.getMonth() + 1) + '-' + String(d.getFullYear()).slice(2),
      isDraft: true,
      items: details.items.map(function (it) {
        return { name: it.product.name, spec: (it.product.shortSpecs || []).join(' · '), qty: it.qty, price: it.unit, retail: it.product.price };
      }),
      subtotal: details.subtotal,
      discount: details.discount,
      discountLabel: details.discountLabel,
      deliveryCost: totals.deliveryCost,
      total: totals.total,
      customer: { name: u ? u.name : '', phone: u ? (u.phone || '') : '', email: u ? u.email : '', company: '', inn: '' },
      createdAt: d.toISOString()
    };
  }

  function offerHTML(o) {
    var rows = o.items.map(function (it, i) {
      return '<tr><td class="num">' + (i + 1) + '</td><td><b>' + esc(it.name) + '</b>' + (it.spec ? '<small>' + esc(it.spec) + '</small>' : '') + '</td><td class="num">' + it.qty + '</td><td class="num">' + money(it.price) + '</td><td class="num">' + money(it.price * it.qty) + '</td></tr>';
    }).join('');
    var toWhom = [];
    if (o.customer.company) toWhom.push(esc(o.customer.company) + (o.customer.inn ? ' (ИНН ' + esc(o.customer.inn) + ')' : ''));
    if (o.customer.name) toWhom.push(esc(o.customer.name));
    var positions = o.items.reduce(function (s, it) { return s + it.qty; }, 0);
    var totals = '';
    totals += '<div class="doc-total-row"><span>Товары (' + positions + ' шт.)</span><b>' + money(o.subtotal) + '</b></div>';
    if (o.discount > 0) totals += '<div class="doc-total-row doc-total-row--discount"><span>' + esc(o.discountLabel || 'Скидка') + '</span><b>−' + money(o.discount) + '</b></div>';
    totals += '<div class="doc-total-row"><span>Доставка по России</span><b>' + (o.deliveryCost === 0 ? 'Бесплатно' : money(o.deliveryCost)) + '</b></div>';
    totals += '<div class="doc-total-row doc-total-row--grand"><span>Итого к оплате, с НДС</span><b>' + money(o.total) + '</b></div>';
    var validUntil = new Date(new Date(o.createdAt).getTime() + 14 * 86400000);
    return '<div class="doc-page">' +
      '<div class="doc-toolbar">' +
        '<a class="btn btn--ghost btn--sm" href="cart.html">← Вернуться в корзину</a>' +
        '<span class="doc-toolbar__spacer"></span>' +
        '<button class="btn btn--primary btn--sm" type="button" data-print>' + icon('printer', 'btn__icon') + 'Скачать PDF</button>' +
      '</div>' +
      (o.isDraft ? '<p class="doc-screen-note mono">Черновик по текущей корзине' + (o.customer.name ? ' для ' + esc(o.customer.name) : '') + ' · ' + esc(formatDateLong(o.createdAt)) + ' · чтобы закрепить КП за заказом, оформите заказ — тогда оно сохранится в личном кабинете.</p>' : '') +
      '<article class="doc-paper">' +
        '<header class="doc-head">' +
          docCompanyHTML() +
          '<div class="doc-head__contacts">' + docContactsLine() + '</div>' +
        '</header>' +
        '<div class="doc-title-row"><h1 class="doc-title">Коммерческое предложение № ' + esc(o.number) + '</h1><span class="doc-date">' + esc(formatDateLong(o.createdAt)) + '</span></div>' +
        '<p class="doc-to"><span>Кому:</span> <b>' + (toWhom.length ? toWhom.join(', ') : 'уважаемый клиент') + '</b>' + (o.customer.phone ? ' · тел. ' + esc(o.customer.phone) : '') + (o.customer.email && !o.customer.company ? ' · ' + esc(o.customer.email) : '') + '</p>' +
        '<p class="doc-intro">Delight Focus предлагает оборудование для архитектурной подсветки фасада. Проекторы, линейные светильники, блоки питания, контроллеры и кабельная продукция подобраны в единый комплект и готовы к отгрузке со склада в Махачкале.</p>' +
        '<table class="doc-table"><thead><tr><th class="num">№</th><th>Наименование</th><th class="num">Кол-во</th><th class="num">Цена, ₽</th><th class="num">Сумма, ₽</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<div class="doc-totals">' + totals + '</div>' +
        '<div class="doc-terms"><h3>Условия предложения</h3><ul>' +
          '<li>Коммерческое предложение действительно 14 календарных дней — до ' + esc(formatDateLong(validUntil)) + '</li>' +
          '<li>Цены указаны в рублях и включают НДС 20%.</li>' +
          '<li>Оплата: по счёту для юридических лиц или по ссылке для физических лиц.</li>' +
          '<li>Доставка по России транспортной компанией — бесплатно при заказе от 50 000 ₽, при меньшей сумме — 990 ₽. Самовывоз из Махачкалы — бесплатно.</li>' +
          '<li>Гарантия: светильники — до 5 лет, блоки питания и контроллеры — 3 года.</li>' +
          '<li>Срок поставки: позиции в наличии — 3–5 рабочих дней; под заказ — 3–4 недели. Точный срок подтверждает менеджер.</li>' +
        '</ul></div>' +
        '<footer class="doc-foot">' +
          '<div class="doc-sign"><span>Менеджер Delight Focus</span><i></i><small>подпись</small></div>' +
          '<div class="doc-foot__contacts"><b>' + esc(DF.brand.phone) + '</b><span>' + esc(DF.brand.email) + ' · ' + esc(DF.brand.telegramLabel) + '</span><span>' + esc(DF.brand.address) + '</span></div>' +
        '</footer>' +
        '<p class="doc-demo">Демонстрационный документ прототипа. Формируется в браузере и сохраняется в PDF через диалог печати. Не является публичной офертой; реквизиты компании — шаблонные.</p>' +
      '</article>' +
    '</div>';
  }

  /* Предварительный расчёт подсветки из калькулятора (offer.html?calc=1&…). */
  function offerFromCalc() {
    var area = parseInt(qsParam('area'), 10) || 600;
    var facade = qsParam('facade') || 'residential';
    var type = qsParam('type') || 'contour';
    var res = calcLighting(area, facade, type);
    var oldW = parseInt(qsParam('old'), 10);
    var hours = parseFloat(qsParam('hours')) || 8;
    var tariff = parseFloat(qsParam('tariff')) || 6.5;
    return { res: res, payback: oldW > 0 ? paybackCalc(res, oldW, hours, tariff) : null, createdAt: new Date().toISOString() };
  }

  function calcOfferHTML(c) {
    var res = c.res;
    var dateStr = formatDateLong(c.createdAt);
    var rows = res.items.map(function (it, i) {
      var sub = [it.spec, it.note].filter(Boolean).join(' · ');
      return '<tr><td class="num">' + (i + 1) + '</td><td><b>' + esc(it.name) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</td><td class="num">' + it.qty + ' шт.</td><td class="num">' + money(it.unit) + '</td><td class="num">' + money(it.sum) + '</td></tr>';
    }).join('');
    var vat = Math.round(res.total * 20 / 120);
    var facts = [
      ['Площадь фасада', fmtNum(res.area, 0) + ' м²'],
      ['Тип здания', res.facade.label],
      ['Приём освещения', res.type.label],
      ['Коэффициент сложности', fmtNum(res.coef, 2)],
      ['Светильников', res.fixtureCount + ' шт.'],
      ['Суммарная мощность', fmtNum(res.power, 0) + ' Вт'],
      ['Блоков питания', res.psuCount + ' шт.'],
      ['Контроллеров DMX', res.controllerCount + ' шт.'],
      ['Кабеля К10', res.coils + ' ' + plural(res.coils, ['бухта', 'бухты', 'бухт'])],
      ['Ориентировочный бюджет', money(res.total)]
    ];
    var factsHTML = facts.map(function (f) { return '<div class="doc-fact"><span>' + esc(f[0]) + '</span><b>' + esc(f[1]) + '</b></div>'; }).join('');
    var pbHTML = '';
    if (c.payback) {
      var p = c.payback;
      var hasSave = p.saveKwh > 0 && p.saveMoney > 0;
      var yearsTxt = hasSave ? fmtNum(p.years, 1) + ' года' : '—';
      pbHTML = '<h2 class="doc-subtitle">Окупаемость перехода на LED</h2>' +
        '<div class="doc-facts doc-facts--three">' +
          '<div class="doc-fact"><span>Старый свет</span><b>' + p.n + ' × ' + p.oldW + ' Вт = ' + fmtNum(p.oldKw, 2) + ' кВт</b></div>' +
          '<div class="doc-fact"><span>LED-комплект из расчёта</span><b>' + fmtNum(p.ledKw, 2) + ' кВт</b></div>' +
          '<div class="doc-fact"><span>Режим и тариф</span><b>' + p.hours + ' ч/сутки · ' + fmtNum(p.tariff, 1) + ' ₽/кВт·ч</b></div>' +
        '</div>' +
        '<div class="doc-totals">' +
          '<div class="doc-total-row"><span>Потребление старого света</span><b>' + fmtNum(p.oldKwh, 0) + ' кВт·ч/год</b></div>' +
          '<div class="doc-total-row"><span>Потребление LED-комплекта</span><b>' + fmtNum(p.ledKwh, 0) + ' кВт·ч/год</b></div>' +
          '<div class="doc-total-row"><span>Экономия электроэнергии</span><b>' + fmtNum(Math.max(0, p.saveKwh), 0) + ' кВт·ч/год</b></div>' +
          '<div class="doc-total-row doc-total-row--grand"><span>Экономия в год · окупаемость</span><b>' + money(p.saveMoney) + ' · ' + esc(yearsTxt) + '</b></div>' +
        '</div>' +
        '<p class="doc-intro">Оценка ориентировочная: окупаемость рассчитана по стоимости оборудования из расчёта, без монтажа, обслуживания и роста тарифов; мощность LED-комплекта увеличена на 10% — запас на потери в блоках питания.</p>';
    }
    return '<div class="doc-page">' +
      '<div class="doc-toolbar">' +
        '<a class="btn btn--ghost btn--sm" href="calculator.html">← Вернуться в калькулятор</a>' +
        '<span class="doc-toolbar__spacer"></span>' +
        '<button class="btn btn--primary btn--sm" type="button" data-print>' + icon('printer', 'btn__icon') + 'Скачать PDF</button>' +
      '</div>' +
      '<article class="doc-paper">' +
        '<header class="doc-head">' + docCompanyHTML() + '<div class="doc-head__contacts">' + docContactsLine() + '</div></header>' +
        '<div class="doc-title-row"><h1 class="doc-title">Предварительный расчёт подсветки фасада</h1><span class="doc-date">' + esc(dateStr) + '</span></div>' +
        '<p class="doc-intro">Delight Focus подготовил предварительный расчёт архитектурной подсветки по параметрам, указанным в онлайн-калькуляторе. Расчёт укрупнённый (точность ±15%) и служит для оценки состава комплекта и бюджета; точную спецификацию инженер подготовит после осмотра фасада или по вашим чертежам.</p>' +
        '<div class="doc-facts">' + factsHTML + '</div>' +
        '<table class="doc-table"><thead><tr><th class="num">№</th><th>Позиция</th><th class="num">Кол-во</th><th class="num">Цена, ₽</th><th class="num">Сумма, ₽</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<div class="doc-totals">' +
          '<div class="doc-total-row doc-total-row--grand"><span>Итого по комплекту, с НДС 20%</span><b>' + money(res.total) + '</b></div>' +
          '<div class="doc-total-row doc-total-row--small"><span>В том числе НДС 20%</span><b>' + money(vat) + '</b></div>' +
        '</div>' +
        pbHTML +
        '<div class="doc-terms"><h3>Условия и допущения</h3><ul>' +
          '<li>Расчёт укрупнённый: не учитывает архитектурные детали, высоту установки и конкретные условия объекта.</li>' +
          '<li>В стоимость не входят монтаж, проектирование и доставка.</li>' +
          '<li>Цены указаны в рублях и включают НДС 20%; предварительная оценка действительна 14 календарных дней.</li>' +
          '<li>Гарантия: светильники — до 5 лет, блоки питания и контроллеры — 3 года.</li>' +
        '</ul></div>' +
        '<footer class="doc-foot">' +
          '<div class="doc-sign"><span>Менеджер Delight Focus</span><i></i><small>подпись</small></div>' +
          '<div class="doc-foot__contacts"><b>' + esc(DF.brand.phone) + '</b><span>' + esc(DF.brand.email) + ' · ' + esc(DF.brand.telegramLabel) + '</span><span>' + esc(DF.brand.address) + '</span></div>' +
        '</footer>' +
        '<p class="doc-demo">Демонстрационный документ прототипа. Формируется в браузере и сохраняется в PDF через диалог печати. Не является публичной офертой.</p>' +
      '</article>' +
    '</div>';
  }

  function initOfferPage() {
    var root = document.getElementById('offerRoot');
    if (!root) return;
    if (qsParam('calc') === '1') {
      document.title = 'Предварительный расчёт подсветки — Delight Focus';
      root.innerHTML = calcOfferHTML(offerFromCalc());
      if (qsParam('print') === '1') window.setTimeout(function () { window.print(); }, 700);
      return;
    }
    var offer = null;
    var orderParam = qsParam('order');
    if (orderParam) {
      var order = state.user ? getOrders().filter(function (o) { return o.id === orderParam && o.email === state.user.email; })[0] : null;
      if (order) offer = offerFromOrder(order);
    } else if (qsParam('cart') === '1') {
      offer = offerFromCart();
    }
    if (!offer) {
      root.innerHTML = '<div class="doc-page"><div class="empty-state" style="padding:70px 0">' +
        '<h3>Не удалось сформировать предложение</h3>' +
        '<p>' + (orderParam ? 'Заказ не найден или оформлен под другим аккаунтом. Войдите в личный кабинет и откройте документ из раздела «Мои заказы».' : 'Корзина пуста — добавьте оборудование в каталоге, и мы соберём коммерческое предложение автоматически.') + '</p>' +
        '<div class="empty-state__actions"><a class="btn btn--primary" href="' + (orderParam ? 'account.html#orders' : 'catalog.html') + '">' + (orderParam ? 'В личный кабинет' : 'В каталог') + '</a></div>' +
      '</div></div>';
      return;
    }
    document.title = 'Коммерческое предложение ' + (offer.number ? '№ ' + offer.number + ' ' : '') + '— Delight Focus';
    root.innerHTML = offerHTML(offer);
    if (qsParam('print') === '1') window.setTimeout(function () { window.print(); }, 700);
  }

  var DOC_TYPES = { invoice: 'Счёт на оплату', spec: 'Спецификация', upd: 'УПД (образец)' };

  function docItemsTable(items, withVat) {
    var vatRate = 20;
    var rows = items.map(function (it, i) {
      var sum = it.price * it.qty;
      return '<tr><td class="num">' + (i + 1) + '</td><td><b>' + esc(it.name) + '</b>' + (it.spec ? '<small>' + esc(it.spec) + '</small>' : '') + '</td><td class="num">шт.</td><td class="num">' + it.qty + '</td><td class="num">' + money(it.price) + '</td><td class="num">' + money(sum) + '</td>' + (withVat ? '<td class="num">' + money(Math.round(sum * vatRate / (100 + vatRate))) + '</td>' : '') + '</tr>';
    }).join('');
    return '<table class="doc-table"><thead><tr><th class="num">№</th><th>Наименование товара</th><th class="num">Ед.</th><th class="num">Кол-во</th><th class="num">Цена, ₽</th><th class="num">Сумма, ₽</th>' + (withVat ? '<th class="num">НДС 20%, ₽</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function initDocsPage() {
    var root = document.getElementById('docsRoot');
    if (!root) return;
    var orderParam = qsParam('order');
    var type = qsParam('type');
    if (!DOC_TYPES[type]) type = 'invoice';
    var order = (orderParam && state.user) ? getOrders().filter(function (o) { return o.id === orderParam && o.email === state.user.email; })[0] : null;
    if (!order) {
      root.innerHTML = '<div class="doc-page"><div class="empty-state" style="padding:70px 0">' +
        '<h3>Документ недоступен</h3>' +
        '<p>' + (!state.user ? 'Документы по заказам доступны после входа в личный кабинет.' : 'Заказ не найден или оформлен под другим аккаунтом.') + '</p>' +
        '<div class="empty-state__actions"><a class="btn btn--primary" href="' + (state.user ? 'account.html#orders' : 'account.html?tab=login') + '">' + (state.user ? 'К заказам' : 'Войти в кабинет') + '</a></div>' +
      '</div></div>';
      return;
    }
    document.title = DOC_TYPES[type] + ' по заказу ' + order.id + ' — Delight Focus';
    var tabs = Object.keys(DOC_TYPES).map(function (id) {
      return '<a class="doc-tab' + (id === type ? ' is-active' : '') + '" href="docs.html?order=' + encodeURIComponent(order.id) + '&type=' + id + '">' + DOC_TYPES[id] + '</a>';
    }).join('');
    var toolbar = '<div class="doc-toolbar">' + tabs + '<span class="doc-toolbar__spacer"></span><a class="btn btn--ghost btn--sm" href="account.html#orders">К заказам</a><button class="btn btn--primary btn--sm" type="button" data-print>' + icon('printer', 'btn__icon') + 'Скачать PDF</button></div>';
    var r = DF.requisites || {};
    var supplier = '<b>' + esc(r.legalName) + '</b>, ИНН ' + esc(r.inn) + ', КПП ' + esc(r.kpp) + ', ОГРН ' + esc(r.ogrn) + ', ' + esc(r.address);
    var buyer = order.customer.company
      ? '<b>' + esc(order.customer.company) + '</b>, ИНН ' + esc(order.customer.inn || '—') + ', ' + esc(order.customer.address || '')
      : '<b>' + esc(order.customer.name) + '</b>' + (order.customer.address ? ', ' + esc(order.customer.address) : '');
    var items = order.items.map(function (it) {
      var p = getProduct(it.id);
      return { name: it.name, spec: p ? (p.shortSpecs || []).join(' · ') : '', qty: it.qty, price: it.price };
    });
    var goods = order.subtotal - (order.discount || 0);
    var total = order.total;
    var vat = Math.round(total * 20 / 120);
    var dateStr = formatDateLong(order.createdAt);
    var docNo = order.id.replace(/^DF-/, '');
    var body = '';

    if (type === 'invoice') {
      body = '<div class="doc-title-row"><h1 class="doc-title">Счёт на оплату № ' + esc(order.id) + ' от ' + esc(dateStr) + '</h1></div>' +
        '<div class="doc-parties"><p><span>Поставщик:</span> ' + supplier + '</p><p><span>Покупатель:</span> ' + buyer + '</p><p><span>Основание:</span> заказ № ' + esc(order.id) + ' на сайте delight-focus</p></div>' +
        docItemsTable(items, false) +
        '<div class="doc-totals">' +
          '<div class="doc-total-row"><span>Итого</span><b>' + money(order.subtotal) + '</b></div>' +
          (order.discount ? '<div class="doc-total-row doc-total-row--discount"><span>' + esc(order.discountLabel || (order.promo ? 'Промокод ' + order.promo : 'Скидка')) + '</span><b>−' + money(order.discount) + '</b></div>' : '') +
          '<div class="doc-total-row"><span>Доставка</span><b>' + (order.deliveryCost ? money(order.deliveryCost) : 'Бесплатно') + '</b></div>' +
          '<div class="doc-total-row doc-total-row--grand"><span>Всего к оплате</span><b>' + money(total) + '</b></div>' +
          '<div class="doc-total-row doc-total-row--small"><span>В том числе НДС 20%</span><b>' + money(vat) + '</b></div>' +
        '</div>' +
        '<div class="doc-bank"><h3>Банковские реквизиты поставщика</h3><p>' + esc(r.bankName) + '<br>БИК ' + esc(r.bik) + ' · р/с ' + esc(r.account) + ' · к/с ' + esc(r.corrAccount) + '<br>Получатель: ' + esc(r.legalName) + ', ИНН ' + esc(r.inn) + ', КПП ' + esc(r.kpp) + '</p></div>' +
        '<p class="doc-sign">Руководитель ____________________ / ' + esc(r.director) + ' /</p>' +
        '<p class="doc-sign">Главный бухгалтер ____________________</p>';
    } else if (type === 'spec') {
      body = '<div class="doc-title-row"><h1 class="doc-title">Спецификация № ' + esc(order.id) + ' от ' + esc(dateStr) + '</h1></div>' +
        '<div class="doc-parties"><p><span>Поставщик:</span> ' + supplier + '</p><p><span>Покупатель:</span> ' + buyer + '</p></div>' +
        docItemsTable(items, false) +
        '<div class="doc-totals">' +
          '<div class="doc-total-row"><span>Итого</span><b>' + money(order.subtotal) + '</b></div>' +
          (order.discount ? '<div class="doc-total-row doc-total-row--discount"><span>' + esc(order.discountLabel || (order.promo ? 'Промокод ' + order.promo : 'Скидка')) + '</span><b>−' + money(order.discount) + '</b></div>' : '') +
          '<div class="doc-total-row"><span>Доставка</span><b>' + (order.deliveryCost ? money(order.deliveryCost) : 'Бесплатно') + '</b></div>' +
          '<div class="doc-total-row doc-total-row--grand"><span>Всего, с НДС</span><b>' + money(total) + '</b></div>' +
        '</div>' +
        '<div class="doc-terms"><h3>Условия поставки</h3><ul>' +
          '<li>Цены указаны в рублях с учётом НДС 20%.</li>' +
          '<li>Гарантия: светильники — до 5 лет, блоки питания и контроллеры — 3 года.</li>' +
          '<li>Доставка: ' + esc(order.deliveryLabel) + (order.deliveryMethod === 'delivery' && order.customer.city ? ', ' + esc(order.customer.city) : '') + '.</li>' +
          '<li>Срок поставки: позиции в наличии — 3–5 рабочих дней; под заказ — 3–4 недели.</li>' +
        '</ul></div>' +
        '<div class="doc-sign-row"><div class="doc-sign"><span>Поставщик</span><i></i><small>подпись</small></div><div class="doc-sign"><span>Покупатель</span><i></i><small>подпись</small></div></div>';
    } else {
      body = '<div class="doc-title-row"><h1 class="doc-title">Универсальный передаточный документ (образец)</h1></div>' +
        '<div class="doc-parties">' +
          '<p><span>Статус:</span> 1 — счёт-фактура и передаточный документ (акт)</p>' +
          '<p><span>Продавец:</span> ' + supplier + '</p><p><span>Покупатель:</span> ' + buyer + '</p>' +
          '<p><span>Основание:</span> заказ № ' + esc(order.id) + ' от ' + esc(dateStr) + ', № документа ' + esc(docNo) + '</p>' +
        '</div>' +
        docItemsTable(items, true) +
        '<div class="doc-totals">' +
          '<div class="doc-total-row"><span>Всего к оплате</span><b>' + money(total) + '</b></div>' +
          '<div class="doc-total-row doc-total-row--small"><span>В том числе НДС 20%</span><b>' + money(vat) + '</b></div>' +
        '</div>' +
        '<p class="doc-sign">Хозяйственная операция: реализация светотехнического оборудования.</p>' +
        '<div class="doc-sign-row">' +
          '<div class="doc-sign"><span>Отгрузку произвёл (продавец)</span><i></i><small>подпись / М.П.</small></div>' +
          '<div class="doc-sign"><span>Груз получил (покупатель)</span><i></i><small>подпись</small></div>' +
        '</div>';
    }

    root.innerHTML = '<div class="doc-page">' + toolbar +
      '<article class="doc-paper doc-paper--doc">' +
        '<header class="doc-head">' + docCompanyHTML() + '<div class="doc-head__contacts">' + docContactsLine() + '</div></header>' +
        body +
        '<p class="doc-demo">Шаблон документа для демонстрации. Реквизиты поставщика берутся из assets/js/data.js и сейчас шаблонные (ИНН, КПП, банк, директор — заполните своими). Перед отправкой контрагенту проверьте суммы и согласуйте форму с бухгалтерией.</p>' +
      '</article></div>';
    if (qsParam('print') === '1') window.setTimeout(function () { window.print(); }, 700);
  }

  /* ========================================================================
     Отзывы, блог
     ======================================================================== */

  function userReviews() {
    var raw = store.get(KEYS.reviews, []);
    return Array.isArray(raw) ? raw.filter(function (r) { return r && r.name && r.text; }) : [];
  }

  function allReviews() { return userReviews().concat(DF.reviews || []); }

  function starsHTML(rating, cls) {
    var n = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
    var out = '';
    for (var i = 1; i <= 5; i++) out += '<span class="star' + (i <= n ? ' is-on' : '') + '">' + icon('star') + '</span>';
    return '<span class="stars' + (cls ? ' ' + cls : '') + '" role="img" aria-label="Оценка ' + n + ' из 5">' + out + '</span>';
  }

  function reviewCardHTML(r) {
    var project = r.project ? getProject(r.project) : null;
    return '<article class="review-card reveal">' +
      '<div class="review-card__head">' +
        '<span class="review-card__avatar" aria-hidden="true">' + esc(initials(r.name)) + '</span>' +
        '<div class="review-card__who"><b>' + esc(r.name) + '</b><span>' + esc([r.role, r.city].filter(Boolean).join(' · ')) + '</span></div>' +
        (r.mine ? '<span class="badge badge--muted">Ваш отзыв</span>' : '') +
      '</div>' +
      '<div class="review-card__meta">' + starsHTML(r.rating) + '<span class="mono">' + esc(formatDateLong(r.date)) + '</span></div>' +
      '<p class="review-card__text">' + esc(r.text) + '</p>' +
      (project ? '<a class="arrow-link" href="case.html?id=' + project.id + '">Проект «' + esc(project.title) + '» ' + icon('arrowUpRight') + '</a>' : '') +
    '</article>';
  }

  function renderReviews() {
    var list = allReviews();
    var sum = list.reduce(function (s, r) { return s + (Number(r.rating) || 0); }, 0);
    var avg = list.length ? sum / list.length : 0;
    var summary = document.getElementById('reviewsSummary');
    if (summary) {
      var five = list.filter(function (r) { return Number(r.rating) === 5; }).length;
      var share = list.length ? Math.round(five / list.length * 100) : 0;
      summary.innerHTML = '<div class="reviews-summary__score"><b>' + avg.toFixed(1).replace('.', ',') + '</b>' + starsHTML(avg) + '<span>' + list.length + ' ' + plural(list.length, ['отзыв', 'отзыва', 'отзывов']) + '</span></div>' +
        '<div class="reviews-summary__text"><p>Собираем обратную связь после каждого объекта — от управляющих жилых комплексов и застройщиков до монтажных бригад и проектировщиков. ' + share + '% клиентов поставили оценку 5 из 5.</p><p class="summary-note">Отзывы на этой странице — демонстрационные (кроме ваших собственных, они хранятся только в вашем браузере).</p></div>';
    }
    var grid = document.getElementById('reviewsGrid');
    if (grid) {
      grid.innerHTML = list.map(reviewCardHTML).join('');
      initReveal(grid);
    }
  }

  function handleReviewSubmit(e) {
    e.preventDefault();
    var form = e.currentTarget;
    clearFormErrors(form);
    clearFormStatus(form);
    var name = document.getElementById('rvName');
    var text = document.getElementById('rvText');
    var consent = document.getElementById('rvConsent');
    var ratingEl = form.querySelector('input[name="rvRating"]:checked');
    var ok = true;
    if (!validateField(name, validName(name.value), 'Укажите имя — минимум 2 символа')) ok = false;
    if (!validateField(text, String(text.value).trim().length >= 30, 'Расскажите подробнее — минимум 30 символов')) ok = false;
    if (consent && !consent.checked) {
      var box = consent.closest('.checkbox');
      if (box) box.classList.add('is-invalid');
      ok = false;
    }
    if (!ok) {
      setFormStatus(form, 'Проверьте выделенные поля.', 'error');
      focusFirstInvalid(form);
      return;
    }
    var list = userReviews();
    var d = new Date();
    list.unshift({
      id: 'u-' + d.getTime().toString(36),
      name: name.value.trim().replace(/\s+/g, ' '),
      role: (document.getElementById('rvRole') || {}).value ? document.getElementById('rvRole').value.trim() : '',
      city: (document.getElementById('rvCity') || {}).value ? document.getElementById('rvCity').value.trim() : '',
      rating: ratingEl ? parseInt(ratingEl.value, 10) || 5 : 5,
      date: d.toISOString().slice(0, 10),
      project: (document.getElementById('rvProject') || {}).value || '',
      text: text.value.trim(),
      mine: true
    });
    store.set(KEYS.reviews, list);
    form.reset();
    setFormStatus(form, 'Спасибо! Отзыв опубликован и сохранён в вашем браузере.', 'success');
    renderReviews();
    toast('Спасибо за отзыв!');
  }

  function initReviewsPage() {
    var root = document.getElementById('reviewsRoot');
    if (!root) return;
    var sel = document.getElementById('rvProject');
    if (sel) {
      sel.innerHTML = '<option value="">Без привязки к проекту</option>' + DF.projects.map(function (p) { return '<option value="' + p.id + '">' + esc(p.title) + ' — ' + esc(p.city) + '</option>'; }).join('');
    }
    var form = document.getElementById('reviewForm');
    if (form) form.addEventListener('submit', handleReviewSubmit);
    renderReviews();
  }

  function postCardHTML(post) {
    return '<article class="post-card reveal">' +
      '<a class="post-card__media" href="article.html?id=' + post.id + '"><img src="' + post.image + '" alt="" loading="lazy" width="720" height="430"><span class="post-card__tag">' + esc(post.tag) + '</span></a>' +
      '<div class="post-card__body">' +
        '<div class="post-card__meta mono"><span>' + esc(formatDateLong(post.date)) + '</span><span>' + esc(post.read) + ' чтения</span></div>' +
        '<h3 class="post-card__title"><a href="article.html?id=' + post.id + '">' + esc(post.title) + '</a></h3>' +
        '<p class="post-card__excerpt">' + esc(post.excerpt) + '</p>' +
        '<a class="arrow-link" href="article.html?id=' + post.id + '">Читать статью ' + icon('arrowUpRight') + '</a>' +
      '</div>' +
    '</article>';
  }

  var blogState = { tag: 'Все' };

  function initBlogPage() {
    var grid = document.getElementById('blogGrid');
    if (!grid) return;
    var tags = ['Все'];
    (DF.posts || []).forEach(function (p) { if (tags.indexOf(p.tag) === -1) tags.push(p.tag); });
    var host = document.getElementById('blogTags');
    var render = function () {
      if (host) {
        host.innerHTML = tags.map(function (t) {
          return '<button class="chip' + (t === blogState.tag ? ' is-active' : '') + '" type="button" data-blog-tag="' + esc(t) + '" aria-pressed="' + (t === blogState.tag ? 'true' : 'false') + '">' + esc(t) + '</button>';
        }).join('');
      }
      var list = (DF.posts || []).filter(function (p) { return blogState.tag === 'Все' || p.tag === blogState.tag; });
      grid.innerHTML = list.map(postCardHTML).join('');
      initReveal(grid);
    };
    render();
    if (host) {
      host.addEventListener('click', function (e) {
        var b = e.target.closest('[data-blog-tag]');
        if (!b) return;
        blogState.tag = b.getAttribute('data-blog-tag');
        render();
      });
    }
  }

  function initWarrantyPage() {
    var host = document.getElementById('certGrid');
    if (!host) return;
    host.innerHTML = (DF.certificates || []).map(function (c, i) {
      return '<article class="cert-card reveal" data-delay="' + (i % 3) + '">' +
        '<div class="cert-card__top"><span class="cert-card__tag">' + esc(c.tag) + '</span><span class="cert-card__seal" aria-hidden="true">' + icon('shield') + '</span></div>' +
        '<h3 class="cert-card__title">' + esc(c.title) + '</h3>' +
        '<p class="cert-card__sub">' + esc(c.subtitle) + '</p>' +
        '<dl class="cert-card__meta"><div><dt>Номер</dt><dd class="mono">' + esc(c.number) + '</dd></div><div><dt>Действует</dt><dd>' + esc(c.validity) + '</dd></div><div><dt>Кем выдан</dt><dd>' + esc(c.issuer) + '</dd></div><div><dt>Область</dt><dd>' + esc(c.scope) + '</dd></div></dl>' +
        '<a class="btn btn--outline btn--sm" href="contacts.html">' + icon('file', 'btn__icon') + 'Запросить копию</a>' +
      '</article>';
    }).join('');
    initReveal(host);
  }

  function initArticlePage() {
    var root = document.getElementById('articleRoot');
    if (!root) return;
    var post = getPost(qsParam('id'));
    if (!post) {
      root.innerHTML = '<div class="container"><div class="empty-state" style="padding:90px 0"><h3>Статья не найдена</h3><p>Возможно, ссылка устарела. Все материалы блога — на отдельной странице.</p><div class="empty-state__actions"><a class="btn btn--primary" href="blog.html">Все статьи</a></div></div></div>';
      return;
    }
    document.title = post.title + ' — блог Delight Focus';
    var blocks = (post.blocks || []).map(function (b) {
      if (b.h) return '<h2 class="article__h">' + esc(b.h) + '</h2>';
      if (b.ul) return '<ul class="article__list">' + b.ul.map(function (li) { return '<li>' + esc(li) + '</li>'; }).join('') + '</ul>';
      return '<p>' + esc(b.p || '') + '</p>';
    }).join('');
    var others = (DF.posts || []).filter(function (p) { return p.id !== post.id; }).slice(0, 3);
    var calcHref = post.id === 'raschet-svetilnikov' ? 'calculator.html' : 'calculator.html?type=combined';
    root.innerHTML =
      '<article class="article">' +
        '<header class="article__head"><div class="container">' +
          '<nav class="breadcrumbs" aria-label="Хлебные крошки"><a href="index.html">Главная</a><span aria-hidden="true">/</span><a href="blog.html">Блог</a><span aria-hidden="true">/</span><span aria-current="page">' + esc(post.tag) + '</span></nav>' +
          '<span class="eyebrow eyebrow--accent">Блог · ' + esc(post.tag) + '</span>' +
          '<h1 class="h1 article__title">' + esc(post.title) + '</h1>' +
          '<div class="article__meta mono"><span>' + esc(formatDateLong(post.date)) + '</span><span>' + esc(post.read) + ' чтения</span></div>' +
        '</div></header>' +
        '<div class="container"><div class="article__media"><img src="' + post.image + '" alt="' + esc(post.title) + '" width="1400" height="760"></div></div>' +
        '<div class="container"><div class="article__body">' + blocks +
          '<div class="article__cta">' +
            '<div><b>Посчитайте свет для своего фасада</b><span>Калькулятор за пару секунд подберёт светильники, блоки питания, кабель и ориентировочный бюджет.</span></div>' +
            '<div class="article__cta-actions"><a class="btn btn--primary btn--sm" href="' + calcHref + '">Калькулятор подсветки</a><a class="btn btn--outline btn--sm" href="catalog.html">Каталог оборудования</a></div>' +
          '</div>' +
        '</div></div>' +
      '</article>' +
      '<section class="section section--tight section--band"><div class="container">' +
        '<div class="section-head"><div class="section-head__main"><span class="section-head__index">Читайте также</span><h2 class="h2 section-head__title">Другие статьи <em>блога</em></h2></div><div class="section-head__aside"><a class="arrow-link" href="blog.html">Все статьи ' + icon('arrowUpRight') + '</a></div></div>' +
        '<div class="blog-grid">' + others.map(postCardHTML).join('') + '</div>' +
      '</div></section>';
    initReveal(root);
  }

  /* ========================================================================
     Общие обработчики и запуск
     ======================================================================== */

  function onDocClick(e) {
    var qmOpen = document.body.classList.contains('qm-open');
    var qmHit = e.target.closest ? e.target.closest('#quickMenu, [data-action="toggle-quick-menu"], [data-action="close-quick-menu"]') : null;
    if (qmOpen && !qmHit) { setQuickMenu(false); return; }

    var t = e.target.closest ? e.target.closest('[data-action]') : null;
    if (t) {
      var action = t.getAttribute('data-action');
      if (action === 'toggle-menu') setMenu(!document.body.classList.contains('menu-open'));
      else if (action === 'close-menu') setMenu(false);
      else if (action === 'toggle-quick-menu') {
        setQuickMenu(!qmOpen, t.getAttribute('data-quick-focus'));
        return;
      } else if (action === 'close-quick-menu') {
        setQuickMenu(false);
        return;
      }
    }
    if (qmOpen) {
      var qmLink = e.target.closest ? e.target.closest('#quickMenu a[href]') : null;
      if (qmLink) { setQuickMenu(false); return; }
    }

    t = e.target.closest('[data-add-cart]');
    if (t) {
      var qty = 1;
      if (t.getAttribute('data-use-qty') === 'true') {
        var qtyInput = document.getElementById('productQty');
        qty = qtyInput ? (parseInt(qtyInput.value, 10) || 1) : 1;
      }
      if (addToCart(t.getAttribute('data-add-cart'), qty)) {
        t.classList.add('is-added');
        window.setTimeout(function () { t.classList.remove('is-added'); }, 1300);
        var label = t.querySelector('span');
        if (label && t.dataset.label) {
          var original = t.dataset.label;
          label.textContent = 'Добавлено ✓';
          window.setTimeout(function () { label.textContent = original; }, 1500);
        }
      }
      return;
    }

    t = e.target.closest('[data-toggle-fav]');
    if (t) { toggleFavorite(t.getAttribute('data-toggle-fav')); return; }

    t = e.target.closest('[data-toggle-compare]');
    if (t) { toggleCompare(t.getAttribute('data-toggle-compare')); return; }

    t = e.target.closest('[data-compare-remove]');
    if (t) { removeCompare(t.getAttribute('data-compare-remove')); if (PAGE === 'compare') renderComparePage(); return; }

    t = e.target.closest('[data-compare-clear]');
    if (t) { clearCompare(); if (PAGE === 'compare') renderComparePage(); return; }

    t = e.target.closest('[data-compare-diff]');
    if (t) {
      var table = document.getElementById('compareTable');
      if (!table) return;
      var on = !table.classList.contains('compare-table--diff-only');
      table.classList.toggle('compare-table--diff-only', on);
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-pressed', on ? 'true' : 'false');
      return;
    }

    t = e.target.closest('[data-add-kit]');
    if (t) { addKitToCart(t.getAttribute('data-add-kit')); return; }

    t = e.target.closest('[data-calc-add]');
    if (t) { addCalcToCart(); return; }

    t = e.target.closest('[data-calc-send]');
    if (t) { sendCalcToForm(); return; }

    t = e.target.closest('[data-calc-pdf]');
    if (t) { openCalcPdf(); return; }

    t = e.target.closest('[data-light-type]');
    if (t) { setLightType(t.getAttribute('data-light-type')); return; }

    t = e.target.closest('[data-buy-project]');
    if (t) { buyProjectEquipment(t.getAttribute('data-buy-project')); return; }

    t = e.target.closest('[data-print]');
    if (t) { window.print(); return; }

    t = e.target.closest('[data-repeat-order]');
    if (t) { repeatOrder(t.getAttribute('data-repeat-order')); return; }

    t = e.target.closest('[data-partner-off]');
    if (t) { partnerOff(); return; }

    t = e.target.closest('[data-facet-group]');
    if (t && PAGE === 'catalog') { toggleFacet(t.getAttribute('data-facet-group'), t.getAttribute('data-facet-value')); return; }

    t = e.target.closest('[data-project-open]');
    if (t && PAGE === 'projects') { e.preventDefault(); openProjectModal(t.getAttribute('data-project-open')); return; }

    t = e.target.closest('[data-gallery-open]');
    if (t && PAGE === 'case') { openCaseLightbox(parseInt(t.getAttribute('data-gallery-open'), 10) || 0); return; }

    t = e.target.closest('[data-gallery-nav]');
    if (t && PAGE === 'case') { openCaseLightbox(caseGallery.index + (parseInt(t.getAttribute('data-gallery-nav'), 10) || 0)); return; }

    t = e.target.closest('[data-modal-close]');
    if (t) { closeModal(); return; }

    if (e.target.closest('#catalogReset')) {
      if (PAGE === 'catalog') resetCatalogFilters();
      return;
    }

    t = e.target.closest('[data-catalog-category]');
    if (t) { catalogState.category = t.getAttribute('data-catalog-category'); renderCatalog(); return; }

    t = e.target.closest('[data-project-filter]');
    if (t) {
      projectsFilter.category = t.getAttribute('data-project-filter');
      $$('[data-project-filter]').forEach(function (c) { c.classList.toggle('is-active', c === t); });
      renderProjectsGrid();
      return;
    }

    t = e.target.closest('[data-auth-tab]');
    if (t) { switchAuthTab(t.getAttribute('data-auth-tab')); return; }

    t = e.target.closest('[data-toggle-pass]');
    if (t) {
      var passInput = document.getElementById(t.getAttribute('data-toggle-pass'));
      if (passInput) {
        var show = passInput.type === 'password';
        passInput.type = show ? 'text' : 'password';
        t.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
        t.setAttribute('aria-pressed', show ? 'true' : 'false');
      }
      return;
    }

    t = e.target.closest('[data-account-tab]');
    if (t) { switchAccountTab(t.getAttribute('data-account-tab')); return; }

    t = e.target.closest('[data-account-action]');
    if (t && t.getAttribute('data-account-action') === 'logout') { logout(); return; }

    t = e.target.closest('[data-pay-order]');
    if (t) { payOrderDemo(t.getAttribute('data-pay-order')); return; }
  }

  function init() {
    loadState();
    renderHeader();
    renderFooter();
    initPhoneMasks();

    window.addEventListener('scroll', syncHeaderScroll, { passive: true });
    document.addEventListener('keydown', modalKeydown);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (document.body.classList.contains('menu-open')) setMenu(false);
        if (document.body.classList.contains('qm-open')) setQuickMenu(false);
      }
    });
    document.addEventListener('click', onDocClick);
    document.addEventListener('input', function (e) {
      var el = e.target;
      if (el && el.matches && el.matches('.input, .select, .textarea')) clearFieldError(el);
    });
    document.addEventListener('change', function (e) {
      var el = e.target;
      if (el && el.matches && el.matches('.checkbox input')) {
        var box = el.closest('.checkbox');
        if (box) box.classList.remove('is-invalid');
      }
    });

    syncCompareUI();

    if (PAGE === 'home') initHome();
    else if (PAGE === 'projects') initProjectsPage();
    else if (PAGE === 'catalog') initCatalogPage();
    else if (PAGE === 'product') initProductPage();
    else if (PAGE === 'cart') initCartPage();
    else if (PAGE === 'account') initAccountPage();
    else if (PAGE === 'contacts') initContactsPage();
    else if (PAGE === 'partners') bindLeadForm(document.getElementById('partnerForm'), 'Партнёрская заявка');
    else if (PAGE === 'kits') initKitsPage();
    else if (PAGE === 'calculator') initCalculatorPage();
    else if (PAGE === 'compare') initComparePage();
    else if (PAGE === 'case') initCasePage();
    else if (PAGE === 'offer') initOfferPage();
    else if (PAGE === 'docs') initDocsPage();
    else if (PAGE === 'reviews') initReviewsPage();
    else if (PAGE === 'blog') initBlogPage();
    else if (PAGE === 'article') initArticlePage();
    else if (PAGE === 'warranty') initWarrantyPage();
    else if (PAGE === 'tryon') initTryonPage();

    initReveal(document);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

})();
