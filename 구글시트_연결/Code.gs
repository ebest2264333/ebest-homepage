/**
 * 이베스트 홈페이지 ↔ 구글 시트 연결 스크립트 (관리자 사이트 포함 버전)
 *
 * 하는 일
 *  1) 홈페이지가 열릴 때: 기본정보·학원일정·문구·사진·게시글을 홈페이지로 보내 줍니다.
 *  2) 레벨테스트 신청이 들어오면: '레벨테스트신청' 탭에 저장하고 알림 메일을 보냅니다.
 *  3) 관리자 사이트(admin.html)에서 구글 로그인한 관리자만 글자·사진·게시글·일정을 고칠 수 있습니다.
 *
 * ※ 레벨테스트신청(개인정보)과 관리자 목록은 홈페이지로 절대 내보내지 않습니다.
 * ※ 이 시트의 탭은 직접 고치지 않아도 됩니다. 모든 수정은 관리자 사이트에서 합니다.
 * 설치·업데이트 방법은 같은 폴더의 '설정방법.md'를 보세요.
 */

/* ★ 관리자 구글 로그인용 클라이언트 ID (설정방법 '관리자 로그인 켜기'에서 받은 값) ★ */
const GOOGLE_CLIENT_ID = '4197840181-mncdclihclall3esgc4uofdn2mo7l14t.apps.googleusercontent.com';

const TAB = {
  INFO: '기본정보',
  SCHEDULE: '학원일정',
  TEXTS: '문구',
  PHOTOS: '사진',
  POSTS: '게시글',
  CARDS: '카드',
  CATS: '카테고리',
  APPLY: '레벨테스트신청',
  ADMINS: '관리자',
};

// 홈페이지로 내보내지 않을 '기본정보' 항목
const PRIVATE_KEYS = ['신청알림메일'];
const APPLY_STATUS = ['접수', '연락완료', '테스트완료', '취소'];
const SESSION_HOURS = 6;

/* 대시보드(학사일정) 연동 */
const DASH_DB = 'https://ebest-b41ce-default-rtdb.asia-southeast1.firebasedatabase.app';
const DASH_CODE = 'icon-3s3t5o2u6q1e2nux6r1y1l3w';
const DASH_ACADEMY = 'ebest';
const DASH_SRC = '대시보드';
const DASH_DEFAULT_CATS = ['시험', '보강', '휴원', '방학', '행사', '기타'];

/* =========================================================
   홈페이지 → 내용 읽기 (누구나)
   ========================================================= */
function doGet() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('public');
  if (hit) return text_(hit);
  const body = JSON.stringify(publicData_());
  if (body.length < 90000) cache.put('public', body, 300);
  return text_(body);
}

function publicData_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const info = readInfo_(ss);
  PRIVATE_KEYS.forEach((k) => delete info[k]);
  const texts = {};
  rows_(ss, TAB.TEXTS).forEach((r) => { if (String(r[0]).trim()) texts[String(r[0]).trim()] = String(r[1]); });
  const photos = {};
  rows_(ss, TAB.PHOTOS).forEach((r) => { if (String(r[0]).trim() && String(r[1]).trim()) photos[String(r[0]).trim()] = String(r[1]).trim(); });
  const posts = readPosts_(ss).filter((p) => p.show);
  const allCards = readCards_(ss);
  const cards = allCards.filter((c) => c.show && c.title);
  // 시트에서 관리 중인 섹션 (카드를 모두 지운 섹션도 포함 → 홈페이지 기본 카드로 돌아가지 않게)
  const cardSections = allCards.map((c) => c.section).filter((v, i, a) => a.indexOf(v) === i);
  return { ok: true, info, schedule: readSchedule_(ss), texts, photos, posts, cards, cardSections, categories: readCats_(ss) };
}

/* =========================================================
   POST: 레벨테스트 신청(누구나) / 관리자 기능(로그인 필요)
   ========================================================= */
