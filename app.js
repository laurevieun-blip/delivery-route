/* =========================================================
   LOGIC START — 가상 마을 데이터 · 주소 → 위도/경도 · 도로 거리 · 경로 계산
   좌표 단위: 미터 (x = 동쪽, y = 북쪽), 마을은 3km × 3km
   ========================================================= */
// ---- 가상 마을 ‘가상시 행복구’ ----
const CITY = "가상시 행복구";
const GRID = 500, N = 7, SPAN = 3000;            // 500m 간격 바둑판 도로 7×7
const LAT0 = 35.160000, LNG0 = 129.050000;       // 마을 남서쪽 끝의 (가상) 위도·경도
const EW = ["솔밭로", "바다로", "햇살로", "중앙대로", "은행나무로", "행복로", "꽃길로"];   // 동서 방향, 남→북
const NS = ["장미길", "시장길", "학교길", "시청대로", "공원길", "강변길", "소나무길"];     // 남북 방향, 서→동
const WIDE = new Set(["중앙대로", "시청대로", "누리대각로"]);
const PARK = { x0: 500, y0: 2000, x1: 1000, y1: 2500, name: "누리공원" };
const PLACES = [
  { name: "행복꽃집", road: "중앙대로", no: 162 },
  { name: "장미아파트 103동", road: "은행나무로", no: 233 },
  { name: "햇살초등학교", road: "학교길", no: 74 },
  { name: "행복반찬 2호점", road: "햇살로", no: 210 },
  { name: "푸른빌라", road: "시장길", no: 236 },
  { name: "카페 모퉁이", road: "강변길", no: 162 },
  { name: "새마을 주민센터", road: "바다로", no: 47 },
  { name: "한빛오피스텔", road: "소나무길", no: 58 },
  { name: "미소치과", road: "꽃길로", no: 155 },
  { name: "중앙시장", road: "시장길", no: 120 },
  { name: "행복구청", road: "시청대로", no: 205 },
  { name: "누리공원 정문", road: "행복로", no: 75 },
  { name: "바다마트", road: "솔밭로", no: 260 },
  { name: "은하수아파트 201동", road: "누리대각로", no: 300 },
  { name: "소나무도서관", road: "행복로", no: 268 },
  { name: "행복우체국", road: "공원길", no: 92 }
];

// ---- 도로와 교차로(노드) 만들기 ----
const ROADS = [];
EW.forEach((name, j) => ROADS.push({ name, x0: 0, y0: j * GRID, x1: SPAN, y1: j * GRID, seq: [...Array(N)].map((_, i) => i * N + j) }));
NS.forEach((name, i) => ROADS.push({ name, x0: i * GRID, y0: 0, x1: i * GRID, y1: SPAN, seq: [...Array(N)].map((_, j) => i * N + j) }));
ROADS.push({ name: "누리대각로", x0: 0, y0: 0, x1: SPAN, y1: SPAN, seq: [...Array(N)].map((_, k) => k * N + k) });
ROADS.forEach(r => { r.L = Math.hypot(r.x1 - r.x0, r.y1 - r.y0); r.seg = r.L / (N - 1); r.maxNo = Math.floor(r.L / 10); });
const NODES = [];
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) NODES[i * N + j] = { x: i * GRID, y: j * GRID };

// ---- 교차로 사이 최단 거리 미리 계산 (플로이드–워셜) ----
const NN = N * N, DD = [], NX = [];
for (let a = 0; a < NN; a++) { DD[a] = new Array(NN).fill(Infinity); NX[a] = new Array(NN).fill(-1); DD[a][a] = 0; NX[a][a] = a; }
ROADS.forEach(r => { for (let k = 0; k < N - 1; k++) { const a = r.seq[k], b = r.seq[k + 1]; DD[a][b] = DD[b][a] = r.seg; NX[a][b] = b; NX[b][a] = a; } });
for (let k = 0; k < NN; k++) for (let a = 0; a < NN; a++) for (let b = 0; b < NN; b++)
  if (DD[a][k] + DD[k][b] < DD[a][b] - 1e-9) { DD[a][b] = DD[a][k] + DD[k][b]; NX[a][b] = NX[a][k]; }
function nodePath(u, v) { const p = [u]; while (u !== v) { u = NX[u][v]; p.push(u); } return p; }

// ---- 도로 위의 한 점 ----
function roadPoint(ri, s) {
  const r = ROADS[ri]; s = Math.min(r.L, Math.max(0, s));
  const f = s / r.L, k = Math.min(Math.floor(s / r.seg), N - 2);
  return { road: ri, s, x: r.x0 + (r.x1 - r.x0) * f, y: r.y0 + (r.y1 - r.y0) * f, k, a: r.seq[k], b: r.seq[k + 1], t: s - k * r.seg, Lseg: r.seg };
}
// 도로명 + 건물번호 → 점 (건물번호 1번 ≈ 도로 시작점에서 10m)
function addrPoint(ri, no, place) {
  const p = roadPoint(ri, no * 10);
  return Object.assign(p, { no, place: place || null, addr: ROADS[ri].name + " " + no });
}
function toLatLng(x, y) {
  return { lat: LAT0 + y / 111320, lng: LNG0 + x / (111320 * Math.cos(LAT0 * Math.PI / 180)) };
}

// ---- 주소 → 위치 (지오코딩) ----
function geocode(text) {
  const q = String(text || "").trim(), c = q.replace(/\s+/g, "");
  if (!c) return null;
  for (let ri = 0; ri < ROADS.length; ri++) {
    const r = ROADS[ri], m = c.match(new RegExp(r.name + "(\\d+)"));
    if (m) {
      const no = parseInt(m[1], 10);
      if (no < 1 || no > r.maxNo) return { error: r.name + "는 1~" + r.maxNo + "번까지 있어요." };
      const place = PLACES.find(p => c.includes(p.name.replace(/\s/g, "")));
      return addrPoint(ri, no, place && place.road === r.name && place.no === no ? place.name : null);
    }
  }
  const place = PLACES.find(p => c.includes(p.name.replace(/\s/g, ""))) ||
                (c.length >= 2 ? PLACES.find(p => p.name.replace(/\s/g, "").includes(c)) : null);
  if (place) return addrPoint(ROADS.findIndex(r => r.name === place.road), place.no, place.name);
  const roadOnly = ROADS.find(r => c.includes(r.name));
  if (roadOnly) return { error: "건물번호도 적어 주세요. 예) " + roadOnly.name + " 50" };
  return { error: "이 지도에 없는 주소예요. 예) 학교길 74, 장미아파트" };
}
// ---- 위치 → 가장 가까운 도로 주소 (역지오코딩) ----
function reverseGeocode(x, y) {
  let best = null, bd = Infinity;
  ROADS.forEach((r, ri) => {
    const dx = r.x1 - r.x0, dy = r.y1 - r.y0;
    const f = Math.min(1, Math.max(0, ((x - r.x0) * dx + (y - r.y0) * dy) / (r.L * r.L)));
    const px = r.x0 + dx * f, py = r.y0 + dy * f, dist = Math.hypot(x - px, y - py);
    if (dist < bd) { bd = dist; best = { ri, s: f * r.L }; }
  });
  const no = Math.min(ROADS[best.ri].maxNo, Math.max(1, Math.round(best.s / 10)));
  const p = addrPoint(best.ri, no);
  const near = PLACES.find(pl => pl.road === ROADS[best.ri].name && Math.abs(pl.no - no) <= 3);
  if (near) { p.place = near.name; }
  return p;
}

// ---- 도로를 따라가는 최단 거리와 경로 ----
function roadRoute(P, Q) {
  if (P.road === Q.road && P.k === Q.k) return { len: Math.abs(P.s - Q.s), pts: [P, Q] };
  let best = Infinity, bu = 0, bv = 0;
  for (const [u, ou] of [[P.a, P.t], [P.b, P.Lseg - P.t]])
    for (const [v, ov] of [[Q.a, Q.t], [Q.b, Q.Lseg - Q.t]]) {
      const L = ou + DD[u][v] + ov;
      if (L < best) { best = L; bu = u; bv = v; }
    }
  return { len: best, pts: [P, ...nodePath(bu, bv).map(i => NODES[i]), Q] };
}

