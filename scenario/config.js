// =============================================================
// config.js：ゲーム全体の設定
//   ・キャラクター（シルエット）の一覧
//   ・背景の一覧（画像が無いときの仮背景もここで決める）
//   ・BGM / 効果音の一覧
//   ・エンディングの一覧
//   ・フラグ（変数）の初期値
// シナリオを書く人は、ここに名前を足すだけで新しい背景やキャラを使えます。
// =============================================================

// すべてのシーンをしまっておく入れ物（各シナリオファイルがここに追加していく）
var SCENES = {};

// ---- ゲームの基本設定 ----
var GAME_CONFIG = {
  // 最初に始まるシーン
  startScene: "pro_01",

  // 「しおり」がもらえるエンディング（どれかを見ると、条件 "shiori" が true になる）
  shioriEndings: [2, 3],

  // タイトル画面で流す BGM（BGM_LIST の名前。流さないなら null）
  titleBgm: "title",

  // 主人公の名前の初期値
  //   本文では {name} → 下の名前、{sei} → 姓、{fullname} → 姓名 に置きかわります
  defaultName: { sei: "佐伯", mei: "透" },

  // フラグ・変数の初期値（ゲーム開始時にこの値になる）
  initialFlags: {
    ev_skylight: false,   // 証拠：天窓の傷
    ev_latch: false,      // 証拠：掛け金
    ev_diary: false,      // 証拠：冬彦の日記
    ev_painting: false,   // 証拠：絵の秘密
    ev_photo: false,      // 証拠：榊の母の写真
    trust_haruka: 0,      // 遥との信頼度（0〜5）
    route_horror: false,  // ホラールートに入ったか

    // ---- 第2章の現場調べ用 ----
    search_count: 0,          // 調べた回数（3回で終わり）
    seen_body: false,         // 遺体のまわりを調べた
    talked_saya: false,       // 沙耶に話を聞いた
    ch2_with_haruka: false,   // 遥と一緒に調べている

    // ---- 第4章の推理用 ----
    accused: ""               // 犯人として指した人（saya / dojima / kuga / sakaki）
  },

  // 数値の変数の「下限・上限」。この範囲からはみ出さないように自動で調整されます
  varLimits: {
    trust_haruka: { min: 0, max: 5 }
  }
};

// ---- キャラクター（青いシルエット） ----
//   image : 画像ファイル（PNG か SVG。無ければ自動で仮のシルエットを描きます）
//   shape : 仮シルエットの形  man（短髪）/ woman（ボブ）/ longhair（長髪）/ bun（まとめ髪）
//   scale : 背の高さ（1 が標準）
//   filter: （なくてもよい）色合いを変える CSS の filter
var CHARACTERS = {
  haruka:  { name: "水城 遥",   image: "assets/chara/haruka.svg",  shape: "longhair", scale: 0.92 },
  dojima:  { name: "堂島 誠一", image: "assets/chara/dojima.svg",  shape: "man",      scale: 0.97 },
  kiyo:    { name: "三輪 キヨ", image: "assets/chara/kiyo.svg",    shape: "bun",      scale: 0.85 },
  saya:    { name: "黒崎 沙耶", image: "assets/chara/saya.svg",    shape: "woman",    scale: 0.93 },
  mashiba: { name: "真柴 譲",   image: "assets/chara/mashiba.svg", shape: "man",      scale: 1.0 },
  kuga:    { name: "久我 直人", image: "assets/chara/kuga.svg",    shape: "man",      scale: 0.98 },
  sakaki:  { name: "榊 啓介",   image: "assets/chara/sakaki.svg",  shape: "man",      scale: 1.02 },
  // ホラールートの“影”。絵は黒っぽく描いてあり、filter でぼんやりさせています
  shadow:  { name: "海影",      image: "assets/chara/shadow.svg",  shape: "man",      scale: 1.08,
             filter: "blur(1.5px) drop-shadow(0 0 18px rgba(0, 40, 60, .9))" }
};

