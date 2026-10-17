// =============================================================
// screens.js：タイトル・名前入力・セーブ/ロード・設定・バックログ・メニュー
//   と、マウス／キーボード／タップの操作をまとめた係です。
// =============================================================
var Screens = (function () {

  function $(id) { return document.getElementById(id); }

  // 開いている「重ねる画面」の順番（後ろほど手前）
  var stack = [];

  // ---------------------------------------------------------
  // 重ねる画面を開く・閉じる
  // ---------------------------------------------------------
  function open(id) {
    if (stack.indexOf(id) < 0) stack.push(id);
    $(id).classList.add("show");
  }
  function close(id) {
    var i = stack.indexOf(id);
    if (i >= 0) stack.splice(i, 1);
    $(id).classList.remove("show");
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  function closeTop() {
    if (stack.length) close(stack[stack.length - 1]);
  }
  function closeAll() {
    while (stack.length) close(stack[stack.length - 1]);
    toggleMenu(false);
  }
  // 何か上に重なっているか（そのときはゲームを進めない）
  function isBusy() {
    return stack.length > 0 || isMenuOpen();
  }

  // ---------------------------------------------------------
  // 最初の準備
  // ---------------------------------------------------------
  function init() {
    UI.applyFontSize();

    // ---- タイトル画面 ----
    $("btn-start").addEventListener("click", function () {
      AudioManager.unlock();
      openNameInput();
    });
    $("btn-continue").addEventListener("click", function () {
      AudioManager.unlock();
      openSaveLoad("load");
    });
    $("btn-settings").addEventListener("click", function () {
      AudioManager.unlock();
      openSettings();
    });
    $("btn-endings").addEventListener("click", openEndings);
    $("btn-flowchart").addEventListener("click", openFlowchart);
    $("btn-extras").addEventListener("click", openExtras);

    // ---- 名前入力 ----
    $("name-ok").addEventListener("click", submitName);
    $("name-back").addEventListener("click", function () { close("name-screen"); });
    ["name-sei", "name-mei"].forEach(function (id) {
      $(id).addEventListener("keydown", function (e) {
        // 日本語入力の変換確定の Enter では決定しない
        if (e.key === "Enter" && !e.isComposing) submitName();
      });
    });

    // ---- 閉じるボタン ----
    $("saveload-close").addEventListener("click", function () { close("saveload-screen"); });
    $("settings-close").addEventListener("click", function () { close("settings-screen"); });
    $("backlog-close").addEventListener("click", function () { close("backlog-screen"); });
    $("endings-close").addEventListener("click", function () { close("endings-screen"); });
    $("flowchart-close").addEventListener("click", function () { close("flowchart-screen"); });
    $("extras-close").addEventListener("click", function () { close("extras-screen"); });

    // 重ねる画面の外側（暗い部分）をクリックしたら閉じる（確認と名前入力は除く）
    ["saveload-screen", "settings-screen", "backlog-screen",
     "endings-screen", "flowchart-screen", "extras-screen"].forEach(function (id) {
      $(id).addEventListener("click", function (e) { if (e.target === $(id)) close(id); });
    });

    initSettings();
    initGameControls();
    refreshTitle();
  }

  // タイトル画面のボタンの状態を更新（セーブがあれば「つづきから」を押せる）
  function refreshTitle() {
    $("btn-continue").disabled = !Save.hasAny();
    // すべてのエンディングを見たら「おまけ」を出す
    $("btn-extras").hidden = !Engine.allEndingsSeen();
    // タイトルの BGM（まだクリック前なら、最初のクリックのあとに流れます）
    if (GAME_CONFIG.titleBgm) AudioManager.playBgm(GAME_CONFIG.titleBgm);
  }

  // ---------------------------------------------------------
  // 名前入力
  // ---------------------------------------------------------
  function openNameInput() {
    $("name-sei").value = GAME_CONFIG.defaultName.sei;
    $("name-mei").value = GAME_CONFIG.defaultName.mei;
    open("name-screen");
    setTimeout(function () { $("name-mei").focus(); }, 50);
  }
  function submitName() {
    var sei = $("name-sei").value.trim() || GAME_CONFIG.defaultName.sei;
    var mei = $("name-mei").value.trim() || GAME_CONFIG.defaultName.mei;
    close("name-screen");
    Engine.start({ sei: sei, mei: mei });
  }

  // ---------------------------------------------------------
  // セーブ・ロード画面
  //   mode："save"（セーブ）/ "load"（ロード）
  // ---------------------------------------------------------
  var slMode = "save";

  function openSaveLoad(mode) {
    slMode = mode;
    $("saveload-title").textContent = mode === "save" ? "セーブ" : "ロード";
    renderSlots();
    open("saveload-screen");
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function formatDate(ms) {
    var d = new Date(ms);
    if (isNaN(d.getTime())) return "";
    return d.getFullYear() + "/" + pad(d.getMonth() + 1) + "/" + pad(d.getDate()) +
      " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function renderSlots() {
    var list = $("slot-list");
    list.innerHTML = "";
    var slots = [];
    // ロードのときだけ、クイック・オートの枠も出す
    if (slMode === "load") slots.push("quick", "auto");
    for (var i = 1; i <= Save.SLOT_COUNT; i++) slots.push(i);

    slots.forEach(function (slot) {
      var data = Save.load(slot);
      var label = slot === "quick" ? "クイック" : slot === "auto" ? "オート" : "No." + pad(slot);

      var b = document.createElement("button");
      b.className = "slot";
      var head = document.createElement("div");
      head.className = "slot-label";
      head.textContent = label;
      var thumb = document.createElement("div");
      thumb.className = "slot-thumb";
      var info = document.createElement("div");
      info.className = "slot-info";

      if (!data) {
        info.innerHTML = '<div class="slot-empty">― 空き ―</div>';
        if (slMode === "load") b.disabled = true;
      } else if (data.broken) {
        info.innerHTML = '<div class="slot-empty">（データが壊れています）</div>';
        if (slMode === "load") b.disabled = true;
      } else {
        if (data.visual && data.visual.bg) thumb.style.backgroundImage = UI.bgCss(data.visual.bg);
        var line1 = document.createElement("div");
        line1.className = "slot-date";
        line1.textContent = formatDate(data.date) + "　" + (data.chapter || "");
        var line2 = document.createElement("div");
        line2.className = "slot-preview";
        line2.textContent = data.preview || "";
        info.appendChild(line1);
        info.appendChild(line2);
      }
      b.appendChild(head);
      b.appendChild(thumb);
      b.appendChild(info);
      b.addEventListener("click", function () { onSlotClick(slot, data); });
      list.appendChild(b);
    });
  }

  function onSlotClick(slot, data) {
    if (slMode === "save") {
      var doSave = function () {
        if (Engine.saveTo(slot)) {
          UI.toast("セーブしました");
          renderSlots();
        } else {
          UI.toast("セーブできませんでした");
        }
      };
      if (data) confirmDialog("上書きしますか？", doSave);
      else doSave();
    } else {
      if (!data || data.broken) return;
      var doLoad = function () {
        closeAll();
        Engine.loadFrom(data);
      };
      // ゲーム中なら「今の進行が消える」ことを確認する
      if ($("game-screen").classList.contains("active")) {
        confirmDialog("ロードしますか？\n（いまの進行は失われます）", doLoad);
      } else {
        doLoad();
      }
    }
  }

  // ---------------------------------------------------------
  // 設定画面
  // ---------------------------------------------------------
  function initSettings() {
    function bindRange(id, key, show) {
      var el = $(id);
      el.addEventListener("input", function () {
        Settings[key] = Number(el.value);
        show();
        Save.saveSettings();
        if (AudioManager.applyVolume) AudioManager.applyVolume();
      });
    }
    bindRange("set-speed", "textSpeed", showSettingValues);
    bindRange("set-auto", "autoWait", showSettingValues);
    bindRange("set-bgm", "bgmVolume", showSettingValues);
    bindRange("set-se", "seVolume", showSettingValues);

    function bindToggle(id, key, convert) {
      var buttons = $(id).querySelectorAll("button");
      for (var i = 0; i < buttons.length; i++) {
        buttons[i].addEventListener("click", function () {
          Settings[key] = convert(this.dataset.value);
          Save.saveSettings();
          UI.applyFontSize();
          showSettingValues();
        });
      }
    }
    bindToggle("set-unread", "skipUnread", function (v) { return v === "true"; });
    bindToggle("set-font", "fontSize", function (v) { return v; });

    // 周回の記録を消す（セーブデータと設定は残す）
    $("set-reset").addEventListener("click", function () {
      confirmDialog("既読・エンディング・フローチャートの記録を消しますか？\n（セーブデータは残ります）", function () {
        Save.resetSystem();
        refreshTitle();
        UI.toast("記録を消しました");
      });
    });
  }

  // ---------------------------------------------------------
  // エンディング一覧
  //   見たもの：名前・種類・ヒント　まだのもの：？？？とヒントだけ
  // ---------------------------------------------------------
  function openEndings() {
    var list = $("endings-list");
    list.innerHTML = "";
    var ids = Object.keys(ENDINGS);
    var seen = 0;
    ids.forEach(function (id) {
      var def = ENDINGS[id];
      var got = Save.hasEnding(id);
      if (got) seen++;
      var card = document.createElement("div");
      card.className = "ending-card" + (got ? " got" : "");
      var no = document.createElement("div");
      no.className = "ending-card-no";
      no.textContent = "No." + id;
      var name = document.createElement("div");
      name.className = "ending-card-name";
      name.textContent = got ? def.name : "？？？";
      var type = document.createElement("div");
      type.className = "ending-card-type";
      type.textContent = got ? def.type : "";
      var hint = document.createElement("div");
      hint.className = "ending-card-hint";
      hint.textContent = def.hint || "";
      card.appendChild(no);
      card.appendChild(name);
      card.appendChild(type);
      card.appendChild(hint);
      list.appendChild(card);
    });
    $("endings-count").textContent = seen + " / " + ids.length;
    open("endings-screen");
  }

  // ---------------------------------------------------------
  // フローチャート（描くのは flowchart.js）
  // ---------------------------------------------------------
  function openFlowchart() {
    open("flowchart-screen");
    Flowchart.render($("flowchart-area"), function (sceneId) {
      var title = (SCENES[sceneId] && SCENES[sceneId].title) || sceneId;
      confirmDialog("「" + title + "」の最初から始めますか？", function () {
        closeAll();
        Engine.startFromScene(sceneId);
      });
    });
  }

  // ---------------------------------------------------------
  // おまけ（中身は scenario/extras.js）
  // ---------------------------------------------------------
  function openExtras() {
    var list = $("extras-list");
    list.innerHTML = "";
    (window.EXTRAS || []).forEach(function (sec) {
      var h = document.createElement("h3");
      h.className = "extras-title";
      h.textContent = sec.title;
      var p = document.createElement("div");
      p.className = "para";
      UI.renderTokens(p, Engine.tokenize(sec.body || ""), true);
      list.appendChild(h);
      list.appendChild(p);
    });
    open("extras-screen");
    list.scrollTop = 0;
  }

  function openSettings() {
    $("set-speed").value = Settings.textSpeed;
    $("set-auto").value = Settings.autoWait;
    $("set-bgm").value = Settings.bgmVolume;
    $("set-se").value = Settings.seVolume;
    showSettingValues();
    open("settings-screen");
  }

  function showSettingValues() {
    $("val-speed").textContent = Settings.textSpeed >= 10 ? "一瞬" : Settings.textSpeed;
    $("val-auto").textContent = (Settings.autoWait / 1000).toFixed(2).replace(/0$/, "") + "秒";
    $("val-bgm").textContent = Settings.bgmVolume;
    $("val-se").textContent = Settings.seVolume;
    markToggle("set-unread", String(Settings.skipUnread));
    markToggle("set-font", Settings.fontSize);
  }
  function markToggle(id, value) {
    var buttons = $(id).querySelectorAll("button");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle("on", buttons[i].dataset.value === value);
    }
  }

  // ---------------------------------------------------------
  // バックログ
  // ---------------------------------------------------------
  var backlogOpenedAt = 0;
  function openBacklog() {
    var list = $("backlog-list");
    list.innerHTML = "";
    var pages = Engine.getBacklog();
    if (!pages.length) {
      list.innerHTML = '<p class="note">まだ文章がありません。</p>';
    }
    pages.forEach(function (page) {
      var block = document.createElement("div");
      block.className = "backlog-page";
      page.forEach(function (text) {
        var p = document.createElement("div");
        p.className = "para";
        UI.renderTokens(p, Engine.tokenize(text), true);
        block.appendChild(p);
      });
      list.appendChild(block);
    });
    open("backlog-screen");
    list.scrollTop = list.scrollHeight;  // いちばん新しい文章を見せる
    backlogOpenedAt = Date.now();
  }

  // ---------------------------------------------------------
  // 確認ダイアログ（はい／いいえ）
  // ---------------------------------------------------------
  var confirmYes = null;
  function confirmDialog(msg, onYes) {
    $("confirm-msg").textContent = msg;
    confirmYes = onYes;
    open("confirm-dialog");
  }

  // ---------------------------------------------------------
  // メニュー
  // ---------------------------------------------------------
  function isMenuOpen() { return $("menu-panel").classList.contains("show"); }
  function toggleMenu(show) {
    var p = $("menu-panel");
    if (show === undefined) show = !p.classList.contains("show");
    p.classList.toggle("show", show);
    if (show) $("menu-save").disabled = !Engine.canSave();
    if (!show && document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  // ---------------------------------------------------------
  // クイックセーブ・クイックロード
  // ---------------------------------------------------------
  function quickSave() {
    if (Engine.saveTo("quick")) UI.toast("クイックセーブしました");
    else UI.toast("いまはセーブできません");
  }
  function quickLoad() {
    var data = Save.load("quick");
    if (!data) { UI.toast("クイックセーブがありません"); return; }
    if (Engine.loadFrom(data)) UI.toast("クイックロードしました");
  }

  // ---------------------------------------------------------
  // ゲーム中の操作（クリック・キー・ホイール・ボタン）
  // ---------------------------------------------------------
  function initGameControls() {
    var game = $("game-screen");

    // ボタンを押したとき、その下のゲーム画面に「クリック」が伝わらないようにする
    function button(id, fn) {
      $(id).addEventListener("click", function (e) { e.stopPropagation(); fn(); });
    }

    // クリック／タップ → 文章を進める
    game.addEventListener("click", function () {
      if (isBusy()) return;
      Engine.advance();
    });

    // 右クリック → メニューを開く／閉じる
    game.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      if (stack.length) return;
      toggleMenu();
    });
    // 重ねる画面の上で右クリック → その画面を閉じる
    document.addEventListener("contextmenu", function (e) {
      if (stack.length && stack[stack.length - 1] !== "confirm-dialog" && stack[stack.length - 1] !== "name-screen") {
        e.preventDefault();
        closeTop();
      }
    });

    // マウスホイール：上 → バックログ、下 → 文章を進める
    var lastWheel = 0;
    game.addEventListener("wheel", function (e) {
      if (isBusy()) return;
      var now = Date.now();
      if (now - lastWheel < 200) return;  // 1回のホイール操作で何度も反応しないように
      lastWheel = now;
      if (e.deltaY < 0) openBacklog();
      else if (e.deltaY > 0) Engine.advance();
    });
    // バックログでいちばん下までスクロールして、さらに下に回したら閉じる
    $("backlog-list").addEventListener("wheel", function (e) {
      var list = $("backlog-list");
      var atBottom = list.scrollTop + list.clientHeight >= list.scrollHeight - 2;
      if (e.deltaY > 0 && atBottom && Date.now() - backlogOpenedAt > 400) close("backlog-screen");
    });

    // キーボード
    document.addEventListener("keydown", function (e) {
      // 確認ダイアログ：Enter=はい、Esc=いいえ
      if (stack[stack.length - 1] === "confirm-dialog") {
        if (e.key === "Enter") { e.preventDefault(); $("confirm-yes").click(); }
        if (e.key === "Escape") { e.preventDefault(); $("confirm-no").click(); }
        return;
      }
      // 重ねる画面：Esc で閉じる（名前入力はボタンで操作）
      if (stack.length) {
        if (e.key === "Escape" && stack[stack.length - 1] !== "name-screen") closeTop();
        return;
      }
      if (!game.classList.contains("active")) return;
      if (e.key === "Escape") { toggleMenu(); return; }
      if (isMenuOpen()) return;
      if (e.key === "Control") { Engine.setCtrl(true); return; }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (e.repeat) return;  // 押しっぱなしで連打にならないように
        Engine.advance();
      }
    });
    document.addEventListener("keyup", function (e) {
      if (e.key === "Control") Engine.setCtrl(false);
    });
    // 別のウィンドウに切りかえたら Ctrl を離したことにする
    window.addEventListener("blur", function () { Engine.setCtrl(false); });

    // 右下のボタン
    button("btn-log", openBacklog);
    button("btn-auto", function () { Engine.toggleAuto(); });
    button("btn-skip", function () { Engine.toggleSkip(); });
    button("btn-qsave", quickSave);
    button("btn-qload", quickLoad);

    // メニュー
    button("menu-btn", function () { toggleMenu(); });
    $("menu-panel").addEventListener("click", function (e) {
      e.stopPropagation();
      if (e.target === $("menu-panel")) toggleMenu(false);  // 外側クリックで閉じる
    });
    button("menu-close", function () { toggleMenu(false); });
    button("menu-save", function () { toggleMenu(false); openSaveLoad("save"); });
    button("menu-load", function () { toggleMenu(false); openSaveLoad("load"); });
    button("menu-log", function () { toggleMenu(false); openBacklog(); });
    button("menu-settings", function () { toggleMenu(false); openSettings(); });
    button("menu-title", function () {
      confirmDialog("タイトルに戻りますか？\n（セーブしていない進行は失われます）", function () {
        closeAll();
        Engine.toTitle();
      });
    });

    // 選択肢のクリックは、ゲーム画面に伝えない
    $("choice-layer").addEventListener("click", function (e) { e.stopPropagation(); });

    // 確認ダイアログ
    $("confirm-yes").addEventListener("click", function () {
      var f = confirmYes;
      confirmYes = null;
      close("confirm-dialog");
      if (f) f();
    });
    $("confirm-no").addEventListener("click", function () {
      confirmYes = null;
      close("confirm-dialog");
    });
  }

  return {
    init: init,
    refreshTitle: refreshTitle,
    closeAll: closeAll
  };
})();