// ---- 배달 순서 계산 ----
function makeDist(unitToKm, roadFactor) {    // 직선거리용(시험에 사용)
  return function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y) * unitToKm * roadFactor; };
}
function pathLen(depot, seq, back, d) {
  let L = 0, p = depot;
  for (const s of seq) { L += d(p, s); p = s; }
  if (back && seq.length) L += d(p, depot);
  return L;
}
// ---- 도착 약속 시간 ----
// 배달지에 from(이때부터 받음)·until(이때까지 도착) 을 '자정부터 몇 분'으로 저장. 없으면 null.
// 일찍 도착하면 from까지 기다리고, until보다 늦으면 '늦은 분'으로 셈.
// 비용 = 늦은 분 × LATE_W + 거리(km) → 약속을 먼저 지키고, 그다음 거리를 줄임
const LATE_W = 1000;
const DEFAULT_T = { start: 540, speed: 20, dwell: 3 };   // 출발 09:00, 시속 20km, 배달지당 3분
function arriveAt(t, km, s, T) {                          // 다음 배달지 도착·대기·늦음 계산
  const arrive = t + km / T.speed * 60;
  const begin = s.from != null && arrive < s.from ? s.from : arrive;
  const late = s.until != null && begin > s.until ? begin - s.until : 0;
  return { arrive, begin, wait: begin - arrive, late };
}
function makeEval(depot, back, d, T) {                    // 순서 하나를 시간표로 풀어 보기
  T = T || DEFAULT_T;
  return function (seq) {
    let t = T.start, dist = 0, late = 0, lateN = 0, p = depot;
    const sch = [];
    for (const s of seq) {
      const km = d(p, s), r = arriveAt(t, km, s, T);
      dist += km; late += r.late; if (r.late > 0) lateN++;
      sch.push(r); t = r.begin + T.dwell; p = s;
    }
    if (back && seq.length) { const km = d(p, depot); dist += km; t += km / T.speed * 60; }
    return { dist, late, lateN, sch, end: t, cost: late * LATE_W + dist };
  };
}
const hasWindow = stops => stops.some(s => s.from != null || s.until != null);

function solveExact(depot, stops, back, d, T) {       // 9곳 이하: 모든 순서 비교(가지치기)
  T = T || DEFAULT_T;
  const n = stops.length, used = new Array(n).fill(false), cur = [];
  let best = Infinity, bestSeq = stops.slice();
  (function dfs(prev, t, len, late) {
    const c = late * LATE_W + len;                    // 늦음·거리는 줄지 않으므로 이미 크면 중단
    if (c >= best - 1e-12) return;
    if (cur.length === n) {
      const fin = c + (back ? d(prev, depot) : 0);
      if (fin < best - 1e-12) { best = fin; bestSeq = cur.slice(); }
      return;
    }
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      const s = stops[i], km = d(prev, s), r = arriveAt(t, km, s, T);
      used[i] = true; cur.push(s);
      dfs(s, r.begin + T.dwell, len + km, late + r.late);
      cur.pop(); used[i] = false;
    }
  })(depot, T.start, 0, 0);
  return bestSeq;
}
function improve(seq, cost) {                         // 2-opt + 한 곳 옮기기
  let best = cost(seq), improved = true, guard = 0;
  while (improved && guard++ < 200) {
    improved = false;
    for (let i = 0; i < seq.length - 1; i++) for (let j = i + 1; j < seq.length; j++) {
      const cand = seq.slice(0, i).concat(seq.slice(i, j + 1).reverse(), seq.slice(j + 1));
      const L = cost(cand);
      if (L < best - 1e-9) { best = L; seq = cand; improved = true; }
    }
    for (let i = 0; i < seq.length; i++) for (let j = 0; j < seq.length; j++) {
      if (i === j) continue;
      const cand = seq.slice(); const [s] = cand.splice(i, 1); cand.splice(j, 0, s);
      const L = cost(cand);
      if (L < best - 1e-9) { best = L; seq = cand; improved = true; }
    }
  }
  return { seq, cost: best };
}
function solveHeuristic(depot, stops, back, d, T) {   // 10곳 이상: 두 출발안 → 개선 → 더 좋은 쪽
  const cost = seq => makeEval(depot, back, d, T)(seq).cost;
  const left = stops.slice(), nn = [];
  let p = depot;
  while (left.length) {
    let bi = 0, bd = Infinity;
    left.forEach((s, i) => { const v = d(p, s); if (v < bd) { bd = v; bi = i; } });
    p = left.splice(bi, 1)[0]; nn.push(p);
  }
  const key = s => s.until != null ? s.until : s.from != null ? s.from + 600 : 1e9;
  const edf = stops.slice().sort((a, b) => key(a) - key(b));   // 마감 빠른 순
  const a = improve(nn, cost), b = hasWindow(stops) ? improve(edf, cost) : a;
  return (b.cost < a.cost ? b : a).seq;
}
function solve(depot, stops, back, d, T) {
  const tw = hasWindow(stops) ? " · 도착 약속 반영" : "";
  if (stops.length <= 9) return { seq: solveExact(depot, stops, back, d, T), method: "가능한 모든 순서를 비교한 최단 경로" + tw };
  return { seq: solveHeuristic(depot, stops, back, d, T), method: "근사 최단 경로(최근접·마감순 + 2-opt 개선)" + tw };
}
// 도로 거리(km) 표 만들기 → 계산용 거리 함수
function roadDistFn(points) {
  const n = points.length, M = [];
  points.forEach((p, i) => { p._i = i; M[i] = []; });
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) M[i][j] = i === j ? 0 : roadRoute(points[i], points[j]).len / 1000;
  return (a, b) => M[a._i][b._i];
}

