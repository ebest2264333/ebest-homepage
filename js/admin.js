/* =========================================================
   이베스트 홈페이지 관리 사이트 (admin.html)
   - 구글 계정으로 로그인 → 구글 시트(Apps Script)에 저장
   - 보면서 고치기 / 카드 관리 / 게시글 / 카테고리 / 학원일정 / 기본 정보 / 레벨테스트 신청 / 관리자 계정
   ========================================================= */
(function () {
  const CFG = window.EBEST_CONFIG || {};
  const API = CFG.SHEET_API_URL || "";
  const Clean = window.EbestClean;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const TOKEN_KEY = "ebest_admin_token";
  const BOARD = "커리큘럼";
  const SECTIONS = ["초등부", "중등부", "학습관리"];
  const PAGES = [
    ["index.html", "첫 화면"], ["about.html", "학원소개"], ["teachers.html", "강사진"], ["curriculum.html", "커리큘럼"],
    ["consulting.html", "입시컨설팅"], ["calendar.html", "학원일정"], ["leveltest.html", "레벨테스트"], ["contact.html", "오시는길"],
  ];

  let token = localStorage.getItem(TOKEN_KEY) || "";
  let D = null; // 관리자용 전체 데이터

  /* ---------------- 공통 도우미 ---------------- */
  let toastTimer;
  function toast(msg, bad) {
    const t = $("#toast");
    t.textContent = msg;
    t.className = "adm-toast show" + (bad ? " bad" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.className = "adm-toast"), bad ? 5000 : 2600);
  }
  function busy(on, text) {
    $("#busy").hidden = !on;
    if (text) $("#busyText").textContent = text;
  }
  async function api(action, data = {}) {
    if (!API) throw new Error("js/config.js 에 SHEET_API_URL 이 없습니다.");
    const res = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, token, ...data }),
    });
    const j = await res.json();
    if (j.relogin) { logout(true); throw new Error("로그인 시간이 끝났습니다. 다시 로그인해 주세요."); }
    if (!j.ok) throw new Error(j.error || "저장하지 못했습니다.");
    return j;
  }
  async function run(text, fn, okMsg) {
    busy(true, text);
    try {
      const r = await fn();
      if (okMsg) toast(okMsg);
      return r;
    } catch (err) {
      console.error(err);
      toast(err.message || String(err), true);
      return null;
    } finally {
      busy(false);
    }
  }
  const dirty = new Set(); // 저장 안 한 메뉴
  const setDirty = (k, on = true) => { on ? dirty.add(k) : dirty.delete(k); $$(`#admNav [data-view="${k}"]`).forEach((b) => b.classList.toggle("dirty", on)); };
  window.addEventListener("beforeunload", (e) => { if (dirty.size || editCount) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------------- 사진: 고르기 → 줄이기 → 올리기 ---------------- */
  function pickFile() {
    return new Promise((resolve) => {
      const inp = $("#filePick");
      inp.value = "";
      inp.onchange = () => resolve(inp.files[0] || null);
      inp.click();
    });
  }
  function shrink(file, max = 1800) {
    return new Promise((resolve, reject) => {
      if (!/^image\//.test(file.type)) return reject(new Error("사진 파일만 올릴 수 있습니다."));
      const fr = new FileReader();
      fr.onerror = () => reject(new Error("사진을 읽지 못했습니다."));
      fr.onload = () => {
        if (file.type === "image/gif") return resolve(fr.result); // 움직이는 그림은 그대로
        const img = new Image();
        img.onerror = () => reject(new Error("이 사진 형식은 올릴 수 없습니다. JPG나 PNG로 올려 주세요."));
        img.onload = () => {
          const k = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * k);
          c.height = Math.round(img.height * k);
          const ctx = c.getContext("2d");
          const png = file.type === "image/png" && file.size < 1.5e6;
          if (!png) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
          ctx.drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL(png ? "image/png" : "image/jpeg", 0.86));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  async function uploadPicked(extra = {}) {
    const file = await pickFile();
    if (!file) return null;
    return run("사진 올리는 중...", async () => {
      const dataUrl = await shrink(file);
      const j = await api("uploadImage", { dataUrl, name: file.name.replace(/\.\w+$/, ""), ...extra });
      return j.url;
    });
  }

  /* ---------------- 로그인 ---------------- */
  function showLogin(msg) {
    $("#appView").hidden = true;
    $("#loginView").hidden = false;
    $("#loginMsg").textContent = msg || "";
    if (!CFG.GOOGLE_CLIENT_ID) {
      $("#loginMsg").innerHTML = "관리자 로그인이 아직 설정되지 않았습니다.<br>설정방법.md 의 <b>‘관리자 로그인 켜기’</b>를 먼저 해 주세요.";
      return;
    }
    let tries = 0;
    (function wait() {
      if (window.google?.accounts?.id) {
        google.accounts.id.initialize({ client_id: CFG.GOOGLE_CLIENT_ID, callback: onGoogle, auto_select: false });
        google.accounts.id.renderButton($("#gsiButton"), { theme: "filled_blue", size: "large", text: "signin_with", shape: "pill", locale: "ko", width: 280 });
      } else if (tries++ < 100) setTimeout(wait, 100);
      else $("#loginMsg").textContent = "구글 로그인 버튼을 불러오지 못했습니다. 새로고침해 주세요.";
    })();
  }
  async function onGoogle(resp) {
    $("#loginMsg").textContent = "확인하는 중...";
    try {
      const j = await api("login", { idToken: resp.credential });
      token = j.token;
      localStorage.setItem(TOKEN_KEY, token);
      await boot();
    } catch (err) {
      $("#loginMsg").textContent = err.message;
    }
  }
  function logout(expired) {
    token = "";
    localStorage.removeItem(TOKEN_KEY);
    try { google.accounts.id.disableAutoSelect(); } catch (e) { /* 무시 */ }
    showLogin(expired ? "로그인 시간이 끝났습니다. 다시 로그인해 주세요." : "로그아웃했습니다.");
  }
  $("#logoutBtn").addEventListener("click", () => {
    if ((dirty.size || editCount) && !confirm("저장하지 않은 내용이 있습니다. 그래도 로그아웃할까요?")) return;
    dirty.clear(); editCount = 0;
    logout(false);
  });

  async function boot() {
    // 화면부터 먼저 띄우고, 관리자 자료와 홈페이지 수정 화면을 동시에 불러온다 (차례로 받으면 몇 초씩 더 걸림)
    $("#loginView").hidden = true;
    $("#appView").hidden = false;
    $("#meLabel").textContent = "불러오는 중...";
    const first = location.hash.slice(1) || "edit";
    if (first === "edit" && !frame.src) loadPage(PAGES[0][0]);
    busy(first !== "edit", "불러오는 중...");
    try {
      D = await api("adminData");
    } catch (err) {
      busy(false);
      if (token) showLogin(err.message);
      return;
    }
    busy(false);
    $("#meLabel").textContent = `${D.me.name} (${D.me.role})`;
    $("#adminsTab").hidden = D.me.role !== "원장";
    initCards(); initTeachers(); renderPosts(); initCats(); initSchedule(); renderInfo(); renderApply();
    if (D.me.role === "원장") initAdmins();
    startWatch();
    showView(location.hash.slice(1) || "edit");
  }

  /* ---------------- 메뉴 전환 ---------------- */
  function showView(name) {
    if (!$(`.adm-view[data-view="${name}"]`) || (name === "admins" && D?.me.role !== "원장")) name = "edit";
    $$(".adm-view").forEach((v) => (v.hidden = v.dataset.view !== name));
    $$("#admNav button").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
    history.replaceState(null, "", "#" + name);
    if (name === "edit" && !$("#editFrame").src) loadPage(PAGES[0][0]);
  }
  $("#admNav").addEventListener("click", (e) => { const b = e.target.closest("button[data-view]"); if (b) showView(b.dataset.view); });

  /* =========================================================
     1. 보면서 고치기 (홈페이지를 그대로 띄워 글자를 바로 고침)
     ========================================================= */
  let editCount = 0, curPage = "";
  const frame = $("#editFrame");
  $("#pageBtns").innerHTML = PAGES.map(([f, n]) => `<button type="button" data-page="${f}">${n}</button>`).join("");
  $("#pageBtns").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-page]");
    if (!b || b.dataset.page === curPage) return;
    if (editCount && !confirm("저장하지 않고 다른 페이지로 넘어가면 고친 내용이 사라집니다. 넘어갈까요?")) return;
    loadPage(b.dataset.page);
  });
  function setCount(n) {
    editCount = n;
    $("#changeCount").textContent = n ? `바뀐 곳 ${n}개` : "바뀐 곳 없음";
    $("#changeCount").classList.toggle("on", !!n);
    $("#saveEditBtn").disabled = !n;
  }
  function loadPage(file) {
    curPage = file;
    setCount(0);
    $$("#pageBtns button").forEach((b) => b.classList.toggle("active", b.dataset.page === file));
    $("#frameWrap").classList.add("loading");
    frame.src = `${file}?edit=1&t=${Date.now()}`;
  }
  frame.addEventListener("load", async () => {
    const W = frame.contentWindow;
    try {
      if (!W.EBEST) throw new Error("no api");
      await W.EBEST.ready;
      W.EBEST.startEdit({
        onChange: setCount,
        onPhoto: onFramePhoto,
        onManage: (view, arg) => { showView(view); if (view === "cards") selectSection(arg); if (view === "teachers") selectTGroup(arg); },
      });
      setCount(0);
    } catch (err) {
      console.error(err);
      toast("수정 화면을 열지 못했습니다. 새로고침해 주세요.", true);
    } finally {
      $("#frameWrap").classList.remove("loading");
    }
  });
  async function onFramePhoto(p) {
    const W = frame.contentWindow;
    if (p.remove) {
      if (!confirm("이 사진을 빼고 기본 그림으로 되돌릴까요?")) return;
      const ok = await run("사진 빼는 중...", () => api("removePhoto", { key: p.key }), "사진을 뺐습니다.");
      if (ok) W.EBEST.setPhoto(p.key, "");
      return;
    }
    const url = await uploadPicked({ key: p.key, page: p.page, label: p.label });
    if (url) { W.EBEST.setPhoto(p.key, url); toast("사진을 바꿨습니다. (바로 홈페이지에 반영됨)"); }
  }
  $("#saveEditBtn").addEventListener("click", async () => {
    const W = frame.contentWindow;
    const ch = W.EBEST.getChanges();
    if (!ch.count) return;
    const ok = await run("저장하는 중...", async () => {
      if (Object.keys(ch.texts).length) await api("saveTexts", { texts: ch.texts });
      if (Object.keys(ch.info).length) { await api("saveInfo", { info: ch.info }); Object.assign(D.info, ch.info); renderInfo(); }
      return true;
    }, "저장했습니다. 홈페이지에 반영되었습니다.");
    if (ok) { W.EBEST.markSaved(); setCount(0); }
  });
  $("#revertBtn").addEventListener("click", () => {
    const W = frame.contentWindow;
    if (!W?.EBEST?.revertFocused()) toast("먼저 되돌릴 글자를 클릭해 주세요.");
  });
  $$(".adm-device button").forEach((b) => b.addEventListener("click", () => {
    $$(".adm-device button").forEach((x) => x.classList.toggle("active", x === b));
    $("#frameWrap").style.setProperty("--w", b.dataset.w ? b.dataset.w + "px" : "100%");
    $("#frameWrap").classList.toggle("mobile", !!b.dataset.w);
  }));

  /* =========================================================
     2. 카드 관리 (첫 화면 초등부·중등부·학습관리)
     ========================================================= */
  let cardState = {}, curSection = SECTIONS[0], pageDefaults = null;
  async function loadDefaults() {
    if (pageDefaults) return pageDefaults;
    pageDefaults = {};
    try {
      const html = await (await fetch("index.html?t=" + Date.now())).text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      doc.querySelectorAll("[data-section]").forEach((sec) => {
        pageDefaults[sec.dataset.section] = [...sec.querySelectorAll("article.card")].map((a) => ({
          title: a.querySelector("h3")?.textContent.trim() || "",
          desc: [...a.querySelectorAll("li, p.note")].map((x) => x.textContent.trim()).join("\n"),
          photo: "", show: true,
        }));
      });
    } catch (e) { console.error(e); }
    return pageDefaults;
  }
  async function initCards() {
    const defs = await loadDefaults();
    const managed = new Set([...(D.cardSections || []), ...(D.cards || []).map((c) => c.section)]);
    SECTIONS.forEach((s) => {
      cardState[s] = managed.has(s)
        ? (D.cards || []).filter((c) => c.section === s && c.title).sort((a, b) => a.order - b.order).map((c) => ({ title: c.title, desc: c.desc, photo: c.photo, show: c.show !== false }))
        : (defs[s] || []).map((c) => ({ ...c }));
    });
    $("#cardSecBtns").innerHTML = SECTIONS.map((s) => `<button type="button" data-sec="${s}">${s}</button>`).join("");
    selectSection(curSection);
  }
  function selectSection(s) {
    if (!SECTIONS.includes(s)) return;
    curSection = s;
    $$("#cardSecBtns button").forEach((b) => b.classList.toggle("active", b.dataset.sec === s));
    renderCards();
  }
  $("#cardSecBtns").addEventListener("click", (e) => { const b = e.target.closest("button[data-sec]"); if (b) selectSection(b.dataset.sec); });
  function renderCards() {
    const list = cardState[curSection] || [];
    const lineHint = curSection === "학습관리" ? "짧은 설명 (비워 두어도 됩니다)" : "한 줄에 한 항목씩 (줄마다 • 로 표시됨)";
    $("#cardRows").innerHTML = list.length ? list.map((c, i) => `
      <div class="adm-card${c.show ? "" : " off"}" data-i="${i}">
        <div class="adm-card-order">
          <button type="button" data-act="up" title="위로" ${i ? "" : "disabled"}>▲</button>
          <b>${i + 1}</b>
          <button type="button" data-act="down" title="아래로" ${i < list.length - 1 ? "" : "disabled"}>▼</button>
        </div>
        <div class="adm-card-photo${c.photo ? " has" : ""}" ${c.photo ? `style="background-image:url('${esc(c.photo)}')"` : ""}>
          ${c.photo ? "" : "<span>사진 없음<br><small>이베스트 그림으로 표시</small></span>"}
          <div><button type="button" data-act="photo">${c.photo ? "사진 바꾸기" : "사진 올리기"}</button>${c.photo ? `<button type="button" data-act="nophoto">빼기</button>` : ""}</div>
        </div>
        <div class="adm-card-text">
          <input type="text" data-f="title" value="${esc(c.title)}" placeholder="카드 제목 (예: 1. 레벨별 소수 정예 수업)" maxlength="60">
          <textarea data-f="desc" rows="3" placeholder="${lineHint}">${esc(c.desc)}</textarea>
          <div class="adm-card-foot">
            <label><input type="checkbox" data-f="show" ${c.show ? "checked" : ""}> 홈페이지에 보이기</label>
            <button type="button" class="adm-del" data-act="del">삭제</button>
          </div>
        </div>
      </div>`).join("") : `<p class="adm-empty">카드가 없습니다. 아래 <b>＋ 카드 추가</b>를 누르세요. (카드가 하나도 없으면 홈페이지에서 이 칸이 숨겨집니다)</p>`;
  }
  $("#cardRows").addEventListener("input", (e) => {
    const row = e.target.closest(".adm-card"), f = e.target.dataset.f;
    if (!row || !f) return;
    const c = cardState[curSection][row.dataset.i];
    c[f] = f === "show" ? e.target.checked : e.target.value;
    if (f === "show") row.classList.toggle("off", !c.show);
    setDirty("cards");
  });
  $("#cardRows").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-act]"), row = e.target.closest(".adm-card");
    if (!b || !row) return;
    const list = cardState[curSection], i = +row.dataset.i;
    const act = b.dataset.act;
    if (act === "up" || act === "down") {
      const j = act === "up" ? i - 1 : i + 1;
      [list[i], list[j]] = [list[j], list[i]];
    } else if (act === "del") {
      if (!confirm(`"${list[i].title || "제목 없음"}" 카드를 지울까요?`)) return;
      list.splice(i, 1);
    } else if (act === "photo") {
      const url = await uploadPicked();
      if (!url) return;
      list[i].photo = url;
    } else if (act === "nophoto") {
      list[i].photo = "";
    }
    setDirty("cards");
    renderCards();
  });
  $("#addCardBtn").addEventListener("click", () => {
    const list = cardState[curSection];
    const n = list.length + 1;
    list.push({ title: curSection === "학습관리" ? "# " : `${n}. `, desc: "", photo: "", show: true });
    setDirty("cards");
    renderCards();
    const inp = $$("#cardRows .adm-card input[data-f=title]").pop();
    inp?.focus();
    inp?.scrollIntoView({ block: "center", behavior: "smooth" });
  });
  $("#saveCardsBtn").addEventListener("click", async () => {
    const empty = SECTIONS.some((s) => cardState[s].some((c) => !c.title.trim()));
    if (empty && !confirm("제목이 빈 카드는 저장되지 않습니다. 계속할까요?")) return;
    const ok = await run("카드 저장하는 중...", async () => {
      for (const s of SECTIONS) {
        const cards = cardState[s].filter((c) => c.title.trim()).map((c) => ({ title: c.title.trim(), desc: c.desc.trim(), photo: c.photo, show: c.show }));
        await api("saveCards", { section: s, cards });
        cardState[s] = cards;
      }
      return true;
    }, "카드를 저장했습니다. 홈페이지에 반영되었습니다.");
    if (ok) { setDirty("cards", false); renderCards(); reloadFrameIf("index.html"); }
  });
  /* =========================================================
     강사진 (카드 탭에 묶음 이름으로 저장 — 제목은 "이름 | 직함")
     ========================================================= */
  const TGROUPS = ["원장", "초등부 강사진", "중등부 강사진"];
  const TGROUP_LABEL = { "원장": "원장님", "초등부 강사진": "초등부", "중등부 강사진": "중등부" };
  let tState = {}, curTGroup = TGROUPS[0], tDefaults = null;
  const splitT = (title) => { const t = String(title || ""), i = t.indexOf("|"); return i < 0 ? [t.trim(), ""] : [t.slice(0, i).trim(), t.slice(i + 1).trim()]; };
  async function loadTDefaults() {
    if (tDefaults) return tDefaults;
    tDefaults = {};
    try {
      const html = await (await fetch("teachers.html?t=" + Date.now())).text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      const own = (el, skip) => el ? [...el.childNodes].filter((n) => !(n.nodeType === 1 && n.matches(skip))).map((n) => n.textContent).join("").trim() : "";
      doc.querySelectorAll("[data-tgroup]").forEach((g) => {
        tDefaults[g.dataset.tgroup] = [...g.querySelectorAll(".director, .t-card")].map((a) => {
          const h = a.querySelector("h2, h4");
          return {
            name: own(h, "span, small"),
            sub: h?.querySelector("span, small")?.textContent.trim() || "",
            desc: [...a.querySelectorAll("li")].map((x) => x.textContent.trim()).join("\n"),
            photo: "", show: true,
          };
        });
      });
    } catch (e) { console.error(e); }
    return tDefaults;
  }
  async function initTeachers() {
    const defs = await loadTDefaults();
    const managed = new Set([...(D.cardSections || []), ...(D.cards || []).map((c) => c.section)]);
    TGROUPS.forEach((g) => {
      tState[g] = managed.has(g)
        ? (D.cards || []).filter((c) => c.section === g && c.title).sort((a, b) => a.order - b.order).map((c) => { const [name, sub] = splitT(c.title); return { name, sub, desc: c.desc, photo: c.photo, show: c.show !== false }; })
        : (defs[g] || []).map((c) => ({ ...c }));
    });
    $("#tGroupBtns").innerHTML = TGROUPS.map((g) => `<button type="button" data-g="${g}">${TGROUP_LABEL[g]}</button>`).join("");
    selectTGroup(curTGroup);
  }
  function selectTGroup(g) {
    if (!TGROUPS.includes(g)) return;
    curTGroup = g;
    $$("#tGroupBtns button").forEach((b) => b.classList.toggle("active", b.dataset.g === g));
    renderTeachers();
  }
  $("#tGroupBtns").addEventListener("click", (e) => { const b = e.target.closest("button[data-g]"); if (b) selectTGroup(b.dataset.g); });
  function renderTeachers() {
    const list = tState[curTGroup] || [];
    const subHint = curTGroup === "원장" ? "직함 (예: 원장, 부원장)" : `직함 (비우면 '${TGROUP_LABEL[curTGroup]}')`;
    $("#tRows").innerHTML = list.length ? list.map((c, i) => `
      <div class="adm-card adm-tcard${c.show ? "" : " off"}" data-i="${i}">
        <div class="adm-card-order">
          <button type="button" data-act="up" title="위로" ${i ? "" : "disabled"}>▲</button>
          <b>${i + 1}</b>
          <button type="button" data-act="down" title="아래로" ${i < list.length - 1 ? "" : "disabled"}>▼</button>
        </div>
        <div class="adm-card-photo${c.photo ? " has" : ""}" ${c.photo ? `style="background-image:url('${esc(c.photo)}')"` : ""}>
          ${c.photo ? "" : "<span>사진 없음<br><small>회색 칸으로 표시</small></span>"}
          <div><button type="button" data-act="photo">${c.photo ? "사진 바꾸기" : "사진 올리기"}</button>${c.photo ? `<button type="button" data-act="nophoto">빼기</button>` : ""}</div>
        </div>
        <div class="adm-card-text">
          <div class="adm-tname">
            <input type="text" data-f="name" value="${esc(c.name)}" placeholder="이름 (예: 이수진)" maxlength="30">
            <input type="text" data-f="sub" value="${esc(c.sub)}" placeholder="${subHint}" maxlength="30">
          </div>
          <textarea data-f="desc" rows="4" placeholder="소개 — 한 줄에 한 항목씩 (예: 영어영문학 전공)">${esc(c.desc)}</textarea>
          <div class="adm-card-foot">
            <label><input type="checkbox" data-f="show" ${c.show ? "checked" : ""}> 홈페이지에 보이기</label>
            <button type="button" class="adm-del" data-act="del">삭제</button>
          </div>
        </div>
      </div>`).join("") : `<p class="adm-empty">아직 아무도 없습니다. 아래 <b>＋ 선생님 추가</b>를 누르세요. (비워 두면 홈페이지에서 이 칸이 숨겨집니다)</p>`;
  }
  $("#tRows").addEventListener("input", (e) => {
    const row = e.target.closest(".adm-card"), f = e.target.dataset.f;
    if (!row || !f) return;
    const c = tState[curTGroup][row.dataset.i];
    c[f] = f === "show" ? e.target.checked : e.target.value;
    if (f === "show") row.classList.toggle("off", !c.show);
    setDirty("teachers");
  });
  $("#tRows").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-act]"), row = e.target.closest(".adm-card");
    if (!b || !row) return;
    const list = tState[curTGroup], i = +row.dataset.i, act = b.dataset.act;
    if (act === "up" || act === "down") {
      const j = act === "up" ? i - 1 : i + 1;
      [list[i], list[j]] = [list[j], list[i]];
    } else if (act === "del") {
      if (!confirm(`"${list[i].name || "이름 없음"}" 선생님을 지울까요?`)) return;
      list.splice(i, 1);
    } else if (act === "photo") {
      const url = await uploadPicked();
      if (!url) return;
      list[i].photo = url;
    } else if (act === "nophoto") {
      list[i].photo = "";
    }
    setDirty("teachers");
    renderTeachers();
  });
  $("#addTeacherBtn").addEventListener("click", () => {
    tState[curTGroup].push({ name: "", sub: curTGroup === "원장" ? "원장" : "", desc: "", photo: "", show: true });
    setDirty("teachers");
    renderTeachers();
    const inp = $$("#tRows .adm-card input[data-f=name]").pop();
    inp?.focus();
    inp?.scrollIntoView({ block: "center", behavior: "smooth" });
  });
  $("#saveTeachersBtn").addEventListener("click", async () => {
    const empty = TGROUPS.some((g) => tState[g].some((c) => !c.name.trim()));
    if (empty && !confirm("이름이 빈 선생님은 저장되지 않습니다. 계속할까요?")) return;
    const ok = await run("강사진 저장하는 중...", async () => {
      for (const g of TGROUPS) {
        const list = tState[g].filter((c) => c.name.trim()).map((c) => ({ name: c.name.replace(/\|/g, "").trim(), sub: c.sub.replace(/\|/g, "").trim(), desc: c.desc.trim(), photo: c.photo, show: c.show }));
        await api("saveCards", { section: g, cards: list.map((c) => ({ title: c.sub ? `${c.name} | ${c.sub}` : c.name, desc: c.desc, photo: c.photo, show: c.show })) });
        tState[g] = list;
      }
      return true;
    }, "강사진을 저장했습니다. 홈페이지에 반영되었습니다.");
    if (ok) { setDirty("teachers", false); renderTeachers(); reloadFrameIf("teachers.html"); }
  });

  function reloadFrameIf(file) {
    if (curPage === file && !editCount) loadPage(file);
  }

  /* =========================================================
     3. 게시글 (블로그처럼 꾸미는 글쓰기)
     ========================================================= */
  const FONTS = ["Nanum Gothic", "Nanum Myeongjo", "Noto Serif KR", "Black Han Sans", "Jua", "Nanum Pen Script"];
  const SIZES = ["13px", "15px", "18px", "22px", "26px", "32px", "40px"];
  let quill = null, editing = null, thumb = "";

  function setupQuill() {
    const Parchment = Quill.import("parchment");
    // 글씨체: 따옴표가 붙어도 알아보도록
    class FontStyle extends Parchment.StyleAttributor {
      value(node) {
        const v = (node.style.fontFamily || "").split(",")[0].replace(/["']/g, "").trim();
        return this.canAdd(node, v) ? v : "";
      }
    }
    Quill.register(new FontStyle("font", "font-family", { scope: Parchment.Scope.INLINE, whitelist: FONTS }), true);
    const Size = Quill.import("attributors/style/size");
    Size.whitelist = SIZES;
    Quill.register(Size, true);
    Quill.register(Quill.import("attributors/style/align"), true);
    // 영상: 저장할 때 링크가 아니라 영상 그대로
    const Video = Quill.import("formats/video");
    class YouTube extends Video {
      html() { return `<iframe class="ql-video" src="${esc(this.domNode.getAttribute("src"))}" frameborder="0" allowfullscreen></iframe>`; }
    }
    Quill.register(YouTube, true);

    quill = new Quill("#postBody", {
      theme: "snow",
      placeholder: "여기에 내용을 쓰세요. 위 도구로 글씨 크기·굵기·색·정렬을 바꾸고 사진과 영상을 넣을 수 있습니다.",
      modules: {
        table: true,
        toolbar: {
          container: [
            [{ font: [false, ...FONTS] }, { size: [false, ...SIZES] }],
            [{ header: [1, 2, 3, false] }],
            ["bold", "italic", "underline", "strike"],
            [{ color: [] }, { background: [] }],
            [{ align: "" }, { align: "center" }, { align: "right" }, { align: "justify" }],
            [{ list: "ordered" }, { list: "bullet" }, { indent: "-1" }, { indent: "+1" }],
            ["blockquote", "link", "image", "video", "table"],
            ["clean"],
          ],
          handlers: {
            image: async () => {
              const range = quill.getSelection(true);
              const url = await uploadPicked();
              if (!url) return;
              quill.insertEmbed(range.index, "image", url, "user");
              quill.setSelection(range.index + 1, 0);
            },
            video: () => {
              const range = quill.getSelection(true);
              const u = prompt("유튜브 영상 주소를 붙여 넣으세요.\n예: https://youtu.be/xxxxxxxxxxx");
              if (!u) return;
              const m = u.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
              if (!m) return toast("유튜브 주소만 넣을 수 있습니다.", true);
              quill.insertEmbed(range.index, "video", `https://www.youtube.com/embed/${m[1]}`, "user");
              quill.setSelection(range.index + 1, 0);
            },
            table: () => {
              const v = prompt("표 크기를 적어 주세요 (줄 x 칸)", "3x3");
              const m = String(v || "").match(/(\d+)\s*[x×*]\s*(\d+)/i);
              if (!m) return;
              quill.getModule("table").insertTable(Math.min(+m[1], 30), Math.min(+m[2], 10));
            },
          },
        },
      },
    });
    // 도구 이름 (마우스를 올리면 보임)
    const tips = {
      "ql-font": "글씨체", "ql-size": "글씨 크기", "ql-header": "제목 크기", "ql-bold": "굵게", "ql-italic": "기울임", "ql-underline": "밑줄",
      "ql-strike": "가운데 줄", "ql-color": "글자 색", "ql-background": "형광펜", "ql-list": "목록", "ql-indent": "들여쓰기",
      "ql-blockquote": "인용", "ql-link": "링크", "ql-image": "사진 넣기", "ql-video": "유튜브 영상 넣기", "ql-table": "표 넣기", "ql-clean": "꾸밈 지우기",
    };
    $$(".ql-toolbar [class^=ql-], .ql-toolbar [class*=' ql-']").forEach((el) => {
      const k = [...el.classList].find((c) => tips[c]);
      if (k) el.title = tips[k];
    });
    $$('.ql-toolbar button.ql-align').forEach((b) => (b.title = { "": "왼쪽 정렬", center: "가운데 정렬", right: "오른쪽 정렬", justify: "양쪽 정렬" }[b.value || ""]));
    $(".ql-toolbar button.ql-table").innerHTML = '<svg viewBox="0 0 18 18"><rect class="ql-stroke" x="2.5" y="3.5" width="13" height="11" rx="1"/><line class="ql-stroke" x1="2.5" y1="7.5" x2="15.5" y2="7.5"/><line class="ql-stroke" x1="2.5" y1="11" x2="15.5" y2="11"/><line class="ql-stroke" x1="7" y1="7.5" x2="7" y2="14.5"/><line class="ql-stroke" x1="11.5" y1="7.5" x2="11.5" y2="14.5"/></svg>';
    quill.on("text-change", (d, o, src) => { if (src === "user") setDirty("posts"); });
  }

  const postsOf = () => (D.posts || []).filter((p) => p.board === BOARD).sort((a, b) => a.order - b.order);
  function renderPosts() {
    const list = postsOf();
    $("#postRows").innerHTML = list.length ? list.map((p, i) => `
      <div class="adm-post${p.show ? "" : " off"}" data-id="${esc(p.id)}">
        <div class="adm-post-order">
          <button type="button" data-act="up" ${i ? "" : "disabled"}>▲</button>
          <button type="button" data-act="down" ${i < list.length - 1 ? "" : "disabled"}>▼</button>
        </div>
        <div class="adm-post-thumb" ${p.thumb ? `style="background-image:url('${esc(p.thumb)}')"` : ""}>${p.thumb ? "" : "<span>e-best</span>"}</div>
        <div class="adm-post-info">
          <p>${p.category ? `<i class="adm-chip">${esc(p.category)}</i>` : ""}${p.show ? "" : '<i class="adm-chip gray">숨김</i>'}</p>
          <b>${esc(p.title)}</b>
          <small>${esc(String(p.updated || p.created || "").slice(0, 10))}</small>
        </div>
        <div class="adm-post-btns">
          <a class="adm-btn ghost small" href="post.html?id=${encodeURIComponent(p.id)}" target="_blank">보기</a>
          <button type="button" class="adm-btn ghost small" data-act="edit">수정</button>
          <button type="button" class="adm-btn ghost small adm-del" data-act="del">삭제</button>
        </div>
      </div>`).join("") : `<p class="adm-empty">아직 글이 없습니다. <b>＋ 새 글 쓰기</b>를 누르세요.</p>`;
  }
  $("#postRows").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-act]"), row = e.target.closest(".adm-post");
    if (!b || !row) return;
    const list = postsOf(), i = list.findIndex((p) => p.id === row.dataset.id), p = list[i];
    if (b.dataset.act === "edit") return openEditor(p);
    if (b.dataset.act === "del") {
      if (!confirm(`"${p.title}" 글을 지울까요? 지운 글은 되살릴 수 없습니다.`)) return;
      const ok = await run("지우는 중...", () => api("deletePost", { id: p.id }), "글을 지웠습니다.");
      if (ok) { D.posts = D.posts.filter((x) => x.id !== p.id); renderPosts(); }
      return;
    }
    const j = b.dataset.act === "up" ? i - 1 : i + 1;
    [list[i], list[j]] = [list[j], list[i]];
    list.forEach((x, k) => (x.order = k + 1));
    renderPosts();
    await run("순서 저장하는 중...", () => api("orderPosts", { ids: list.map((x) => x.id) }), "순서를 바꿨습니다.");
  });
  function fillCatSelect(sel, value) {
    const names = catState.map((c) => c.name);
    if (value && !names.includes(value)) names.push(value);
    sel.innerHTML = `<option value="">(분류 없음)</option>` + names.map((n) => `<option${n === value ? " selected" : ""}>${esc(n)}</option>`).join("");
  }
  function openEditor(p) {
    if (!quill) setupQuill();
    editing = p ? p.id : null;
    $("#postEditorTitle").textContent = p ? "글 고치기" : "새 글 쓰기";
    $("#postTitle").value = p ? p.title : "";
    $("#postShow").checked = p ? p.show !== false : true;
    fillCatSelect($("#postCat"), p ? p.category : "");
    setThumb(p ? p.thumb : "");
    // 글쓰기 도구는 표 머리칸(th)을 모르므로 굵은 일반 칸으로 바꿔서 불러옴
    const html = p ? Clean.rich(p.body).replace(/<th\b([^>]*)>([\s\S]*?)<\/th>/gi, "<td$1><strong>$2</strong></td>").replace(/<\/?(thead|tbody)>/gi, "") : "";
    quill.setContents(quill.clipboard.convert({ html, text: "\n" }), "silent");
    quill.history.clear();
    $("#postList").hidden = true;
    $("#postEditor").hidden = false;
    setDirty("posts", false);
    window.scrollTo(0, 0);
    $("#postTitle").focus();
  }
  function closeEditor() {
    $("#postEditor").hidden = true;
    $("#postList").hidden = false;
    setDirty("posts", false);
  }
  function setThumb(u) {
    thumb = u || "";
    const box = $("#thumbPreview");
    box.style.backgroundImage = thumb ? `url('${thumb.replace(/'/g, "")}')` : "";
    box.classList.toggle("has", !!thumb);
    box.innerHTML = thumb ? "" : `<span>${esc($("#postTitle").value || "이베스트")}</span>`;
    $("#thumbDelBtn").hidden = !thumb;
  }
  $("#postTitle").addEventListener("input", () => { setDirty("posts"); if (!thumb) setThumb(""); });
  ["#postShow", "#postCat"].forEach((s) => $(s).addEventListener("change", () => setDirty("posts")));
  $("#newPostBtn").addEventListener("click", () => openEditor(null));
  $("#cancelPostBtn").addEventListener("click", () => {
    if (dirty.has("posts") && !confirm("저장하지 않은 내용이 사라집니다. 목록으로 갈까요?")) return;
    closeEditor();
  });
  $("#thumbUpBtn").addEventListener("click", async () => { const u = await uploadPicked(); if (u) { setThumb(u); setDirty("posts"); } });
  $("#thumbDelBtn").addEventListener("click", () => { setThumb(""); setDirty("posts"); });
  function editorHtml() {
    // 빈 줄·공백이 그대로 보이도록 정리
    let html = quill.getSemanticHTML().replace(/&nbsp;(?=[^&]|$)/g, " ");
    html = Clean.rich(html);
    return /^(<p>(<br>)?<\/p>\s*)*$/.test(html) ? "" : html;
  }
  $("#savePostBtn").addEventListener("click", async () => {
    const title = $("#postTitle").value.trim();
    if (!title) { toast("제목을 입력해 주세요.", true); return $("#postTitle").focus(); }
    const old = D.posts.find((x) => x.id === editing);
    const post = {
      id: editing || "", board: BOARD, category: $("#postCat").value, title, thumb,
      show: $("#postShow").checked, body: editorHtml(), order: old ? old.order : 0,
    };
    const j = await run("글 저장하는 중...", () => api("savePost", { post }), "글을 저장했습니다. 홈페이지에 반영되었습니다.");
    if (!j) return;
    const now = new Date().toISOString();
    if (old) Object.assign(old, post, { updated: now });
    else D.posts.push({ ...post, id: j.id, order: postsOf().length + 1, created: now, updated: now });
    editing = j.id;
    setDirty("posts", false);
    renderPosts();
    closeEditor();
  });

  /* =========================================================
     4. 카테고리
     ========================================================= */
  let catState = [];
  function initCats() {
    const list = (D.categories || []).filter((c) => c.board === BOARD);
    catState = (list.length ? list : [{ name: "초등부" }, { name: "중등부" }, { name: "레벨 안내" }]).map((c) => ({ name: c.name, orig: list.length ? c.name : "" }));
    renderCats();
  }
  function renderCats() {
    const count = (n) => (D.posts || []).filter((p) => p.board === BOARD && p.category === n).length;
    $("#catRows").innerHTML = catState.length ? catState.map((c, i) => `
      <div class="adm-cat" data-i="${i}">
        <div class="adm-post-order">
          <button type="button" data-act="up" ${i ? "" : "disabled"}>▲</button>
          <button type="button" data-act="down" ${i < catState.length - 1 ? "" : "disabled"}>▼</button>
        </div>
        <input type="text" value="${esc(c.name)}" maxlength="20">
        <small>글 ${count(c.orig || c.name)}개</small>
        <button type="button" class="adm-btn ghost small adm-del" data-act="del">삭제</button>
      </div>`).join("") : `<p class="adm-empty">카테고리가 없으면 커리큘럼 페이지에 분류 버튼 없이 글이 모두 나옵니다.</p>`;
  }
  $("#catRows").addEventListener("input", (e) => {
    const row = e.target.closest(".adm-cat");
    if (row) { catState[row.dataset.i].name = e.target.value; setDirty("cats"); }
  });
  $("#catRows").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]"), row = e.target.closest(".adm-cat");
    if (!b || !row) return;
    const i = +row.dataset.i;
    if (b.dataset.act === "del") {
      if (!confirm(`"${catState[i].name}" 카테고리를 지울까요? (글은 지워지지 않습니다)`)) return;
      catState.splice(i, 1);
    } else {
      const j = b.dataset.act === "up" ? i - 1 : i + 1;
      [catState[i], catState[j]] = [catState[j], catState[i]];
    }
    setDirty("cats");
    renderCats();
  });
  $("#catForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const n = $("#catName").value.trim();
    if (!n) return;
    if (catState.some((c) => c.name.trim() === n)) return toast("이미 있는 이름입니다.", true);
    catState.push({ name: n, orig: "" });
    $("#catName").value = "";
    setDirty("cats");
    renderCats();
  });
  $("#saveCatsBtn").addEventListener("click", async () => {
    const names = catState.map((c) => c.name.trim()).filter(Boolean);
    if (new Set(names).size !== names.length) return toast("같은 이름의 카테고리가 두 개 있습니다.", true);
    const renames = {};
    catState.forEach((c) => { if (c.orig && c.name.trim() && c.orig !== c.name.trim()) renames[c.orig] = c.name.trim(); });
    const categories = names.map((name) => ({ board: BOARD, name }));
    const ok = await run("카테고리 저장하는 중...", () => api("saveCategories", { categories, renames }), "카테고리를 저장했습니다.");
    if (!ok) return;
    D.posts.forEach((p) => { if (p.board === BOARD && renames[p.category]) p.category = renames[p.category]; });
    D.categories = categories.map((c, i) => ({ ...c, order: i + 1 }));
    initCats();
    renderPosts();
    setDirty("cats", false);
  });

  /* =========================================================
     5. 학원일정
     ========================================================= */
  let schState = [];
  const DASH = "대시보드";
  function initSchedule() {
    schState = (D.schedule || []).map((x) => ({ ...x }));
    renderSchedule();
    renderDash();
  }
  function renderSchedule() {
    schState.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const today = new Date().toISOString().slice(0, 10);
    $("#schTable").innerHTML = `<thead><tr><th>날짜</th><th>구분</th><th>내용</th><th>출처</th><th></th></tr></thead><tbody>` +
      (schState.length ? schState.map((x, i) => `<tr class="${x.date < today ? "past" : ""}${x.src === DASH ? " dash" : ""}">
        <td>${esc(x.date)}</td><td><i class="adm-type t-${esc(x.type)}">${esc(x.type)}</i></td><td>${esc(x.text)}</td>
        <td>${x.src === DASH ? '<i class="adm-chip">대시보드</i>' : '<i class="adm-chip gray">직접 입력</i>'}</td>
        <td>${x.src === DASH ? "" : `<button type="button" class="adm-btn ghost small adm-del" data-i="${i}">삭제</button>`}</td></tr>`).join("")
        : `<tr><td colspan="5" class="adm-empty">일정이 없습니다.</td></tr>`) + "</tbody>";
  }

  /* ---------- 대시보드 학사일정 연동 (제외할 구분 체크) ---------- */
  function renderDash() {
    const info = D.info || {};
    const on = (info["대시보드연동"] || "예") !== "아니오";
    const skip = String("일정제외구분" in info ? info["일정제외구분"] : "시험").split(/[,，\n]/).map((s) => s.trim()).filter(Boolean);
    const cats = [...new Set([...(D.dashCats || ["시험", "보강", "휴원", "방학", "행사", "기타"]), ...skip])];
    const n = schState.filter((x) => x.src === DASH).length;
    $("#dashPanel").innerHTML = `
      <div class="adm-dash-head">
        <label class="adm-switch"><input type="checkbox" id="dashOn" ${on ? "checked" : ""}><span></span> <b>대시보드 학사일정 자동 연동</b></label>
        <small>${on ? `대시보드에서 일정을 저장하면 바로 홈페이지 달력에 들어갑니다. (지금 ${n}칸)` : "꺼져 있습니다. 직접 넣은 일정만 홈페이지에 나옵니다."}</small>
        <button type="button" class="adm-btn ghost small" id="dashNow" ${on ? "" : "disabled"}>↻ 지금 다시 받기</button>
      </div>
      <div class="adm-dash-cats${on ? "" : " off"}">
        <span>홈페이지에 <b>안 보일</b> 구분:</span>
        ${cats.map((c) => `<label class="adm-tick"><input type="checkbox" value="${esc(c)}" ${skip.includes(c) ? "checked" : ""} ${on ? "" : "disabled"}> ${esc(c)}</label>`).join("")}
      </div>
      <p class="adm-dash-note">이베스트·공통 일정만 가져옵니다 (아이콘 학원 일정은 항상 빠짐). 휴원·방학은 빨간 날짜로 표시됩니다.</p>`;
  }
  async function saveDash(info, msg) {
    const j = await run("대시보드 일정 다시 받는 중...", () => api("saveInfo", { info }));
    if (!j) return renderDash();
    Object.assign(D.info, info);
    if (j.schedule) { D.schedule = j.schedule; schState = schState.filter((x) => x.src !== DASH).concat(j.schedule.filter((x) => x.src === DASH)); renderSchedule(); }
    if (j.sync && j.sync.ok === false) toast("설정은 저장했지만 대시보드를 읽지 못했습니다: " + (j.sync.error || ""), true);
    else toast(msg);
    renderDash();
  }
  $("#dashPanel").addEventListener("change", (e) => {
    if (e.target.id === "dashOn") return saveDash({ 대시보드연동: e.target.checked ? "예" : "아니오" }, e.target.checked ? "대시보드 연동을 켰습니다." : "대시보드 연동을 껐습니다.");
    if (e.target.closest(".adm-dash-cats")) {
      const skip = $$(".adm-dash-cats input:checked").map((x) => x.value).join(", ");
      saveDash({ 일정제외구분: skip }, skip ? `'${skip}' 일정은 홈페이지에서 뺍니다.` : "대시보드 일정을 모두 홈페이지에 넣습니다.");
    }
  });
  $("#dashPanel").addEventListener("click", async (e) => {
    if (e.target.id !== "dashNow") return;
    const j = await run("대시보드 일정 다시 받는 중...", () => api("syncDashboard"), "대시보드 일정을 다시 받았습니다.");
    if (!j) return;
    D.dashCats = j.dashCats || D.dashCats;
    D.schedule = j.schedule;
    schState = schState.filter((x) => x.src !== DASH).concat(j.schedule.filter((x) => x.src === DASH));
    renderSchedule();
    renderDash();
  });
  $("#schForm").addEventListener("submit", (e) => {
    e.preventDefault();
    schState.push({ date: $("#schDate").value, type: $("#schType").value, text: $("#schText").value.trim() });
    $("#schText").value = "";
    setDirty("schedule");
    renderSchedule();
  });
  $("#schTable").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]");
    if (!b) return;
    schState.splice(+b.dataset.i, 1);
    setDirty("schedule");
    renderSchedule();
  });
  $("#saveScheduleBtn").addEventListener("click", async () => {
    const ok = await run("일정 저장하는 중...", () => api("saveSchedule", { schedule: schState }), "일정을 저장했습니다.");
    if (ok) { D.schedule = schState.map((x) => ({ ...x })); setDirty("schedule", false); }
  });

  /* =========================================================
     6. 기본 정보
     ========================================================= */
  const INFO_FIELDS = [
    ["전화", "대표 전화번호", "모든 페이지의 전화번호가 함께 바뀝니다"],
    ["주소", "주소", "맨 아래와 오시는길에 나옵니다"],
    ["대표자", "대표자", ""],
    ["이메일", "이메일", "홈페이지 맨 아래에 보이는 메일"],
    ["사업자등록번호", "사업자등록번호", ""],
    ["홍보영상", "첫 화면 홍보 영상", "유튜브 주소를 넣으면 첫 화면에 영상이 나옵니다. 비우면 영상 칸이 사라집니다."],
    ["팝업표시", "첫 화면 일정 달력 팝업", ""],
    ["신청알림메일", "레벨테스트 신청 알림 메일", "신청이 들어오면 이 메일로 알려 드립니다. (홈페이지에는 보이지 않음)"],
  ];
  function renderInfo() {
    const info = D.info || {};
    const HIDE = ["대시보드연동", "일정제외구분"]; // 학원일정 메뉴에서 설정
    const keys = [...INFO_FIELDS.map((f) => f[0]), ...Object.keys(info).filter((k) => !INFO_FIELDS.some((f) => f[0] === k) && !HIDE.includes(k))];
    $("#infoForm").innerHTML = keys.map((k) => {
      const f = INFO_FIELDS.find((x) => x[0] === k) || [k, k, ""];
      const v = info[k] ?? "";
      const input = k === "팝업표시"
        ? `<select data-k="${esc(k)}"><option${v !== "아니오" ? " selected" : ""}>예</option><option${v === "아니오" ? " selected" : ""}>아니오</option></select>`
        : `<input type="text" data-k="${esc(k)}" value="${esc(v)}">`;
      return `<label class="adm-field"><span>${esc(f[1])}</span>${input}${f[2] ? `<small>${esc(f[2])}</small>` : ""}</label>`;
    }).join("");
  }
  $("#infoForm").addEventListener("input", () => setDirty("info"));
  $("#saveInfoBtn").addEventListener("click", async () => {
    const info = {};
    $$("#infoForm [data-k]").forEach((el) => { if ((D.info[el.dataset.k] ?? "") !== el.value.trim()) info[el.dataset.k] = el.value.trim(); });
    if (!Object.keys(info).length) return toast("바뀐 내용이 없습니다.");
    const ok = await run("저장하는 중...", () => api("saveInfo", { info }), "기본 정보를 저장했습니다. 모든 페이지에 반영되었습니다.");
    if (ok) { Object.assign(D.info, info); setDirty("info", false); }
  });

  /* =========================================================
     7. 레벨테스트 신청
     ========================================================= */
  const STATUS = ["접수", "연락완료", "테스트완료", "취소"];
  function renderApply() {
    const list = D.applications || [];
    const f = $("#applyFilter").value;
    const rows = f ? list.filter((a) => a.status === f) : list;
    const waiting = list.filter((a) => a.status === "접수").length;
    $("#applyBadge").hidden = !waiting;
    $("#applyBadge").textContent = waiting;
    $("#applyTable").innerHTML = `<thead><tr><th>접수일시</th><th>부서</th><th>이름</th><th>학교 / 학년</th><th>학부모 번호</th><th>영어 학습 경험</th><th>희망 일시</th><th>상태</th></tr></thead><tbody>` +
      (rows.length ? rows.map((a) => `<tr class="st-${esc(a.status)}">
        <td>${esc(a.at)}</td><td>${esc(a.dept)}</td><td><b>${esc(a.name)}</b></td><td>${esc(a.school)} ${esc(a.grade)}</td>
        <td><a href="tel:${esc(a.phone.replace(/[^\d+]/g, ""))}">${esc(a.phone)}</a></td><td class="wrap">${esc(a.history)}</td>
        <td>${esc(a.date)} ${esc(a.time)}</td>
        <td><select data-row="${a.row}">${STATUS.map((s) => `<option${s === a.status ? " selected" : ""}>${s}</option>`).join("")}</select></td></tr>`).join("")
        : `<tr><td colspan="8" class="adm-empty">신청이 없습니다.</td></tr>`) + "</tbody>";
  }
  $("#applyFilter").addEventListener("change", renderApply);
  $("#applyTable").addEventListener("change", async (e) => {
    const sel = e.target.closest("select[data-row]");
    if (!sel) return;
    const a = D.applications.find((x) => String(x.row) === sel.dataset.row), status = sel.value;
    applySaving++; applySeq++;
    const ok = await run("저장하는 중...", () => api("updateApplication", { row: a.row, status }), `${a.name} 학생: ${status}`);
    applySaving--;
    const now = D.applications.find((x) => x.row === a.row) || a;
    if (ok) now.status = status;
    renderApply();
  });

  /* ---------- 새 신청 자동 확인: 이 화면을 켜 두면 1분마다 확인해서 알려 줌 ---------- */
  const WATCH_MS = 60000, TITLE = document.title;
  let applySaving = 0, applySeq = 0, watchTimer = null, unseen = 0, audio = null;
  const applyKey = (a) => `${a.row}|${a.at}|${a.name}`;
  // 소리는 화면을 한 번이라도 눌러야 낼 수 있어서(브라우저 규칙) 첫 클릭 때 준비해 둔다
  document.addEventListener("click", () => { try { audio = audio || new AudioContext(); audio.resume(); } catch (e) { /* 소리 없이 진행 */ } });
  function beep() {
    if (!audio || audio.state !== "running") return;
    [0, 0.22].forEach((t, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + t;
      o.frequency.value = i ? 1175 : 880;
      g.gain.setValueAtTime(0.2, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.35);
      o.connect(g).connect(audio.destination); o.start(at); o.stop(at + 0.36);
    });
  }
  function setUnseen(n) { unseen = n; document.title = n ? `(${n}) 새 신청 · ${TITLE}` : TITLE; }
  const seeNow = () => { if (unseen && !document.hidden && !$('.adm-view[data-view="apply"]').hidden) setUnseen(0); };
  document.addEventListener("visibilitychange", seeNow);
  document.addEventListener("click", () => setTimeout(seeNow));
  function announce(list) {
    const msg = list.length === 1 ? `새 레벨테스트 신청: ${list[0].name} (${list[0].dept})` : `새 레벨테스트 신청 ${list.length}건`;
    toast("🔔 " + msg);
    beep();
    setUnseen(unseen + list.length);
    seeNow();
    if (window.Notification?.permission === "granted") {
      try {
        const n = new Notification("이베스트 레벨테스트 신청", { body: msg, icon: "images/favicon-admin-192.png", tag: applyKey(list[0]), requireInteraction: true });
        n.onclick = () => { window.focus(); showView("apply"); seeNow(); n.close(); };
      } catch (e) { /* 휴대폰 브라우저 등 지원하지 않는 곳 */ }
    }
  }
  function watchState(text, bad) { const el = $("#watchState"); el.textContent = text; el.classList.toggle("bad", !!bad); }
  function renderNotifyBtn() { $("#notifyBtn").hidden = !window.Notification || Notification.permission === "granted"; }
  $("#notifyBtn").addEventListener("click", async () => {
    const p = await Notification.requestPermission();
    renderNotifyBtn();
    toast(p === "granted" ? "PC 알림을 켰습니다." : "알림이 막혀 있습니다. 주소창 왼쪽 아이콘에서 알림을 허용해 주세요.", p !== "granted");
  });
  function startWatch() {
    clearTimeout(watchTimer);
    renderNotifyBtn();
    watchState("새 신청을 1분마다 자동으로 확인합니다");
    watchTimer = setTimeout(checkApply, WATCH_MS);
  }
  async function checkApply() {
    const mine = token, seq = applySeq;
    if (!mine) return;
    try {
      const res = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action: "adminData", token: mine }) });
      const j = await res.json();
      if (mine !== token) return;
      // 로그인이 끝나도 바로 내보내지 않음 (고치던 내용이 사라지지 않게)
      if (j.relogin) {
        watchState("로그인 시간이 끝나 자동 확인이 멈췄습니다. 새로고침해서 다시 로그인해 주세요", true);
        toast("로그인 시간이 끝나 새 신청 알림이 멈췄습니다.", true);
        document.title = `⚠ 알림 멈춤 · ${TITLE}`;
        return;
      }
      if (!j.ok || !Array.isArray(j.applications)) throw new Error(j.error || "확인 실패");
      // 상태를 바꾸는 중이었으면 이번 결과는 버리고 다음에 다시 확인
      if (!applySaving && seq === applySeq) {
        const old = new Set((D.applications || []).map(applyKey));
        const fresh = j.applications.filter((a) => !old.has(applyKey(a)));
        D.applications = j.applications;
        if (!document.activeElement?.matches("#applyTable select")) renderApply();
        if (fresh.length) announce(fresh);
      }
      watchState(`새 신청 자동 확인 중 · 마지막 확인 ${new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}`);
    } catch (err) {
      console.error(err);
      watchState("인터넷 연결을 확인해 주세요. 잠시 후 다시 확인합니다", true);
    }
    if (mine === token) { clearTimeout(watchTimer); watchTimer = setTimeout(checkApply, WATCH_MS); }
  }

  /* =========================================================
     8. 관리자 계정 (원장만)
     ========================================================= */
  let adminState = [];
  function initAdmins() {
    adminState = (D.admins || []).map((a) => ({ ...a }));
    renderAdmins();
  }
  function renderAdmins() {
    $("#adminTable").innerHTML = `<thead><tr><th>구글 이메일</th><th>이름</th><th>권한</th><th></th></tr></thead><tbody>` +
      adminState.map((a, i) => `<tr data-i="${i}">
        <td><input type="email" data-f="email" value="${esc(a.email)}" placeholder="example@gmail.com"></td>
        <td><input type="text" data-f="name" value="${esc(a.name)}" placeholder="이름"></td>
        <td><select data-f="role"><option${a.role === "관리자" ? " selected" : ""}>관리자</option><option${a.role === "원장" ? " selected" : ""}>원장</option></select></td>
        <td><button type="button" class="adm-btn ghost small adm-del" data-act="del" ${a.email === D.me.email ? "disabled title='내 계정은 지울 수 없습니다'" : ""}>삭제</button></td></tr>`).join("") + "</tbody>";
  }
  $("#adminTable").addEventListener("input", (e) => {
    const tr = e.target.closest("tr[data-i]"), f = e.target.dataset.f;
    if (tr && f) { adminState[tr.dataset.i][f] = e.target.value; setDirty("admins"); }
  });
  $("#adminTable").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act=del]"), tr = e.target.closest("tr[data-i]");
    if (!b || !tr) return;
    adminState.splice(+tr.dataset.i, 1);
    setDirty("admins");
    renderAdmins();
  });
  $("#addAdminBtn").addEventListener("click", () => {
    adminState.push({ email: "", name: "", role: "관리자" });
    renderAdmins();
    $$("#adminTable input[data-f=email]").pop()?.focus();
  });
  $("#saveAdminsBtn").addEventListener("click", async () => {
    const list = adminState.map((a) => ({ ...a, email: a.email.trim().toLowerCase() })).filter((a) => a.email);
    const bad = list.find((a) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email));
    if (bad) return toast(`이메일 형식이 맞지 않습니다: ${bad.email}`, true);
    const ok = await run("저장하는 중...", () => api("saveAdmins", { admins: list }), "관리자 목록을 저장했습니다.");
    if (ok) { adminState = list; D.admins = list; setDirty("admins", false); renderAdmins(); }
  });

  /* ---------------- 시작 ---------------- */
  if (token) {
    boot().catch((err) => { console.error(err); if (!$("#loginView").hidden || !D) showLogin(err.message.includes("로그인") ? "" : err.message); });
  } else {
    showLogin();
  }
})();
