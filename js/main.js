/* =========================================================
   이베스트 홈페이지 - 동작 스크립트
   - 글자·사진·게시글·일정은 관리자 사이트(admin.html)에서 고치면
     구글 시트에 저장되고, 이 스크립트가 홈페이지에 반영합니다.
   - 연결 주소는 js/config.js 에 있습니다.
   ========================================================= */
const CFG = window.EBEST_CONFIG || {};
const SHEET_API_URL = CFG.SHEET_API_URL || "";
const EDIT = new URLSearchParams(location.search).has("edit") && window.parent !== window;
const PAGE = document.body.dataset.page || "home";

/* ---------- 시트 연결 전(또는 연결 실패 시) 보여줄 기본 내용 ---------- */
const DEFAULT_SCHEDULE = [
  { date: "2026-12-07", type: "초등", text: "12월 레벨테스트 주간" },
  { date: "2026-12-14", type: "중등", text: "중등 기말고사 대비 특강" },
  { date: "2026-12-19", type: "일반", text: "달러 파티" },
  { date: "2026-12-24", type: "일반", text: "월간 리포트 발송" },
  { date: "2026-12-28", type: "휴원", text: "학원 겨울방학(휴원)" },
];
const DEFAULT_POSTS = [
  { id: "p-elem", board: "커리큘럼", category: "초등부", title: "초등부 수업안내", thumb: "", order: 1, show: true,
    body: "<h2>초등부 수업안내</h2><p>파닉스부터 리딩까지, 아이의 수준에 맞춘 단계별 수업을 진행합니다. (임시 내용)</p><ul><li>원서 읽기와 영어 일기로 표현력 키우기</li><li>매일 단어 테스트와 숙제 확인</li><li>주 3회 / 회당 90분 (임시)</li></ul>" },
  { id: "p-mid", board: "커리큘럼", category: "중등부", title: "중등부 수업안내", thumb: "", order: 2, show: true,
    body: "<h2>중등부 수업안내</h2><p>학교별 내신 대비와 문법·구문 독해를 함께 잡습니다. (임시 내용)</p><ul><li>교과서·부교재 분석 내신 대비</li><li>서술형 대비 쓰기 훈련</li><li>주 3회 / 회당 120분 (임시)</li></ul>" },
  { id: "p-level", board: "커리큘럼", category: "레벨 안내", title: "이베스트 레벨 안내", thumb: "", order: 3, show: true,
    body: "<h2>이베스트 레벨 안내</h2><p>입학 레벨테스트 결과에 따라 반이 배정되고, 연 2회 NELT 정기 레벨테스트로 실력 변화를 확인합니다. (임시 내용)</p><table><thead><tr><th>단계</th><th>대상</th><th>주요 내용</th></tr></thead><tbody><tr><td><strong>Starter</strong></td><td>초1~2</td><td>알파벳·파닉스, 기초 단어</td></tr><tr><td><strong>Basic</strong></td><td>초2~4</td><td>기초 리딩, 문장 만들기</td></tr><tr><td><strong>Intermediate</strong></td><td>초4~6</td><td>원서 리딩, 기초 문법, 영어 일기</td></tr><tr><td><strong>Advanced</strong></td><td>초6~중1</td><td>구문 독해, 문법 심화</td></tr><tr><td><strong>Middle</strong></td><td>중1~3</td><td>내신 대비, 서술형, 수능형 독해 기초</td></tr></tbody></table>" },
];
const DEFAULT_CATS = [
  { board: "커리큘럼", name: "초등부" }, { board: "커리큘럼", name: "중등부" }, { board: "커리큘럼", name: "레벨 안내" },
];
const BOARD_PAGE = { 커리큘럼: "curriculum.html" };

/* ---------- 레벨테스트 희망 시간 목록 ---------- */
const TEST_TIMES = [
  "평일 14시", "평일 15시", "평일 16시", "평일 17시", "평일 18시", "평일 19시", "평일 20시",
];

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cssUrl = (u) => `url("${String(u).replace(/["\\\n]/g, "")}")`;
const Clean = window.EbestClean || { inline: esc, rich: esc, url: (u) => u };