function runSelfTests() {
  const out = [], ok = (name, cond, detail) => out.push((cond ? "✅ 통과  " : "❌ 실패  ") + name + (detail ? "  (" + detail + ")" : ""));
  const near = (a, b, e) => Math.abs(a - b) < (e || 1e-6);
  // 주소 → 위치
  { const g = geocode("학교길 74"); ok("주소 ‘학교길 74’ → 학교길 위 740m 지점", g && near(g.x, 1000) && near(g.y, 740), g && ("x=" + g.x + ", y=" + g.y)); }
  { const g = geocode("장미아파트"); ok("건물명 ‘장미아파트’ → 은행나무로 233", g && g.addr === "은행나무로 233", g && g.addr); }
  { const g = geocode("가상시 행복구 꽃길로155 미소치과 3층"); ok("시·구·띄어쓰기·상세주소가 섞여도 인식", g && g.addr === "꽃길로 155" && g.place === "미소치과", g && g.addr); }
  { const a = geocode("없는로 12"), b = geocode("꽃길로 999"); ok("없는 주소·범위 밖 번호는 오류 안내", a.error && b.error, b.error); }
  { const ll = toLatLng(0, 0), ll2 = toLatLng(0, 1113.2); ok("위도·경도 변환: 기준점, 북쪽 1113.2m = 위도 +0.01", near(ll.lat, LAT0) && near(ll.lng, LNG0) && near(ll2.lat, LAT0 + 0.01)); }
  { const g = reverseGeocode(1003, 741); ok("위치 → 주소(역지오코딩): 학교길 74", g.addr === "학교길 74", g.addr); }
  // 도로 거리
  { const r = roadRoute(geocode("학교길 10"), geocode("학교길 60")); ok("같은 도로 위 두 점: 500m", near(r.len, 500), r.len.toFixed(1) + "m"); }
  { const r = roadRoute(geocode("솔밭로 20"), geocode("장미길 30")); ok("모퉁이를 도는 경로: 200m + 300m = 500m", near(r.len, 500), r.len.toFixed(1) + "m"); }
  { const r = roadRoute(geocode("솔밭로 1"), geocode("꽃길로 299")); const exp = 10 + 3000 * Math.SQRT2 + 10;
    ok("대각로 지름길을 찾음: 약 4,263m", near(r.len, exp, 1e-3), r.len.toFixed(1) + "m"); }
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rndPt = () => addrPoint(Math.floor(rnd() * ROADS.length), 1 + Math.floor(rnd() * 300));
  {
    let sym = true, tri = true;
    for (let t = 0; t < 200; t++) {
      const A = rndPt(), B = rndPt(), C = rndPt();
      const ab = roadRoute(A, B).len, ba = roadRoute(B, A).len, bc = roadRoute(B, C).len, ac = roadRoute(A, C).len;
      if (!near(ab, ba, 1e-6)) sym = false;
      if (ac > ab + bc + 1e-6) tri = false;
    }
    ok("도로 거리: A→B = B→A (200회)", sym);
    ok("도로 거리: 돌아가는 길이 지름길보다 짧을 수 없음 (200회)", tri);
  }
  // 경로 계산
  {
    const d1 = makeDist(1, 1), P = (x, y, id) => ({ x, y, id });
    const L = pathLen(P(0, 0, "D"), solve(P(0, 0, "D"), [P(1, 1, "a"), P(0, 1, "b"), P(1, 0, "c")], true, d1).seq, true, d1);
    ok("정사각형 4꼭짓점 → 최단 거리는 둘레 4", near(L, 4), L.toFixed(4));
  }
  {
    let allOk = true, worst = 0;
    for (let t = 0; t < 30; t++) {
      const depot = rndPt(), stops = Array.from({ length: 8 }, (_, i) => Object.assign(rndPt(), { id: "s" + i }));
      const d = roadDistFn([depot, ...stops]);
      const ex = solveExact(depot, stops, true, d), he = solveHeuristic(depot, stops, true, d);
      const Le = pathLen(depot, ex, true, d), Lh = pathLen(depot, he, true, d), Lr = pathLen(depot, stops, true, d);
      if (!(Le <= Lh + 1e-9 && Le <= Lr + 1e-9 && new Set(ex.map(s => s.id)).size === 8)) allOk = false;
      worst = Math.max(worst, (Lh - Le) / Le);
    }
    ok("가상 마을 8곳 30회: 추천 경로가 항상 최단, 모든 곳 1번씩", allOk);
    ok("근사 방법 품질: 최단 대비 오차 5% 이내", worst <= 0.05, "최대 " + (worst * 100).toFixed(2) + "%");
  }
  {
    const depot = rndPt(), stops = Array.from({ length: 30 }, (_, i) => Object.assign(rndPt(), { id: "s" + i }));
    const t0 = performance.now(), d = roadDistFn([depot, ...stops]), r = solve(depot, stops, true, d), ms = performance.now() - t0;
    ok("가상 마을 30곳: 빠짐·중복 없이 1초 안에 계산", new Set(r.seq.map(s => s.id)).size === 30 && ms < 1000, ms.toFixed(0) + "ms");
  }
  // 도착 약속 시간
  {
    const T = { start: 540, speed: 20, dwell: 3 }, d = makeDist(1, 1);   // 1칸 = 1km = 3분
    const D0 = { x: 0, y: 0, id: "D" }, A = { x: 1, y: 0, id: "A" }, B = { x: -0.2, y: 0, id: "B" };
    const free = solveExact(D0, [A, B], false, d, T).map(s => s.id).join("");
    ok("약속 없으면 거리만 보고 가까운 B부터", free === "BA", free);
    const A2 = Object.assign({}, A, { until: 545 });                      // 09:05까지
    const seq2 = solveExact(D0, [A2, B], false, d, T), tw = seq2.map(s => s.id).join("");
    const ev = makeEval(D0, false, d, T)(seq2);
    ok("A가 09:05까지면 멀어도 A부터 (약속 우선)", tw === "AB" && ev.lateN === 0, tw + ", 늦음 " + ev.lateN + "곳");
    const C = { x: 1, y: 0, id: "C", from: 600 };                         // 10:00부터
    const e2 = makeEval(D0, false, d, T)([C]);
    ok("일찍 도착하면 기다림(대기 57분, 늦음 아님)", near(e2.sch[0].wait, 57) && e2.lateN === 0, "대기 " + e2.sch[0].wait.toFixed(0) + "분");
    // 동·서 반대편 3km 두 곳이 모두 09:10까지 → 한 곳은 반드시 늦음 (09:09 도착 후 09:12 출발, 6km=18분 → 09:30, 20분 늦음)
    const X = { x: 3, y: 0, id: "X", until: 550 }, Y = { x: -3, y: 0, id: "Y", until: 550 };
    const e3 = makeEval(D0, false, d, T)(solveExact(D0, [X, Y], false, d, T));
    ok("모두 지킬 수 없으면 가장 덜 늦는 순서(1곳 20분 늦음)", e3.lateN === 1 && near(e3.late, 20), "늦음 " + e3.lateN + "곳 " + e3.late.toFixed(0) + "분");
  }
  {
    let allOk = true;
    const T = { start: 540, speed: 20, dwell: 3 };
    for (let t = 0; t < 30; t++) {
      const depot = rndPt(), stops = Array.from({ length: 8 }, (_, i) => {
        const p = Object.assign(rndPt(), { id: "s" + i, from: null, until: null });
        const r = rnd(); if (r < 0.3) p.until = 560 + Math.floor(rnd() * 60); else if (r < 0.45) p.from = 570 + Math.floor(rnd() * 40);
        return p;
      });
      const d = roadDistFn([depot, ...stops]), ev = makeEval(depot, true, d, T);
      const ce = ev(solveExact(depot, stops, true, d, T)).cost, ch = ev(solveHeuristic(depot, stops, true, d, T)).cost, cr = ev(stops).cost;
      if (!(ce <= ch + 1e-9 && ce <= cr + 1e-9)) allOk = false;
    }
    ok("약속 있는 무작위 8곳 30회: 추천이 평소·근사보다 항상 같거나 좋음", allOk);
  }
  // 저장 자료 검사 (4주차)
  {
    const base = () => ({ app: "delivery-route", schemaVersion: 1, savedAt: "2026-12-11T12:00:00.000Z",
      depot: { road: "중앙대로", no: 162, label: "행복꽃집" }, nextId: 3, options: { back: true, showRaw: true, startTime: "09:00" },
      stops: [{ id: "s1", road: "학교길", no: 74, label: "햇살초등학교", from: null, until: 600 }, { id: "s2", road: "시장길", no: 236, label: "푸른빌라", from: null, until: null }] });
    const rejects = (name, edit) => { const v = base(); edit(v); let err = null; try { validate(v); } catch (e) { err = e.message; } ok("저장 자료 거절: " + name, !!err, err); };
    { let r = null; try { r = validate(base()); } catch (e) { } ok("정상 자료 2곳 통과", r && r.stops.length === 2); }
    { const v = base(); v.stops = []; let r = null; try { r = validate(v); } catch (e) { } ok("빈 목록(0곳)도 정상", r && r.stops.length === 0); }
    rejects("다른 앱", v => v.app = "other");
    rejects("버전 99", v => v.schemaVersion = 99);
    rejects("없는 도로", v => v.stops[0].road = "없는로");
    rejects("범위 밖 번호", v => v.stops[0].no = 999);
    rejects("중복 id", v => v.stops[1].id = "s1");
    rejects("약속 시작이 끝보다 늦음", v => { v.stops[0].from = 700; v.stops[0].until = 600; });
    { const v = base(); v.nextId = 1; const r = validate(v); ok("다음 id를 가장 큰 id보다 크게 맞춤", r.nextId === 3, "nextId=" + r.nextId); }
  }
  const failed = out.filter(l => l.startsWith("❌")).length;
  out.push("", failed ? "결과: " + failed + "개 실패" : "결과: 전부 통과 🎉");
  return out.join("\n");
}
/* ===================== LOGIC END ===================== */

/* ---------------- 상태와 저장 ---------------- */
const KEY = "delivery-route-w4:main:v1";              // 이 지도 전용 저장 키 (예전 자동 저장 키 delivery-route-v3는 건드리지 않음)
const APP = "delivery-route", SCHEMA = 1, MAX_STOPS = 200, MAX_BYTES = 102400;   // 형식 이름·버전·최대 200곳·100 KiB
const $ = id => document.getElementById(id);
const SPEED_KMH = 20, KM_PER_L = 12, WON_PER_L = 1650, MONTH_DAYS = 25, DWELL_MIN = 3;
let state = { depot: { road: "중앙대로", no: 162, label: "행복꽃집" }, stops: [], nextId: 1, back: true, showRaw: true, startTime: "09:00" };
let depotPt = null, stopPts = [], result = null;

// 시간 도우미: "09:30" ↔ 570(자정부터 분)
const parseT = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ""); return m ? (+m[1]) * 60 + (+m[2]) : null; };
const fmtT = v => { v = Math.round(v); return String(Math.floor(v / 60) % 24).padStart(2, "0") + ":" + String(v % 60).padStart(2, "0"); };
// 도착 약속 빠른 선택 [값, 표시, from, until]
const WINDOWS = [
  ["", "⏰ 약속 없음", null, null],
  ["-600", "10시까지", null, 600],
  ["-720", "오전 중 (12시까지)", null, 720],
  ["720-840", "점심 (12~14시)", 720, 840],
  ["840-", "오후 2시 이후", 840, null],
  ["-1080", "오후 6시까지", null, 1080],
  ["custom", "직접 입력…", null, null]
];
function winText(from, until) {
  if (from == null && until == null) return "";
  if (from == null) return "~" + fmtT(until);
  if (until == null) return fmtT(from) + "~";
  return fmtT(from) + "~" + fmtT(until);
}

