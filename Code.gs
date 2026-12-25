// ========================================
// PIO 4기 챌린지 - 통합 Apps Script
// (이 구글시트에 바인딩됨 - SHEET_ID 지정 불필요)
// ========================================
// 배포 방법:
// 1. 상단 배포 → 새 배포 → 유형: 웹 앱
// 2. 실행 사용자: 나
// 3. 액세스 권한: 모든 사용자
// 4. 배포 후 나온 웹앱 URL을 Claude에게 전달 (index.html에 반영 필요)
// ========================================

var ROOT_FOLDER_NAME = 'PIO 4기 챌린지';
var META_SHEET_NAME  = 'PIO4기_사진_메타데이터';
var FORM_SHEET_NAME     = '폼 응답'; // 인증 기록 탭 이름
var PARTNERS_SHEET_NAME = '짝꿍';    // 참여자/짝꿍 탭 이름

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var action = data.action || 'upload';
    if (action === 'upload') return uploadPhoto(data);
    if (action === 'list')   return listPhotos(data);
    if (action === 'delete') return deletePhoto(data);
    if (action === 'listParticipants') return listParticipants(data);
    if (action === 'saveParticipants') return saveParticipants(data);
    if (action === 'submitCert')       return submitCert(data);
    if (action === 'adminSetCert')     return adminSetCert(data);
    if (action === 'performBlackKnight') return performBlackKnight(data);
    if (action === 'cancelBlackKnight')  return cancelBlackKnight(data);
  } catch (err) {
    return json({ success: false, error: err.toString() });
  }
}

function doGet(e) { return json({ status: 'ok' }); }

// ========================================
// 사진 저장 (Google Drive)
// ========================================

function getRootFolder() {
  var iter = DriveApp.getFoldersByName(ROOT_FOLDER_NAME);
  return iter.hasNext() ? iter.next() : DriveApp.createFolder(ROOT_FOLDER_NAME);
}

function getMetaSheet() {
  var root  = getRootFolder();
  var files = root.getFilesByName(META_SHEET_NAME);
  var ss;
  if (files.hasNext()) {
    ss = SpreadsheetApp.open(files.next());
  } else {
    ss = SpreadsheetApp.create(META_SHEET_NAME);
    var file = DriveApp.getFileById(ss.getId());
    root.addFile(file);
    DriveApp.getRootFolder().removeFile(file);
    var sheet = ss.getActiveSheet();
    sheet.appendRow(['이름','날짜','파일ID','파일명','업로드시간']);
    sheet.getRange('B:B').setNumberFormat('@');
  }
  return ss.getActiveSheet();
}

function normDate(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return val.getFullYear() + '/' + (val.getMonth()+1) + '/' + val.getDate();
  }
  var s = String(val).trim();
  if (s.indexOf(' ') > 0 && s.indexOf('/') < 0) {
    try {
      var d = new Date(s);
      if (!isNaN(d.getTime())) {
        return d.getFullYear() + '/' + (d.getMonth()+1) + '/' + d.getDate();
      }
    } catch(e) {}
  }
  return s;
}

function uploadPhoto(data) {
  var name     = data.name     || '미지정';
  var date     = data.date     || '미지정';
  var b64      = data.photo;
  var filename = data.filename || ('photo_' + Date.now() + '.jpg');
  var mimeType = data.mimeType || 'image/jpeg';

  var root      = getRootFolder();
  var personDir = getOrCreateFolder(root, name);
  var dateDir   = getOrCreateFolder(personDir, date);

  var bytes = Utilities.base64Decode(b64);
  var blob  = Utilities.newBlob(bytes, mimeType, filename);
  var file  = dateDir.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  saveMetadata(name, date, file.getId(), filename);

  return json({
    success: true,
    id:      file.getId(),
    viewUrl: 'https://lh3.googleusercontent.com/d/' + file.getId()
  });
}

function listPhotos(data) {
  var name   = data.name || '';
  var filter = data.date || '';
  var sheet  = getMetaSheet();
  var rows   = sheet.getDataRange().getValues();
  var result = {};

  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0] || String(r[0]).trim() !== name) continue;
    var date = normDate(r[1]);
    var id   = String(r[2]).trim();
    if (!date || date === '미지정' || !id) continue;
    if (filter && date !== filter) continue;
    if (!result[date]) result[date] = [];
    var exists = result[date].some(function(e){ return e.driveId === id; });
    if (!exists) {
      result[date].push({
        driveId: id,
        url: 'https://lh3.googleusercontent.com/d/' + id
      });
    }
  }
  return json({ success: true, photos: result });
}

