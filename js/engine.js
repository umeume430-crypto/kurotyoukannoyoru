// =============================================================
// engine.js：シナリオを読み進める「エンジン」
//   scenario/*.js に書かれた命令を、上から1つずつ実行します。
//   画面に見せる部分は ui.js に、保存は save.js に頼みます。
// =============================================================
var Engine = (function () {

  // いまのゲームの状態
  //   scene：いまのシーン名　index：次に実行する命令の番号
  //   flags：フラグ・変数　name：主人公の名前　bgm：流れているBGM
  var state = null;

  // セーブ用の「しおり」：いま実行中の命令が始まる直前の状態。
  // セーブするとこれが保存され、ロードするとこの命令からやり直します。
  var checkpoint = null;
  var currentCmdIndex = 0;  // いま実行中の命令の番号

  // いま何を待っているか
  //   idle（何もしていない）/ busy（命令を実行中）/ typing（文字を表示中）
  //   click（クリック待ち）/ choice（選択肢待ち）/ ending（エンディング表示中）
  var mode = "idle";

  // 「タイトルへ戻る」「ロード」などで、途中の古い処理を止めるための番号。
  // 番号が変わったら、古い処理は何もせずに終わります。
  var generation = 0;

  var typing = null;         // 文字送りの情報
  var onClick = null;        // クリック待ちが終わったときにやること
  var clickSkippable = false;// いまの文章はスキップしてよいか（既読など）
  var endingReadyAt = 0;     // エンディングを連打で飛ばさないための時刻

  // ---- バックログ（読み返し） ----
  var pageLog = [];          // いまのページの文章
  var history = [];          // 過去のページ（新しいものが後ろ）
  var BACKLOG_MAX = 200;

  // ---- スキップ・オート ----
  var skipMode = false;      // スキップボタンでのスキップ
  var ctrlHeld = false;      // Ctrl キーを押している間のスキップ
  var autoMode = false;      // オート
  var autoTimer = null;
  var skipTimer = null;

  function copy(obj) { return JSON.parse(JSON.stringify(obj)); }

  // ---------------------------------------------------------
  // はじめから
  // ---------------------------------------------------------
  function start(name) {
    resetAll();
    AudioManager.stopBgm(800);  // タイトルの BGM を止める
    state = {
      scene: GAME_CONFIG.startScene,
      index: 0,
      flags: copy(GAME_CONFIG.initialFlags),
      name: name || copy(GAME_CONFIG.defaultName),
      bgm: null
    };
    if (!SCENES[state.scene]) {
      UI.showError("最初のシーン「" + state.scene + "」が見つかりません（config.js の startScene を確認）");
      return;
    }
    mode = "busy";
    run();
  }

  // ゲーム画面をまっさらにして、途中の処理をすべて止める
  function resetAll() {
    generation++;
    stopTyping();
    clearTimers();
    skipMode = false;
    autoMode = false;
    ctrlHeld = false;
    history = [];
    pageLog = [];
    checkpoint = null;
    UI.resetStage();
    UI.updateModeButtons(false, false);
    UI.showScreen("game");
  }

  // タイトルへ戻る
  function toTitle() {
    generation++;
    stopTyping();
    clearTimers();
    skipMode = autoMode = false;
    mode = "idle";
    checkpoint = null;
    AudioManager.stopBgm(500);
    UI.resetStage();
    UI.showScreen("title");
  }

  // 別のシーンへ移る
  function jump(sceneId) {
    if (!SCENES[sceneId]) {
      UI.showError("シーン「" + sceneId + "」が見つかりません（goto の書き間違い？）");
      mode = "idle";
      return false;
    }
    state.scene = sceneId;
    state.index = 0;
    return true;
  }

  // ---------------------------------------------------------
  // 命令を順番に実行していく
  //   すぐ終わる命令（フラグ変更など）は続けて実行し、
  //   待ちが必要な命令（文章・選択肢など）が来たらいったん止まります。
  // ---------------------------------------------------------
  function run() {
    var myGen = generation;
    while (true) {
      if (myGen !== generation) return;
      var scene = SCENES[state.scene];
      if (state.index >= scene.commands.length) {
        // シーンの最後まで来た：next があればそこへ、なければエラー
        if (scene.next) {
          if (!jump(scene.next)) return;
          continue;
        }
        UI.showError("シーン「" + state.scene + "」の最後に来ましたが、行き先（goto / ending）がありません");
        mode = "idle";
        return;
      }
      var cmd = scene.commands[state.index];

      // セーブ用に、この命令を実行する直前の状態を覚えておく
      currentCmdIndex = state.index;
      checkpoint = {
        state: copy(state),
        visual: UI.getVisualState(),
        page: pageLog.slice()
      };
      // シーンの最初の命令なら「このシーンに着いた」とフローチャート用に記録
      if (currentCmdIndex === 0) {
        Save.markVisited(state.scene, { state: checkpoint.state, visual: checkpoint.visual });
      }
      state.index++;

      // 命令がすぐ終わったか、あとで終わるかを見分ける
      var finishedNow = false;
      var stillInside = true;
      execute(cmd, function () {
        if (myGen !== generation) return;  // 古い処理なら無視
        if (stillInside) finishedNow = true;
        else run();                         // あとで終わった → 続きを実行
      });
      stillInside = false;
      if (!finishedNow) return;  // 待ちに入ったのでいったん止まる
    }
  }

  // ---------------------------------------------------------
  // 命令1つを実行する
  //   1つの { } の中に複数の命令を書けるので、決まった順番で処理します。
  //   例：{ bg: "sea", bgm: "sea", fade: 1000 }
  // ---------------------------------------------------------
  function execute(cmd, done) {
    // if：条件に合わないときは、この命令を飛ばす（else があればそこへジャンプ）
    if (cmd.if !== undefined && !cmd.choice) {
      if (!check(cmd.if)) {
        if (cmd.else) { if (!jump(cmd.else)) return; }
        done();
        return;
      }
    }

    var steps = [];
    // スキップ中は、フェードや待ち時間をなくして素早く進める
    var fast = isSkipping();
    var fade = fast ? 0 : cmd.fade;

    if (cmd.set) steps.push(function (next) { applySet(cmd.set); next(); });

    // 音
    if (cmd.stopbgm) steps.push(function (next) { state.bgm = null; AudioManager.stopBgm(fade); next(); });
    if (cmd.bgm) steps.push(function (next) { state.bgm = cmd.bgm; AudioManager.playBgm(cmd.bgm, fade); next(); });
    if (cmd.se && !fast) steps.push(function (next) { AudioManager.playSe(cmd.se); next(); });

    // 画面
    if (cmd.page) steps.push(function (next) { clearPage(); next(); });
    if (cmd.hide) steps.push(function (next) { UI.hideChara(cmd.hide, fade); next(); });
    if (cmd.bg) steps.push(function (next) { UI.setBg(cmd.bg, fade, next); });
    if (cmd.show) steps.push(function (next) { UI.showChara(cmd.show, cmd.pos || "center", fade); next(); });
    if (cmd.effect) steps.push(function (next) { UI.effect(cmd.effect, fade, next); });
    if (cmd.wait && !fast) steps.push(function (next) { setTimeout(next, cmd.wait); });

    // 文章
    if (cmd.text !== undefined) steps.push(function (next) { showText(cmd.text, next); });

    // 行き先
    if (cmd.choice) steps.push(function (next) { showChoice(cmd.choice, next); });
    else if (cmd.ending !== undefined) steps.push(function () { showEnding(cmd.ending); });
    else if (cmd.end) steps.push(function () { toTitle(); });  // エンディング扱いにせずタイトルへ（体験版の区切りなど）
    else if (cmd.goto) steps.push(function (next) { if (jump(cmd.goto)) next(); });

    // 順番に実行
    var i = 0;
    (function next() {
      if (i >= steps.length) { done(); return; }
      var step = steps[i++];
      step(next);
    })();
  }

  // ---------------------------------------------------------
  // フラグ・変数
  // ---------------------------------------------------------
  // set：{ trust_haruka: "+1", ev_latch: true } のように書く
  //   "+1" / "-2" のような文字は「足す・引く」、それ以外はその値にする
  function applySet(obj) {
    for (var key in obj) {
      var v = obj[key];
      if (typeof v === "string" && /^[+-]\d+$/.test(v)) {
        v = (Number(state.flags[key]) || 0) + Number(v);
      }
      var lim = GAME_CONFIG.varLimits[key];
      if (lim && typeof v === "number") v = Math.max(lim.min, Math.min(lim.max, v));
      state.flags[key] = v;
    }
  }

  // 変数の値を読む（フラグ → 周回データの特別な変数 の順に探す）
  function getVar(name) {
    if (state && name in state.flags) return state.flags[name];
    return systemVar(name);
  }

  // 周回データから決まる「特別な変数」。条件（if）の中で使えます。
  //   seen_any_ending … どれか1つでもエンディングを見た
  //   seen_end2       … エンディング No.2 を見た（数字を変えれば他のエンディングも）
  //   shiori          … しおりを手に入れた（config.js の shioriEndings のどれかを見た）
  //   all_endings     … すべてのエンディングを見た
  function systemVar(name) {
    var m = /^seen_end(\d+)$/.exec(name);
    if (m) return Save.hasEnding(m[1]);
    if (name === "seen_any_ending") return Save.endingCount() > 0;
    if (name === "shiori") return hasShiori();
    if (name === "all_endings") return allEndingsSeen();
    return undefined;
  }
  function hasShiori() {
    return (GAME_CONFIG.shioriEndings || []).some(function (id) { return Save.hasEnding(id); });
  }
  function allEndingsSeen() {
    return Object.keys(ENDINGS).every(function (id) { return Save.hasEnding(id); });
  }

  // 条件を調べる
  //   文字で書く：  "ev_latch && trust_haruka >= 3"
  //   関数で書く：  function (f) { return f.ev_latch; }
  function check(cond) {
    try {
      if (typeof cond === "function") {
        return !!cond(new Proxy({}, { get: function (t, k) { return getVar(k); } }));
      }
      if (typeof cond === "boolean") return cond;
      // 条件の中に出てくる名前を、すべてフラグとして読む仕組み
      var scope = new Proxy({}, {
        has: function (t, k) { return typeof k === "string"; },
        get: function (t, k) { return typeof k === "string" ? getVar(k) : undefined; }
      });
      return !!(new Function("scope", "with (scope) { return (" + cond + "); }"))(scope);
    } catch (e) {
      UI.showError("条件「" + cond + "」が読めません：" + e.message);
      return false;
    }
  }

  // ---------------------------------------------------------
  // 文章
  // ---------------------------------------------------------
  // {name} {sei} {fullname} を主人公の名前に置きかえる
  function fillName(raw) {
    var n = state.name;
    return String(raw)
      .replace(/\{name\}/g, n.mei)
      .replace(/\{sei\}/g, n.sei)
      .replace(/\{fullname\}/g, n.sei + " " + n.mei);
  }

  // 文章を「1文字ずつの部品」に分解する
  //   {漢字|かんじ} → ルビ　\n → 改行
  function tokenize(s) {
    var tokens = [];
    var re = /\{([^{}|]+)\|([^{}]+)\}|\n/g;
    var last = 0, m;
    function pushChars(str) {
      // Array.from を使うと、絵文字など特殊な文字も1文字として扱える
      Array.from(str).forEach(function (c) { tokens.push({ type: "char", c: c }); });
    }
    while ((m = re.exec(s)) !== null) {
      pushChars(s.slice(last, m.index));
      if (m[0] === "\n") tokens.push({ type: "br" });
      else tokens.push({ type: "ruby", base: m[1], ruby: m[2] });
      last = re.lastIndex;
    }
    pushChars(s.slice(last));
    return tokens;
  }

  // ページをめくる（いまのページはバックログへ）
  function clearPage() {
    pushHistory(pageLog);
    pageLog = [];
    UI.clearText();
  }
  function pushHistory(page) {
    if (!page.length) return;
    history.push(page.slice());
    if (history.length > BACKLOG_MAX) history.shift();
  }

  function showText(raw, next) {
    var text = fillName(raw);

    // 既読かどうかを調べてから、既読の印をつける
    var wasRead = Save.isRead(state.scene, currentCmdIndex);
    Save.markRead(state.scene, currentCmdIndex);
    var skippable = wasRead || Settings.skipUnread;

    var para = UI.addParagraph(tokenize(text));
    if (para.cleared) {  // 画面からあふれて自動でページが変わった
      pushHistory(pageLog);
      pageLog = [];
    }
    pageLog.push(text);

    mode = "typing";
    typing = { para: para, i: 0, timer: null, next: next, skippable: skippable };

    // スキップ中に未読の文章が来たら、スキップを止める
    if (isSkipping() && !skippable) {
      skipMode = false;
      UI.updateModeButtons(autoMode, false);
    }
    if ((isSkipping() && skippable) || textDelayMs() === 0) { finishTyping(); return; }

    typing.timer = setInterval(function () {
      var t = typing;
      if (!t) return;
      if (t.i < t.para.units.length) {
        t.para.units[t.i].classList.add("on");
        t.i++;
      }
      if (t.i >= t.para.units.length) finishTyping();
    }, textDelayMs());
  }

  // 全文をすぐに表示して、クリック待ちにする
  function finishTyping() {
    var t = typing;
    if (!t) return;
    clearInterval(t.timer);
    t.para.units.forEach(function (u) { u.classList.add("on"); });
    typing = null;
    UI.showWaitMark(t.para);
    mode = "click";
    clickSkippable = t.skippable;
    onClick = function () {
      UI.removeWaitMark();
      mode = "busy";
      t.next();
    };
    scheduleAutoNext(t.para.units.length);
  }

  // スキップ・オート中なら、少し待ってから自動で次へ
  function scheduleAutoNext(charCount) {
    clearTimers();
    var myGen = generation;
    if (isSkipping() && clickSkippable) {
      skipTimer = setTimeout(function () { if (myGen === generation) proceed(); }, 40);
    } else if (autoMode) {
      // 文章が長いほど少し長く待つ
      var ms = Settings.autoWait + (charCount || 0) * 40;
      autoTimer = setTimeout(function () { if (myGen === generation) proceed(); }, ms);
    }
  }

  function stopTyping() {
    if (typing) clearInterval(typing.timer);
    typing = null;
    onClick = null;
  }
  function clearTimers() {
    clearTimeout(autoTimer);
    clearTimeout(skipTimer);
    autoTimer = skipTimer = null;
  }

  // 次へ進む（ボタンや自動進行の共通部分）
  function proceed() {
    if (mode === "typing") {
      finishTyping();            // 表示途中 → 全文を出す
    } else if (mode === "click" && onClick) {
      clearTimers();
      var f = onClick;
      onClick = null;
      f();                       // 次へ
    } else if (mode === "ending" && Date.now() >= endingReadyAt) {
      toTitle();
    }
  }

  // クリック・タップ・Enter・スペースが押されたとき（screens.js から呼ばれる）
  function advance() {
    // オート・スキップ中にクリックしたら、それを止めるだけにする
    if (autoMode || skipMode) {
      autoMode = skipMode = false;
      clearTimers();
      UI.updateModeButtons(false, false);
      return;
    }
    proceed();
  }

  // ---------------------------------------------------------
  // スキップ・オートの切りかえ
  // ---------------------------------------------------------
  function isSkipping() { return skipMode || ctrlHeld; }

  function toggleAuto() {
    autoMode = !autoMode;
    skipMode = false;
    UI.updateModeButtons(autoMode, false);
    if (autoMode && mode === "click") scheduleAutoNext(0);
    if (!autoMode) clearTimers();
  }

  function toggleSkip() {
    skipMode = !skipMode;
    autoMode = false;
    clearTimers();
    UI.updateModeButtons(false, skipMode);
    if (!skipMode) return;
    kickSkip();
    // 未読で進めない場合は、すぐにスキップを解除して知らせる
    if (mode === "click" && !clickSkippable) {
      skipMode = false;
      UI.updateModeButtons(false, false);
      UI.toast("未読の文章はスキップしません（設定で変更できます）");
    }
  }

  // Ctrl キーを押した／離した
  function setCtrl(down) {
    ctrlHeld = down;
    if (down) kickSkip();
  }

  // いま止まっている文章をスキップで進める
  function kickSkip() {
    if (mode === "typing" && typing && typing.skippable) finishTyping();
    else if (mode === "click" && clickSkippable && !skipTimer) proceed();
  }

  // ---------------------------------------------------------
  // 選択肢
  //   choice: [ { text: "…", goto: "シーン名", set: {…}, if: "条件" }, … ]
  // ---------------------------------------------------------
  function showChoice(list, next) {
    var visible = [];
    list.forEach(function (opt, i) {
      if (opt.if === undefined || check(opt.if)) {
        // 「シーン名:命令の番号:何番目の選択肢か」で、選んだことがあるかを記録する
        var key = state.scene + ":" + currentCmdIndex + ":" + i;
        visible.push({ label: opt.text, data: opt, key: key, chosen: Save.isChosen(key) });
      }
    });
    if (visible.length === 0) {
      UI.showError("出せる選択肢がひとつもありません（if の条件を確認）");
      mode = "idle";
      return;
    }
    // 選択肢が出たらスキップ・オートは止める
    skipMode = autoMode = false;
    clearTimers();
    UI.updateModeButtons(false, false);

    mode = "choice";
    // 選択肢の直前でオートセーブ
    Save.save("auto", makeSaveData());

    UI.showChoices(visible, function (picked) {
      if (mode !== "choice") return;  // 二度押し防止
      var opt = picked.data;
      Save.markChosen(picked.key);
      UI.hideChoices();
      clearPage();
      mode = "busy";
      if (opt.set) applySet(opt.set);
      if (opt.ending !== undefined) { showEnding(opt.ending); return; }
      if (opt.goto && !jump(opt.goto)) return;
      next();  // goto が無ければ、同じシーンの続きへ
    });
  }

  // ---------------------------------------------------------
  // エンディング（見たことを記録し、新しく開いたものがあれば知らせる）
  // ---------------------------------------------------------
  function showEnding(id) {
    skipMode = autoMode = false;
    clearTimers();
    UI.updateModeButtons(false, false);
    mode = "ending";
    endingReadyAt = Date.now() + 2000;

    var isNew = !Save.hasEnding(id);
    var hadShiori = hasShiori();
    var hadAll = allEndingsSeen();
    Save.markEnding(id);

    var notes = [];
    if (!hadShiori && hasShiori()) notes.push("しおりを手に入れた ―― 物語のどこかに、新しい選択肢が現れる。");
    if (!hadAll && allEndingsSeen()) notes.push("すべてのエンディングを見ました。タイトル画面に「おまけ」が開放されました。");
    UI.showEnding(id, isNew, notes);
  }

  // ---------------------------------------------------------
  // フローチャートから、そのシーンの最初からはじめる
  // ---------------------------------------------------------
  function startFromScene(sceneId) {
    var snap = Save.getVisited(sceneId);
    if (!snap || !snap.state) {
      UI.toast("このシーンにはまだ到達していません");
      return false;
    }
    var st = copy(snap.state);
    st.scene = sceneId;
    st.index = 0;
    return loadFrom({ state: st, visual: snap.visual || {}, page: [] });
  }

  // ---------------------------------------------------------
  // セーブ・ロード
  // ---------------------------------------------------------
  // いまセーブできるか（文章・選択肢の待ち中だけ）
  function canSave() {
    return !!checkpoint && (mode === "typing" || mode === "click" || mode === "choice");
  }

  // セーブ一覧に表示する「本文の冒頭」を作る
  function makePreview() {
    var cmd = SCENES[checkpoint.state.scene].commands[checkpoint.state.index] || {};
    var src = cmd.text !== undefined ? fillName(cmd.text)
            : (pageLog.length ? pageLog[pageLog.length - 1] : "");
    var plain = String(src).replace(/\{([^{}|]+)\|[^{}]+\}/g, "$1").replace(/\n/g, " ");
    return plain.length > 34 ? plain.slice(0, 34) + "…" : plain;
  }

  function makeSaveData() {
    return {
      version: 1,
      date: Date.now(),
      chapter: SCENES[checkpoint.state.scene].chapter || "",
      preview: makePreview(),
      state: copy(checkpoint.state),
      visual: copy(checkpoint.visual),
      page: checkpoint.page.slice()
    };
  }

  // slot：1〜20 / "auto" / "quick"
  function saveTo(slot) {
    if (!canSave()) return false;
    return Save.save(slot, makeSaveData());
  }

  // セーブデータからゲームを再開する
  function loadFrom(data) {
    if (!data || data.broken || !SCENES[data.state.scene]) {
      UI.toast("このデータは読み込めません");
      return false;
    }
    resetAll();
    state = copy(data.state);
    // 後からフラグが増えても大丈夫なように、初期値と合わせる
    state.flags = Object.assign(copy(GAME_CONFIG.initialFlags), state.flags);
    if (!state.name) state.name = copy(GAME_CONFIG.defaultName);

    // 背景・シルエット・演出・BGM を元に戻す
    UI.restoreVisual(data.visual || {});
    if (state.bgm) AudioManager.playBgm(state.bgm, 0);
    else AudioManager.stopBgm(0);

    // そのとき表示されていた文章を戻す
    pageLog = (data.page || []).slice();
    pageLog.forEach(function (t) { UI.addParagraph(tokenize(t), true); });

    mode = "busy";
    run();
    return true;
  }

  // バックログ用：過去のページ＋いまのページ
  function getBacklog() {
    var list = history.slice();
    if (pageLog.length) list.push(pageLog.slice());
    return list;
  }

  // 外（ui.js / screens.js など）から使える関数
  return {
    start: start,
    toTitle: toTitle,
    advance: advance,
    toggleAuto: toggleAuto,
    toggleSkip: toggleSkip,
    setCtrl: setCtrl,
    canSave: canSave,
    saveTo: saveTo,
    loadFrom: loadFrom,
    getBacklog: getBacklog,
    tokenize: tokenize,
    startFromScene: startFromScene,
    allEndingsSeen: allEndingsSeen,
    // 動作確認用：いまの状態を見る（ブラウザの開発者ツールで Engine.debug() と打つ）
    debug: function () { return { mode: mode, state: copy(state) }; }
  };
})();
