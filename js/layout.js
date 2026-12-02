/* =========================================================
   모든 페이지 공통: 상단 메뉴(헤더)와 맨 아래(푸터)
   메뉴 이름·순서·주소는 아래 MENU 만 고치면 모든 페이지에 반영됩니다.
   각 페이지 <body data-page="about"> 처럼 이름을 적어 두면 해당 메뉴가 강조됩니다.
   ========================================================= */
(function () {
  const MENU = [
    { page: "about",      href: "about.html",      label: "학원소개" },
    { page: "teachers",   href: "teachers.html",   label: "강사진" },
    { page: "curriculum", href: "curriculum.html", label: "커리큘럼" },
    { page: "consulting", href: "consulting.html", label: "입시컨설팅" },
    { page: "calendar",   href: "calendar.html",   label: "학원일정" },
    { page: "leveltest",  href: "leveltest.html",  label: "🎓 레벨테스트" },
    { page: "contact",    href: "contact.html",    label: "📍 오시는길" },
  ];
  const current = document.body.dataset.page || "home";

  const header = `
<header class="header">
  <div class="inner">
    <a href="index.html" class="logo">
      <img src="images/logo.png" alt="e-best 로고" class="logo-img">
      <span class="logo-text"><strong>이<em>베</em>스트</strong><small>STEPPING STONE FOR THE GLOBAL LEADERS</small></span>
    </a>
    <nav class="gnb" id="gnb">
      ${MENU.map((m) => `<a href="${m.href}"${m.page === current ? ' class="active" aria-current="page"' : ""}>${m.label}</a>`).join("\n      ")}
    </nav>
    <button class="menu-btn" id="menuBtn" aria-label="메뉴 열기"><span></span><span></span><span></span></button>
  </div>
</header>`;

  const footer = `
<footer class="footer">
  <div class="inner">
    <div>
      <a href="index.html" class="logo">
        <img src="images/logo.png" alt="e-best 로고" class="logo-img">
        <span class="logo-text"><strong>이베스트</strong></span>
      </a>
      <div class="flinks"><a href="index.html">홈</a><a href="about.html">학원소개</a><a href="contact.html">오시는길</a><a href="leveltest.html">레벨테스트</a></div>
      <p class="info">
        <span>상호 : 이베스트</span><span>대표자 : <i data-info="대표자">000</i></span><span>사업자등록번호 : <i data-info="사업자등록번호">000-00-00000</i></span><br>
        <span>본관 : <i data-info="본관주소">본관 주소를 입력하세요</i></span><span>영통관 : <i data-info="영통관주소">영통관 주소를 입력하세요</i></span><br>
        <span>이메일 : <i data-info="이메일">example@email.com</i></span>
      </p>
      <p class="copy">COPYRIGHT (c) 이베스트 ALL RIGHTS RESERVED.</p>
    </div>
    <div class="call">
      <div class="sns"><a href="#" aria-label="블로그">B</a><a href="#" aria-label="인스타그램">IG</a></div>
      <h4>상담문의</h4>
      <p><span>본관</span> <b data-info="본관전화">000-0000-0000</b></p>
      <p><span>영통관</span> <b data-info="영통관전화">000-0000-0000</b></p>
    </div>
  </div>
</footer>`;

  const h = document.getElementById("site-header");
  const f = document.getElementById("site-footer");
  if (h) h.outerHTML = header;
  if (f) f.outerHTML = footer;
})();
