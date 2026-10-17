// =============================================================
// ui.js：ゲーム画面に「見せる」ための処理
//   背景・シルエット・本文・選択肢・演出・エンディング表示など。
//   「次に何をするか」を決めるのは engine.js の役目で、
//   ここは言われたとおりに画面を変えるだけです。
//   （タイトル・セーブ画面・設定画面などは screens.js にあります）
// =============================================================
var UI = (function () {

  // id から画面の部品を取り出す近道
  function $(id) { return document.getElementById(id); }

  var charaPos = {};    // シルエットがいまどの位置にいるか（例：{ haruka: "left" }）
  var currentBg = null; // いまの背景の名前

  // ---------------------------------------------------------
  // 画面の切りかえ（"title" / "game"）
  // ---------------------------------------------------------
  function showScreen(name) {
    $("title-screen").classList.toggle("active", name === "title");
    $("game-screen").classList.toggle("active", name === "game");
    // 押したボタンに「選択中」が残ると、Enter/スペースで誤って押されるので外す
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (name === "title" && window.Screens) Screens.refreshTitle();
  }

  // ゲーム画面をまっさらにする（新しく始めるとき・ロードするとき）
  function resetStage() {
    $("bg-layer").innerHTML = "";
    currentBg = null;
    var slots = document.querySelectorAll(".chara-slot");
    for (var i = 0; i < slots.length; i++) slots[i].innerHTML = "";
    charaPos = {};
    clearText();
    hideChoices();
    $("ending-layer").classList.remove("show");
    $("ending-layer").innerHTML = "";
    setOpacity($("blackout-layer"), 0, 0);
    setOpacity($("blood-layer"), 0, 0);
    setOpacity($("flash-layer"), 0, 0);
    hideError();
    if (window.Screens) Screens.closeAll();
  }

  // ---------------------------------------------------------
  // セーブ用：いまの見た目（背景・シルエット・暗転・血）を記録する／元に戻す
  // ---------------------------------------------------------
  function getVisualState() {
    var chars = {};
    for (var k in charaPos) chars[k] = charaPos[k];
    return {
      bg: currentBg,
      chars: chars,
      blackout: parseFloat($("blackout-layer").style.opacity) > 0.5,
      blood: parseFloat($("blood-layer").style.opacity) > 0.5
    };
  }
  function restoreVisual(v) {
    if (v.bg) setBg(v.bg, 0);
    for (var id in (v.chars || {})) showChara(id, v.chars[id], 0);
    if (v.blackout) setOpacity($("blackout-layer"), 1, 0);
    if (v.blood) setOpacity($("blood-layer"), 1, 0);
  }

  // ---------------------------------------------------------
  // ふわっと透明度を変える便利関数
  //   el：部品　value：目標の透明度　ms：かける時間　done：終わったら呼ぶ
  // ---------------------------------------------------------
  function setOpacity(el, value, ms, done) {
    if (!ms) {
      el.style.transition = "none";
      el.style.opacity = value;
      if (done) done();
      return;
    }
    el.style.transition = "none";
    void el.offsetWidth;  // ブラウザに「いまの状態」を一度確定させるおまじない
    el.style.transition = "opacity " + ms + "ms ease";
    el.style.opacity = value;
    if (done) setTimeout(done, ms);
  }

  // ---------------------------------------------------------
  // 背景
  // ---------------------------------------------------------
  // 背景の名前から、CSS の background-image の値を作る
  // 画像を上、仮背景（グラデーション）を下に重ねる。
  // 画像ファイルが無ければ、自然に仮背景だけが見える仕組み。
  function bgCss(id) {
    var def = BACKGROUNDS[id] || BACKGROUNDS.black || { image: "", fallback: "linear-gradient(#000,#000)" };
    var layers = [];
    if (def.image) layers.push('url("' + def.image + '")');
    layers.push(def.fallback || "linear-gradient(#000,#000)");
    return layers.join(", ");
  }

  function setBg(id, fadeMs, done) {
    if (!BACKGROUNDS[id]) {
      showError("背景「" + id + "」が config.js の BACKGROUNDS にありません。黒い背景で続けます。");
    }
    currentBg = id;
    var layer = $("bg-layer");
    var div = document.createElement("div");
    div.className = "bg";
    div.style.backgroundImage = bgCss(id);
    layer.appendChild(div);

    // 新しい背景に切りかえるときは、暗転・血の演出も消す
    var ms = fadeMs === undefined ? 600 : fadeMs;
    if (parseFloat($("blackout-layer").style.opacity) > 0) setOpacity($("blackout-layer"), 0, ms);
    if (parseFloat($("blood-layer").style.opacity) > 0) setOpacity($("blood-layer"), 0, ms);

    setOpacity(div, 1, ms, function () {
      // 古い背景を片付ける
      while (layer.children.length > 1) layer.removeChild(layer.firstChild);
      if (done) done();
    });
  }

  // ---------------------------------------------------------
  // 人物シルエット
  // ---------------------------------------------------------
  function slotOf(pos) {
    return document.querySelector('.chara-slot[data-pos="' + pos + '"]');
  }

  function showChara(id, pos, fadeMs) {
    var def = CHARACTERS[id];
    if (!def) { showError("キャラ「" + id + "」が config.js の CHARACTERS にありません。"); return; }
    if (["left", "center", "right"].indexOf(pos) < 0) pos = "center";
    var ms = fadeMs === undefined ? 400 : fadeMs;

    // 同じ人が別の位置にいたら消す（移動）
    if (charaPos[id] && charaPos[id] !== pos) hideChara(id, ms);
    // その位置に別の人がいたら消す（入れかわり）
    for (var other in charaPos) {
      if (charaPos[other] === pos && other !== id) hideChara(other, ms);
    }
    if (charaPos[id] === pos) return;  // すでに同じ位置にいる

    var img = document.createElement("img");
    img.alt = def.name;
    img.dataset.id = id;
    img.style.height = Math.round(100 * (def.scale || 1)) + "%";
    // config.js で filter が書かれていれば、色合いを変える（例：影を黒っぽく）
    if (def.filter) img.style.filter = def.filter;
    // 画像が読めなかったら、仮のシルエットに差しかえる
    img.onerror = function () {
      img.onerror = null;
      img.src = makeSilhouette(def.shape);
    };
    img.src = def.image || makeSilhouette(def.shape);
    slotOf(pos).appendChild(img);
    charaPos[id] = pos;
    setOpacity(img, 1, ms);
  }

  function hideChara(id, fadeMs) {
    var ms = fadeMs === undefined ? 400 : fadeMs;
    if (id === "all") {
      for (var k in charaPos) hideChara(k, ms);
      return;
    }
    var pos = charaPos[id];
    if (!pos) return;
    delete charaPos[id];
    var img = slotOf(pos).querySelector('img[data-id="' + id + '"]');
    if (!img) return;
    img.removeAttribute("data-id");  // 消えている途中の画像と区別する
    setOpacity(img, 0, ms, function () {
      if (img.parentNode) img.parentNode.removeChild(img);
    });
  }

  // 画像が無いときの「仮シルエット」を SVG で描く
  function makeSilhouette(shape) {
    var hair = {
      man:      '<ellipse cx="100" cy="96" rx="37" ry="34"/>',
      woman:    '<path d="M60 112 C54 50 146 50 140 112 L144 165 C132 172 122 165 120 152 L80 152 C78 165 68 172 56 165 Z"/>',
      longhair: '<path d="M64 104 C58 52 142 52 136 104 C142 165 152 235 154 270 L46 270 C48 235 58 165 64 104 Z"/>',
      bun:      '<ellipse cx="100" cy="64" rx="20" ry="17"/><ellipse cx="100" cy="98" rx="36" ry="32"/>'
    }[shape] || "";
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 420">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#3f6ad6"/><stop offset="1" stop-color="#132a6e"/>' +
      '</linearGradient></defs>' +
      '<g fill="url(#g)" opacity="0.95">' +
      hair +
      '<ellipse cx="100" cy="112" rx="33" ry="41"/>' +
      '<path d="M88 145 L112 145 L112 205 L88 205 Z"/>' +
      '<path d="M16 420 C16 300 30 250 62 232 C78 223 88 218 90 198 L110 198 C112 218 122 223 138 232 C170 250 184 300 184 420 Z"/>' +
      '</g></svg>';
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  // ---------------------------------------------------------
  // 本文
  // ---------------------------------------------------------
  function clearText() {
    $("text-layer").innerHTML = "";
    $("dim-layer").classList.remove("on");
  }

  // 文章の部品（engine.js の tokenize の結果）を、画面の要素にして container に入れる
  //   visible が true なら最初から見える状態にする（バックログ・ロード用）
  //   戻り値：1文字ずつ表示するための部品のリスト
  function renderTokens(container, tokens, visible) {
    var units = [];
    tokens.forEach(function (t) {
      if (t.type === "br") {
        container.appendChild(document.createElement("br"));
        return;
      }
      var el;
      if (t.type === "ruby") {
        el = document.createElement("ruby");
        el.appendChild(document.createTextNode(t.base));
        var rt = document.createElement("rt");
        rt.textContent = t.ruby;
        el.appendChild(rt);
      } else {
        el = document.createElement("span");
        el.textContent = t.c;
      }
      el.className = visible ? "ch on" : "ch";
      container.appendChild(el);
      units.push(el);
    });
    return units;
  }

  // 段落を1つ追加する。
  // 先に「透明な文字」として全文を置いておき、あとで1つずつ見えるようにします。
  // こうすると、表示中に文章がガタガタ動きません。
  //   戻り値：{ el: 段落, units: 文字の部品, cleared: 自動でページを変えたか }
  function addParagraph(tokens, visible) {
    var layer = $("text-layer");
    var p = document.createElement("div");
    p.className = "para";
    var units = renderTokens(p, tokens, visible);
    layer.appendChild(p);
    $("dim-layer").classList.add("on");

    // 画面からはみ出したら、前の段落を消して新しいページにする（スマホ対策）
    var cleared = false;
    if (layer.scrollHeight > layer.clientHeight && layer.children.length > 1) {
      while (layer.children.length > 1) layer.removeChild(layer.firstChild);
      cleared = true;
    }
    return { el: p, units: units, cleared: cleared };
  }

  function showWaitMark(p) {
    removeWaitMark();
    var m = document.createElement("span");
    m.className = "wait-mark";
    m.id = "wait-mark";
    m.textContent = "▼";
    p.el.appendChild(m);
  }
  function removeWaitMark() {
    var m = $("wait-mark");
    if (m) m.parentNode.removeChild(m);
  }

  function applyFontSize() {
    var t = $("text-layer");
    t.classList.remove("size-small", "size-large");
    if (Settings.fontSize === "small") t.classList.add("size-small");
    if (Settings.fontSize === "large") t.classList.add("size-large");
  }

  // オート・スキップのボタンを光らせる
  function updateModeButtons(auto, skip) {
    $("btn-auto").classList.toggle("on", !!auto);
    $("btn-skip").classList.toggle("on", !!skip);
  }

  // ---------------------------------------------------------
  // 選択肢
  //   options：表示する選択肢のリスト　onSelect：選ばれたら呼ぶ
  // ---------------------------------------------------------
  function showChoices(options, onSelect) {
    var layer = $("choice-layer");
    layer.innerHTML = "";
    options.forEach(function (opt, i) {
      var b = document.createElement("button");
      // 前に選んだことのある選択肢は、色を変える
      b.className = "choice-btn" + (opt.chosen ? " chosen" : "");
      b.style.animationDelay = (i * 0.08) + "s";
      b.textContent = opt.label;
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        onSelect(opt);
      });
      layer.appendChild(b);
    });
    layer.classList.add("show");
  }
  function hideChoices() {
    $("choice-layer").classList.remove("show");
    $("choice-layer").innerHTML = "";
  }

  // ---------------------------------------------------------
  // 演出
  //   name：shake / flash / redflash / thunder / blackout / blood / lightup / clear
  //   done：次へ進んでよくなったら呼ぶ
  // ---------------------------------------------------------
  function flash(color, ms) {
    var f = $("flash-layer");
    f.style.background = color;
    setOpacity(f, 1, 0);
    setOpacity(f, 0, ms);
  }
  function shake() {
    var s = $("game-screen");
    s.classList.remove("shake");
    void s.offsetWidth;
    s.classList.add("shake");
    setTimeout(function () { s.classList.remove("shake"); }, 550);
  }

  function effect(name, fadeMs, done) {
    switch (name) {
      case "shake":    shake(); done(); break;
      case "flash":    flash("#fff", 500); done(); break;
      case "redflash": flash("#b00000", 700); done(); break;
      case "thunder":
        // 雷：音＋2回光る＋少し揺れる
        AudioManager.playSe("thunder");
        flash("#fff", 250);
        setTimeout(function () { flash("#fff", 700); shake(); }, 260);
        done();
        break;
      case "blackout":
        // 暗転：画面を黒くする（次の背景変更か lightup で戻る）
        setOpacity($("blackout-layer"), 1, fadeMs === undefined ? 800 : fadeMs, done);
        break;
      case "blood":
        // 血しぶき風の赤：残り続ける（次の背景変更か clear で消える）
        flash("#8a0000", 400);
        setOpacity($("blood-layer"), 1, fadeMs === undefined ? 300 : fadeMs, done);
        break;
      case "lightup":
      case "clear":
        // 暗転・血を消す
        var ms = fadeMs === undefined ? 800 : fadeMs;
        setOpacity($("blood-layer"), 0, ms);
        setOpacity($("blackout-layer"), 0, ms, done);
        break;
      default:
        showError("演出「" + name + "」はありません（shake / flash / redflash / thunder / blackout / blood / lightup / clear）");
        done();
    }
  }

  // ---------------------------------------------------------
  // エンディング
  // ---------------------------------------------------------
  //   isNew：はじめて見たエンディングか　notes：新しく開いたものの知らせ（文字の配列）
  function showEnding(id, isNew, notes) {
    var def = ENDINGS[id] || { name: "（未登録のエンディング）", type: "" };
    var layer = $("ending-layer");
    layer.innerHTML =
      '<div class="ending-label">END No.' + id + (isNew ? ' <span class="ending-new">NEW</span>' : '') + '</div>' +
      '<div class="ending-name"></div>' +
      '<div class="ending-type"></div>' +
      '<div class="ending-notes"></div>' +
      '<div class="ending-next">クリックでタイトルへ</div>';
    layer.querySelector(".ending-name").textContent = def.name;
    layer.querySelector(".ending-type").textContent = def.type;
    (notes || []).forEach(function (n) {
      var p = document.createElement("p");
      p.textContent = n;
      layer.querySelector(".ending-notes").appendChild(p);
    });
    layer.classList.add("show");
  }

  // ---------------------------------------------------------
  // お知らせ（画面下にしばらく出る小さな文字）
  // ---------------------------------------------------------
  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 1800);
  }

  // ---------------------------------------------------------
  // エラー表示（シナリオの書き間違いを教える）
  // ---------------------------------------------------------
  function showError(msg) {
    console.warn("[黒潮館] " + msg);
    var bar = $("error-bar");
    bar.textContent = "⚠ " + msg;
    bar.classList.add("show");
  }
  function hideError() { $("error-bar").classList.remove("show"); }

  // 外から使える関数の一覧
  return {
    showScreen: showScreen,
    resetStage: resetStage,
    getVisualState: getVisualState,
    restoreVisual: restoreVisual,
    bgCss: bgCss,
    setBg: setBg,
    showChara: showChara,
    hideChara: hideChara,
    clearText: clearText,
    renderTokens: renderTokens,
    addParagraph: addParagraph,
    showWaitMark: showWaitMark,
    removeWaitMark: removeWaitMark,
    applyFontSize: applyFontSize,
    updateModeButtons: updateModeButtons,
    showChoices: showChoices,
    hideChoices: hideChoices,
    effect: effect,
    showEnding: showEnding,
    toast: toast,
    showError: showError
  };
})();
