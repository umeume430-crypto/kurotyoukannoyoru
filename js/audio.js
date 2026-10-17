// =============================================================
// audio.js：BGM と効果音
//   ・BGM はくり返し再生し、曲を変えるときはフェード（じわっと切りかえ）
//   ・効果音は BGM とは別に、重ねて鳴らせる
//   ・音声ファイルが無くても、エラーで止まらない（無音で続ける）
//   ・ブラウザの「自動再生の制限」対策：最初のクリック／タップで音を使えるようにする
//
//   ※ index.html をダブルクリックで開いても動くように、
//     ブラウザに最初からある <audio> の仕組みだけを使っています。
//   ※ iPhone / iPad の Safari では、音量の設定が効きません（端末の音量で調整）。
//     音量を 0 にしたときだけは、ちゃんと消音されます。
// =============================================================
var AudioManager = (function () {

  var DEFAULT_FADE = 1000;  // フェード時間を書かなかったときの長さ（ミリ秒）
  var SE_CHANNELS = 4;      // 同時に鳴らせる効果音の数

  var unlocked = false;     // 音を出してよい状態になったか
  var bgmPlayers = [];      // BGM 用のプレーヤー2つ（切りかえのとき交互に使う）
  var bgmIndex = 0;         // いま使っている BGM プレーヤーの番号
  var currentBgm = null;    // いま流している（流したい）BGM の名前
  var sePlayers = [];       // 効果音用のプレーヤー
  var seIndex = 0;
  var missing = {};         // 見つからなかったファイル（何度も探さないため）

  // ---------------------------------------------------------
  // 音を使えるようにする（ユーザーが最初にクリック／タップしたときに呼ぶ）
  // ---------------------------------------------------------
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    // プレーヤーを作り、クリックの中で一度だけ「空の再生」をしておく。
    // こうするとスマホでも、あとから自由に音を鳴らせるようになります。
    for (var i = 0; i < 2; i++) bgmPlayers.push(makePlayer(true));
    for (var j = 0; j < SE_CHANNELS; j++) sePlayers.push(makePlayer(false));
    bgmPlayers.concat(sePlayers).forEach(prime);

    // クリックより前に頼まれていた BGM があれば、ここで流す
    if (currentBgm) {
      var id = currentBgm;
      currentBgm = null;
      playBgm(id, DEFAULT_FADE);
    }
  }

  function makePlayer(loop) {
    var a = new Audio();
    a.loop = loop;
    a.preload = "auto";
    a._fadeTimer = null;
    // ファイルが見つからない・読めないとき：記録して、黙って無音で続ける
    a.addEventListener("error", function () {
      var src = a.getAttribute("src");
      if (src && !missing[src]) {
        missing[src] = true;
        console.warn("[黒潮館] 音声ファイルが見つかりません（無音で続けます）：" + src);
      }
    });
    return a;
  }

  // 中身が空っぽの、ごく短い無音データ
  var SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA=";

  // 無音のまま一瞬だけ再生して止める（スマホの自動再生制限を解くため）
  function prime(a) {
    try {
      a._priming = true;
      a.muted = true;
      a.src = SILENT;
      var p = a.play();
      var stop = function () {
        // この間に本物の音が流れはじめていたら、止めない
        if (a._priming) a.pause();
        a._priming = false;
        a.muted = false;
      };
      if (p && p.then) p.then(stop, stop); else stop();
    } catch (e) { a._priming = false; a.muted = false; }
  }

  // play() は失敗すると「エラーの約束」を返すので、静かに受け止める
  function safePlay(a) {
    a._priming = false;
    a.muted = false;
    try {
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  // 名前 → ファイルの場所
  function pathOf(list, id, kind) {
    var path = list[id];
    if (!path) {
      console.warn("[黒潮館] " + kind + "「" + id + "」が config.js に登録されていません（無音で続けます）");
      return null;
    }
    return missing[path] ? null : path;
  }

  // 0〜100 の設定を、0〜1 の音量に直す
  function bgmVol() { return Math.max(0, Math.min(1, Settings.bgmVolume / 100)); }
  function seVol()  { return Math.max(0, Math.min(1, Settings.seVolume / 100)); }

  // ---------------------------------------------------------
  // 音量をじわっと変える
  //   a：プレーヤー　to：目標の音量　ms：かける時間　done：終わったら呼ぶ
  // ---------------------------------------------------------
  function fadeTo(a, to, ms, done) {
    clearInterval(a._fadeTimer);
    a._fadeTarget = to;
    if (!ms || ms <= 0) {
      a.volume = to;
      if (done) done();
      return;
    }
    var from = a.volume;
    var startTime = Date.now();
    a._fadeTimer = setInterval(function () {
      var t = Math.min(1, (Date.now() - startTime) / ms);
      a.volume = Math.max(0, Math.min(1, from + (to - from) * t));
      if (t >= 1) {
        clearInterval(a._fadeTimer);
        a._fadeTimer = null;
        if (done) done();
      }
    }, 30);
  }

  // ---------------------------------------------------------
  // BGM を流す（id は config.js の BGM_LIST の名前）
  // ---------------------------------------------------------
  function playBgm(id, fadeMs) {
    var ms = fadeMs === undefined ? DEFAULT_FADE : fadeMs;
    if (id === currentBgm) return;  // 同じ曲ならそのまま
    currentBgm = id;
    if (!unlocked) return;          // まだ音を出せない（クリック後に流す）

    // いまの曲をフェードアウト
    var old = bgmPlayers[bgmIndex];
    fadeOutAndStop(old, ms);

    var path = pathOf(BGM_LIST, id, "BGM");
    if (!path) return;

    // もう1つのプレーヤーで新しい曲をフェードイン
    bgmIndex = 1 - bgmIndex;
    var a = bgmPlayers[bgmIndex];
    clearInterval(a._fadeTimer);
    a.pause();
    a.src = path;
    a.volume = 0;
    a._fadeTarget = bgmVol();
    if (bgmVol() > 0) {
      safePlay(a);
      fadeTo(a, bgmVol(), ms);
    }
  }

  // BGM を止める
  function stopBgm(fadeMs) {
    var ms = fadeMs === undefined ? DEFAULT_FADE : fadeMs;
    currentBgm = null;
    if (!unlocked) return;
    fadeOutAndStop(bgmPlayers[bgmIndex], ms);
  }

  function fadeOutAndStop(a, ms) {
    if (!a || a.paused) return;
    fadeTo(a, 0, ms, function () { a.pause(); });
  }

  // ---------------------------------------------------------
  // 効果音を鳴らす（id は config.js の SE_LIST の名前）
  // ---------------------------------------------------------
  function playSe(id) {
    if (!unlocked || seVol() <= 0) return;
    var path = pathOf(SE_LIST, id, "効果音");
    if (!path) return;
    var a = sePlayers[seIndex];
    seIndex = (seIndex + 1) % sePlayers.length;
    a.pause();
    a.src = path;
    a.volume = seVol();
    safePlay(a);
  }

  // ---------------------------------------------------------
  // 設定画面で音量が変わったとき
  // ---------------------------------------------------------
  function applyVolume() {
    if (!unlocked) return;
    var a = bgmPlayers[bgmIndex];
    if (!currentBgm) return;
    if (bgmVol() <= 0) {
      // 音量 0 なら止める（スマホでも確実に消すため）
      clearInterval(a._fadeTimer);
      a.pause();
      return;
    }
    clearInterval(a._fadeTimer);
    a.volume = bgmVol();
    a._fadeTarget = bgmVol();
    // 0 から戻したとき・まだ流れていないときは流しはじめる
    if (a.paused) {
      var path = pathOf(BGM_LIST, currentBgm, "BGM");
      if (!path) return;
      if (a.getAttribute("src") !== path) a.src = path;
      safePlay(a);
    }
  }

  // ---------------------------------------------------------
  // ほかのタブやアプリに切りかえたら BGM を一時停止し、戻ったら再開
  // ---------------------------------------------------------
  document.addEventListener("visibilitychange", function () {
    if (!unlocked || !currentBgm) return;
    var a = bgmPlayers[bgmIndex];
    if (document.hidden) a.pause();
    else if (bgmVol() > 0) safePlay(a);
  });

  // 画面のどこかを最初にクリック／タップ／キーを押したときに音を使えるようにする
  ["pointerdown", "touchend", "keydown"].forEach(function (type) {
    document.addEventListener(type, function () { unlock(); }, { capture: true });
  });

  return {
    unlock: unlock,
    playBgm: playBgm,
    stopBgm: stopBgm,
    playSe: playSe,
    applyVolume: applyVolume,
    // 動作確認用：いま流れている BGM の名前
    current: function () { return currentBgm; },
    // 動作確認用：プレーヤーの様子（開発者ツールで AudioManager.debug() と打つ）
    debug: function () {
      function info(a) {
        return { src: a.getAttribute("src"), playing: !a.paused, volume: Math.round(a.volume * 100) / 100 };
      }
      return { unlocked: unlocked, bgm: bgmPlayers.map(info), se: sePlayers.map(info) };
    }
  };
})();
