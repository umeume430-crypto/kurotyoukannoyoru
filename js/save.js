// =============================================================
// save.js：ブラウザにデータを保存する係（localStorage を使います）
//   ・セーブデータ（手動20枠・オート・クイック）
//   ・設定（文字の速さ・音量など）
//   ・システムデータ（既読の記録など。セーブとは別に保存）
// 保存に失敗したり、データが壊れていても、ゲームが止まらないようにしています。
// =============================================================

// ---- 設定（初期値）。保存されている設定があれば、下で上書きされます ----
var Settings = {
  textSpeed: 6,        // 文字の速さ（0=いちばん遅い 〜 10=一瞬で表示）
  autoWait: 1500,      // オートで次へ進むまでの待ち時間（ミリ秒）
  bgmVolume: 70,       // BGM の音量（0〜100）
  seVolume: 80,        // 効果音の音量（0〜100）
  skipUnread: false,   // 未読の文章もスキップするか
  fontSize: "medium"   // 文字の大きさ small / medium / large
};

// 文字の速さ（0〜10）を「1文字あたりのミリ秒」に直す
function textDelayMs() {
  return Math.max(0, (10 - Settings.textSpeed) * 9);
}

var Save = (function () {
  var PREFIX = "kuroshio_";  // 保存するときの名前の頭につける文字
  var SLOT_COUNT = 20;       // 手動セーブの枠の数

  // ---- 読み書きの基本 ----
  // 読めないとき：まだ無ければ null、壊れていれば { broken: true }
  function readJSON(key) {
    try {
      var s = localStorage.getItem(PREFIX + key);
      if (s === null) return null;
      return JSON.parse(s);
    } catch (e) {
      return { broken: true };
    }
  }
  function writeJSON(key, obj) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(obj));
      return true;
    } catch (e) {
      console.warn("[黒潮館] 保存できませんでした", e);
      return false;
    }
  }

  // ---- セーブデータ ----
  //   slot は 1〜20 の数字、または "auto"（オート）/ "quick"（クイック）
  function isValid(d) {
    return !!(d && d.state &&
      typeof d.state.scene === "string" &&
      typeof d.state.index === "number" &&
      d.state.flags && typeof d.state.flags === "object");
  }
  function load(slot) {
    var d = readJSON("save_" + slot);
    if (d === null) return null;
    if (d.broken || !isValid(d)) return { broken: true };
    return d;
  }
  function save(slot, data) {
    return writeJSON("save_" + slot, data);
  }
  // どれか1つでもセーブがあるか（タイトルの「つづきから」用）
  function hasAny() {
    var slots = ["auto", "quick"];
    for (var i = 1; i <= SLOT_COUNT; i++) slots.push(i);
    for (var j = 0; j < slots.length; j++) {
      var d = load(slots[j]);
      if (d && !d.broken) return true;
    }
    return false;
  }

  // ---- 設定 ----
  function loadSettings() {
    var s = readJSON("settings");
    if (!s || s.broken || typeof s !== "object") return;
    for (var k in Settings) {
      // 型が同じものだけ取り込む（壊れた値で困らないように）
      if (k in s && typeof s[k] === typeof Settings[k]) Settings[k] = s[k];
    }
  }
  function saveSettings() {
    writeJSON("settings", Settings);
  }

  // ---- システムデータ（周回データ：既読・エンディング・フローチャートなど） ----
  //   read    ：読んだ文章 { "シーン名:番号": 1 }
  //   endings ：見たエンディング { "2": 見た日時 }
  //   visited ：通ったシーンと、そのときの状態 { シーン名: { state, visual } }
  //   chosen  ：選んだことのある選択肢 { "シーン名:番号:何番目": 1 }
  var system = null;
  var writeTimer = null;
  function sys() {
    if (!system) {
      var d = readJSON("system");
      system = (d && !d.broken && typeof d === "object") ? d : {};
      ["read", "endings", "visited", "chosen"].forEach(function (k) {
        if (!system[k] || typeof system[k] !== "object") system[k] = {};
      });
    }
    return system;
  }
  // 何度も続けて保存しないよう、少し待ってからまとめて保存する
  function saveSystemSoon() {
    if (writeTimer) return;
    writeTimer = setTimeout(function () {
      writeTimer = null;
      writeJSON("system", sys());
    }, 500);
  }
  // 待たずに今すぐ保存する
  function flushSystem() {
    clearTimeout(writeTimer);
    writeTimer = null;
    if (system) writeJSON("system", system);
  }
  // ページを閉じる・別のアプリに切りかえるときにも保存しておく
  window.addEventListener("pagehide", flushSystem);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) flushSystem();
  });

  // 既読：「シーン名:命令の番号」で記録する
  function isRead(scene, index) {
    return !!sys().read[scene + ":" + index];
  }
  function markRead(scene, index) {
    var key = scene + ":" + index;
    if (sys().read[key]) return;
    sys().read[key] = 1;
    saveSystemSoon();
  }

  // エンディング
  function markEnding(id) {
    if (sys().endings[id]) return;
    sys().endings[id] = Date.now();
    flushSystem();  // 大事な記録なので、すぐに保存する
  }
  function hasEnding(id) { return !!sys().endings[id]; }
  function endingCount() { return Object.keys(sys().endings).length; }

  // フローチャート：シーンに着いたときの状態を記録（あとでそこから再開できる）
  function markVisited(scene, snapshot) {
    sys().visited[scene] = snapshot;
    saveSystemSoon();
  }
  function getVisited(scene) { return sys().visited[scene] || null; }

  // 選んだことのある選択肢
  function markChosen(key) {
    if (sys().chosen[key]) return;
    sys().chosen[key] = 1;
    saveSystemSoon();
  }
  function isChosen(key) { return !!sys().chosen[key]; }

  // 周回データをすべて消す（セーブデータと設定は残る）
  function resetSystem() {
    system = { read: {}, endings: {}, visited: {}, chosen: {} };
    clearTimeout(writeTimer);
    writeTimer = null;
    writeJSON("system", system);
  }

  // 読み込んだ時点で設定を反映しておく
  loadSettings();

  return {
    SLOT_COUNT: SLOT_COUNT,
    load: load,
    save: save,
    hasAny: hasAny,
    saveSettings: saveSettings,
    isRead: isRead,
    markRead: markRead,
    markEnding: markEnding,
    hasEnding: hasEnding,
    endingCount: endingCount,
    markVisited: markVisited,
    getVisited: getVisited,
    markChosen: markChosen,
    isChosen: isChosen,
    resetSystem: resetSystem
  };
})();