/* 저장할 자료만 골라내기: 가게·배달지·다음 id·옵션 (입력 중인 주소, 계산 결과는 저장 안 함) */
function dataOf(st) {
  return {
    depot: { road: st.depot.road, no: st.depot.no, label: st.depot.label },
    stops: st.stops.map(r => ({ id: r.id, road: r.road, no: r.no, label: r.label, from: r.from ?? null, until: r.until ?? null })),
    nextId: st.nextId,
    options: { back: st.back, showRaw: st.showRaw, startTime: st.startTime }
  };
}
/* 자료 검사: 통과하면 필드만 골라 새 객체로, 실패하면 이유를 담은 오류를 던짐 (저장·불러오기·복구에서 같이 사용) */
function checkRec(r, where, isStop) {
  if (!r || typeof r !== "object" || Array.isArray(r)) throw new Error(where + ": 형식이 올바르지 않아요.");
  const road = ROADS.find(x => x.name === r.road);
  if (!road) throw new Error(where + ": 지도에 없는 도로(" + String(r.road).slice(0, 20) + ")예요.");
  if (!Number.isInteger(r.no) || r.no < 1 || r.no > road.maxNo) throw new Error(where + ": 건물번호는 1~" + road.maxNo + " 사이 정수여야 해요.");
  const label = typeof r.label === "string" ? r.label.trim() : "";
  if (label.length < 1 || label.length > 30) throw new Error(where + ": 이름은 1~30자여야 해요.");
  const out = { road: road.name, no: r.no, label };
  if (isStop) {
    if (typeof r.id !== "string" || !/^s\d{1,6}$/.test(r.id)) throw new Error(where + ": id 형식이 잘못됐어요.");
    const tm = v => v == null ? null : (Number.isInteger(v) && v >= 0 && v <= 1439 ? v : NaN);
    const from = tm(r.from), until = tm(r.until);
    if (Number.isNaN(from) || Number.isNaN(until)) throw new Error(where + ": 약속 시간은 비어 있거나 0~1439분이어야 해요.");
    if (!validWin(from, until)) throw new Error(where + ": 약속 시작이 끝보다 빨라야 해요.");
    Object.assign(out, { id: r.id, from, until });
  }
  return out;
}
function validate(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("자료 전체의 형식이 올바르지 않아요.");
  if (v.app !== APP) throw new Error("이 지도(" + APP + ")의 자료가 아니에요.");
  if (v.schemaVersion !== SCHEMA) throw new Error("지원하지 않는 형식 버전(" + String(v.schemaVersion).slice(0, 10) + ")이에요. 버전 1만 읽어요.");
  if (typeof v.savedAt !== "string" || isNaN(Date.parse(v.savedAt))) throw new Error("저장 시각(savedAt)을 읽을 수 없어요.");
  if (!Array.isArray(v.stops)) throw new Error("배달지 목록(stops)이 배열이 아니에요.");
  if (v.stops.length > MAX_STOPS) throw new Error("배달지는 " + MAX_STOPS + "곳까지만 읽어요.");
  const depot = checkRec(v.depot, "가게", false), ids = new Set();
  const stops = v.stops.map((r, i) => {
    const c = checkRec(r, "배달지 " + (i + 1) + "번", true);
    if (ids.has(c.id)) throw new Error("배달지 " + (i + 1) + "번: id(" + c.id + ")가 중복돼요.");
    ids.add(c.id); return c;
  });
  const o = v.options && typeof v.options === "object" ? v.options : {};
  const options = { back: typeof o.back === "boolean" ? o.back : true, showRaw: typeof o.showRaw === "boolean" ? o.showRaw : true,
                    startTime: parseT(o.startTime) != null ? o.startTime : "09:00" };
  const maxId = stops.reduce((m, s) => Math.max(m, +s.id.slice(1)), 0);
  const nextId = Number.isInteger(v.nextId) && v.nextId > maxId ? v.nextId : maxId + 1;   // 새로 추가할 id가 겹치지 않게
  return { depot, stops, nextId, options, savedAt: v.savedAt };
}
function applyData(d) {
  state.depot = d.depot; state.stops = d.stops; state.nextId = d.nextId;
  state.back = d.options.back; state.showRaw = d.options.showRaw; state.startTime = d.options.startTime;
}