/* ---------- 모바일 메뉴 ---------- */
const gnb = $("#gnb");
if (gnb) {
  $("#menuBtn").addEventListener("click", () => gnb.classList.toggle("open"));
  gnb.addEventListener("click", (e) => { if (e.target.tagName === "A") gnb.classList.remove("open"); });
}

/* ---------- 탭 ---------- */
$$("[data-tabs]").forEach((box) => {
  const btns = $$("[data-tab]", box), panes = $$("[data-pane]", box);
  const show = (key) => {
    btns.forEach((b) => b.classList.toggle("active", b.dataset.tab === key));
    panes.forEach((p) => (p.hidden = p.dataset.pane !== key));
  };
  btns.forEach((b) => b.addEventListener("click", () => show(b.dataset.tab)));
  if (btns[0]) show(btns[0].dataset.tab);
});

/* ---------- 스크롤 등장 애니메이션 ---------- */
const io = new IntersectionObserver((entries) => {
  entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("on"); io.unobserve(en.target); } });
}, { threshold: 0.12 });
const watchReveal = (root = document) => $$(".reveal", root).forEach((el) => (EDIT ? el.classList.add("on") : io.observe(el)));
watchReveal();

/* ---------- 사진 슬라이더 (data-slider 가 붙은 곳 모두) ---------- */
function initSlider(wrap) {
  if (!wrap) return;
  const slides = $$(".slide", wrap);
  const dotsWrap = $(".dots", wrap);
  if (!dotsWrap) return;
  dotsWrap.innerHTML = "";
  clearInterval(wrap._timer);
  if (!slides.length) return;
  let idx = 0;
  const dots = slides.map((_, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", `슬라이드 ${i + 1}`);
    b.addEventListener("click", () => { go(i); restart(); });
    dotsWrap.appendChild(b);
    return b;
  });
  function go(i) {
    slides[idx].classList.remove("active"); dots[idx].classList.remove("active");
    idx = (i + slides.length) % slides.length;
    slides[idx].classList.add("active"); dots[idx].classList.add("active");
  }
  function restart() {
    clearInterval(wrap._timer);
    if (!EDIT) wrap._timer = setInterval(() => go(idx + 1), 4500); // 관리자 수정 화면에서는 자동으로 넘기지 않음
  }
  slides.forEach((s) => s.classList.remove("active"));
  slides[0].classList.add("active"); dots[0].classList.add("active");
  if (slides.length > 1) restart();
}
$$("[data-slider]").forEach(initSlider);

/* =========================================================
   학원일정 달력 (팝업 / 학원일정 페이지)
   ========================================================= */
const TYPE_CLASS = { 고등: "high", 중등: "mid", 초등: "elem", 휴원: "off" };
let schedule = DEFAULT_SCHEDULE;
const today = new Date();
let calY = today.getFullYear(), calM = today.getMonth() + 1;

function renderCalendar() {
  if (!$("#calBody")) return;
  $("#calMonth").textContent = calM;
  $("#calYear").textContent = calY;
  const prefix = `${calY}-${String(calM).padStart(2, "0")}-`;
  const byDay = {};
  schedule.filter((e) => String(e.date).startsWith(prefix)).forEach((e) => {
    (byDay[Number(e.date.slice(8, 10))] ||= []).push(e);
  });
  const first = new Date(calY, calM - 1, 1).getDay();
  const days = new Date(calY, calM, 0).getDate();
  let html = "<tr>", col = 0;
  for (let i = 0; i < first; i++, col++) html += "<td></td>";
  for (let d = 1; d <= days; d++, col++) {
    if (col && col % 7 === 0) html += "</tr><tr>";
    const evs = byDay[d] || [];
    const off = evs.some((e) => e.type === "휴원");
    const items = evs.map((e) => {
      const cls = TYPE_CLASS[e.type] || "";
      return `<span class="ev ${cls}">${cls ? "" : "● "}${esc(e.text)}</span>`;
    }).join("");
    html += `<td><span class="d"${off ? ' style="color:#d22"' : ""}>${d}</span>${items}</td>`;
  }
  while (col % 7) { html += "<td></td>"; col++; }
  $("#calBody").innerHTML = html + "</tr>";
}

