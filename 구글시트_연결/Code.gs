/**
 * 이베스트 홈페이지 ↔ 구글 시트 연결 스크립트
 *
 * 하는 일
 *  1) 홈페이지가 열릴 때: '기본정보', '학원일정', '카드' 탭 내용을 홈페이지로 보내줍니다.
 *  2) 레벨테스트 신청이 들어오면: '레벨테스트신청' 탭에 한 줄씩 저장하고, 알림 메일을 보냅니다.
 *
 * ※ '레벨테스트신청' 탭(학생·학부모 개인정보)은 홈페이지로 절대 내보내지 않습니다.
 * 설치 방법은 같은 폴더의 '설정방법.md'를 보세요.
 */

const TAB = {
  INFO: '기본정보',
  SCHEDULE: '학원일정',
  CARDS: '카드',
  APPLY: '레벨테스트신청',
};

// 홈페이지로 내보내지 않을 '기본정보' 항목 (개인 메일 주소 등)
const PRIVATE_KEYS = ['신청알림메일'];

/* =========================================================
   홈페이지 → 시트 내용 읽기
   ========================================================= */
function doGet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = ss.getSpreadsheetTimeZone();

  // 기본정보: 항목 | 값
  const info = {};
  rows_(ss, TAB.INFO).forEach(([key, value]) => {
    key = String(key).trim();
    if (key && !PRIVATE_KEYS.includes(key)) info[key] = String(value).trim();
  });

  // 학원일정: 날짜 | 구분 | 내용
  const schedule = rows_(ss, TAB.SCHEDULE)
    .filter((r) => r[0] && r[2])
    .map(([date, type, text]) => ({
      date: date instanceof Date ? Utilities.formatDate(date, tz, 'yyyy-MM-dd') : String(date).trim(),
      type: String(type).trim(),
      text: String(text).trim(),
    }));

  // 카드: 섹션 | 순서 | 제목 | 설명 | 사진 | 표시
  const cards = rows_(ss, TAB.CARDS)
    .filter((r) => r[0] && String(r[5]).trim() !== '아니오')
    .map(([section, order, title, desc, photo]) => ({
      section: String(section).trim(),
      order: Number(order) || 999,
      title: String(title).trim(),
      desc: String(desc).trim(),
      photo: photoUrl_(photo),
    }))
    .sort((a, b) => a.order - b.order);

  return json_({ ok: true, info, schedule, cards });
}

/* =========================================================
   홈페이지 → 레벨테스트 신청 저장
   ========================================================= */
function doPost(e) {
  let d;
  try {
    d = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: '잘못된 요청입니다.' });
  }

  // 자동 등록 프로그램(스팸) 차단용 숨은 칸: 사람은 비워 둡니다.
  if (d.website) return json_({ ok: true });

  const clean = (v, max) => String(v || '').replace(/^[=+\-@]/, "'$&").slice(0, max || 100).trim();
  const required = { 신청지점: d.branch, 신청부서: d.dept, 이름: d.name, 학교: d.school, 학년: d.grade, 학부모번호: d.phone, 희망일자: d.date };
  const missing = Object.keys(required).filter((k) => !String(required[k] || '').trim());
  if (missing.length) return json_({ ok: false, error: '빠진 항목: ' + missing.join(', ') });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(TAB.APPLY) || ss.insertSheet(TAB.APPLY);
    const row = [
      new Date(),
      clean(d.branch, 10),
      clean(d.dept, 10),
      clean(d.name, 30),
      clean(d.school, 40),
      clean(d.grade, 5),
      clean(d.phone, 20),
      clean(d.history, 200),
      clean(d.date, 20),
      clean([].concat(d.time || []).join(', '), 200),
      '접수',
    ];
    sheet.appendRow(row);
    notify_(ss, row);
  } finally {
    lock.releaseLock();
  }
  return json_({ ok: true });
}

/* 신청이 들어오면 '기본정보' 탭의 '신청알림메일' 주소로 알림 */
function notify_(ss, row) {
  const to = rows_(ss, TAB.INFO).filter((r) => String(r[0]).trim() === '신청알림메일').map((r) => String(r[1]).trim())[0];
  if (!to) return;
  const [, branch, dept, name, school, grade, phone, , date, time] = row;
  MailApp.sendEmail({
    to,
    subject: `[이베스트] 레벨테스트 신청 - ${name} (${branch} ${dept})`,
    body: `새 레벨테스트 신청이 들어왔습니다.\n\n지점: ${branch} / 부서: ${dept}\n이름: ${name}\n학교/학년: ${school} ${grade}학년\n학부모 번호: ${phone}\n희망 일자: ${date}\n희망 시간: ${time}\n\n자세한 내용은 구글 시트 '${TAB.APPLY}' 탭에서 확인하세요.\n${ss.getUrl()}`,
  });
}