function doPost(e) {
  let d;
  try {
    d = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: '잘못된 요청입니다.' });
  }
  try {
    if (!d.action || d.action === 'apply') return json_(apply_(d));
    if (d.action === 'login') return json_(login_(d.idToken));
    // 대시보드에서 학사일정이 바뀌었다는 신호 (내용은 오지 않고, 여기서 대시보드를 직접 다시 읽음)
    if (d.action === 'dashSync') { const r = syncDashboard_(); return json_({ ok: !!r.ok }); }

    const me = session_(d.token);
    if (!me) return json_({ ok: false, error: '로그인이 필요합니다.', relogin: true });

    // 읽기만 하는 요청은 기다리지 않고 바로 처리 (저장 요청만 차례대로)
    if (d.action === 'adminData') return json_(adminAction_(d, me));
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const out = adminAction_(d, me);
      if (d.action !== 'adminData') CacheService.getScriptCache().remove('public');
      return json_(out);
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function adminAction_(d, me) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  switch (d.action) {
    case 'adminData': {
      const hit = CacheService.getScriptCache().get('public'); // 홈페이지용으로 이미 만들어 둔 내용이 있으면 다시 읽지 않음
      const out = hit ? JSON.parse(hit) : publicData_();
      out.info = readInfo_(ss);
      out.posts = readPosts_(ss);
      out.cards = readCards_(ss);
      out.dashCats = dashCats_();
      out.applications = readApplications_(ss);
      out.me = me;
      if (me.role === '원장') out.admins = readAdmins_(ss);
      return out;
    }
    case 'saveTexts': {
      const items = d.texts || {};
      Object.keys(items).forEach((key) => {
        const it = items[key] || {};
        upsert_(ss, TAB.TEXTS, key, it.html ? [key, cell_(it.html), it.page || '', cell_(it.orig || ''), me.email, new Date()] : null);
      });
      return { ok: true };
    }
    case 'saveInfo': {
      const info = d.info || {};
      Object.keys(info).forEach((key) => {
        upsert_(ss, TAB.INFO, key, [key, cell_(info[key]), infoNote_(ss, key)]);
      });
      if ('일정제외구분' in info || '대시보드연동' in info) {
        let sync = null;
        try { sync = syncDashboardCore_(ss); } catch (err) { sync = { ok: false, error: String(err.message || err) }; }
        return { ok: true, sync, schedule: readSchedule_(ss) };
      }
      return { ok: true };
    }
    case 'uploadImage': {
      const url = saveImage_(d.dataUrl, d.name || 'image');
      if (d.key) upsert_(ss, TAB.PHOTOS, d.key, [d.key, url, d.page || '', d.label || '', me.email, new Date()]);
      return { ok: true, url };
    }
    case 'removePhoto': {
      if (d.key) upsert_(ss, TAB.PHOTOS, d.key, null);
      return { ok: true };
    }
    case 'saveSchedule': {
      const list = (d.schedule || []).filter((x) => x && x.date && x.text && x.src !== DASH_SRC);
      const dash = readSchedule_(ss).filter((x) => x.src === DASH_SRC).map((x) => [x.date, x.type, cell_(x.text), DASH_SRC]);
      const all = list.map((x) => [String(x.date).slice(0, 10), x.type || '일반', cell_(x.text), '']).concat(dash)
        .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      writeSchedule_(ss, all);
      return { ok: true };
    }
    case 'syncDashboard': {
      const r = syncDashboardCore_(ss);
      return { ok: true, sync: r, schedule: readSchedule_(ss), dashCats: dashCats_() };
    }
    case 'savePost': {
      const p = d.post || {};
      if (!String(p.title || '').trim()) return { ok: false, error: '제목을 입력해 주세요.' };
      const id = p.id || ('p' + Date.now().toString(36));
      const old = readPosts_(ss).filter((x) => x.id === id)[0];
      const html = String(p.body || '');
      if (html.length > 49000) return { ok: false, error: '본문이 너무 깁니다. 글을 둘로 나눠 주세요.' };
      upsert_(ss, TAB.POSTS, id, [
        id, p.board || '커리큘럼', cell_(p.category || ''), cell_(p.title), p.thumb || '', cell_(html),
        Number(p.order) || (old ? old.order : nextOrder_(ss)), p.show === false ? '아니오' : '예',
        old ? old.created : new Date(), new Date(),
      ]);
      return { ok: true, id };
    }
    case 'deletePost': {
      upsert_(ss, TAB.POSTS, d.id, null);
      return { ok: true };
    }
    case 'orderPosts': {
      const ids = d.ids || [];
      const sh = sheet_(ss, TAB.POSTS);
      const vals = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [];
      vals.forEach((r, i) => {
        const k = ids.indexOf(String(r[0]));
        if (k >= 0) sh.getRange(i + 2, 7).setValue(k + 1);
      });
      return { ok: true };
    }
    case 'saveCards': {
      const section = String(d.section || '').trim();
      if (!section) return { ok: false, error: '섹션이 없습니다.' };
      const keep = readCardRows_(ss).filter((r) => String(r[0]).trim() !== section);
      let mine = (d.cards || []).filter((c) => String(c.title || '').trim()).map((c, i) => [section, i + 1, cell_(c.title), cell_(c.desc || ''), c.photo || '', c.show === false ? '아니오' : '예']);
      if (!mine.length) mine = [[section, 0, '', '(카드 없음 — 지우지 마세요)', '', '아니오']];
      const sh = sheet_(ss, TAB.CARDS);
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 6).clearContent();
      const all = keep.concat(mine);
      if (all.length) sh.getRange(2, 1, all.length, 6).setValues(all);
      return { ok: true };
    }
    case 'saveCategories': {
      const list = (d.categories || []).map((c) => [String(c.board || '커리큘럼').trim(), cell_(String(c.name || '').trim())]).filter((c) => c[1]);
      const sh = sheet_(ss, TAB.CATS);
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 3).clearContent();
      if (list.length) sh.getRange(2, 1, list.length, 3).setValues(list.map((c, i) => [c[0], c[1], i + 1]));
      // 이름을 바꾼 카테고리는 글도 같이 옮김 { 예전이름: 새이름 }
      const renames = d.renames || {};
      if (Object.keys(renames).length) {
        const ps = sheet_(ss, TAB.POSTS);
        if (ps.getLastRow() > 1) {
          const rng = ps.getRange(2, 3, ps.getLastRow() - 1, 1);
          rng.setValues(rng.getValues().map((r) => [Object.prototype.hasOwnProperty.call(renames, String(r[0]).trim()) ? cell_(renames[String(r[0]).trim()]) : r[0]]));
        }
      }
      return { ok: true };
    }
    case 'updateApplication': {
      const sh = sheet_(ss, TAB.APPLY);
      const row = Number(d.row);
      if (row >= 2 && row <= sh.getLastRow() && APPLY_STATUS.indexOf(d.status) >= 0) sh.getRange(row, 11).setValue(d.status);
      return { ok: true };
    }
    case 'saveAdmins': {
      if (me.role !== '원장') return { ok: false, error: '원장 계정만 관리자 목록을 바꿀 수 있습니다.' };
      const list = (d.admins || [])
        .map((a) => ({ email: String(a.email || '').trim().toLowerCase(), name: String(a.name || '').trim(), role: a.role === '원장' ? '원장' : '관리자' }))
        .filter((a) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email));
      if (!list.some((a) => a.role === '원장')) return { ok: false, error: '원장 계정이 최소 1명은 있어야 합니다.' };
      const sh = sheet_(ss, TAB.ADMINS);
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 3).clearContent();
      sh.getRange(2, 1, list.length, 3).setValues(list.map((a) => [a.email, cell_(a.name), a.role]));
      return { ok: true };
    }
  }
  return { ok: false, error: '알 수 없는 요청입니다.' };
}

