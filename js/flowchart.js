// =============================================================
// flowchart.js：フローチャート（シーンのつながりの図）
//   シナリオの goto / choice / else / next / ending を読んで、
//   自動で図を作ります。シナリオを書き足しても、ここを触る必要はありません。
//   ・到達したシーン：名前を表示（クリックでそこから再開）
//   ・まだのシーン　：「？」
// =============================================================
var Flowchart = (function () {

  // 箱の大きさと間隔（ピクセル）
  var NODE_W = 150, NODE_H = 48;
  var GAP_X = 26, GAP_Y = 46;
  var LABEL_W = 96;   // 左側の「章の名前」の幅
  var PAD = 16;

  // ---------------------------------------------------------
  // 1つのシーンから行ける先を集める
  //   戻り値：[ "シーン名" または "end:番号", … ]
  // ---------------------------------------------------------
  function targetsOf(scene) {
    var out = [];
    function add(t) { if (t && out.indexOf(t) < 0) out.push(t); }
    (scene.commands || []).forEach(function (c) {
      if (c.goto) add(c.goto);
      if (c.else) add(c.else);
      if (c.ending !== undefined) add("end:" + c.ending);
      (c.choice || []).forEach(function (o) {
        if (o.goto) add(o.goto);
        if (o.ending !== undefined) add("end:" + o.ending);
      });
    });
    if (scene.next) add(scene.next);
    return out;
  }

  // ---------------------------------------------------------
  // 図の形を決める
  //   スタートからの「深さ」で段を決め、段ごとに横に並べます。
  // ---------------------------------------------------------
  function layout() {
    var start = GAME_CONFIG.startScene;
    var edges = [];        // [from, to]
    var depth = {};        // ノード → 段
    var order = [];        // 見つけた順

    // まず、スタートから順にたどる（幅優先）
    var queue = [start];
    depth[start] = 0;
    order.push(start);
    while (queue.length) {
      var id = queue.shift();
      if (id.indexOf("end:") === 0 || !SCENES[id]) continue;
      targetsOf(SCENES[id]).forEach(function (t) {
        edges.push([id, t]);
        if (!(t in depth)) {
          depth[t] = depth[id] + 1;
          order.push(t);
          queue.push(t);
        }
      });
    }
    // スタートから行けないシーンも、いちばん下にまとめて出す
    var maxD = 0;
    order.forEach(function (n) { maxD = Math.max(maxD, depth[n]); });
    Object.keys(SCENES).forEach(function (id) {
      if (!(id in depth)) {
        depth[id] = maxD + 1;
        order.push(id);
      }
    });

    // 合流するシーンは、すべての親より下の段に置く（矢印が上向きにならないように）
    // ※ ループがあっても止まるよう、回数に上限をつけています
    for (var pass = 0; pass < order.length; pass++) {
      var changed = false;
      edges.forEach(function (e) {
        var a = e[0], b = e[1];
        if (b === start) return;
        if (depth[b] <= depth[a] && depth[a] + 1 <= order.length) {
          // ループ（戻ってくる矢印）でなければ下げる
          if (!reaches(b, a, edges)) {
            depth[b] = depth[a] + 1;
            changed = true;
          }
        }
      });
      if (!changed) break;
    }
    // 段ごとに並べる
    var rows = [];
    order.forEach(function (n) {
      (rows[depth[n]] = rows[depth[n]] || []).push(n);
    });
    rows = rows.filter(function (r) { return r && r.length; });

    // 親の位置の平均で並び替え、線が交差しにくくする
    var pos = {};
    rows.forEach(function (row, r) {
      if (r > 0) {
        row.sort(function (a, b) { return parentX(a) - parentX(b); });
      }
      row.forEach(function (n, i) { pos[n] = { row: r, col: i }; });
    });
    function parentX(n) {
      var xs = edges.filter(function (e) { return e[1] === n && pos[e[0]]; })
                    .map(function (e) { return pos[e[0]].col; });
      if (!xs.length) return 999;
      return xs.reduce(function (s, x) { return s + x; }, 0) / xs.length;
    }

    return { rows: rows, edges: edges, pos: pos };
  }

  // from から to へたどり着けるか（ループの判定用）
  function reaches(from, to, edges) {
    var seen = {}, stack = [from];
    while (stack.length) {
      var n = stack.pop();
      if (n === to) return true;
      if (seen[n]) continue;
      seen[n] = true;
      edges.forEach(function (e) { if (e[0] === n) stack.push(e[1]); });
    }
    return false;
  }

  // ---------------------------------------------------------
  // 図を描く
  //   container：描く場所　onPick：到達済みシーンがクリックされたら呼ぶ
  // ---------------------------------------------------------
  function render(container, onPick) {
    container.innerHTML = "";
    var g = layout();
    var maxCols = 0;
    g.rows.forEach(function (r) { maxCols = Math.max(maxCols, r.length); });
    var width = PAD * 2 + LABEL_W + maxCols * NODE_W + (maxCols - 1) * GAP_X;
    var height = PAD * 2 + g.rows.length * NODE_H + (g.rows.length - 1) * GAP_Y;

    var inner = document.createElement("div");
    inner.className = "fc-inner";
    inner.style.width = width + "px";
    inner.style.height = height + "px";
    container.appendChild(inner);

    // 箱の左上の位置（段の中で中央寄せ）
    var xy = {};
    g.rows.forEach(function (row, r) {
      var rowW = row.length * NODE_W + (row.length - 1) * GAP_X;
      var areaW = maxCols * NODE_W + (maxCols - 1) * GAP_X;
      var left = PAD + LABEL_W + (areaW - rowW) / 2;
      row.forEach(function (n, i) {
        xy[n] = { x: left + i * (NODE_W + GAP_X), y: PAD + r * (NODE_H + GAP_Y) };
      });
    });

    function reached(n) {
      if (n.indexOf("end:") === 0) return Save.hasEnding(n.slice(4));
      return !!Save.getVisited(n);
    }

    // ---- 線（SVG で描く） ----
    var NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "fc-lines");
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    g.edges.forEach(function (e) {
      var a = xy[e[0]], b = xy[e[1]];
      if (!a || !b) return;
      var x1 = a.x + NODE_W / 2, y1 = a.y + NODE_H;
      var x2 = b.x + NODE_W / 2, y2 = b.y;
      var d;
      if (y2 > y1) {
        var my = (y1 + y2) / 2;
        d = "M" + x1 + " " + y1 + " C" + x1 + " " + my + " " + x2 + " " + my + " " + x2 + " " + y2;
      } else {
        // 上の段へ戻る線は、横に大きくふくらませる
        var side = Math.max(a.x, b.x) + NODE_W + 20;
        d = "M" + (a.x + NODE_W) + " " + (a.y + NODE_H / 2) +
            " C" + side + " " + (a.y + NODE_H / 2) + " " + side + " " + (b.y + NODE_H / 2) +
            " " + (b.x + NODE_W) + " " + (b.y + NODE_H / 2);
      }
      var path = document.createElementNS(NS, "path");
      path.setAttribute("d", d);
      path.setAttribute("class", reached(e[0]) && reached(e[1]) ? "fc-line on" : "fc-line");
      svg.appendChild(path);
    });
    inner.appendChild(svg);

    // ---- 左側の章の名前（その章が最初に出てくる段に表示） ----
    var labels = [];
    var lastChapter = null;
    g.rows.forEach(function (row, r) {
      var first = row.filter(function (n) { return n.indexOf("end:") !== 0 && SCENES[n]; })[0];
      if (!first) return;
      var ch = SCENES[first].chapter || "";
      if (ch === lastChapter) return;
      lastChapter = ch;
      var lab = document.createElement("div");
      lab.className = "fc-chapter";
      lab.style.left = PAD + "px";
      lab.style.top = (PAD + r * (NODE_H + GAP_Y)) + "px";
      lab.style.width = (LABEL_W - 10) + "px";
      lab.textContent = ch;
      inner.appendChild(lab);
      labels.push(lab);
    });

    // ---- 箱 ----
    Object.keys(xy).forEach(function (n) {
      var p = xy[n];
      var isEnd = n.indexOf("end:") === 0;
      var ok = reached(n);
      var el = document.createElement(isEnd || !ok ? "div" : "button");
      el.className = "fc-node" + (isEnd ? " end" : "") + (ok ? " on" : "");
      el.style.left = p.x + "px";
      el.style.top = p.y + "px";
      el.style.width = NODE_W + "px";
      el.style.height = NODE_H + "px";

      if (isEnd) {
        var id = n.slice(4);
        var def = ENDINGS[id] || { name: "" };
        el.textContent = "END " + id + "　" + (ok ? def.name : "？？？");
      } else if (ok) {
        el.textContent = SCENES[n] ? (SCENES[n].title || n) : n;
        el.title = "ここから始める";
        el.addEventListener("click", function () { onPick(n); });
      } else {
        el.textContent = "？";
      }
      inner.appendChild(el);
    });

    // ---- スマホなど狭い画面でも見やすくする ----
    // 章の名前は、横にスクロールしても左端に残るようにする
    container.onscroll = function () {
      labels.forEach(function (lab) { lab.style.left = (PAD + container.scrollLeft) + "px"; });
    };
    // 最初は、スタートのシーンが真ん中に来るようにスクロールしておく
    var first = xy[GAME_CONFIG.startScene];
    container.scrollTop = 0;
    container.scrollLeft = first ? Math.max(0, first.x + NODE_W / 2 - container.clientWidth / 2) : 0;
    container.onscroll();
  }

  return { render: render };
})();