/* =========================================================
   처음 한 번만 실행: 탭과 머리글, 예시 내용을 만들어 줍니다.
   (이미 있는 탭은 건드리지 않습니다)
   ========================================================= */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  makeTab_(ss, TAB.INFO, ['항목', '값', '설명'], [
    ['본관전화', '000-0000-0000', ''],
    ['영통관전화', '000-0000-0000', ''],
    ['대표자', '000', ''],
    ['본관주소', '본관 주소를 입력하세요', ''],
    ['영통관주소', '영통관 주소를 입력하세요', ''],
    ['이메일', 'example@email.com', '홈페이지 맨 아래에 보이는 메일'],
    ['사업자등록번호', '000-00-00000', ''],
    ['팝업표시', '예', '예 / 아니오 — 홈페이지 첫 화면에 학원일정 달력을 띄울지'],
    ['신청알림메일', '', '레벨테스트 신청 알림을 받을 메일 (홈페이지에는 보이지 않음)'],
  ]);

  makeTab_(ss, TAB.SCHEDULE, ['날짜', '구분', '내용'], [
    [new Date(2026, 11, 7), '초등', '12월 레벨테스트 주간'],
    [new Date(2026, 11, 14), '중등', '중등 기말고사 대비 특강'],
    [new Date(2026, 11, 19), '일반', '달러 파티'],
    [new Date(2026, 11, 24), '일반', '월간 리포트 발송'],
    [new Date(2026, 11, 28), '휴원', '학원 겨울방학(휴원)'],
  ]);
  const sch = ss.getSheetByName(TAB.SCHEDULE);
  sch.getRange('A2:A').setNumberFormat('yyyy-mm-dd');
  sch.getRange('B2:B').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['고등', '중등', '초등', '휴원', '일반'], true).build()
  );

  const cardRows = [
    ['메인슬라이드', 1, '', '', '', '예'],
    ['메인슬라이드', 2, '', '', '', '예'],
    ['메인슬라이드', 3, '', '', '', '예'],
    ['초등부', 1, '1. 레벨별 소수 정예 수업', '입학 레벨 테스트로 정확한 반 배정\n한 반 소수 인원으로 한 명 한 명 꼼꼼하게', '', '예'],
    ['초등부', 2, '2. PYP 탐구형 영어', '주제를 탐구하며 영어로 생각하고 말하는 수업\n교과 지식과 영어를 함께 키우는 커리큘럼', '', '예'],
    ['초등부', 3, '3. 리딩 · 라이팅 통합 수업', '읽은 내용을 바로 글로 정리하는 연계 학습\n단계별 라이팅 첨삭과 다시 쓰기', '', '예'],
    ['초등부', 4, '4. 전문 강사진', '영어 교육 경력의 담임 선생님\n정기 강사 회의로 수업 질 관리', '', '예'],
    ['초등부', 5, '5. 매일 단어 테스트 · 재시험 관리', '수업마다 단어 테스트로 어휘 기초 다지기\n통과할 때까지 재시험으로 끝까지 관리', '', '예'],
    ['초등부', 6, '6. 정기 레벨 테스트', '정기 평가로 실력 변화를 확인\n결과에 따라 반과 학습 목표 조정', '', '예'],
    ['중등부', 1, '1. 학교별 내신 대비', '학교 교과서와 기출 경향에 맞춘 시험 대비\n시험 기간 집중 관리', '', '예'],
    ['중등부', 2, '2. 문법 · 구문 체계 완성', '중학 필수 문법을 단계별로 정리\n긴 문장도 정확하게 읽는 구문 독해', '', '예'],
    ['중등부', 3, '3. 서술형 · 라이팅 대비', '서술형 문제에 강한 문장 쓰기 훈련\n라이팅 포트폴리오로 쓰기 실력 기록', '', '예'],
    ['학습관리', 1, '# 월간 학습 리포트', '매달 출결 · 과제 · 테스트 결과를 정리해 학부모님께 보내 드립니다.', '', '예'],
    ['학습관리', 2, '# 이베스트 달러 보상 제도', '열심히 한 만큼 모으는 학원 화폐, 달러 파티로 즐겁게 동기부여!', '', '예'],
    ['학습관리', 3, '# 라이팅 포트폴리오', '첨삭받고 다시 쓴 글을 모아 성장 과정을 한눈에 확인합니다.', '', '예'],
    ['학습관리', 4, '# 정기 학부모 상담', '', '', '예'],
    ['학습관리', 5, '# 학습 분위기', '', '', '예'],
    ['학습관리', 6, '# 학원 행사', '', '', '예'],
  ];
  makeTab_(ss, TAB.CARDS, ['섹션', '순서', '제목', '설명 (줄바꿈하면 항목이 나뉨)', '사진 (구글 드라이브 공유 링크)', '표시'], cardRows);
  const cards = ss.getSheetByName(TAB.CARDS);
  cards.getRange('A2:A').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['메인슬라이드', '초등부', '중등부', '학습관리'], true).build()
  );
  cards.getRange('F2:F').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['예', '아니오'], true).build()
  );
  cards.getRange('D2:D').setWrap(true);
  cards.setColumnWidth(3, 280).setColumnWidth(4, 360).setColumnWidth(5, 260);

  makeTab_(ss, TAB.APPLY, ['접수일시', '신청지점', '신청부서', '이름', '학교', '학년', '학부모번호', '영어학습경험', '희망일자', '희망시간', '처리상태'], []);
  ss.getSheetByName(TAB.APPLY).getRange('K2:K').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['접수', '연락완료', '테스트완료', '취소'], true).build()
  );

  const first = ss.getSheets()[0];
  if (first.getName().match(/^(Sheet|시트)\d+$/) && first.getLastRow() === 0) ss.deleteSheet(first);
}

/* ---------------- 도우미 함수 ---------------- */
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

/* 구글 드라이브 공유 링크 → 홈페이지에서 바로 보이는 이미지 주소로 변환 */
function photoUrl_(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  const m = s.match(/\/d\/([\w-]{20,})/) || s.match(/[?&]id=([\w-]{20,})/);
  return m ? 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w1600' : s;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
