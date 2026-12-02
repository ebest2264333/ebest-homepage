/* =========================================================
   글 내용 정리(안전 필터) — 홈페이지·관리자 사이트 공통
   관리자 사이트에서 저장한 글을 화면에 넣기 전에, 허용한 꾸밈만 남기고
   위험할 수 있는 코드(스크립트 등)는 모두 걸러 냅니다.
   ========================================================= */
(function () {
  const STYLE_OK = ["color", "background-color", "font-size", "font-family", "font-weight", "text-align", "text-decoration", "font-style", "line-height"];

  function cleanStyle(s) {
    return String(s || "")
      .split(";")
      .map((d) => d.split(":"))
      .filter((p) => p.length >= 2 && STYLE_OK.includes(p[0].trim().toLowerCase()))
      .map((p) => [p[0].trim().toLowerCase(), p.slice(1).join(":").trim()])
      .filter(([, v]) => !/url\(|expression|javascript:|[<>]/i.test(v))
      .map(([k, v]) => `${k}: ${v}`)
      .join("; ");
  }

  const safeUrl = (u, imgOnly) => {
    const s = String(u || "").trim();
    if (/^https:\/\//i.test(s)) return s;
    if (!imgOnly && /^(http:\/\/|mailto:|tel:)/i.test(s)) return s;
    if (!imgOnly && /^[\w./?#=&%-]+$/.test(s) && !/^javascript/i.test(s)) return s; // 같은 사이트 안 링크
    return "";
  };
  const VIDEO = /^https:\/\/(www\.)?(youtube\.com|youtube-nocookie\.com)\/embed\/[\w-]{11}/i;

  // rules: { 태그: [허용 속성...] }, 목록에 없는 태그는 껍데기만 벗기고 안의 글자는 남김
  function clean(html, rules) {
    const tpl = document.createElement("template");
    tpl.innerHTML = String(html || "");
    const walk = (parent) => {
      [...parent.childNodes].forEach((n) => {
        if (n.nodeType === 3) return;
        if (n.nodeType !== 1) return n.remove();
        const tag = n.tagName;
        if (/^(SCRIPT|STYLE|OBJECT|EMBED|LINK|META|FORM|INPUT|TEXTAREA|SELECT|BUTTON|SVG|MATH|TEMPLATE)$/.test(tag)) return n.remove();
        if (tag === "IFRAME" && !(rules.IFRAME && VIDEO.test(n.getAttribute("src") || ""))) return n.remove();
        if (!rules[tag]) {
          walk(n);
          const frag = document.createDocumentFragment();
          if (rules.__blockToBr && /^(DIV|P|H\d|LI)$/.test(tag) && n.previousSibling) frag.append(document.createElement("br"));
          frag.append(...n.childNodes);
          n.replaceWith(frag);
          return;
        }
        [...n.attributes].forEach((a) => {
          const name = a.name.toLowerCase();
          if (!rules[tag].includes(name)) return n.removeAttribute(a.name);
          if (name === "style") {
            const st = cleanStyle(a.value);
            st ? n.setAttribute("style", st) : n.removeAttribute("style");
          }
          if (name === "href") { const u = safeUrl(a.value); u ? n.setAttribute("href", u) : n.removeAttribute("href"); }
          if (name === "src") { const u = safeUrl(a.value, true); u ? n.setAttribute("src", u) : n.removeAttribute("src"); }
          if (name === "class") n.setAttribute("class", a.value.split(/\s+/).filter((c) => /^[\w-]+$/.test(c)).join(" "));
        });
        if (tag === "A" && n.getAttribute("href")) { n.setAttribute("target", "_blank"); n.setAttribute("rel", "noopener"); }
        if (tag === "IMG" && !n.getAttribute("src")) return n.remove();
        if (tag === "IFRAME") { n.setAttribute("allowfullscreen", ""); n.setAttribute("frameborder", "0"); n.setAttribute("loading", "lazy"); }
        walk(n);
      });
    };
    walk(tpl.content);
    return tpl.innerHTML;
  }

  const INLINE = { B: [], STRONG: [], EM: [], I: [], U: [], S: [], BR: [], SMALL: [], SPAN: ["class", "style"], MARK: [], __blockToBr: true };
  const S = ["style", "class"];
  const RICH = {
    P: S, H1: S, H2: S, H3: S, H4: S, DIV: S, BLOCKQUOTE: S, PRE: S,
    B: S, STRONG: S, EM: S, I: S, U: S, S: S, STRIKE: S, DEL: S, SUB: [], SUP: [], SPAN: S, BR: [], HR: [],
    UL: S, OL: S, LI: S, A: ["href", "style"], IMG: ["src", "alt", "style", "width"], IFRAME: ["src", "class"],
    TABLE: S, THEAD: [], TBODY: [], TR: [], TD: S, TH: S,
  };

  window.EbestClean = {
    inline: (h) => clean(h, INLINE).replace(/^(\s*<br>)+/, ""),
    rich: (h) => clean(h, RICH),
    url: safeUrl,
  };
})();