/* ---------------- 레벨테스트 신청 ---------------- */
function apply_(d) {
  if (d.website) return { ok: true }; // 스팸 차단용 숨은 칸
  const required = { 신청부서: d.dept, 이름: d.name, 학교: d.school, 학년: d.grade, 학부모번호: d.phone, 희망일자: d.date };
  const missing = Object.keys(required).filter((k) => !String(required[k] || '').trim());
  if (missing.length) return { ok: false, error: '빠진 항목: ' + missing.join(', ') };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const c = (v, max) => cell_(String(v || '').slice(0, max || 100).trim());
    const row = [
      new Date(), c(d.branch || '이베스트', 10), c(d.dept, 10), c(d.name, 30), c(d.school, 40), c(d.grade, 5),
      c(d.phone, 20), c(d.history, 200), c(d.date, 20), c([].concat(d.time || []).join(', '), 200), '접수',
    ];
    sheet_(ss, TAB.APPLY).appendRow(row);
    notify_(ss, row);
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

function notify_(ss, row) {
  const to = readInfo_(ss)['신청알림메일'];
  if (!to) return;
  const [, , dept, name, school, grade, phone, , date, time] = row;
  MailApp.sendEmail({
    to,
    subject: `[이베스트] 레벨테스트 신청 - ${name} (${dept})`,
    body: `새 레벨테스트 신청이 들어왔습니다.\n\n부서: ${dept}\n이름: ${name}\n학교/학년: ${school} ${grade}학년\n학부모 번호: ${phone}\n희망 일자: ${date}\n희망 시간: ${time}\n\n관리자 사이트의 '레벨테스트 신청' 메뉴에서 확인하세요.`,
  });
}

/* ---------------- 관리자 로그인 ---------------- */
function login_(idToken) {
  if (!GOOGLE_CLIENT_ID) return { ok: false, error: '관리자 로그인 설정(GOOGLE_CLIENT_ID)이 아직 안 되어 있습니다.' };
  if (!idToken) return { ok: false, error: '로그인 정보가 없습니다.' };
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return { ok: false, error: '구글 로그인을 확인하지 못했습니다. 다시 시도해 주세요.' };
  const c = JSON.parse(res.getContentText());
  const okIss = c.iss === 'accounts.google.com' || c.iss === 'https://accounts.google.com';
  if (c.aud !== GOOGLE_CLIENT_ID || !okIss || String(c.email_verified) !== 'true' || Number(c.exp) * 1000 < Date.now()) {
    return { ok: false, error: '구글 로그인을 확인하지 못했습니다.' };
  }
  const email = String(c.email).toLowerCase();
  const admin = readAdmins_(SpreadsheetApp.getActiveSpreadsheet()).filter((a) => a.email === email)[0];
  if (!admin) return { ok: false, error: email + ' 계정은 관리자로 등록되어 있지 않습니다. 원장님께 등록을 요청하세요.' };
  const token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  const me = { email, name: admin.name || c.name || email, role: admin.role };
  CacheService.getScriptCache().put('s_' + token, JSON.stringify(me), SESSION_HOURS * 3600);
  return { ok: true, token, me };
}

function session_(token) {
  if (!token || String(token).length < 40) return null;
  const v = CacheService.getScriptCache().get('s_' + token);
  if (!v) return null;
  const me = JSON.parse(v);
  // 그 사이 관리자 목록에서 빠졌으면 바로 막음
  const still = readAdmins_(SpreadsheetApp.getActiveSpreadsheet()).filter((a) => a.email === me.email)[0];
  if (!still) return null;
  me.role = still.role;
  return me;
}

/* ---------------- 사진 저장 (학원 구글 드라이브) ---------------- */
function saveImage_(dataUrl, name) {
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|gif|webp));base64,(.+)$/);
  if (!m) throw new Error('사진 파일만 올릴 수 있습니다.');
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' }[m[1]];
  const blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], String(name).replace(/[^\w가-힣.-]/g, '_').slice(0, 40) + '_' + Date.now() + '.' + ext);
  const file = folder_().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://lh3.googleusercontent.com/d/' + file.getId() + '=w1800';
}