function deletePhoto(data) {
  var fileId = data.fileId;
  if (!fileId) return json({ success: false, error: 'fileId 없음' });
  try {
    DriveApp.getFileById(fileId).setTrashed(true);
    removeMetadataRow(fileId);
    return json({ success: true });
  } catch(e) {
    return json({ success: false, error: e.toString() });
  }
}

function removeMetadataRow(fileId) {
  var sheet = getMetaSheet();
  var data  = sheet.getDataRange().getValues();
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][2]).trim() === String(fileId).trim()) {
      sheet.deleteRow(i + 1);
    }
  }
}

function getOrCreateFolder(parent, name) {
  var iter = parent.getFoldersByName(name);
  return iter.hasNext() ? iter.next() : parent.createFolder(name);
}

function saveMetadata(name, date, fileId, filename) {
  try {
    var sheet = getMetaSheet();
    var row   = sheet.getLastRow() + 1;
    sheet.getRange(row, 1, 1, 5).setValues([[name, date, fileId, filename, new Date()]]);
    sheet.getRange(row, 2).setNumberFormat('@');
  } catch(e) { Logger.log('메타데이터 오류: ' + e); }
}

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ========================================
// 참여자/짝꿍 시트 관리 (관리자 전용)
// ========================================

// 바인딩된 시트이므로 SHEET_ID 없이 바로 접근
function getPartnersSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(PARTNERS_SHEET_NAME);
  if (!sheet) throw new Error('"' + PARTNERS_SHEET_NAME + '" 탭을 찾을 수 없습니다');
  return sheet;
}

function listParticipants(data) {
  try {
    var sheet = getPartnersSheet_();
    var rows = sheet.getDataRange().getValues();
    var pairs = [];
    for (var i = 1; i < rows.length; i++) {
      var name = String(rows[i][0] || '').trim();
      var partner = String(rows[i][1] || '').trim();
      if (!name) continue;
      pairs.push({ name: name, partner: partner });
    }
    return json({ success: true, pairs: pairs });
  } catch (e) {
    return json({ success: false, error: e.toString() });
  }
}

function saveParticipants(data) {
  try {
    var pairs = data.pairs || [];
    var sheet = getPartnersSheet_();

    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet.getRange(2, 1, lastRow - 1, 2).clearContent();
    }

    var headerRange = sheet.getRange(1, 1, 1, 2).getValues()[0];
    if (!headerRange[0] || !headerRange[1]) {
      sheet.getRange(1, 1, 1, 2).setValues([['이름', '짝꿍']]);
    }

    if (pairs.length > 0) {
      var values = pairs.map(function(p) { return [p.name, p.partner || '']; });
      sheet.getRange(2, 1, values.length, 2).setValues(values);
    }

    return json({ success: true, count: pairs.length });
  } catch (e) {
    return json({ success: false, error: e.toString() });
  }
}

// ========================================
// 운동 인증 제출 (구글폼 대체)
// ========================================

// 바인딩된 시트이므로 SHEET_ID 없이 바로 접근
function getFormSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(FORM_SHEET_NAME);
  if (!sheet) throw new Error('"' + FORM_SHEET_NAME + '" 탭을 찾을 수 없습니다');
  return sheet;
}

// data: { name, year, month, day, rest }
// 시트 컬럼 순서: [0]타임스탬프 [1]날짜 [2]이름 [3]휴식권
function submitCert(data) {
  try {
    var name = String(data.name || '').trim();
    var year = parseInt(data.year, 10);
    var month = parseInt(data.month, 10);
    var day = parseInt(data.day, 10);
    if (!name) return json({ success: false, error: '이름이 없습니다.' });
    if (!year || !month || !day) return json({ success: false, error: '날짜가 올바르지 않습니다.' });

    var sheet = getFormSheet_();
    var exDate = new Date(year, month - 1, day);

    if (data.blackKnight) {
      // 흑기사권 신청: 신청자 행만 기록한다.
      // 짝꿍의 '흑기사실시'는 짝꿍이 직접 performBlackKnight 를 눌러야 기록되고,
      // 그때 비로소 신청자의 인증이 완료된 것으로 본다.
      var partner = findPartnerOf_(name);
      sheet.appendRow([new Date(), exDate, name, '흑기사신청']);
      return json({ success: true, partner: partner || null, pending: true });
    }

    var rest = data.rest ? '휴식권 사용' : '';
    sheet.appendRow([new Date(), exDate, name, rest]);

    return json({ success: true });
  } catch (e) {
    return json({ success: false, error: e.toString() });
  }
}