const popup = $("#calPopup");
const HIDE_KEY = "ebest_cal_hide_until";
const openCal = () => { renderCalendar(); if (popup) popup.hidden = false; };
const closeCal = () => { if (popup) popup.hidden = true; };

$("#calPrev")?.addEventListener("click", () => { if (--calM < 1) { calM = 12; calY--; } renderCalendar(); });
$("#calNext")?.addEventListener("click", () => { if (++calM > 12) { calM = 1; calY++; } renderCalendar(); });
if (popup) {
  $("#calClose").addEventListener("click", closeCal);
  $("#calHideToday").addEventListener("click", () => {
    const end = new Date(); end.setHours(23, 59, 59, 999);
    localStorage.setItem(HIDE_KEY, end.getTime());
    closeCal();
  });
  popup.addEventListener("click", (e) => { if (e.target === popup) closeCal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeCal(); });
  $$("[data-open-calendar]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); openCal(); }));
}
renderCalendar();

let popupDone = false;
function maybeOpenPopup(info = {}) {
  if (!popup || popupDone || EDIT) return;
  popupDone = true;
  if (info["팝업표시"] === "아니오") return;
  if (Date.now() > Number(localStorage.getItem(HIDE_KEY) || 0)) openCal();
}

/* =========================================================
   레벨테스트 신청
   ========================================================= */
if ($("#timeChoices")) $("#timeChoices").innerHTML = TEST_TIMES.map(
  (t) => `<label><input type="checkbox" name="time" value="${t}"> ${t}</label>`
).join("");

$("#levelForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (EDIT) return;
  const f = e.target, msg = $("#formMsg"), btn = $(".submit", f);
  const data = Object.fromEntries(new FormData(f));
  data.time = $$('input[name="time"]:checked', f).map((c) => c.value);

  const missing = [];
  if (!data.dept) missing.push("신청부서");
  if (!data.name?.trim()) missing.push("이름");
  if (!data.school?.trim()) missing.push("학교");
  if (!data.grade) missing.push("학년");
  if (!/^01[0-9]-?\d{3,4}-?\d{4}$/.test(data.phone || "")) missing.push("학부모 번호");
  if (!data.date) missing.push("희망 테스트 일자");
  if (!data.time.length) missing.push("희망 테스트 시간");

  const show = (text, ok) => { msg.style.color = ok ? "" : "#d22"; msg.textContent = text; };
  if (missing.length) return show(`다음 항목을 확인해 주세요: ${missing.join(", ")}`);
  if ([0, 6].includes(new Date(`${data.date}T00:00`).getDay())) return show("레벨테스트는 평일에만 진행합니다. 평일 날짜를 선택해 주세요.");
  if (!SHEET_API_URL) return show("아직 신청 접수가 연결되지 않았습니다. 전화로 문의해 주세요.");

  const label = btn.innerHTML;
  btn.disabled = true; btn.textContent = "보내는 중...";
  try {
    // text/plain 으로 보내야 구글 쪽에서 막히지 않습니다.
    const res = await fetch(SHEET_API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action: "apply", ...data }) });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || "저장 실패");
    show("신청이 접수되었습니다. 확인 후 연락드리겠습니다.", true);
    f.reset();
  } catch (err) {
    show("신청을 보내지 못했습니다. 잠시 후 다시 시도하시거나 전화로 문의해 주세요.");
    console.error(err);
  } finally {
    btn.disabled = false; btn.innerHTML = label;
  }
});

/* =========================================================
   글자·사진 자리 찾기 (관리자 사이트에서 고칠 수 있는 곳)
   - 각 글자 묶음과 사진 칸에 자동으로 이름표(키)를 붙입니다.
   - 키는 '원래 문구'로 만들어지므로, 페이지 구조가 조금 바뀌어도 그대로 유지됩니다.
   ========================================================= */