function folder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PHOTO_FOLDER');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* 지워졌으면 새로 만듦 */ }
  }
  const f = DriveApp.createFolder('이베스트 홈페이지 사진');
  props.setProperty('PHOTO_FOLDER', f.getId());
  return f;
}

/* =========================================================
   처음 한 번 + 업데이트할 때 실행: 필요한 탭을 만들어 줍니다.
   (이미 있는 탭과 내용은 건드리지 않습니다)
   ========================================================= */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  makeTab_(ss, TAB.INFO, ['항목', '값', '설명'], [
    ['전화', '031-226-4333', ''],
    ['대표자', '000', ''],
    ['주소', '효행로 1076-8 9층 이베스트', ''],
    ['이메일', 'example@email.com', '홈페이지 맨 아래에 보이는 메일'],
    ['사업자등록번호', '000-00-00000', ''],
    ['홍보영상', '', '첫 화면 영상 — 유튜브 주소 (비우면 영상 칸이 안 보임)'],
    ['팝업표시', '예', '예 / 아니오 — 첫 화면에 학원일정 달력을 띄울지'],
    ['신청알림메일', '', '레벨테스트 신청 알림을 받을 메일 (홈페이지에는 보이지 않음)'],
  ]);
  const infoDefaults = { 홍보영상: ['', ''], 팝업표시: ['예', ''], 신청알림메일: ['', ''],
    대시보드연동: ['예', '예 / 아니오 — 대시보드 학사일정을 홈페이지 달력에 자동으로 넣을지'],
    일정제외구분: ['시험', '홈페이지에 안 보일 대시보드 일정 구분 (관리 사이트에서 체크)'] };
  Object.keys(infoDefaults).forEach((k) => {
    if (!(k in readInfo_(ss))) upsert_(ss, TAB.INFO, k, [k, infoDefaults[k][0], infoDefaults[k][1]]);
  });

  makeTab_(ss, TAB.SCHEDULE, ['날짜', '구분', '내용', '출처'], [
    ['2026-12-07', '초등', '12월 레벨테스트 주간'],
    ['2026-12-14', '중등', '중등 기말고사 대비 특강'],
    ['2026-12-19', '일반', '달러 파티'],
    ['2026-12-24', '일반', '월간 리포트 발송'],
    ['2026-12-28', '휴원', '학원 겨울방학(휴원)'],
  ]);
  makeTab_(ss, TAB.TEXTS, ['키 (자동)', '바뀐 문구', '페이지', '원래 문구', '수정한 사람', '수정일'], []);
  makeTab_(ss, TAB.PHOTOS, ['키 (자동)', '사진 주소', '페이지', '자리 이름', '수정한 사람', '수정일'], []);
  makeTab_(ss, TAB.POSTS, ['ID', '게시판', '카테고리', '제목', '썸네일', '본문', '순서', '표시', '작성일', '수정일'], defaultPosts_());
  makeTab_(ss, TAB.CATS, ['게시판', '카테고리', '순서'], [['커리큘럼', '초등부', 1], ['커리큘럼', '중등부', 2], ['커리큘럼', '레벨 안내', 3]]);
  makeTab_(ss, TAB.CARDS, ['섹션', '순서', '제목', '설명 (줄바꿈하면 항목이 나뉨)', '사진', '표시'], []);
  // 예전 기본 문구(정기 레벨 테스트)를 NELT 안내로 바꿈
  const cardSh = ss.getSheetByName(TAB.CARDS);
  if (cardSh && cardSh.getLastRow() > 1) {
    const cv = cardSh.getRange(2, 1, cardSh.getLastRow() - 1, 4).getValues();
    cv.forEach((r, i) => {
      if (String(r[0]).trim() === '초등부' && String(r[2]).trim() === '6. 정기 레벨 테스트') {
        cardSh.getRange(i + 2, 3, 1, 2).setValues([['6. NELT 정기 레벨테스트 (연 2회)', '연 2회 NELT 정기 평가로 실력 변화를 확인\n결과에 따라 반과 학습 목표 조정']]);
      }
    });
  }
  makeTab_(ss, TAB.APPLY, ['접수일시', '신청지점', '신청부서', '이름', '학교', '학년', '학부모번호', '영어학습경험', '희망일자', '희망시간', '처리상태'], []);
  makeTab_(ss, TAB.ADMINS, ['이메일', '이름', '권한 (원장/관리자)'], [[Session.getEffectiveUser().getEmail().toLowerCase(), '원장', '원장']]);
  folder_();
  // 대시보드 일정 10분마다 맞추기
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'syncDashboard')) {
    ScriptApp.newTrigger('syncDashboard').timeBased().everyMinutes(10).create();
  }
  try { syncDashboardCore_(ss); } catch (err) { Logger.log('대시보드 일정 연동 실패: ' + err); }
  CacheService.getScriptCache().remove('public');

  const first = ss.getSheets()[0];
  if (first.getName().match(/^(Sheet|시트)\d+$/) && first.getLastRow() === 0) ss.deleteSheet(first);
}

