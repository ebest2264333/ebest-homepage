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
  const required = { 신청부서: d.dept, 이름: d.name, 학교: d.school, 학년: d.grade, 학부모번호: d.phone, 희망일자: d.date };
  const missing = Object.keys(required).filter((k) => !String(required[k] || '').trim());
  if (missing.length) return json_({ ok: false, error: '빠진 항목: ' + missing.join(', ') });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(TAB.APPLY) || ss.insertSheet(TAB.APPLY);
    const row = [
      new Date(),
      clean(d.dept, 10),
      clean(d.name, 30),
      clean(d.school, 40),
      clean(d.grade, 5),
      clean(d.phone, 20),
      clean(d.schoolGrade, 20),
      clean(d.mockGrade, 20),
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
  const [, dept, name, school, grade, phone, , , date, time] = row;
  MailApp.sendEmail({
    to,
    subject: `[이베스트] 레벨테스트 신청 - ${name} (${dept})`,
    body: `새 레벨테스트 신청이 들어왔습니다.\n\n부서: ${dept}\n이름: ${name}\n학교/학년: ${school} ${grade}학년\n학부모 번호: ${phone}\n희망 일자: ${date}\n희망 시간: ${time}\n\n자세한 내용은 구글 시트 '${TAB.APPLY}' 탭에서 확인하세요.\n${ss.getUrl()}`,
  });
}

/* =========================================================
   처음 한 번만 실행: 탭과 머리글, 예시 내용을 만들어 줍니다.
   (이미 있는 탭은 건드리지 않습니다)
   ========================================================= */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  makeTab_(ss, TAB.INFO, ['항목', '값', '설명'], [
    ['고등관전화', '000-0000-0000', ''],
    ['초중등관전화', '000-0000-0000', ''],
    ['대표자', '000', ''],
    ['주소', '학원 주소를 입력하세요', ''],
    ['이메일', 'example@email.com', '홈페이지 맨 아래에 보이는 메일'],
    ['사업자등록번호', '000-00-00000', ''],
    ['팝업표시', '예', '예 / 아니오 — 홈페이지 첫 화면에 학원일정 달력을 띄울지'],
    ['신청알림메일', '', '레벨테스트 신청 알림을 받을 메일 (홈페이지에는 보이지 않음)'],
  ]);

  makeTab_(ss, TAB.SCHEDULE, ['날짜', '구분', '내용'], [
    [new Date(2026, 11, 5), '고등', '주말보강'],
    [new Date(2026, 11, 14), '고등', '레벨테스트(예비고1)'],
    [new Date(2026, 11, 17), '일반', '고3 1차 개강'],
    [new Date(2026, 11, 21), '중등', '레벨테스트(초등,예비중1,2)'],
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
    ['정규반', 1, '1. 세분화된 레벨별 수업', '요일별 레벨 6개, 총 12개 반 운영\n상위반은 소수 정예로 집중 관리\n자체 제작 교재로 반마다 다른 학습 목표 설정', '', '예'],
    ['정규반', 2, '2. 전국연합 학력평가 기출문제와 사설 기출문제까지', '모든 지문을 다루며 출제 유형에 완벽히 대비', '', '예'],
    ['정규반', 3, '3. 완벽한 면학 분위기', '엄격한 수업 규칙으로 진지한 학습 환경 조성', '', '예'],
    ['정규반', 4, '4. 전문적인 강사진', '영어 전공자 및 경력 강사진의 수업', '', '예'],
    ['정규반', 5, '5. 담당 조교진의 소수 정예 관리', '클리닉 결과 개별 피드백 제공\n성취도 미달 시 보강 등 팔로우업 관리', '', '예'],
    ['정규반', 6, '6. 확실한 단원별 평가 + 연 2회 Level Test', '레벨별 자체 제작 퀴즈로 성취도 확인\n부족한 부분을 보완', '', '예'],
    ['내신반', 1, '1. 레벨별 · 학교별 맞춤 관리 시스템', '확실한 내신 분석과 경향에 맞는 전문 수업\n이베스트만의 내신 자료 제공', '', '예'],
    ['내신반', 2, '2. 2회의 미니 모의고사 (동형 모의고사)', '학교별 출제 유형에 맞춘 자체 제작 시험으로 중간 평가', '', '예'],
    ['내신반', 3, '3. 2회의 주말 보강 수업', '클리닉이 아닌 정규 수업 진행\n점수 미달 학생 집중 케어', '', '예'],
    ['성적관리', 1, '# 학교별 내신 완벽 대응', '', '', '예'],
    ['성적관리', 2, '# 입시 컨설팅', '', '', '예'],
    ['성적관리', 3, '# 학습 분위기', '', '', '예'],
    ['성적관리', 4, '# 학교별 내신 정밀 분석 SYSTEM', '', '', '예'],
    ['성적관리', 5, '# 학생관리의 디테일', '', '', '예'],
    ['성적관리', 6, '# 2026 역시 이베스트!', '', '', '예'],
  ];
  makeTab_(ss, TAB.CARDS, ['섹션', '순서', '제목', '설명 (줄바꿈하면 항목이 나뉨)', '사진 (구글 드라이브 공유 링크)', '표시'], cardRows);
  const cards = ss.getSheetByName(TAB.CARDS);
  cards.getRange('A2:A').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['메인슬라이드', '정규반', '내신반', '성적관리'], true).build()
  );
  cards.getRange('F2:F').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['예', '아니오'], true).build()
  );
  cards.getRange('D2:D').setWrap(true);
  cards.setColumnWidth(3, 280).setColumnWidth(4, 360).setColumnWidth(5, 260);

  makeTab_(ss, TAB.APPLY, ['접수일시', '신청부서', '이름', '학교', '학년', '학부모번호', '내신등급', '모의고사등급', '희망일자', '희망시간', '처리상태'], []);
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