const INLINE_TAGS = new Set(["B", "STRONG", "EM", "I", "U", "S", "BR", "SMALL", "SPAN", "MARK"]);
const NO_EDIT = "script,style,svg,iframe,input,select,textarea,option,.cal,.dots,[data-noedit],#calMonth,#calYear,#formMsg,button.cal-nav,.menu-btn,#promoVideo,.ebest-edit-ui";
const hash = (s) => { let h = 5381; for (const ch of s) h = ((h << 5) + h + ch.codePointAt(0)) | 0; return (h >>> 0).toString(36); };
const norm = (s) => String(s).replace(/\s+/g, " ").trim();
const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
const inlineOnly = (el) => [...el.children].every((c) => INLINE_TAGS.has(c.tagName) && !c.hasAttribute("data-info") && inlineOnly(c));
const areaOf = (el) => (el.closest("header.header, footer.footer") ? "common" : el.closest(".leveltest") ? "form" : PAGE);

const defaults = { text: {}, info: {}, photo: {} };
let editables = [], photoSlots = [];

function initEditables() {
  const all = $$("body *").filter((el) => !el.closest(NO_EDIT));
  // 사진·버튼 사이에 섞인 글자는 작은 묶음으로 감싸서 따로 고칠 수 있게
  all.forEach((el) => {
    if (inlineOnly(el) || el.closest(".ph:not(.hero-copy)") || (el.tagName === "LABEL" && el.querySelector("input"))) return;
    [...el.childNodes].forEach((n) => {
      if (n.nodeType === 3 && n.textContent.trim()) {
        const w = document.createElement("span");
        w.className = "ek-w";
        n.replaceWith(w);
        w.appendChild(n);
      }
    });
  });
  const cands = $$("body *").filter((el) =>
    !el.closest(NO_EDIT) && !el.closest(".ph:not(.hero-copy)") && !el.hasAttribute("data-info") &&
    ownText(el) && inlineOnly(el) && !$("[data-info]", el) && !(el.tagName === "LABEL" && el.querySelector("input"))
  );
  const set = new Set(cands);
  const seen = {};
  editables = cands.filter((el) => { for (let p = el.parentElement; p; p = p.parentElement) if (set.has(p)) return false; return true; });
  editables.forEach((el) => {
    const html = el.innerHTML.trim();
    const base = `${areaOf(el)}|${hash(norm(html))}`;
    seen[base] = (seen[base] || 0) + 1;
    el.dataset.ek = `${base}|${seen[base]}`;
    defaults.text[el.dataset.ek] = html;
  });
  $$("[data-info]").forEach((el) => { if (!(el.dataset.info in defaults.info)) defaults.info[el.dataset.info] = el.textContent; });

  const seenP = {};
  photoSlots = $$(".ph").filter((el) => !el.closest("[data-noedit]"));
  photoSlots.forEach((el) => {
    const base = `${areaOf(el)}|img|${hash(norm(el.textContent))}`;
    seenP[base] = (seenP[base] || 0) + 1;
    el.dataset.ik = `${base}|${seenP[base]}`;
    defaults.photo[el.dataset.ik] = norm(el.textContent) || "사진";
  });
}

/* =========================================================
   시트 내용 적용
   ========================================================= */
let infoNow = {};
function applyInfo(info) {
  infoNow = info || {};
  $$("[data-info]").forEach((el) => {
    if (el.isContentEditable) return;
    const v = infoNow[el.dataset.info];
    el.textContent = v || defaults.info[el.dataset.info] || el.textContent;
  });
}

function applyTexts(texts = {}) {
  editables.forEach((el) => {
    if (el === document.activeElement && EDIT) return;
    const v = texts[el.dataset.ek];
    el.innerHTML = v ? Clean.inline(v) : defaults.text[el.dataset.ek];
  });
}

function setPhoto(el, url) {
  const u = url && Clean.url(url, true);
  el.classList.toggle("has-photo", !!u);
  el.style.backgroundImage = u ? cssUrl(u) : "";
  if (el.parentElement?.closest("#heroSlider, [data-slider]") && el.classList.contains("slide")) el.style.backgroundColor = u ? "#000" : "";
  refreshPhotoButtons(el);
}
function applyPhotos(photos = {}) {
  photoSlots.forEach((el) => setPhoto(el, photos[el.dataset.ik] || ""));
}