/* 저장 상태: 화면 목록과 '마지막으로 저장된 내용'을 따로 기억 */
let lastSaved = null;     // 마지막 저장(또는 불러온) 자료의 문자열. 저장 자료가 없으면 null
let saveNote = null;      // 저장 성공·실패·불러오기 결과 안내 (목록이 바뀌기 전까지 표시)
let loadBroken = false;   // 저장 자료를 읽지 못함 → 덮어쓰기 전에 한 번 더 물어봄
const curData = () => JSON.stringify(dataOf(state));
const fmtClock = d => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
const fmtSaved = iso => { const d = new Date(iso); return (d.getMonth() + 1) + "/" + d.getDate() + " " + fmtClock(d); };
function setNote(kind, text) { saveNote = { kind, text, data: curData() }; renderSaveStatus(); }
function renderSaveStatus() {
  const el = $("saveStatus"), n = state.stops.length, cur = curData();
  let kind, text;
  if (saveNote && saveNote.data === cur) { kind = saveNote.kind; text = saveNote.text; }
  else if (lastSaved === null) { kind = "warn"; text = "⚠ 아직 브라우저에 저장하지 않았어요. (현재 목록 " + n + "곳)"; }
  else if (cur !== lastSaved) { kind = "warn"; text = "⚠ 목록이 바뀌었어요. 아직 브라우저에 저장하지 않았어요. (현재 목록 " + n + "곳)"; }
  else { kind = "ok"; text = "✔ 화면 목록과 브라우저에 저장된 내용이 같아요. (" + n + "곳)"; }
  el.className = "savestat " + kind; el.textContent = text;
}
/* [브라우저 저장]: ① 준비(검사·JSON 만들기) → ② 기록(setItem) → ③ 기록이 끝난 뒤에만 성공 안내 */
function saveBrowser() {
  const n = state.stops.length;
  if (loadBroken && !confirm("예전 저장 자료를 읽지 못해 지우지 않고 그대로 두었어요.\n지금 목록으로 덮어쓸까요?")) {
    setNote("warn", "저장을 취소했어요. 예전 저장 자료는 그대로 남아 있어요."); return;
  }
  try {
    const env = Object.assign({ app: APP, schemaVersion: SCHEMA, savedAt: new Date().toISOString() }, dataOf(state));
    validate(env);                                                    // 저장 전 자료 검사
    const raw = JSON.stringify(env);
    if (new Blob([raw]).size > MAX_BYTES) throw new Error("자료가 100 KiB를 넘어요.");
    if ($("sFailSave").checked) throw new Error("모의 저장 실패(연습용 스위치가 켜져 있어요).");
    localStorage.setItem(KEY, raw);
    // ↓ 여기까지 오류 없이 왔을 때만 저장 완료
    lastSaved = curData(); loadBroken = false;
    setNote("ok", "✔ 현재 배달지 " + n + "곳을 이 브라우저에 저장했어요. (" + fmtClock(new Date()) + ")");
  } catch (e) {
    // 실패: 화면 목록과 이전 저장 자료는 그대로 두고, 저장 안 됐다는 사실만 알림
    setNote("bad", "✖ 저장하지 못했어요. 이유: " + e.message + " 화면 목록 " + n + "곳은 그대로예요. 새로고침하면 마지막 저장 상태로 돌아가니 [JSON 백업 내려받기]로 파일을 받아 두세요.");
  }
}
/* [JSON 백업 내려받기]: 저장본이 아니라 '지금 화면의 전체 목록'을 파일로 (브라우저 저장 상태는 바꾸지 않음) */
const BACKUP_NAME = "delivery-route-backup.json";
function downloadBackup() {
  const n = state.stops.length;
  try {
    const env = Object.assign({ app: APP, schemaVersion: SCHEMA, savedAt: new Date().toISOString() }, dataOf(state));
    validate(env);
    const url = URL.createObjectURL(new Blob([JSON.stringify(env, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: BACKUP_NAME });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const saved = lastSaved !== null && curData() === lastSaved;
    setNote(saved ? "ok" : "warn", "📄 현재 목록 " + n + "곳을 " + BACKUP_NAME + " 파일로 내려받았어요. 다운로드 폴더에서 확인하세요." +
      (saved ? "" : " (브라우저 저장은 아직 안 된 상태예요.)"));
  } catch (e) {
    setNote("bad", "✖ 백업 파일을 만들지 못했어요. 이유: " + e.message);
  }
}
/* 복구: ① 읽기·검사 → ② 미리보기(후보만 따로 보관) → ③ [적용]을 눌러야 교체. 취소·실패면 현재 목록과 저장은 그대로 */
let importCandidate = null, importToken = 0, previewBase = null, undoData = null;
function setRestore(kind, text) { const el = $("restorePreview"); el.className = "savestat " + kind; el.textContent = text; }
function syncRestoreButtons() {
  $("btnApply").disabled = !importCandidate; $("btnCancel").disabled = !importCandidate; $("btnUndo").disabled = !undoData;
}
async function onRestoreFile() {
  const f = $("restoreFile").files[0], my = ++importToken;   // 더 늦게 고른 파일만 인정
  importCandidate = null; previewBase = null; syncRestoreButtons();
  if (!f) { setRestore("", "파일을 고르면 검사한 뒤 미리보기를 보여 드려요."); return; }
  const keep = " 현재 목록 " + state.stops.length + "곳과 브라우저 저장 내용은 그대로예요.";
  try {
    if (f.size > MAX_BYTES) throw new Error("파일이 100 KiB를 넘어요.");
    const text = await f.text();
    if (my !== importToken) return;                          // 그 사이 다른 파일을 골랐으면 무시
    let v; try { v = JSON.parse(text); } catch (e) { throw new Error("JSON 문법이 깨져 있어요."); }
    importCandidate = validate(v);                           // 검사 통과한 후보만 따로 보관 (현재 state는 그대로)
    previewBase = curData();
    const c = importCandidate, names = c.stops.slice(0, 3).map(s => s.label).join(", ") + (c.stops.length > 3 ? " 외 " + (c.stops.length - 3) + "곳" : "");
    setRestore("warn", "🔍 미리보기: " + f.name + " (만든 시각 " + fmtSaved(c.savedAt) + ") · 가게 " + c.depot.label +
      " · 현재 목록 " + state.stops.length + "곳 → 파일 " + c.stops.length + "곳으로 전체 교체" + (names ? " (" + names + ")" : "") +
      ". 아직 아무것도 바뀌지 않았어요. [적용]을 눌러야 교체돼요.");
  } catch (e) {
    if (my !== importToken) return;
    importCandidate = null; $("restoreFile").value = "";
    setRestore("bad", "✖ 이 파일은 복구할 수 없어요. 이유: " + e.message + keep);
  }
  syncRestoreButtons();
}
function cancelRestore() {
  importToken++; importCandidate = null; previewBase = null; $("restoreFile").value = ""; syncRestoreButtons();
  setRestore("", "취소했어요. 현재 목록 " + state.stops.length + "곳과 브라우저 저장 내용은 그대로예요. 다른 파일을 다시 고를 수 있어요.");
}
function applyRestore() {
  if (!importCandidate) return;
  if (curData() !== previewBase) {                           // 미리보기 뒤에 목록이 바뀌었으면 다시 비교하게 함
    cancelRestore(); setRestore("bad", "✖ 미리보기 뒤에 목록이 바뀌었어요. 파일을 다시 골라 비교해 주세요."); return;
  }
  const c = importCandidate, before = state.stops.length;
  undoData = JSON.parse(curData());                          // 교체 전 목록 (되돌리기용, 한 번만)
  applyData(c);
  importToken++; importCandidate = null; previewBase = null; $("restoreFile").value = "";
  $("sReturn").checked = state.back; $("sShowRaw").checked = state.showRaw; $("sStart").value = state.startTime;
  update(); syncRestoreButtons();
  setRestore("ok", "✔ 파일 내용으로 교체했어요 (" + before + "곳 → " + c.stops.length + "곳). 아직 브라우저에 저장 전이에요. 확인한 뒤 [브라우저 저장]을 누르세요.");
}
function undoRestore() {
  if (!undoData) return;
  const n = undoData.stops.length;
  applyData(undoData); undoData = null;
  $("sReturn").checked = state.back; $("sShowRaw").checked = state.showRaw; $("sStart").value = state.startTime;
  update(); syncRestoreButtons();
  setRestore("", "↩ 복원 전 목록(" + n + "곳)으로 되돌렸어요. 되돌리기는 방금 한 복원 한 번만 가능해요.");
}
/* 시작할 때 읽기: ① 저장 없음 ② 검사 통과 ③ 읽기 실패(원문 보존)를 구분 */
function load() {
  let raw = null, readErr = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { readErr = e; }
  if (readErr) { loadBroken = true; setNote("bad", "✖ 브라우저 저장소에 접근할 수 없어요. 기본 상태로 시작했어요."); }
  else if (raw === null) { setNote("warn", "ℹ 저장된 자료가 없어요. 기본 상태(배달지 0곳)로 시작했어요."); }
  else {
    try {
      let v; try { v = JSON.parse(raw); } catch (e) { throw new Error("JSON 문법이 깨져 있어요."); }
      const d = validate(v);
      applyData(d); lastSaved = curData();
      setNote("ok", "✔ 저장된 배달지 " + d.stops.length + "곳을 불러왔어요. (저장 시각 " + fmtSaved(d.savedAt) + ")");
    } catch (e) {
      loadBroken = true;   // 원문은 지우거나 덮어쓰지 않음
      setNote("bad", "✖ 저장 자료를 읽지 못했어요. 이유: " + e.message + " 원문은 지우지 않고 그대로 두었고, 기본 상태로 시작했어요.");
    }
  }
  $("sReturn").checked = state.back; $("sShowRaw").checked = state.showRaw;
  $("sStart").value = state.startTime || "09:00";
}
const ri = name => ROADS.findIndex(r => r.name === name);
function build(rec) {
  const p = addrPoint(ri(rec.road), rec.no); p.id = rec.id || "depot"; p.label = rec.label || p.addr;
  p.from = rec.from != null ? rec.from : null; p.until = rec.until != null ? rec.until : null;   // 예전 데이터는 약속 없음
  return p;
}

/* ---------------- 계산 ---------------- */
function recompute() {
  depotPt = build(state.depot);
  stopPts = state.stops.map(build);
  result = null;
  if (!stopPts.length || (stopPts.length < 2 && !hasWindow(stopPts))) return;
  const T = { start: parseT(state.startTime) ?? 540, speed: SPEED_KMH, dwell: DWELL_MIN };
  const d = roadDistFn([depotPt, ...stopPts]);
  const r = solve(depotPt, stopPts, state.back, d, T), ev = makeEval(depotPt, state.back, d, T);
  const opt = ev(r.seq), raw = ev(stopPts);
  result = { seq: r.seq, method: r.method, d, T, opt, raw, optLen: opt.dist, rawLen: raw.dist };
}

/* ---------------- 지도 그리기 ---------------- */
const canvas = $("map"), ctx = canvas.getContext("2d");
const MARGIN = 160, VIEW = SPAN + MARGIN * 2;
let W = 600;
const toPx = p => ({ x: (p.x + MARGIN) / VIEW * W, y: (SPAN + MARGIN - p.y) / VIEW * W });
const toM = (px, py) => ({ x: px / W * VIEW - MARGIN, y: SPAN + MARGIN - py / W * VIEW });

// 동네 건물 모양(고정된 무작위)
const BUILDINGS = (() => {
  let s = 42; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, list = [];
  for (let bi = 0; bi < N - 1; bi++) for (let bj = 0; bj < N - 1; bj++) {
    const bx = bi * GRID, by = bj * GRID;
    if (bx === PARK.x0 && by === PARK.y0) continue;
    for (let ci = 0; ci < 3; ci++) for (let cj = 0; cj < 3; cj++) {
      if (r() < 0.18) continue;
      const w = 55 + r() * 60, h = 55 + r() * 60;
      const x = bx + 45 + ci * 140 + r() * (130 - w), y = by + 45 + cj * 140 + r() * (130 - h);
      if (bi === bj && Math.abs((x + w / 2) - (y + h / 2)) < 110) continue;
      list.push({ x, y, w, h });
    }
  }
  return list;
})();

function resize() {
  const dpr = window.devicePixelRatio || 1;
  W = canvas.clientWidth;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(W * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw();
}
function rectM(x0, y0, x1, y1) { const a = toPx({ x: x0, y: y1 }), b = toPx({ x: x1, y: y0 }); return [a.x, a.y, b.x - a.x, b.y - a.y]; }
function haloText(text, x, y, font, color, angle) {
  ctx.save(); ctx.translate(x, y); if (angle) ctx.rotate(angle);
  ctx.font = font; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,.95)"; ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color; ctx.fillText(text, 0, 0); ctx.restore();
}
function draw() {
  const u = W / 600;
  ctx.clearRect(0, 0, W, W);
  ctx.fillStyle = "#f3efe4"; ctx.fillRect(0, 0, W, W);
  // 공원
  ctx.fillStyle = "#d4e8cb"; ctx.fillRect(...rectM(PARK.x0 + 20, PARK.y0 + 20, PARK.x1 - 20, PARK.y1 - 20));
  // 건물
  ctx.fillStyle = "#e5dfd2";
  BUILDINGS.forEach(b => ctx.fillRect(...rectM(b.x, b.y, b.x + b.w, b.y + b.h)));
  // 도로 (테두리 → 안쪽)
  const roadW = r => (WIDE.has(r.name) ? 11 : 7) * u;
  ctx.lineCap = "round";
  ROADS.forEach(r => { const a = toPx({ x: r.x0, y: r.y0 }), b = toPx({ x: r.x1, y: r.y1 });
    ctx.strokeStyle = "#d5cdbc"; ctx.lineWidth = roadW(r) + 2.5 * u; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); });
  ROADS.forEach(r => { const a = toPx({ x: r.x0, y: r.y0 }), b = toPx({ x: r.x1, y: r.y1 });
    ctx.strokeStyle = WIDE.has(r.name) ? "#fff3c9" : "#ffffff"; ctx.lineWidth = roadW(r); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); });
  // 도로 이름
  const f = Math.max(9, 10.5 * u) + "px sans-serif";
  EW.forEach((n, j) => { const p = toPx({ x: 750 + (j % 3) * 1000, y: j * GRID }); haloText(n, p.x, p.y, f, "#8a7f6a"); });
  NS.forEach((n, i) => { const p = toPx({ x: i * GRID, y: 1250 + (i % 2) * 1000 }); haloText(n, p.x, p.y, f, "#8a7f6a", -Math.PI / 2); });
  { const p = toPx({ x: 1250, y: 1250 }); haloText("누리대각로", p.x, p.y, f, "#8a7f6a", -Math.PI / 4); }
  { const p = toPx({ x: 750, y: 2250 }); haloText("🌳 " + PARK.name, p.x, p.y, "bold " + f, "#4f7a43"); }
  // 건물 이름(주요 장소)
  const used = new Set([depotPt, ...stopPts].map(p => p.addr));
  PLACES.forEach(pl => {
    if (used.has(pl.road + " " + pl.no)) return;   // 핀이 꽂힌 건물은 이름 중복 표시 안 함
    const p = toPx(addrPoint(ri(pl.road), pl.no));
    ctx.fillStyle = "#9b8f78"; ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
    haloText(pl.name, p.x, p.y - 10 * u, Math.max(8.5, 9.5 * u) + "px sans-serif", "#857a66");
  });
  // 평소 순서 (점선, 도로 따라)
  if (stopPts.length && state.showRaw) {
    ctx.setLineDash([6, 5]); ctx.strokeStyle = "rgba(110,110,110,.75)"; ctx.lineWidth = 2.2;
    legs([depotPt, ...stopPts, ...(state.back ? [depotPt] : [])]).forEach(pts => polyline(pts));
    ctx.setLineDash([]);
  }
  // 추천 경로
  if (result) {
    const L = legs([depotPt, ...result.seq, ...(state.back ? [depotPt] : [])]);
    ctx.strokeStyle = "rgba(31,122,90,.9)"; ctx.lineWidth = 5 * u; ctx.lineJoin = "round";
    L.forEach(pts => polyline(pts));
    L.forEach(pts => legArrow(pts));
  }
  // 배달지
  const orderOf = new Map(), lateOf = new Map();
  if (result) result.seq.forEach((s, i) => { orderOf.set(s.id, i + 1); lateOf.set(s.id, result.opt.sch[i].late > 0); });
  stopPts.forEach((s, i) => {
    const p = toPx(s), n = orderOf.get(s.id) || (i + 1), w = winText(s.from, s.until);
    pin(p.x, p.y, lateOf.get(s.id) ? "#c0392b" : "#2b6cb0", String(n));
    label(s.label + (w ? "  ⏰" + w : ""), p.x + 15, p.y - 18);
  });
  // 가게
  const dp = toPx(depotPt);
  pin(dp.x, dp.y, "#d9472b", "🏠");
  label(depotPt.label, dp.x + 15, dp.y - 18, true);
  // 방위·축척·위경도 눈금
  ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(W - 38, 8, 30, 40);
  ctx.fillStyle = "#444"; ctx.beginPath(); ctx.moveTo(W - 23, 14); ctx.lineTo(W - 29, 30); ctx.lineTo(W - 17, 30); ctx.fill();
  haloText("북", W - 23, 41, "bold 12px sans-serif", "#444");
  const bar = 500 / VIEW * W;
  ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(8, W - 32, bar + 16, 24);
  ctx.strokeStyle = "#444"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(16, W - 13); ctx.lineTo(16 + bar, W - 13); ctx.stroke();
  ctx.font = "11px sans-serif"; ctx.fillStyle = "#444"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.fillText("500 m", 18, W - 18);
  ctx.font = "10px sans-serif"; ctx.fillStyle = "#998f7b";
  [0, 1500, 3000].forEach(v => {
    const px = toPx({ x: v, y: 0 }).x, py = toPx({ x: 0, y: v }).y, ll = toLatLng(v, v);
    ctx.textAlign = "center"; ctx.fillText(ll.lng.toFixed(3) + "°E", px, 12);
    ctx.save(); ctx.translate(10, py); ctx.rotate(-Math.PI / 2); ctx.fillText(ll.lat.toFixed(3) + "°N", 0, 0); ctx.restore();
  });
}
function legs(pts) { const out = []; for (let i = 0; i < pts.length - 1; i++) out.push(roadRoute(pts[i], pts[i + 1]).pts); return out; }
function polyline(pts) { ctx.beginPath(); pts.forEach((q, i) => { const p = toPx(q); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.stroke(); }
function legArrow(pts) {
  let bi = -1, bl = 0;
  for (let i = 0; i < pts.length - 1; i++) { const L = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y); if (L > bl) { bl = L; bi = i; } }
  if (bi < 0) return;
  const A = toPx(pts[bi]), B = toPx(pts[bi + 1]), dx = B.x - A.x, dy = B.y - A.y;
  if (Math.hypot(dx, dy) < 30) return;
  const mx = A.x + dx / 2, my = A.y + dy / 2, ang = Math.atan2(dy, dx), s = 7;
  ctx.fillStyle = "#fff"; ctx.beginPath();
  ctx.moveTo(mx + s * Math.cos(ang), my + s * Math.sin(ang));
  ctx.lineTo(mx + s * Math.cos(ang + 2.5), my + s * Math.sin(ang + 2.5));
  ctx.lineTo(mx + s * Math.cos(ang - 2.5), my + s * Math.sin(ang - 2.5)); ctx.fill();
}
function pin(x, y, color, text) {   // 물방울 모양 지도 핀
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.25)"; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
  ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(x, y); ctx.bezierCurveTo(x - 4, y - 8, x - 12, y - 12, x - 12, y - 22);
  ctx.arc(x, y - 22, 12, Math.PI, 0); ctx.bezierCurveTo(x + 12, y - 12, x + 4, y - 8, x, y); ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#fff"; ctx.font = (text.length > 1 && /\d/.test(text) ? "bold 11px" : "bold 12px") + " sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text, x, y - 21.5);
}
function label(text, x, y, bold) {
  ctx.font = (bold ? "bold " : "") + "12px sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  const w = ctx.measureText(text).width; if (x + w + 6 > W) x = x - w - 30;
  ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(x - 4, y - 9, w + 8, 18);
  ctx.fillStyle = "#222"; ctx.fillText(text, x, y);
}