// ── 흑기사 실시: 짝꿍 대신 운동해 주고 직접 누르는 인증 ──
// data: { name, year, month, day }  name = 실시하는 사람(= 신청자의 짝꿍)
function performBlackKnight(data) {
  try {
    var name = String(data.name || '').trim();
    var year = parseInt(data.year, 10), month = parseInt(data.month, 10), day = parseInt(data.day, 10);
    if (!name) return json({ success: false, error: '이름이 없습니다.' });
    if (!year || !month || !day) return json({ success: false, error: '날짜가 올바르지 않습니다.' });

    var partner = findPartnerOf_(name);
    if (!partner) return json({ success: false, error: '짝꿍 정보를 찾을 수 없습니다.' });

    var sheet = getFormSheet_();
    var targetKey = year + '/' + month + '/' + day;
    var rows = sheet.getDataRange().getValues();

    // 짝꿍이 그날 흑기사를 신청했는지 확인
    var applied = false, already = false;
    for (var i = 1; i < rows.length; i++) {
      if (rowDateKey_(rows[i][1]) !== targetKey) continue;
      var rName = String(rows[i][2] || '').trim();
      var rNote = String(rows[i][3] || '');
      if (rName === partner && rNote.indexOf('흑기사신청') !== -1) applied = true;
      if (rName === name    && rNote.indexOf('흑기사실시') !== -1) already = true;
    }
    if (!applied) return json({ success: false, error: partner + '님이 그날 흑기사를 신청하지 않았습니다.' });
    if (already)  return json({ success: true, already: true, partner: partner });

    sheet.appendRow([new Date(), new Date(year, month - 1, day), name, '흑기사실시']);
    return json({ success: true, partner: partner });
  } catch (e) {
    return json({ success: false, error: e.toString() });
  }
}

// ── 흑기사 신청 취소 (체크 해제) ──
// 짝꿍이 이미 실시했으면 거절한다.
function cancelBlackKnight(data) {
  try {
    var name = String(data.name || '').trim();
    var year = parseInt(data.year, 10), month = parseInt(data.month, 10), day = parseInt(data.day, 10);
    if (!name) return json({ success: false, error: '이름이 없습니다.' });
    if (!year || !month || !day) return json({ success: false, error: '날짜가 올바르지 않습니다.' });

    var partner = findPartnerOf_(name);
    var sheet = getFormSheet_();
    var targetKey = year + '/' + month + '/' + day;
    var rows = sheet.getDataRange().getValues();

    // 짝꿍이 이미 실시했으면 취소 불가
    if (partner) {
      for (var i = 1; i < rows.length; i++) {
        if (rowDateKey_(rows[i][1]) !== targetKey) continue;
        if (String(rows[i][2] || '').trim() !== partner) continue;
        if (String(rows[i][3] || '').indexOf('흑기사실시') !== -1) {
          return json({ success: false, performed: true,
            error: partner + '님이 이미 흑기사 인증을 해서 취소할 수 없습니다.' });
        }
      }
    }

    // 본인의 '흑기사신청' 행만 삭제
    var removed = 0;
    for (var k = rows.length - 1; k >= 1; k--) {
      if (rowDateKey_(rows[k][1]) !== targetKey) continue;
      if (String(rows[k][2] || '').trim() !== name) continue;
      if (String(rows[k][3] || '').indexOf('흑기사신청') === -1) continue;
      sheet.deleteRow(k + 1); removed++;
    }
    return json({ success: true, removed: removed });
  } catch (e) {
    return json({ success: false, error: e.toString() });
  }
}

// 짝꿍 시트에서 해당 이름의 현재 짝꿍을 조회
function findPartnerOf_(name) {
  try {
    var sheet = getPartnersSheet_();
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var n = String(rows[i][0] || '').trim();
      if (n === name) {
        var p = String(rows[i][1] || '').trim();
        return p || null;
      }
    }
    return null;
  } catch (e) {
    return null;
  }
}