function applyVideo(url) {
  const box = $("#promoVideo");
  const id = String(url || "").match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
  if (!box) return;
  if (!id) { box.hidden = true; box.innerHTML = ""; return; }
  box.hidden = false;
  if (!box.innerHTML.includes(id[1])) box.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id[1]}?rel=0" title="이베스트 홍보 영상" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
}

/* ---------- 첫 화면 카드 (초등부·중등부·학습관리) ---------- */
// 관리자 사이트 '카드 관리'에서 저장한 카드가 있으면 그것으로, 없으면 원래 카드 그대로
const cardDefaults = {};
$$("[data-section]").forEach((sec) => { const inner = $(".inner", sec); if (inner) cardDefaults[sec.dataset.section] = inner.innerHTML; });
function cardHtml(section, c) {
  const lines = String(c.desc || "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const body = section === "학습관리"
    ? lines.map((l) => `<p class="note">${esc(l)}</p>`).join("")
    : lines.length ? `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "";
  const u = c.photo && Clean.url(c.photo, true);
  const photo = u
    ? `<div class="ph has-photo" style='background-image:${esc(cssUrl(u))}'></div>`
    : `<div class="ph"><span>${esc(String(c.title || "").replace(/^[#\d.\s]+/, "") || "이베스트")}</span></div>`;
  return `<article class="card reveal${EDIT ? " on" : ""}"><div class="card-text"><h3>${esc(c.title)}</h3>${body}</div>${photo}</article>`;
}
function applyCards(cards, sections) {
  if (!Array.isArray(cards)) return;
  const managed = new Set([...(sections || []), ...cards.map((c) => c.section)]);
  $$("[data-section]").forEach((sec) => {
    const name = sec.dataset.section, inner = $(".inner", sec);
    if (!inner) return;
    const html = managed.has(name)
      ? cards.filter((c) => c.section === name && c.title).sort((a, b) => a.order - b.order).map((c) => cardHtml(name, c)).join("")
      : cardDefaults[name];
    if (inner.innerHTML !== html) { inner.innerHTML = html; watchReveal(inner); }
    // 카드를 모두 지운 섹션은 제목줄과 함께 숨김 (고치기 화면에서는 보이게 둠)
    const off = managed.has(name) && !html && !EDIT;
    sec.hidden = off;
    const title = sec.previousElementSibling;
    if (title?.classList.contains("sec-title")) title.hidden = off;
  });
}

/* ---------- 강사진 (관리자 사이트 '강사진' 메뉴) ----------
   카드 탭에 '원장', '초등부 강사진' 같은 묶음 이름으로 저장. 제목은 "이름 | 직함" 형식 */
const teacherDefaults = {};
$$("[data-tgroup]").forEach((g) => { const inner = $(".tg-inner", g); if (inner) teacherDefaults[g.dataset.tgroup] = inner.innerHTML; });
function splitTeacher(title) {
  const t = String(title || ""), i = t.indexOf("|");
  return i < 0 ? [t.trim(), ""] : [t.slice(0, i).trim(), t.slice(i + 1).trim()];
}
function teacherHtml(group, c) {
  const [name, sub] = splitTeacher(c.title);
  const lines = String(c.desc || "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const ul = lines.length ? `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "";
  const u = c.photo && Clean.url(c.photo, true);
  const ph = (label) => u ? `<div class="ph has-photo" style='background-image:${esc(cssUrl(u))}'></div>` : `<div class="ph"><span>${esc(label)}</span></div>`;
  if (group === "원장") {
    return `<div class="director">${ph(sub || "원장")}<div><small>DIRECTOR</small><h2>${esc(name)}${sub ? ` <span>${esc(sub)}</span>` : ""}</h2>${ul}</div></div>`;
  }
  const small = sub || group.replace(/\s*강사진$/, "");
  return `<article class="t-card">${ph("강사")}<h4>${esc(name)}${small ? ` <small>${esc(small)}</small>` : ""}</h4>${ul}</article>`;
}
function applyTeachers(cards, sections) {
  if (!Array.isArray(cards)) return;
  const managed = new Set([...(sections || []), ...cards.map((c) => c.section)]);
  $$("[data-tgroup]").forEach((g) => {
    const name = g.dataset.tgroup, inner = $(".tg-inner", g);
    if (!inner) return;
    const html = managed.has(name)
      ? cards.filter((c) => c.section === name && c.title).sort((a, b) => a.order - b.order).map((c) => teacherHtml(name, c)).join("")
      : teacherDefaults[name];
    if (inner.innerHTML !== html) inner.innerHTML = html;
    g.hidden = managed.has(name) && !html && !EDIT; // 선생님을 모두 지운 묶음은 제목과 함께 숨김
  });
}

/* ---------- 게시판 (커리큘럼 등) ---------- */
let postsNow = DEFAULT_POSTS;
let catsNow = DEFAULT_CATS;
const boardCat = {}; // 게시판별로 지금 고른 카테고리
function thumbHtml(p) {
  return p.thumb
    ? `<div class="thumb has-photo" style='background-image:${esc(cssUrl(p.thumb))}'></div>`
    : `<div class="thumb ph"><span>${esc(p.title)}</span></div>`;
}
function renderBoards() {
  $$("[data-board]").forEach((box) => {
    const board = box.dataset.board;
    const all = postsNow.filter((p) => p.show !== false && p.board === board).sort((a, b) => a.order - b.order);
    const cats = catsNow.filter((c) => c.board === board).map((c) => c.name);
    const cur = cats.includes(boardCat[board]) ? boardCat[board] : "";
    const list = cur ? all.filter((p) => p.category === cur) : all;
    const tabs = cats.length
      ? `<div class="board-tabs">${["", ...cats].map((c) => `<button type="button" data-cat="${esc(c)}" class="${c === cur ? "active" : ""}">${esc(c || "전체")}</button>`).join("")}</div>`
      : "";
    box.innerHTML = tabs + (list.length
      ? `<div class="board-grid">${list.map((p) => `
          <a class="board-card" href="post.html?id=${encodeURIComponent(p.id)}">
            ${thumbHtml(p)}
            ${p.category ? `<span class="board-cat">${esc(p.category)}</span>` : ""}
            <p class="board-title">${esc(p.title)}</p>
          </a>`).join("")}</div>`
      : `<p class="board-empty">아직 올라온 글이 없습니다.</p>`);
    $$(".board-tabs button", box).forEach((b) => b.addEventListener("click", () => { boardCat[board] = b.dataset.cat; renderBoards(); }));
  });
  const view = $("[data-post-view]");
  if (view) {
    const id = new URLSearchParams(location.search).get("id");
    const p = postsNow.find((x) => x.id === id && x.show !== false);
    const back = BOARD_PAGE[p?.board] || "curriculum.html";
    $("#postBack") && ($("#postBack").href = back);
    if (!p) { view.innerHTML = `<p class="board-empty">글을 찾을 수 없습니다.</p>`; return; }
    document.title = `${p.title} | 이베스트 영어학원`;
    $("#postBoard") && ($("#postBoard").textContent = p.board + (p.category ? " · " + p.category : ""));
    view.innerHTML = `<h1 class="post-title">${esc(p.title)}</h1>
      ${p.updated || p.created ? `<p class="post-date">${esc(String(p.updated || p.created).slice(0, 10))}</p>` : ""}
      <div class="post-body">${Clean.rich(p.body)}</div>`;
  }
}

function applyAll(data) {
  applyInfo(data.info || {});
  applyVideo((data.info || {})["홍보영상"]);
  applyTexts(data.texts || {});
  applyPhotos(data.photos || {});
  if (Array.isArray(data.schedule)) { schedule = data.schedule; renderCalendar(); }
  applyCards(data.cards, data.cardSections);
  applyTeachers(data.cards, data.cardSections);
  if (Array.isArray(data.categories) && data.categories.length) catsNow = data.categories;
  if (Array.isArray(data.posts)) { postsNow = data.posts; renderBoards(); }
}

/* =========================================================
   관리자 사이트의 '보면서 고치기' 화면에서만 쓰는 기능
   ========================================================= */
let editOpts = null, baseline = {};
const CHANGED = "ek-changed";

function photoButtons(el) {
  let ui = el.querySelector(":scope > .ebest-edit-ui");
  if (!ui) {
    ui = document.createElement("div");
    ui.className = "ebest-edit-ui";
    ui.innerHTML = `<button type="button" data-act="up">📷 사진 바꾸기</button><button type="button" data-act="del">사진 빼기</button>`;
    ui.addEventListener("click", (e) => {
      e.preventDefault(); e.stopPropagation();
      const act = e.target.closest("button")?.dataset.act;
      if (act && editOpts?.onPhoto) editOpts.onPhoto({ key: el.dataset.ik, label: defaults.photo[el.dataset.ik], page: areaOf(el), remove: act === "del" });
    });
    el.appendChild(ui);
  }
  return ui;
}
function refreshPhotoButtons(el) {
  if (!editOpts) return;
  photoButtons(el).querySelector('[data-act="del"]').hidden = !el.classList.contains("has-photo");
}

function currentChanges() {
  const texts = {}, info = {};
  editables.forEach((el) => {
    const now = Clean.inline(el.innerHTML).trim();
    if (now === baseline[el.dataset.ek]) return el.classList.remove(CHANGED);
    el.classList.add(CHANGED);
    const def = Clean.inline(defaults.text[el.dataset.ek]).trim();
    texts[el.dataset.ek] = { html: now === def ? "" : now, page: areaOf(el), orig: norm(defaults.text[el.dataset.ek].replace(/<[^>]+>/g, " ")) };
  });
  $$("[data-info]").forEach((el) => {
    const k = el.dataset.info, now = el.textContent.trim();
    if (now !== baseline["info:" + k]) { info[k] = now; el.classList.add(CHANGED); } else el.classList.remove(CHANGED);
  });
  return { texts, info, count: Object.keys(texts).length + Object.keys(info).length };
}

function takeBaseline() {
  baseline = {};
  editables.forEach((el) => (baseline[el.dataset.ek] = Clean.inline(el.innerHTML).trim()));
  $$("[data-info]").forEach((el) => (baseline["info:" + el.dataset.info] = el.textContent.trim()));
  $$("." + CHANGED).forEach((el) => el.classList.remove(CHANGED));
}

function startEdit(opts) {
  editOpts = opts || {};
  document.documentElement.classList.add("ebest-editing");
  const css = document.createElement("style");
  css.textContent = `
    .ebest-editing [data-ek], .ebest-editing [data-info] { outline: 1px dashed rgba(217,165,32,.75); outline-offset: 2px; cursor: text; min-width: 1em; }
    .ebest-editing [data-ek]:hover, .ebest-editing [data-info]:hover { outline: 2px solid #d9a520; background-color: rgba(255, 214, 102, .18); }
    .ebest-editing [data-ek]:focus, .ebest-editing [data-info]:focus { outline: 2px solid #1f6fd1; background-color: rgba(255, 248, 225, .95); color: #111; }
    .ebest-editing .${CHANGED} { outline: 2px solid #2a8a4a !important; }
    .ebest-editing .ph, .ebest-editing .slide { position: relative; }
    .ebest-editing .hero-slider .slide, .ebest-editing .sub-slider .slide { position: absolute; }
    .ebest-edit-ui { position: absolute; top: 10px; right: 10px; z-index: 20; display: flex; gap: 6px; }
    .ebest-edit-ui button { font: 700 13px/1 "Pretendard Variable", sans-serif; padding: 8px 12px; border-radius: 20px; border: 0; cursor: pointer; background: #d9a520; color: #112850; box-shadow: 0 2px 8px rgba(0,0,0,.25); }
    .ebest-edit-ui button[data-act="del"] { background: #fff; color: #b3261e; }
    .ebest-edit-ui button[hidden] { display: none; }
    .ebest-editing .ph.has-photo > .ebest-edit-ui { display: flex; }
  `;
  css.textContent += `
    .ebest-editing [data-section], .ebest-editing [data-board], .ebest-editing [data-tgroup] { position: relative; outline: 2px dashed rgba(31,111,209,.55); outline-offset: -6px; }
    .ebest-manage { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); z-index: 30; }
    .ebest-manage button { background: #1f6fd1; color: #fff; }`;
  document.head.appendChild(css);
  // 카드·게시판은 글자를 바로 고치지 않고 관리 메뉴로 보냄
  $$("[data-section], [data-board], [data-tgroup]").forEach((box) => {
    const ui = document.createElement("div");
    ui.className = "ebest-edit-ui ebest-manage";
    const kind = box.hasAttribute("data-section") ? "cards" : box.hasAttribute("data-tgroup") ? "teachers" : "posts";
    const arg = kind === "cards" ? box.dataset.section : kind === "teachers" ? box.dataset.tgroup : box.dataset.board;
    ui.innerHTML = `<button type="button">${kind === "cards" ? `🗂 ${esc(arg)} 카드 고치기` : kind === "teachers" ? `👩‍🏫 ${esc(arg)} 고치기` : "📝 게시글 고치기"}</button>`;
    ui.firstChild.addEventListener("click", (e) => { e.preventDefault(); editOpts?.onManage?.(kind, arg); });
    box.prepend(ui);
  });
  const all = [...editables, ...$$("[data-info]")];
  all.forEach((el) => { el.contentEditable = "true"; el.spellcheck = false; });
  photoSlots.forEach(refreshPhotoButtons);

  // 링크·버튼을 눌러도 다른 페이지로 넘어가지 않게
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (a) e.preventDefault();
    if (e.target.closest("button[type=submit]")) e.preventDefault();
  }, true);
  // Enter = 줄바꿈, 붙여넣기 = 글자만
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.isContentEditable) {
      e.preventDefault();
      if (e.target.hasAttribute("data-info")) return;
      document.execCommand("insertLineBreak");
    }
  });
  document.addEventListener("paste", (e) => {
    if (!e.target.isContentEditable) return;
    e.preventDefault();
    document.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain"));
  });
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (el.hasAttribute?.("data-info")) {
      $$(`[data-info="${el.dataset.info}"]`).forEach((o) => { if (o !== el) o.textContent = el.textContent; });
    }
    editOpts.onChange?.(currentChanges().count);
  });
  document.addEventListener("focusin", (e) => {
    const el = e.target.closest("[data-ek],[data-info]");
    editOpts.onFocus?.(el ? { key: el.dataset.ek || "info:" + el.dataset.info, orig: el.dataset.ek ? defaults.text[el.dataset.ek] : null } : null);
  });
  takeBaseline();
}