/* ---------------- 목록·결과 ---------------- */
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
const llText = p => { const ll = toLatLng(p.x, p.y); return "위도 " + ll.lat.toFixed(6) + " · 경도 " + ll.lng.toFixed(6); };
function renderDepot() {
  $("depotInfo").innerHTML = "📍 <b>" + esc(depotPt.label) + "</b> · " + CITY + " " + depotPt.addr + "<br>" + llText(depotPt);
}
function renderList() {
  const ul = $("stopList"); ul.innerHTML = "";
  $("count").textContent = stopPts.length ? "(" + stopPts.length + "곳)" : "";
  if (!stopPts.length) { ul.innerHTML = '<li class="empty">아직 배달지가 없어요. 주소를 넣거나 지도를 눌러 보세요.</li>'; return; }
  // 추천 순서에서 각 배달지의 예상 도착 시각·늦음 찾기
  const plan = new Map();
  if (result) result.seq.forEach((s, k) => plan.set(s.id, result.opt.sch[k]));
  state.stops.forEach((rec, i) => {
    const p = stopPts[i], li = document.createElement("li"); li.dataset.id = rec.id;
    const w = winText(p.from, p.until), r = plan.get(p.id);
    // 약속 표시줄: "⏰ 약속 ~10:00 · 예상 도착 09:03 ✔"
    let promise = w ? '<span class="pchip">⏰ 약속 ' + w + '</span>' : '<span class="pchip none">⏰ 약속 없음</span>';
    if (r) promise += ' <span class="eta">예상 도착 <b>' + fmtT(r.arrive) + '</b>' +
      (r.late > 0 ? ' <span class="late">⚠ ' + fmtMin(r.late) + ' 늦음</span>' : w ? ' <span class="okk">✔ 지킴</span>' : '') +
      (r.wait >= 1 ? ' · ' + fmtMin(r.wait) + ' 기다림' : '') + '</span>';
    li.innerHTML = '<span class="badge">' + (i + 1) + '</span>' +
      '<div class="info"><input type="text" value="' + esc(rec.label) + '" maxlength="30" title="이름(메모) 수정" aria-label="' + (i + 1) + '번 배달지 이름">' +
      '<div class="promise">' + promise + '</div>' +
      '<small>' + esc(p.addr) + ' · ' + llText(p) + '</small></div>' +
      '<button type="button" class="x" data-a="up" title="위로" aria-label="' + esc(rec.label) + ' 위로 옮기기"' + (i === 0 ? " disabled" : "") + '>▲</button>' +
      '<button type="button" class="x" data-a="down" title="아래로" aria-label="' + esc(rec.label) + ' 아래로 옮기기"' + (i === state.stops.length - 1 ? " disabled" : "") + '>▼</button>' +
      '<button type="button" class="x" data-a="del" title="삭제" aria-label="' + esc(rec.label) + ' 삭제">✕</button>';
    const wc = winControl(rec.from ?? null, rec.until ?? null, (f, u) => { rec.from = f; rec.until = u; update(); });
    wc.insertBefore(Object.assign(document.createElement("span"), { textContent: "약속 바꾸기" }), wc.firstChild);
    li.querySelector(".info").appendChild(wc);
    const inp = li.querySelector("input");
    inp.oninput = () => { rec.label = inp.value || p.addr; recompute(); draw(); renderResult(); renderSaveStatus(); };
    li.querySelectorAll("button[data-a]").forEach(b => b.onclick = () => {
      const a = b.dataset.a, arr = state.stops, name = rec.label;
      if (a === "del") arr.splice(i, 1);
      else { const j = a === "up" ? i - 1 : i + 1; [arr[i], arr[j]] = [arr[j], arr[i]]; }
      update();
      // 목록을 다시 그려도 초점을 잃지 않게: 옮긴 항목의 같은 버튼 / 지운 자리의 다음 항목 / 목록이 비면 주소 입력칸
      if (a === "del") {
        const next = arr[i] || arr[i - 1];
        const t = next && document.querySelector('#stopList li[data-id="' + next.id + '"] button[data-a="del"]');
        (t || $("addr")).focus();
        $("addrPreview").textContent = "🗑 '" + name + "'을(를) 목록에서 지웠어요. (현재 " + arr.length + "곳, 아직 저장 전)"; $("addrPreview").className = "preview";
      } else {
        const t = document.querySelector('#stopList li[data-id="' + rec.id + '"] button[data-a="' + a + '"]');
        (t && !t.disabled ? t : document.querySelector('#stopList li[data-id="' + rec.id + '"] input')).focus();
      }
    });
    ul.appendChild(li);
  });
}
// 약속 시간 검사: 둘 다 있으면 시작 < 끝이어야 함
const validWin = (f, u) => f == null || u == null || f < u;
// 도착 약속 선택 상자(빠른 선택 + 직접 입력). onChange(from, until)
function winControl(from, until, onChange) {
  const wrap = document.createElement("div"); wrap.className = "win";
  const sel = document.createElement("select"); sel.setAttribute("aria-label", "도착 약속");
  WINDOWS.forEach(w => { const o = document.createElement("option"); o.value = w[0]; o.textContent = w[1]; sel.appendChild(o); });
  const match = WINDOWS.find(w => w[0] !== "custom" && w[2] === from && w[3] === until);
  sel.value = match ? match[0] : "custom";
  const box = document.createElement("span"); box.className = "custom";
  box.innerHTML = '<input type="time" step="600"> ~ <input type="time" step="600">';
  const [fi, ui] = box.querySelectorAll("input");
  fi.setAttribute("aria-label", "약속 시작 시각"); ui.setAttribute("aria-label", "약속 끝 시각");
  fi.value = from != null ? fmtT(from) : ""; ui.value = until != null ? fmtT(until) : "";
  box.style.display = sel.value === "custom" ? "inline" : "none";
  sel.onchange = () => {
    if (sel.value === "custom") { box.style.display = "inline"; return; }
    const w = WINDOWS.find(x => x[0] === sel.value); onChange(w[2], w[3]);
  };
  const fromCustom = () => {
    const f = parseT(fi.value), u = parseT(ui.value), bad = !validWin(f, u);
    fi.style.borderColor = ui.style.borderColor = bad ? "#c0392b" : "";   // 시작이 끝보다 늦으면 빨간 테두리, 저장 안 함
    wrap.title = bad ? "시작 시각이 끝 시각보다 빨라야 해요" : "";
    if (!bad) onChange(f, u);
  };
  fi.onchange = fromCustom; ui.onchange = fromCustom;
  wrap.append(sel, box);
  wrap.get = () => sel.value === "custom" ? [parseT(fi.value), parseT(ui.value)] : (w => [w[2], w[3]])(WINDOWS.find(x => x[0] === sel.value));
  wrap.reset = () => { sel.value = ""; fi.value = ""; ui.value = ""; box.style.display = "none"; };
  return wrap;
}

