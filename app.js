/* Miss Crimson Game Room - shared logic (login, coins bar, server calls) */
(function () {
  "use strict";

  // ---- Settings -------------------------------------------------------
  var SUPABASE_URL = "https://xyxxfcwpxtnsiefmjblu.supabase.co";
  var SUPABASE_KEY = "sb_publishable_MWHSfhdifgqzbksmoXSWvg_x2_m9GF5"; // public key, safe in the page
  var X_PROFILE = "https://x.com/miss_crimson93";
  var PAY = {
    youpay: "https://youpay.me/miss_crimson",
    throne: "https://throne.com/miss_crimson93"            // add your Throne link here, e.g. "https://throne.com/yourname"
  };
  // ---------------------------------------------------------------------

  var MESSAGES = {
    not_logged_in: "Please log in first.",
    not_enough_coins: "You do not have enough coins for that.",
    daily_limit_reached: "That would pass your daily limit. You can change it on your account page.",
    below_minimum: "That is below the minimum for this game.",
    bad_amount: "Please check the amount. The minimum payment is $10.",
    bad_platform: "Please choose YouPay or Throne.",
    too_many_pending: "You already have five payments waiting for my confirmation.",
    bad_choice: "Please pick one of the three cards.",
    bad_intensity: "Please choose one of the options.",
    bad_limit: "Please enter a valid limit.",
    text_too_long: "That text is too long.",
    not_admin: "Only admins can do that.",
    not_pending: "This was already handled.",
    would_go_negative: "That would take the balance below zero.",
    no_such_user: "That user does not exist.",
    no_rewards: "No rewards are set up yet. Please try again later.",
    bad_code: "This code is wrong, already used or expired. Please create a new one.",
    same_account: "You are logged in with the account that created the code. Log in with the other method first.",
    bad_confirm: "Please type DELETE to confirm.",
    ranking_name_required: "Please complete your setup on your account page first: ranking name, preferences and daily limit. You need it before you can play or add coins.",
    prefs_required: "Please complete your setup on your account page first: ranking name, preferences and daily limit. You need it before you can play or add coins.",
    limit_required: "Please complete your setup on your account page first: ranking name, preferences and daily limit. You need it before you can play or add coins.",
    nogos_required: "Please fill in your limits and no-gos. Write none if there is nothing.",
    bad_name: "Please choose a name with 2 to 24 characters and no web addresses.",
    name_taken: "This name is already taken. Please choose another one.",
    admin_cannot_delete: "Admin accounts cannot be deleted here."
  };

  var sb = null, session = null, state = null, userId = null;
  var listeners = [];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmt(n) { return Number(n || 0).toLocaleString("en-US"); }
  function $(id) { return document.getElementById(id); }

  function friendly(error) {
    var key = error && error.message ? String(error.message).trim() : "";
    return MESSAGES[key] || "Something went wrong. Please try again.";
  }

  async function rpc(name, args) {
    var res = await sb.rpc(name, args || {});
    if (res.error) {
      var e = new Error(friendly(res.error));
      e.code = res.error.message;
      throw e;
    }
    return res.data;
  }

  async function loadState() {
    if (!session) { state = null; return null; }
    try { state = await rpc("get_my_state"); } catch (e) { state = null; }
    return state;
  }

  function setBarMessage(text) {
    var bar = $("bar");
    if (!bar) return;
    var p = bar.querySelector(".barmsg");
    if (!p) { p = document.createElement("p"); p.className = "barmsg"; bar.appendChild(p); }
    p.textContent = text;
  }

  async function login(provider) {
    var redirect = location.origin + location.pathname;
    var res = await sb.auth.signInWithOAuth({ provider: provider, options: { redirectTo: redirect } });
    if (res.error) {
      setBarMessage(provider === "x"
        ? "Login with X is not available yet. Please use Discord."
        : "Login is not available right now. Please try again later.");
    }
  }

  async function logout() {
    try { await sb.auth.signOut(); } catch (e) {}
    location.href = "./";
  }

  function renderBar() {
    var bar = $("bar");
    if (!bar) return;
    if (!session) {
      bar.innerHTML =
        '<div class="coins">Your coins: <strong>-</strong><small>log in to see your balance</small></div>' +
        '<div class="login">' +
        '<button class="sm" type="button" data-login="discord">Log in with Discord</button>' +
        '<button class="sm alt" type="button" data-login="x">Log in with X</button>' +
        "</div>";
    } else if (!state) {
      bar.innerHTML =
        '<div class="coins">Signed in<small>your account could not be loaded, please reload</small></div>' +
        '<div class="login"><button class="sm alt" type="button" id="logoutBtn">Log out</button></div>';
    } else {
      bar.innerHTML =
        '<div class="coins"><span class="who">' + esc(state.display_name) + "</span>" +
        'Coins: <strong id="coinCount">' + fmt(state.balance) + "</strong></div>" +
        '<div class="login">' +
        '<a class="btn sm" href="account.html" data-pay>Add coins</a>' +
        '<a class="btn sm alt" href="account.html">Account</a>' +
        (state.is_admin ? '<a class="btn sm alt" href="admin.html">Admin</a>' : "") +
        '<button class="sm alt" type="button" id="logoutBtn">Log out</button>' +
        "</div>";
    }
    Array.prototype.forEach.call(bar.querySelectorAll("[data-login]"), function (b) {
      b.addEventListener("click", function () { login(b.getAttribute("data-login")); });
    });
    var lo = $("logoutBtn");
    if (lo) lo.addEventListener("click", logout);
  }

  function setBalance(n) {
    if (state) state.balance = n;
    var c = $("coinCount");
    if (c) c.textContent = fmt(n);
  }

  async function refreshState() {
    await loadState();
    renderBar();
    return state;
  }

  // onChange(fn): called when the logged-in user changes (login, logout)
  function onChange(fn) { listeners.push(fn); }

  async function init() {
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    var res = await sb.auth.getSession();
    session = res.data ? res.data.session : null;
    userId = session && session.user ? session.user.id : null;
    await loadState();
    renderBar();

    sb.auth.onAuthStateChange(function (event, s) {
      var newId = s && s.user ? s.user.id : null;
      session = s;
      if (newId === userId) return;           // token refresh etc., nothing changed
      userId = newId;
      setTimeout(async function () {
        await loadState();
        renderBar();
        listeners.forEach(function (fn) { try { fn(state); } catch (e) {} });
      }, 0);
    });
    return state;
  }

  // Prices per game from the database (falls back to the defaults)
  async function getCosts() {
    var m = { dice: 10, wheel: 100, cards: 50 };
    try {
      var r = await sb.from("game_config").select("game,min_cost");
      if (r.data) r.data.forEach(function (x) { m[x.game] = x.min_cost; });
    } catch (e) {}
    return m;
  }

  // Draw a die face (3x3 grid of pips) into an element
  var PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function renderFace(el, n) {
    var h = "";
    for (var i = 0; i < 9; i++) h += PIPS[n].indexOf(i) > -1 ? '<i class="pip"></i>' : "<i></i>";
    el.innerHTML = h;
    el.setAttribute("aria-label", "Die showing " + n);
  }

  // ---- Payment chooser (any element with data-pay opens it) ----
  var payBox = null, payLast = null;
  function closePay() {
    if (!payBox) return;
    payBox.parentNode.removeChild(payBox); payBox = null;
    document.removeEventListener("keydown", payKey);
    if (payLast && payLast.focus) payLast.focus();
  }
  function payKey(e) { if (e.key === "Escape") closePay(); }
  function showPay(from, view) {
    if (payBox) return;
    payLast = from || null;
    var onAccount = /account\.html$/.test(location.pathname);
    var inner;
    if (view === "login") {
      inner = '<h2 id="payTitle">Log in first</h2>' +
        '<p>Coins belong to your account. Log in with Discord or X, then come back here to add coins.</p>' +
        '<button type="button" data-login="discord">Log in with Discord</button>' +
        '<button type="button" class="alt" data-login="x">Log in with X</button>';
    } else if (view === "name") {
      inner = '<h2 id="payTitle">Complete your setup first</h2>' +
        '<p>Before you can add coins or play, please choose your ranking name, fill in your preferences and set a daily limit on your account page.</p>' +
        (onAccount ? '<button type="button" id="payName">Go to my account</button>'
                   : '<a class="btn" href="account.html#ranking-name">Go to my account</a>');
    } else {
      inner = '<h2 id="payTitle">Send your tribute</h2>' +
        '<p>Choose where you want to pay. The minimum is $10, and $1 = 10 coins.</p>' +
        '<a class="btn" href="' + PAY.youpay + '" target="_blank" rel="noopener">Pay with YouPay</a>' +
        (PAY.throne ? '<a class="btn" href="' + PAY.throne + '" target="_blank" rel="noopener">Pay with Throne</a>' : "") +
        (view === "free" ? "" :
          '<p class="hint" style="margin-top:16px">After you have paid, report your payment so I can find it and confirm your coins.</p>' +
          (onAccount ? '<button type="button" class="alt" id="payReport">Report my payment</button>'
                     : '<a class="btn alt" href="account.html">Report my payment</a>'));
    }
    var h = '<div class="modal-back" id="payBack"><div class="modal panel" role="dialog" aria-modal="true" aria-labelledby="payTitle">' +
      '<button type="button" class="modal-x" id="payX" aria-label="Close">&times;</button>' + inner + '</div></div>';
    var w = document.createElement("div");
    w.innerHTML = h;
    payBox = w.firstChild;
    document.body.appendChild(payBox);
    payBox.addEventListener("click", function (e) { if (e.target === payBox) closePay(); });
    $("payX").addEventListener("click", closePay);
    Array.prototype.forEach.call(payBox.querySelectorAll("[data-login]"), function (b) {
      b.addEventListener("click", function () { login(b.getAttribute("data-login")); });
    });
    var rep = $("payReport");
    if (rep) rep.addEventListener("click", function () {
      closePay();
      var f = $("depForm"); if (f && f.scrollIntoView) f.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    var pn = $("payName");
    if (pn) pn.addEventListener("click", function () {
      closePay();
      var f = $("ranking-name"); if (f && f.scrollIntoView) f.scrollIntoView({ behavior: "smooth", block: "start" });
      var i = $("rankName"); if (i) i.focus();
    });
    document.addEventListener("keydown", payKey);
    $("payX").focus();
  }
  // mode "free": plain tribute to Miss Crimson, no account needed.
  // Otherwise (buying coins): needs a login and a ranking name first.
  async function openPay(from, mode) {
    if (payBox) return;
    if (mode === "free") return showPay(from, "free");
    if (!state) return showPay(from, "login");
    try {
      var r = await rpc("get_my_setup");
      if (!r || !r.complete) return showPay(from, "name");
    } catch (e) {}
    showPay(from, "pay");
  }
  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target.closest("[data-pay]") : null;
    if (!t) return;
    e.preventDefault();
    openPay(t, t.getAttribute("data-pay"));
  });

  // ---- Confirm dialog: Crimson.confirm({title, text, yes, no, danger, checkbox}) -> Promise<{ok, checked}> ----
  function confirmBox(o) {
    return new Promise(function (resolve) {
      var w = document.createElement("div");
      w.innerHTML = '<div class="modal-back"><div class="modal panel" role="alertdialog" aria-modal="true" aria-labelledby="cfTitle" aria-describedby="cfText">' +
        '<h2 id="cfTitle">' + esc(o.title || "Are you sure?") + '</h2><p id="cfText">' + esc(o.text || "") + '</p>' +
        (o.checkbox ? '<label class="check"><input type="checkbox" id="cfCheck"> <span>' + esc(o.checkbox) + '</span></label>' : "") +
        '<button type="button" class="' + (o.danger ? "danger" : "") + '" id="cfYes">' + esc(o.yes || "Yes") + '</button>' +
        '<button type="button" class="alt" id="cfNo">' + esc(o.no || "Cancel") + '</button></div></div>';
      var box = w.firstChild, last = document.activeElement;
      document.body.appendChild(box);
      function done(v) {
        var chk = box.querySelector("#cfCheck");
        var checked = !!(chk && chk.checked);
        document.removeEventListener("keydown", key);
        box.parentNode.removeChild(box);
        if (last && last.focus) last.focus();
        resolve({ ok: v, checked: checked });
      }
      function key(e) { if (e.key === "Escape") done(false); }
      document.addEventListener("keydown", key);
      box.addEventListener("click", function (e) { if (e.target === box) done(false); });
      box.querySelector("#cfYes").addEventListener("click", function () { done(true); });
      box.querySelector("#cfNo").addEventListener("click", function () { done(false); });
      box.querySelector("#cfNo").focus();
    });
  }

  // ---- Generic popup: Crimson.popup(html) shows trusted HTML in a modal ----
  var popBox = null;
  function closePopup() {
    if (!popBox) return;
    popBox.parentNode.removeChild(popBox); popBox = null;
    document.removeEventListener("keydown", popKey);
  }
  function popKey(e) { if (e.key === "Escape") closePopup(); }
  function popup(html) {
    closePopup();
    var w = document.createElement("div");
    w.innerHTML = '<div class="modal-back"><div class="modal panel" role="dialog" aria-modal="true">' +
      '<button type="button" class="modal-x" id="popX" aria-label="Close">&times;</button>' + html +
      '<button type="button" class="alt" id="popClose">Close</button></div></div>';
    popBox = w.firstChild;
    document.body.appendChild(popBox);
    popBox.addEventListener("click", function (e) { if (e.target === popBox) closePopup(); });
    $("popX").addEventListener("click", closePopup);
    $("popClose").addEventListener("click", closePopup);
    document.addEventListener("keydown", popKey);
    $("popClose").focus();
  }

  window.Crimson = {
    init: init, onChange: onChange, rpc: rpc, esc: esc, fmt: fmt, renderFace: renderFace, getCosts: getCosts,
    getState: function () { return state; },
    getClient: function () { return sb; },
    refreshState: refreshState, setBalance: setBalance, login: login, logout: logout,
    X_PROFILE: X_PROFILE, PAY: PAY, openPay: openPay, confirm: confirmBox, popup: popup
  };
})();