window.EBEST = {
  edit: EDIT,
  ready: null,
  startEdit,
  getChanges: currentChanges,
  markSaved: takeBaseline,
  setPhoto: (key, url) => photoSlots.filter((el) => el.dataset.ik === key).forEach((el) => setPhoto(el, url)),
  revertFocused() {
    const el = document.activeElement?.closest?.("[data-ek]");
    if (!el) return false;
    el.innerHTML = defaults.text[el.dataset.ek];
    editOpts?.onChange?.(currentChanges().count);
    return true;
  },
};

/* =========================================================
   시작: 이름표 붙이기 → 저장된 내용 바로 적용 → 최신 내용 받아 다시 적용
   ========================================================= */
initEditables();
renderBoards();
const CACHE_KEY = "ebest_site_data_v2";

window.EBEST.ready = (async function load() {
  if (!EDIT) {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (cached && cached.ok) applyAll(cached);
    } catch (e) { /* 무시 */ }
  }
  if (!SHEET_API_URL) return maybeOpenPopup();
  try {
    const res = await fetch(SHEET_API_URL + (EDIT ? "?t=" + Date.now() : ""));
    const data = await res.json();
    if (!data.ok) throw new Error("시트 응답 오류");
    applyAll(data);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (e) { /* 저장 공간 부족 등 무시 */ }
    maybeOpenPopup(data.info || {});
  } catch (err) {
    console.error("구글 시트를 불러오지 못해 기본 내용으로 표시합니다.", err);
    maybeOpenPopup(infoNow);
  }
})();