const fmtKm = v => v.toFixed(1) + " km", fmtMin = v => Math.round(v) + "분", fmtWon = v => Math.round(v).toLocaleString("ko-KR") + "원";
const tMin = L => L / SPEED_KMH * 60, cWon = L => L / KM_PER_L * WON_PER_L;
function renderResult() {
  const box = $("result");
  if (!result) { box.innerHTML = '<p class="empty">배달지를 2곳 이상 넣으면 추천 순서가 나와요.</p>'; return; }
  const { opt, raw, d } = result, tw = hasWindow(stopPts);
  const save = raw.dist - opt.dist, pct = raw.dist > 0 ? save / raw.dist * 100 : 0;
  // 한 줄 요약
  let head;
  if (opt.lateN > 0) head = '<p class="big warn">⚠ 모든 약속을 지키는 순서가 없어요 · 가장 덜 늦는 순서 (' + opt.lateN + '곳, 총 ' + fmtMin(opt.late) + ' 늦음)</p>';
  else if (raw.lateN > 0) head = '<p class="big">✅ 약속 ' + stopPts.filter(s => s.from != null || s.until != null).length + '곳을 모두 지켜요 <small>(평소 순서는 ' + raw.lateN + '곳 늦음)</small></p>' +
    (save > 0.05 ? '<p class="sub">거리도 ' + fmtKm(save) + ' 줄어요 (' + pct.toFixed(0) + '%↓)</p>' : save < -0.05 ? '<p class="sub">약속을 지키려고 ' + fmtKm(-save) + ' 더 달려요</p>' : '');
  else if (save > 0.05) head = '<p class="big">평소보다 ' + fmtKm(save) + ' 덜 달려요 (' + pct.toFixed(0) + '%↓)' + (tw ? ' · 약속도 모두 지켜요' : '') + '</p>';
  else head = '<p class="big">평소 순서가 이미 최단에 가까워요 👍' + (tw ? ' · 약속도 모두 지켜요' : '') + '</p>';
  // 시간표
  let prev = depotPt, items = '<li>🏠 ' + fmtT(result.T.start) + ' ' + esc(depotPt.label) + ' 출발</li>';
  result.seq.forEach((s, i) => {
    const r = opt.sch[i], w = winText(s.from, s.until);
    const status = r.late > 0 ? ' <span class="late">⚠ ' + fmtMin(r.late) + ' 늦음</span>' : w ? ' <span class="okk">✔</span>' : '';
    items += '<li><b>' + fmtT(r.arrive) + '</b> &nbsp;' + (i + 1) + '. ' + esc(s.label) + status +
      ' <small>' + esc(s.addr) + ' · +' + fmtKm(d(prev, s)) + (w ? ' · 약속 ' + w : '') + (r.wait >= 1 ? ' · ' + fmtMin(r.wait) + ' 기다림' : '') + '</small></li>';
    prev = s;
  });
  items += state.back ? '<li>🏠 <b>' + fmtT(opt.end) + '</b> 가게 복귀 <small>+' + fmtKm(d(prev, depotPt)) + '</small></li>'
                      : '<li>🏁 <b>' + fmtT(opt.end) + '</b> 배달 끝</li>';
  const lateCell = e => tw ? '<td>' + (e.lateN ? '<span class="late">' + e.lateN + '곳</span>' : '0곳') + '</td>' : '';
  box.innerHTML = head +
    '<ol class="order">' + items + '</ol>' +
    '<table class="cmp" style="margin-top:12px"><tr><th></th><th>거리</th><th>운전 시간</th><th>연료비</th>' + (tw ? '<th>약속 어김</th>' : '') + '</tr>' +
    '<tr><td>평소 순서</td><td>' + fmtKm(raw.dist) + '</td><td>' + fmtMin(tMin(raw.dist)) + '</td><td>' + fmtWon(cWon(raw.dist)) + '</td>' + lateCell(raw) + '</tr>' +
    '<tr><td>추천 순서</td><td>' + fmtKm(opt.dist) + '</td><td>' + fmtMin(tMin(opt.dist)) + '</td><td>' + fmtWon(cWon(opt.dist)) + '</td>' + lateCell(opt) + '</tr>' +
    (save > 0.05 ? '<tr class="save"><td>한 달이면</td><td>' + fmtKm(save * MONTH_DAYS) + '</td><td>' + fmtMin(tMin(save) * MONTH_DAYS) + '</td><td>' + fmtWon(cWon(save) * MONTH_DAYS) + '</td>' + (tw ? '<td></td>' : '') + '</tr>' : '') +
    '</table><p class="method">' + result.method + ' · 도로를 따라 잰 거리 · 시속 20km, 배달지당 3분, 연비 12km/L, 휘발유 1,650원, 월 25일 기준 추정</p>';
}
function update() { recompute(); renderDepot(); renderList(); renderResult(); draw(); renderSaveStatus(); }   // 자동 저장 안 함: 저장 버튼으로만