// ========================================
// 관리자 전용: 특정 인원의 특정 날짜 인증 수정
// mode: 'workout'(인증) | 'rest'(휴식권) | 'blackKnight'(흑기사) | 'clear'(인증취소)
// ========================================
function adminSetCert(data) {
  try {
    var name = String(data.name || '').trim();
    var year = parseInt(data.year, 10);
    var month = parseInt(data.month, 10);
    var day = parseInt(data.day, 10);
    var mode = String(data.mode || '').trim();
    if (!name) return json({ success: false, error: '이름이 없습니다.' });
    if (!year || !month || !day) return json({ success: false, error: '날짜가 올바르지 않습니다.' });

    var sheet = getFormSheet_();
    var targetKey = year + '/' + month + '/' + day;

    // 해당 이름+날짜의 기존 행 제거 (아래에서 위로 삭제)
    // 단, '흑기사실시'는 짝꿍을 대신해준 별개 기록이므로 보존
    var rows = sheet.getDataRange().getValues();
    var removed = 0;
    var removedBkApply = false; // 기존 '흑기사신청' 행을 지웠는지
    for (var i = rows.length - 1; i >= 1; i--) {
      var rName = String(rows[i][2] || '').trim();
      if (rName !== name) continue;
      var rNote = String(rows[i][3] || '');
      if (rNote.indexOf('흑기사실시') !== -1) continue; // 짝꿍 대신해준 기록은 유지
      var rKey = rowDateKey_(rows[i][1]);
      if (rKey === targetKey) {
        if (rNote.indexOf('흑기사신청') !== -1) removedBkApply = true;
        sheet.deleteRow(i + 1);
        removed++;
      }
    }

    // 기존 흑기사신청을 지웠는데 새로 흑기사를 넣는 게 아니라면,
    // 짝꿍의 같은 날 '흑기사실시' 기록도 근거가 없어지므로 함께 제거
    if (removedBkApply && mode !== 'blackKnight') {
      removed += removePartnerBkPerform_(sheet, findPartnerOf_(name), targetKey);
    }

    // 인증취소면 삭제만 하고 종료
    if (mode === 'clear') {
      return json({ success: true, removed: removed, added: 0 });
    }

    var exDate = new Date(year, month - 1, day);
    var added = 0;

    if (mode === 'workout') {
      sheet.appendRow([new Date(), exDate, name, '']);
      added = 1;
    } else if (mode === 'rest') {
      sheet.appendRow([new Date(), exDate, name, '휴식권 사용']);
      added = 1;
    } else if (mode === 'blackKnight') {
      sheet.appendRow([new Date(), exDate, name, '흑기사신청']);
      added = 1;
      var partner = findPartnerOf_(name);
      if (partner) {
        // 짝꿍의 같은 날짜 '흑기사실시' 중복 행만 제거 (본인 운동 인증 기록은 보존)
        removePartnerBkPerform_(sheet, partner, targetKey);
        sheet.appendRow([new Date(), exDate, partner, '흑기사실시']);
        added = 2;
      }
    } else {
      return json({ success: false, error: '알 수 없는 mode: ' + mode });
    }

    return json({ success: true, removed: removed, added: added });
  } catch (e) {
    return json({ success: false, error: e.toString() });
  }
}

// 시트의 날짜 셀 → 'YYYY/M/D' 문자열
function rowDateKey_(d) {
  if (d instanceof Date) {
    return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
  }
  var parts = String(d || '').trim().split(/[\/\-\.]/);
  if (parts.length >= 3) {
    return parseInt(parts[0],10) + '/' + parseInt(parts[1],10) + '/' + parseInt(parts[2],10);
  }
  return '';
}

// 특정 인원의 특정 날짜 '흑기사실시' 행만 제거 (본인 인증/휴식권 행은 보존)
function removePartnerBkPerform_(sheet, partner, targetKey) {
  if (!partner) return 0;
  var n = 0;
  var rows = sheet.getDataRange().getValues();
  for (var k = rows.length - 1; k >= 1; k--) {
    if (String(rows[k][2] || '').trim() !== partner) continue;
    if (String(rows[k][3] || '').indexOf('흑기사실시') === -1) continue;
    if (rowDateKey_(rows[k][1]) === targetKey) { sheet.deleteRow(k + 1); n++; }
  }
  return n;
}

// ========================================
// (이미 실행 완료했다면 다시 실행할 필요 없음)
// 최초 1회 시트 구조 세팅용
// ========================================
function setupChallengeSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var formSheet = ss.getSheets()[0];
  formSheet.setName(FORM_SHEET_NAME);
  formSheet.getRange(1, 1, 1, 4).setValues([['타임스탬프', '날짜', '이름', '휴식권']]);
  formSheet.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm:ss');
  formSheet.getRange('B:B').setNumberFormat('yyyy/m/d');
  formSheet.setFrozenRows(1);

  var partnerSheet = ss.getSheetByName(PARTNERS_SHEET_NAME);
  if (!partnerSheet) partnerSheet = ss.insertSheet(PARTNERS_SHEET_NAME);
  partnerSheet.getRange(1, 1, 1, 2).setValues([['이름', '짝꿍']]);
  partnerSheet.setFrozenRows(1);
  if (!partnerSheet.getRange(2, 1).getValue()) {
    partnerSheet.getRange(2, 1, 1, 2).setValues([['이중희', '']]);
  }

  Logger.log('세팅 완료: SHEET_ID=' + ss.getId());
}