function defaultPosts_() {
  const now = new Date();
  return [
    ['p-elem', '커리큘럼', '초등부', '초등부 수업안내', '', '<h2>초등부 수업안내</h2><p>파닉스부터 리딩까지, 아이의 수준에 맞춘 단계별 수업을 진행합니다. (임시 내용)</p><ul><li>원서 읽기와 영어 일기로 표현력 키우기</li><li>매일 단어 테스트와 숙제 확인</li><li>주 3회 / 회당 90분 (임시)</li></ul>', 1, '예', now, now],
    ['p-mid', '커리큘럼', '중등부', '중등부 수업안내', '', '<h2>중등부 수업안내</h2><p>학교별 내신 대비와 문법·구문 독해를 함께 잡습니다. (임시 내용)</p><ul><li>교과서·부교재 분석 내신 대비</li><li>서술형 대비 쓰기 훈련</li><li>주 3회 / 회당 120분 (임시)</li></ul>', 2, '예', now, now],
    ['p-level', '커리큘럼', '레벨 안내', '이베스트 레벨 안내', '', '<h2>이베스트 레벨 안내</h2><p>입학 레벨테스트 결과에 따라 반이 배정되고, 연 2회 NELT 정기 레벨테스트로 실력 변화를 확인합니다. (임시 내용)</p><table><thead><tr><th>단계</th><th>대상</th><th>주요 내용</th></tr></thead><tbody><tr><td><strong>Starter</strong></td><td>초1~2</td><td>알파벳·파닉스, 기초 단어</td></tr><tr><td><strong>Basic</strong></td><td>초2~4</td><td>기초 리딩, 문장 만들기</td></tr><tr><td><strong>Intermediate</strong></td><td>초4~6</td><td>원서 리딩, 기초 문법, 영어 일기</td></tr><tr><td><strong>Advanced</strong></td><td>초6~중1</td><td>구문 독해, 문법 심화</td></tr><tr><td><strong>Middle</strong></td><td>중1~3</td><td>내신 대비, 서술형, 수능형 독해 기초</td></tr></tbody></table>', 3, '예', now, now],
  ];
}