/* ---------------- 주소 입력 ---------------- */
function preview(inputId, outId) {
  const g = geocode($(inputId).value), o = $(outId);
  if (!g) { o.textContent = ""; o.className = "preview"; return null; }
  if (g.error) { o.textContent = "✖ " + g.error; o.className = "preview bad"; return null; }
  o.textContent = "✔ " + (g.place ? g.place + " · " : "") + CITY + " " + g.addr + " · " + llText(g);
  o.className = "preview ok"; return g;
}
function inputError(id, outId, msg) {   // 오류 글자 + 입력칸에 초점 + 오류 상태 표시
  if (msg) { $(outId).textContent = msg; $(outId).className = "preview bad"; }
  $(id).setAttribute("aria-invalid", "true"); $(id).focus();
}
function addFromInput() {
  const g = preview("addr", "addrPreview");
  if (!g) { inputError("addr", "addrPreview", $("addr").value.trim() ? null : "✖ 주소를 입력해 주세요. 예) 학교길 74, 장미아파트"); return; }
  $("addr").removeAttribute("aria-invalid");
  const typed = $("addr").value.trim().replace(/\s*\(.*\)$/, "");
  const [from, until] = addWin.get();
  if (!validWin(from, until)) { inputError("addr", "addrPreview", "✖ 약속 시간의 시작이 끝보다 빨라야 해요. 예) 12:00 ~ 14:00"); return; }
  // 중복 검사: 화면 순서와 상관없이 전체 배달지 원본(state.stops)에서 같은 도로명+번호를 찾음
  const dupAt = state.stops.findIndex(s => s.road === ROADS[g.road].name && s.no === g.no);
  const id = state.nextId++;
  state.stops.push({ id: "s" + id, road: ROADS[g.road].name, no: g.no, label: g.place || typed || g.addr, from, until });
  $("addr").value = ""; addWin.reset(); $("addr").focus();
  update();
  // 같은 건물 다른 집 배달일 수 있어 막지는 않고 알려만 줌
  if (dupAt >= 0) { $("addrPreview").textContent = "⚠ 목록 " + (dupAt + 1) + "번과 같은 주소예요. 같은 건물 다른 집이면 그대로 두고, 실수면 ✕로 지우세요."; $("addrPreview").className = "preview bad"; }
  else $("addrPreview").textContent = "";
}
function setDepotFromInput() {
  const g = preview("depotAddr", "depotPreview");
  if (!g) { inputError("depotAddr", "depotPreview", $("depotAddr").value.trim() ? null : "✖ 가게 주소를 입력해 주세요. 예) 행복꽃집, 중앙대로 162"); return; }
  $("depotAddr").removeAttribute("aria-invalid");
  state.depot = { road: ROADS[g.road].name, no: g.no, label: g.place || $("depotAddr").value.trim().replace(/\s*\(.*\)$/, "") || g.addr };
  $("depotAddr").value = ""; $("depotPreview").textContent = "";
  update();
}
const addWin = winControl(null, null, () => { });       // 추가 폼용: 추가 버튼 누를 때 값을 읽음
$("addWinSlot").appendChild(addWin);
$("addr").addEventListener("input", () => { $("addr").removeAttribute("aria-invalid"); preview("addr", "addrPreview"); });
$("depotAddr").addEventListener("input", () => preview("depotAddr", "depotPreview"));
$("addr").addEventListener("keydown", e => { if (e.key === "Enter") addFromInput(); });
$("depotAddr").addEventListener("keydown", e => { if (e.key === "Enter") setDepotFromInput(); });
$("btnAdd").onclick = addFromInput;
$("btnDepot").onclick = setDepotFromInput;
function buildHelp() {
  $("placeList").innerHTML = PLACES.map(p => '<option value="' + esc(p.name + " (" + p.road + " " + p.no + ")") + '">').join("");
  $("addrHelp").innerHTML =
    "<b>도로</b> (건물번호 1번 ≈ 도로 시작점에서 10m)<br>" +
    ROADS.map(r => r.name + " 1~" + r.maxNo).join(" · ") +
    "<br><br><b>건물</b> (누르면 입력칸에 들어가요)<br>" +
    PLACES.map(p => '<button type="button" data-n="' + esc(p.name) + '">' + esc(p.name) + "</button>").join("");
  $("addrHelp").querySelectorAll("button").forEach(b => b.onclick = () => { $("addr").value = b.dataset.n; preview("addr", "addrPreview"); $("addr").focus(); });
}

/* ---------------- 지도 조작 ---------------- */
function evtPx(e) { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * W }; }
function hit(px) {
  for (let i = stopPts.length - 1; i >= 0; i--) {
    const p = toPx(stopPts[i]); if (Math.hypot(p.x - px.x, p.y - 22 - px.y) < 14 || Math.hypot(p.x - px.x, p.y - px.y) < 8) return i;
  }
  return -1;
}
let dragI = -1, lastTap = { t: 0, i: -1 };
canvas.addEventListener("pointerdown", e => {
  const px = evtPx(e), h = hit(px);
  if (h >= 0) {
    const now = Date.now();
    if (lastTap.i === h && now - lastTap.t < 350) { state.stops.splice(h, 1); lastTap = { t: 0, i: -1 }; update(); return; }
    lastTap = { t: now, i: h }; dragI = h; canvas.setPointerCapture(e.pointerId); return;
  }
  const dp = toPx(depotPt); if (Math.hypot(dp.x - px.x, dp.y - 22 - px.y) < 14) return;
  const m = toM(px.x, px.y), g = reverseGeocode(m.x, m.y), id = state.nextId++;
  state.stops.push({ id: "s" + id, road: ROADS[g.road].name, no: g.no, label: g.place || g.addr });
  update();
});
canvas.addEventListener("pointermove", e => {
  const px = evtPx(e), m = toM(px.x, px.y);
  const g = reverseGeocode(m.x, m.y), ll = toLatLng(m.x, m.y);
  $("coord").textContent = "🧭 위도 " + ll.lat.toFixed(6) + " · 경도 " + ll.lng.toFixed(6) + "  →  가까운 주소: " + (g.place ? g.place + " · " : "") + g.addr;
  if (dragI < 0) { canvas.style.cursor = hit(px) >= 0 ? "grab" : "crosshair"; return; }
  const rec = state.stops[dragI], wasAuto = rec.label === stopPts[dragI].addr || PLACES.some(p => p.name === rec.label);
  rec.road = ROADS[g.road].name; rec.no = g.no;
  if (wasAuto) rec.label = g.place || g.addr;
  recompute(); draw();
});
canvas.addEventListener("pointerup", () => { if (dragI >= 0) { dragI = -1; update(); } });
canvas.addEventListener("pointerleave", () => { if (dragI < 0) $("coord").textContent = "지도 위에 마우스를 올리면 주소와 위도·경도가 보여요."; });

/* ---------------- 기타 버튼 ---------------- */
$("btnSample").onclick = () => {
  // [건물, from, until] — 평소 순서는 일부러 약속을 어기게 섞어 둠
  const items = [["장미아파트 103동", 840, null], ["햇살초등학교", null, 600], ["카페 모퉁이", null, null], ["푸른빌라", null, null],
                 ["한빛오피스텔", null, null], ["새마을 주민센터", null, 720], ["미소치과", 720, 840], ["행복반찬 2호점", null, null]];
  state.depot = { road: "중앙대로", no: 162, label: "행복꽃집" };
  state.startTime = "09:00"; $("sStart").value = "09:00";
  state.stops = items.map(([n, from, until], i) => { const p = PLACES.find(x => x.name === n); return { id: "s" + (i + 1), road: p.road, no: p.no, label: n, from, until }; });
  state.nextId = items.length + 1;
  update();
};
$("btnClearStops").onclick = () => {
  if (state.stops.length && !confirm("배달지 " + state.stops.length + "곳을 화면 목록에서 모두 지울까요?\n(브라우저 저장 내용은 [브라우저 저장]을 누르기 전까지 그대로예요)")) { $("btnClearStops").focus(); return; }
  state.stops = []; state.nextId = 1; update(); $("addr").focus();
};
$("btnClearAll").onclick = () => {
  if (!confirm("이 지도의 브라우저 저장 자료(" + KEY + ")만 삭제할까요?\n다른 저장 자료는 지우지 않고, 지금 화면 목록도 그대로 남아요.")) return;
  try { localStorage.removeItem(KEY); lastSaved = null; loadBroken = false;
        setNote("warn", "🗑 이 지도의 저장 자료를 삭제했어요. 화면 목록 " + state.stops.length + "곳은 남아 있지만 저장되지 않은 상태예요."); }
  catch (e) { setNote("bad", "✖ 저장 자료를 삭제하지 못했어요."); }
};
$("btnSave").onclick = saveBrowser;
$("btnBackup").onclick = downloadBackup;
$("restoreFile").addEventListener("change", onRestoreFile);
$("btnApply").onclick = applyRestore; $("btnCancel").onclick = cancelRestore; $("btnUndo").onclick = undoRestore;
$("sReturn").onchange = () => { state.back = $("sReturn").checked; update(); };
$("sShowRaw").onchange = () => { state.showRaw = $("sShowRaw").checked; update(); };
$("sStart").onchange = () => { if (parseT($("sStart").value) != null) { state.startTime = $("sStart").value; update(); } };
$("btnTest").onclick = () => { const o = $("testOut"); o.style.display = "block"; o.textContent = "계산 중…"; setTimeout(() => { o.textContent = runSelfTests(); }, 20); };
window.addEventListener("resize", resize);

buildHelp(); load(); recompute(); renderDepot(); renderList(); renderResult(); resize(); renderSaveStatus();