// ---- 背景 ----
//   image    : 画像ファイル（JPG・PNG・SVG。いまはこのゲーム用に描いた SVG）
//   fallback : 画像が無いときに使う仮背景（CSS のグラデーション）
var BACKGROUNDS = {
  black:      { image: "",                          fallback: "linear-gradient(#000, #000)" },
  port:       { image: "assets/bg/port.svg",        fallback: "linear-gradient(180deg, #3a4048 0%, #555c63 45%, #2f363c 60%, #1a1e22 100%)" },
  sea:        { image: "assets/bg/sea.svg",         fallback: "linear-gradient(180deg, #1b2735 0%, #2c3e50 45%, #0b1a26 55%, #050d14 100%)" },
  ship:       { image: "assets/bg/ship.svg",        fallback: "linear-gradient(180deg, #2a3440 0%, #3d4a57 50%, #2b2117 62%, #15100b 100%)" },
  pier:       { image: "assets/bg/pier.svg",        fallback: "linear-gradient(180deg, #232b33 0%, #39434d 55%, #2e2418 70%, #0f0c08 100%)" },
  hall:       { image: "assets/bg/hall.svg",        fallback: "radial-gradient(ellipse at 50% 30%, #5a3b22 0%, #2a1a0e 55%, #0d0805 100%)" },
  dining:     { image: "assets/bg/dining.svg",      fallback: "radial-gradient(ellipse at 50% 40%, #6b4423 0%, #33200f 50%, #120a04 100%)" },
  lounge:     { image: "assets/bg/lounge.svg",      fallback: "radial-gradient(ellipse at 30% 60%, #5e2f1c 0%, #2b1710 55%, #0e0705 100%)" },
  guestroom:  { image: "assets/bg/guestroom.svg",   fallback: "linear-gradient(160deg, #2f2a24 0%, #1d1915 60%, #0b0907 100%)" },
  corridor:   { image: "assets/bg/corridor.svg",    fallback: "radial-gradient(ellipse at 50% 50%, #3a2c1e 0%, #17110b 40%, #000 85%)" },
  atelier:    { image: "assets/bg/atelier.svg",     fallback: "linear-gradient(180deg, #4b5560 0%, #2c3238 50%, #14171a 100%)" },
  cellar:     { image: "assets/bg/cellar.svg",      fallback: "radial-gradient(ellipse at 50% 70%, #3b2a1a 0%, #140d07 60%, #000 100%)" },
  lighthouse: { image: "assets/bg/lighthouse.svg",  fallback: "linear-gradient(180deg, #0d1620 0%, #1d2b38 50%, #0a0f14 100%)" },
  cliff:      { image: "assets/bg/cliff.svg",       fallback: "linear-gradient(180deg, #0a1018 0%, #1c2733 45%, #0b1a24 60%, #02060a 100%)" }
};

// ---- BGM・効果音（ファイルが無くても止まりません） ----
//   いまはこのゲーム用に作った WAV が入っています。
//   フリー素材の MP3 に差しかえるときは、ここの名前（.wav → .mp3）も書きかえてください。
var BGM_LIST = {
  title:   "assets/bgm/title.wav",
  sea:     "assets/bgm/sea.wav",
  mansion: "assets/bgm/mansion.wav",
  dinner:  "assets/bgm/dinner.wav",
  daily:   "assets/bgm/daily.wav",
  tension: "assets/bgm/tension.wav",
  horror:  "assets/bgm/horror.wav",
  dawn:    "assets/bgm/dawn.wav",
  ending:  "assets/bgm/ending.wav"
};
var SE_LIST = {
  thunder:  "assets/se/thunder.wav",
  rain:     "assets/se/rain.wav",
  door:     "assets/se/door.wav",
  steps:    "assets/se/steps.wav",
  scream:   "assets/se/scream.wav",
  glass:    "assets/se/glass.wav",
  wave:     "assets/se/wave.wav"
};

// ---- エンディング一覧（8種） ----
var ENDINGS = {
  1: { name: "夜明けの肖像",  type: "TRUE",          hint: "すべての証拠を集め、犯人の心に届く言葉を。" },
  2: { name: "罪と嵐",        type: "GOOD",          hint: "真相にはたどり着いた。だが、何かが足りない。" },
  3: { name: "誤った指先",    type: "BAD",           hint: "その指は、本当に正しい人を指しているか。" },
  4: { name: "廊下の足音",    type: "BAD",           hint: "夜の廊下に、一人で出てはいけない。" },
  5: { name: "届かない声",    type: "BAD",           hint: "遥のそばを離れすぎると……。" },
  6: { name: "引き返す船",    type: "BAD（短）",     hint: "そもそも、島に渡らなければ。" },
  7: { name: "海影",          type: "ホラー・NORMAL", hint: "灯台跡に、何かがいる。" },
  8: { name: "影に呑まれて",  type: "ホラー・BAD",   hint: "海から上がってくる“影”に、近づきすぎた。" }
};