/* =========================================================
   대시보드(학사일정) → 홈페이지 학원일정 자동 연동
   - 대시보드에서 일정을 저장하면 신호(dashSync)가 와서 바로 다시 읽고, 10분마다 한 번 더 맞춥니다.
   - 이베스트·공통 일정만 가져오고, 관리 사이트에서 체크한 구분(기본: 시험)은 뺍니다.
   - 대시보드에서 온 줄은 '학원일정' 탭 '출처' 칸에 '대시보드'라고 적히며, 관리 사이트에서 직접 넣은 일정은 그대로 둡니다.
   ========================================================= */
function syncDashboard() { // 트리거·직접 실행용
  return syncDashboard_();
}

function syncDashboard_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return { ok: false, error: '잠시 후 다시 시도해 주세요.' };
  try {
    return syncDashboardCore_(SpreadsheetApp.getActiveSpreadsheet());
  } finally {
    lock.releaseLock();
  }
}

function dashFetch_(path) {
  const url = DASH_DB + '/academies/' + encodeURIComponent(DASH_CODE) + '/shared/' + path + '.json';
  let res = null;
  try {
    res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  } catch (e) { res = null; }
  if (!res || res.getResponseCode() >= 400) res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() >= 400) throw new Error('대시보드 일정을 읽지 못했습니다 (' + res.getResponseCode() + ')');
  return JSON.parse(res.getContentText() || 'null');
}

function dashSkip_(info) {
  const v = Object.prototype.hasOwnProperty.call(info, '일정제외구분') ? info['일정제외구분'] : '시험';
  return String(v || '').split(/[,，\n]/).map((s) => s.trim()).filter(Boolean);
}

function dashCats_() {
  try {
    const v = JSON.parse(PropertiesService.getScriptProperties().getProperty('DASH_CATS') || 'null');
    if (Array.isArray(v) && v.length) return v;
  } catch (e) { /* 무시 */ }
  return DASH_DEFAULT_CATS.slice();
}

