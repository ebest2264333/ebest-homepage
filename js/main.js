/* =========================================================
   이베스트 홈페이지 - 동작 스크립트
   ========================================================= */

/* ★ 구글 시트 연결 주소 ★
   '구글시트_연결/설정방법.md' 5단계에서 받은 웹 앱 주소를 따옴표 안에 붙여 넣으세요.
   비워 두면 아래 기본 내용으로 보이고, 레벨테스트 신청은 저장되지 않습니다. */
const SHEET_API_URL = "https://script.google.com/macros/s/AKfycbySx-luBAewFOiKhRtL7E9JitlY9lQnkFLBrSiXsqeWUn6yR8TzUpIMc0_4RXDUwuvyuQ/exec";

/* ---------- 시트 연결 전(또는 연결 실패 시) 보여줄 기본 일정 ---------- */
const DEFAULT_SCHEDULE = [
  { date: "2026-12-07", type: "초등", text: "12월 레벨테스트 주간" },
  { date: "2026-12-14", type: "중등", text: "중등 기말고사 대비 특강" },
  { date: "2026-12-19", type: "일반", text: "달러 파티" },
  { date: "2026-12-24", type: "일반", text: "월간 리포트 발송" },
  { date: "2026-12-28", type: "휴원", text: "학원 겨울방학(휴원)" },
];

/* ---------- 레벨테스트 희망 시간 목록 ---------- */
const TEST_TIMES = [
  "평일 14시", "평일 15시", "평일 16시", "평일 17시", "평일 18시", "평일 19시", "평일 20시",
  "토요일 10시", "토요일 11시", "토요일 12시", "토요일 13시",
];

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cssUrl = (u) => `url("${String(u).replace(/["\\\n]/g, "")}")`;

/* ---------- 모바일 메뉴 ---------- */
const gnb = $("#gnb");
if (gnb) {
  $("#menuBtn").addEventListener("click", () => gnb.classList.toggle("open"));
  gnb.addEventListener("click", (e) => { if (e.target.tagName === "A") gnb.classList.remove("open"); });
}

/* ---------- 탭 (커리큘럼 페이지 등) ---------- */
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
const watchReveal = (root = document) => $$(".reveal", root).forEach((el) => io.observe(el));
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
  let sliderTimer;
  let idx = 0;
  const dots = slides.map((_, i) => {
    const b = document.createElement("button");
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
  function restart() { clearInterval(wrap._timer); wrap._timer = setInterval(() => go(idx + 1), 4500); }
  slides.forEach((s) => s.classList.remove("active"));
  idx = 0; slides[0].classList.add("active"); dots[0].classList.add("active");
  if (slides.length > 1) restart();
}
$$("[data-slider]").forEach(initSlider);

/* =========================================================
   구글 시트 내용 적용
   ========================================================= */
function applyInfo(info) {
  $$("[data-info]").forEach((el) => {
    const v = info[el.dataset.info];
    if (v) el.textContent = v;
  });
}

/* 홍보 영상: 유튜브 주소 → 화면에 넣기 */
function applyVideo(url) {
  const box = $("#promoVideo");
  const id = String(url || "").match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
  if (!box || !id) return;
  box.hidden = false;
  box.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id[1]}?rel=0" title="이베스트 홍보 영상" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
}

function photoBox(photo, label) {
  return photo
    ? `<a class="ph has-photo" href="${esc(photo)}" target="_blank" rel="noopener" style='background-image:${esc(cssUrl(photo))}' aria-label="${esc(label)} 사진 크게 보기"></a>`
    : `<div class="ph"><span>사진 준비 중</span></div>`;
}

function applyCards(cards) {
  const groups = {};
  cards.forEach((c) => (groups[c.section] ||= []).push(c));

  // 메인 슬라이드: 사진이 들어간 줄만 사용
  const slides = (groups["메인슬라이드"] || []).filter((c) => c.photo);
  const hero = $("#heroSlider");
  if (slides.length && hero) {
    $$(".slide", hero).forEach((s) => s.remove());
    slides.forEach((c) => {
      const d = document.createElement("div");
      d.className = "slide ph has-photo";
      d.style.backgroundImage = cssUrl(c.photo);
      hero.insertBefore(d, $(".dots", hero));
    });
    initSlider(hero);
  }

  // 초등부 / 중등부 / 학습관리 카드
  $$("[data-section]").forEach((sec) => {
    const list = groups[sec.dataset.section];
    if (!list || !list.length) return; // 시트에 없으면 기본 내용 유지
    const inner = $(".inner", sec);
    inner.innerHTML = list.map((c) => {
      const lines = c.desc ? c.desc.split(/\n+/).map((l) => l.trim()).filter(Boolean) : [];
      const body = sec.dataset.section === "학습관리"
        ? lines.map((l) => `<p class="note">${esc(l)}</p>`).join("")
        : lines.length ? `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "";
      return `<article class="card reveal on">
        <div class="card-text"><h3>${esc(c.title)}</h3>${body}</div>
        ${photoBox(c.photo, c.title)}
      </article>`;
    }).join("");
  });
}

/* =========================================================
   학원일정 팝업 달력
   ========================================================= */
const TYPE_CLASS = { 고등: "high", 중등: "mid", 초등: "elem", 휴원: "off" };
let schedule = DEFAULT_SCHEDULE;
const today = new Date();
let calY = today.getFullYear(), calM = today.getMonth() + 1; // 이번 달부터 보여줌

function renderCalendar() {
  if (!$("#calBody")) return;
  $("#calMonth").textContent = calM;
  $("#calYear").textContent = calY;
  const prefix = `${calY}-${String(calM).padStart(2, "0")}-`;
  const byDay = {};
  schedule.filter((e) => e.date.startsWith(prefix)).forEach((e) => {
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
} else {
  renderCalendar(); // 학원일정 페이지: 달력이 화면에 바로 보임
}

function maybeOpenPopup(info = {}) {
  if (!popup) return renderCalendar();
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
  if (!SHEET_API_URL) return show("아직 신청 접수가 연결되지 않았습니다. 전화로 문의해 주세요.");

  btn.disabled = true; btn.textContent = "보내는 중...";
  try {
    // text/plain 으로 보내야 구글 쪽에서 막히지 않습니다.
    const res = await fetch(SHEET_API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(data) });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || "저장 실패");
    show("신청이 접수되었습니다. 확인 후 연락드리겠습니다.", true);
    f.reset();
  } catch (err) {
    show("신청을 보내지 못했습니다. 잠시 후 다시 시도하시거나 전화로 문의해 주세요.");
    console.error(err);
  } finally {
    btn.disabled = false; btn.textContent = "신청하기";
  }
});

/* =========================================================
   시작: 시트에서 내용 불러오기
   ========================================================= */
(async function loadSheet() {
  if (!SHEET_API_URL) return maybeOpenPopup();
  try {
    const res = await fetch(SHEET_API_URL);
    const data = await res.json();
    if (!data.ok) throw new Error("시트 응답 오류");
    applyInfo(data.info || {});
    applyVideo((data.info || {})["홍보영상"]);
    applyCards(data.cards || []);
    if (Array.isArray(data.schedule)) schedule = data.schedule;
    maybeOpenPopup(data.info || {});
  } catch (err) {
    console.error("구글 시트를 불러오지 못해 기본 내용으로 표시합니다.", err);
    maybeOpenPopup();
  }
})();
