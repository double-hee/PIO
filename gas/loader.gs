/* ══════════════════════════════════════════════════════════════
   PIO Apps Script 로더 — 딱 한 번만 붙여넣으면 됩니다.

   이후 서버 코드(Code.gs)가 바뀌면 GitHub에 올리는 것만으로 반영됩니다.
   이 파일은 다시 건드릴 필요가 없습니다.

   [최초 설정]
   1. 이 파일 전체를 Apps Script 편집기에 붙여넣기 (기존 Code.gs 내용은 지움)
   2. 프로젝트 설정 → 스크립트 속성 → CODE_KEY 에 열쇠(hex 64자) 입력
   3. appsscript.json 의 oauthScopes 에 아래 범위 추가 (없으면 외부 요청 거부됨)
      "https://www.googleapis.com/auth/script.external_request"
   4. 코드불러오기테스트 실행 → 권한 승인
   5. 배포 → 배포 관리 → 연필 → 새 버전 → 배포
   ══════════════════════════════════════════════════════════════ */

var GAS_BASE   = 'https://double-hee.github.io/PIO/gas/';
var VER_TTL    = 60;      // code.ver 를 다시 확인하기까지(초)
var CHUNK      = 90000;   // 캐시 1칸 크기 (CacheService 제한 100KB)

function doPost(e) { return route_('doPost', e); }
function doGet(e)  { return route_('doGet',  e); }

function route_(fnName, e) {
  try {
    return loadServer_()(fnName)(e);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ success: false, error: '서버 코드 로드 실패: ' + err }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/* ── 서버 코드 불러오기 (버전 확인 → 캐시 → 내려받기) ── */
function loadServer_() {
  var cache = CacheService.getScriptCache();

  // 1) 버전 확인 (최대 VER_TTL 초에 한 번만 네트워크)
  var ver = cache.get('gas_ver');
  if (!ver) {
    ver = fetchText_(GAS_BASE + 'code.ver?t=' + Date.now()).trim();
    cache.put('gas_ver', ver, VER_TTL);
  }

  // 2) 캐시에 있으면 그대로 사용
  var src = readChunks_(cache, ver);

  // 3) 없으면 내려받아 서명 확인 후 복호화
  if (!src) {
    src = decryptPayload_(fetchText_(GAS_BASE + 'code.enc?v=' + ver));
    writeChunks_(cache, ver, src);
  }
  return eval(src);
}

function fetchText_(url) {
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  if (res.getResponseCode() !== 200) {
    throw new Error(url + ' → HTTP ' + res.getResponseCode());
  }
  return res.getContentText();
}

/* ── 복호화 + 서명 확인 (build.js 와 같은 방식) ──
   encKey = HMAC-SHA256(key, 'enc'),  macKey = HMAC-SHA256(key, 'mac')
   keystream 64바이트 블록 i = HMAC-SHA512(encKey, nonce || uint32be(i))
   tag = HMAC-SHA256(macKey, nonce || ciphertext)                        */
function decryptPayload_(jsonText) {
  var keyHex = PropertiesService.getScriptProperties().getProperty('CODE_KEY');
  if (!keyHex) throw new Error('스크립트 속성 CODE_KEY 가 없습니다');
  var key = hexToBytes_(keyHex.trim());

  var p = JSON.parse(jsonText);
  if (p.v !== 1) throw new Error('지원하지 않는 형식 v=' + p.v);
  var nonce = Utilities.base64Decode(p.n);
  var ct    = Utilities.base64Decode(p.c);
  var tag   = Utilities.base64Decode(p.t);

  var encKey = Utilities.computeHmacSha256Signature(strBytes_('enc'), key);
  var macKey = Utilities.computeHmacSha256Signature(strBytes_('mac'), key);

  // 서명 먼저 확인 — 저장소가 변조되어도 실행하지 않는다
  var want = Utilities.computeHmacSha256Signature(nonce.concat(ct), macKey);
  if (!bytesEqual_(want, tag)) throw new Error('서명이 맞지 않습니다 (코드 변조 의심)');

  var out = [];
  for (var i = 0; i < ct.length; i += 64) {
    var ctr = [ (i / 64 >> 24) & 255, (i / 64 >> 16) & 255, (i / 64 >> 8) & 255, (i / 64) & 255 ];
    var blk = Utilities.computeHmacSignature(
      Utilities.MacAlgorithm.HMAC_SHA_512, nonce.concat(toSigned_(ctr)), encKey);
    for (var j = 0; j < 64 && i + j < ct.length; j++) {
      out.push(((ct[i + j] ^ blk[j]) << 24) >> 24);   // signed byte 유지
    }
  }
  return Utilities.newBlob(out).getDataAsString('UTF-8');
}

/* ── 캐시 (90KB 단위로 쪼개 저장) ── */
function readChunks_(cache, ver) {
  var n = cache.get('gas_n_' + ver);
  if (!n) return null;
  var parts = [];
  for (var i = 0; i < Number(n); i++) {
    var c = cache.get('gas_c_' + ver + '_' + i);
    if (c === null) return null;        // 한 조각이라도 날아갔으면 다시 받는다
    parts.push(c);
  }
  return parts.join('');
}
function writeChunks_(cache, ver, src) {
  var n = Math.ceil(src.length / CHUNK);
  for (var i = 0; i < n; i++) {
    cache.put('gas_c_' + ver + '_' + i, src.substr(i * CHUNK, CHUNK), 21600);
  }
  cache.put('gas_n_' + ver, String(n), 21600);
}

/* ── 바이트 도우미 ── */
function strBytes_(s) { return Utilities.newBlob(s).getBytes(); }
function hexToBytes_(h) {
  var b = [];
  for (var i = 0; i < h.length; i += 2) b.push(((parseInt(h.substr(i, 2), 16)) << 24) >> 24);
  return b;
}
function toSigned_(a) { return a.map(function (v) { return (v << 24) >> 24; }); }
function bytesEqual_(a, b) {
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= (a[i] ^ b[i]);
  return d === 0;
}

/* ── 배포 후 한 번 눌러 확인하는 용도 ── */
function 코드불러오기테스트() {
  var get = loadServer_();
  Logger.log('✅ 서버 코드 로드 성공 — doPost 함수 확인: ' + (typeof get('doPost')));
}