/* 'YYYY-MM-DD' 시작~끝 날짜를 하루씩 펼침 (최대 62일) */
function dashDays_(start, end) {
  const s = String(start || '').slice(0, 10), e = String(end || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e) || e <= s) return [s];
  const out = [];
  const d = new Date(s + 'T00:00:00Z');
  for (let i = 0; i < 62; i++) {
    const iso = d.toISOString().slice(0, 10);
    if (iso > e) break;
    out.push(iso);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function syncDashboardCore_(ss) {
  const info = readInfo_(ss);
  if (String(info['대시보드연동'] || '예').trim() === '아니오') return { ok: true, skipped: true };
  const raw = dashFetch_('calendar');
  const tomb = dashFetch_('calendarTombstones') || {};
  const list = (Array.isArray(raw) ? raw : Object.keys(raw || {}).map((k) => raw[k]))
    .filter((ev) => ev && ev.start && tomb[String(ev.id)] == null);

  // 대시보드에 있는 구분 목록을 기억 (관리 사이트 체크 칸에 쓰임)
  const cats = DASH_DEFAULT_CATS.slice();
  list.forEach((ev) => { const c = String(ev.cat || '기타').trim(); if (c && cats.indexOf(c) < 0) cats.push(c); });
  PropertiesService.getScriptProperties().setProperty('DASH_CATS', JSON.stringify(cats));

  const skip = dashSkip_(info);
  const rows = [];
  list.forEach((ev) => {
    if (ev.a !== 'all' && ev.a !== DASH_ACADEMY) return; // 아이콘 학원 일정은 가져오지 않음
    const cat = String(ev.cat || '기타').trim();
    if (skip.indexOf(cat) >= 0) return;
    const title = String(ev.title || '').trim();
    if (!title) return;
    const type = (cat === '휴원' || cat === '방학') ? '휴원' : (['초등', '중등', '고등'].indexOf(ev.dept) >= 0 ? ev.dept : '일반');
    dashDays_(ev.start, ev.end).forEach((day) => rows.push([day, type, cell_(title), DASH_SRC]));
  });

  const manual = readSchedule_(ss).filter((x) => x.src !== DASH_SRC).map((x) => [x.date, x.type, cell_(x.text), '']);
  const all = manual.concat(rows).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const before = JSON.stringify(readSchedule_(ss).map((x) => [x.date, x.type, x.text, x.src]).sort());
  const after = JSON.stringify(all.map((r) => [r[0], r[1], String(r[2]).replace(/^'/, ''), r[3]]).sort());
  if (before !== after) {
    writeSchedule_(ss, all);
    CacheService.getScriptCache().remove('public');
  }
  return { ok: true, count: rows.length, changed: before !== after };
}

function writeSchedule_(ss, all) {
  const sh = sheet_(ss, TAB.SCHEDULE);
  if (!String(sh.getRange(1, 4).getValue()).trim()) sh.getRange(1, 4).setValue('출처').setFontWeight('bold').setBackground('#17335f').setFontColor('#ffffff');
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(4, sh.getLastColumn())).clearContent();
  if (all.length) {
    sh.getRange(2, 1, all.length, 1).setNumberFormat('@');
    sh.getRange(2, 1, all.length, 4).setValues(all);
  }
}

/* ---------------- 읽기 도우미 ---------------- */
function readInfo_(ss) {
  const info = {};
  rows_(ss, TAB.INFO).forEach((r) => {
    const k = String(r[0]).trim();
    if (k) info[k] = String(r[1]).trim();
  });
  return info;
}

function readSchedule_(ss) {
  const tz = ss.getSpreadsheetTimeZone();
  return rows_(ss, TAB.SCHEDULE)
    .filter((r) => r[0] && r[2])
    .map((r) => ({
      date: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'yyyy-MM-dd') : String(r[0]).trim().slice(0, 10),
      type: String(r[1]).trim() || '일반',
      text: String(r[2]).trim(),
      src: String(r[3] == null ? '' : r[3]).trim(),
    }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

function readPosts_(ss) {
  return rows_(ss, TAB.POSTS)
    .filter((r) => String(r[0]).trim())
    .map((r) => ({
      id: String(r[0]).trim(), board: String(r[1]).trim() || '커리큘럼', category: String(r[2]).trim(), title: String(r[3]), thumb: String(r[4]).trim(),
      body: String(r[5]), order: Number(r[6]) || 999, show: String(r[7]).trim() !== '아니오',
      created: r[8] instanceof Date ? r[8].toISOString() : String(r[8] || ''),
      updated: r[9] instanceof Date ? r[9].toISOString() : String(r[9] || ''),
    }))
    .sort((a, b) => a.order - b.order);
}

function readCardRows_(ss) {
  return rows_(ss, TAB.CARDS).filter((r) => String(r[0]).trim()).map((r) => r.slice(0, 6));
}

function readCards_(ss) {
  return readCardRows_(ss)
    .map((r) => ({ section: String(r[0]).trim(), order: Number(r[1]) || 999, title: String(r[2]), desc: String(r[3]), photo: photoUrl_(r[4]), show: String(r[5]).trim() !== '아니오' }))
    .sort((a, b) => a.order - b.order);
}

function readCats_(ss) {
  return rows_(ss, TAB.CATS)
    .filter((r) => String(r[1]).trim())
    .map((r) => ({ board: String(r[0]).trim() || '커리큘럼', name: String(r[1]).trim(), order: Number(r[2]) || 999 }))
    .sort((a, b) => a.order - b.order);
}

function readApplications_(ss) {
  const sh = ss.getSheetByName(TAB.APPLY);
  if (!sh || sh.getLastRow() < 2) return [];
  const tz = ss.getSpreadsheetTimeZone();
  return sh.getRange(2, 1, sh.getLastRow() - 1, 11).getValues().map((r, i) => ({
    row: i + 2,
    at: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'yyyy-MM-dd HH:mm') : String(r[0]),
    dept: String(r[2]), name: String(r[3]), school: String(r[4]), grade: String(r[5]), phone: String(r[6]),
    history: String(r[7]), date: r[8] instanceof Date ? Utilities.formatDate(r[8], tz, 'yyyy-MM-dd') : String(r[8]),
    time: String(r[9]), status: String(r[10]) || '접수',
  })).reverse();
}

function readAdmins_(ss) {
  return rows_(ss, TAB.ADMINS)
    .map((r) => ({ email: String(r[0]).trim().toLowerCase(), name: String(r[1]).trim(), role: String(r[2]).trim() === '원장' ? '원장' : '관리자' }))
    .filter((a) => a.email);
}

function infoNote_(ss, key) {
  const r = rows_(ss, TAB.INFO).filter((x) => String(x[0]).trim() === key)[0];
  return r ? r[2] : '';
}

function nextOrder_(ss) {
  return readPosts_(ss).reduce((m, p) => Math.max(m, p.order === 999 ? 0 : p.order), 0) + 1;
}

/* ---------------- 시트 도우미 ---------------- */
function sheet_(ss, name) {
  return ss.getSheetByName(name) || (setup(), ss.getSheetByName(name));
}

/* 첫 칸(키)이 같은 줄을 찾아 바꾸거나(row) 지우고(null), 없으면 맨 아래에 추가 */
function upsert_(ss, name, key, row) {
  const sh = sheet_(ss, name);
  const last = sh.getLastRow();
  const keys = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map((r) => String(r[0]).trim()) : [];
  const i = keys.indexOf(String(key).trim());
  if (row === null) {
    if (i >= 0) sh.deleteRow(i + 2);
    return;
  }
  if (i >= 0) sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
  else sh.getRange(last + 1, 1, 1, row.length).setValues([row]);
}

function makeTab_(ss, name, header, data) {
  if (ss.getSheetByName(name)) return;
  const sh = ss.insertSheet(name);
  sh.getRange(1, 1, 1, header.length).setValues([header])
    .setFontWeight('bold').setBackground('#17335f').setFontColor('#ffffff');
  if (data.length) sh.getRange(2, 1, data.length, header.length).setValues(data);
  sh.setFrozenRows(1);
}

function rows_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
}

/* 시트가 글자를 수식으로 착각하지 않게 (=, +, -, @ 로 시작하면 앞에 ' 를 붙임) */
function cell_(v) {
  const s = String(v == null ? '' : v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/* 구글 드라이브 공유 링크 → 홈페이지에서 바로 보이는 이미지 주소로 변환 */
function photoUrl_(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  const m = s.match(/drive\.google\.com\/.*(?:\/d\/|[?&]id=)([\w-]{20,})/);
  return m ? 'https://lh3.googleusercontent.com/d/' + m[1] + '=w1800' : s;
}

function text_(s) {
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON);
}

function json_(obj) {
  return text_(JSON.stringify(obj));
}
