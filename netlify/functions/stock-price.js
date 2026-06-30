const https = require('https');

function request(options, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch(e) { reject(new Error('응답 파싱 실패: ' + data.slice(0, 200))); }
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function getToken(appKey, appSecret, isMock) {
  const host = isMock ? 'openapivts.koreainvestment.com' : 'openapi.koreainvestment.com';
  const port = isMock ? 29443 : 9443;
  const body = JSON.stringify({ grant_type: 'client_credentials', appkey: appKey, appsecret: appSecret });

  const result = await request({
    hostname: host, port,
    path: '/oauth2/tokenP',
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
  }, body);

  if (!result.access_token) throw new Error('토큰 발급 실패: ' + JSON.stringify(result));
  return result.access_token;
}

async function getPrice(code, appKey, appSecret, token, isMock) {
  const host = isMock ? 'openapivts.koreainvestment.com' : 'openapi.koreainvestment.com';
  const port = isMock ? 29443 : 9443;

  const result = await request({
    hostname: host, port,
    path: `/uapi/domestic-stock/v1/quotations/inquire-price?FID_COND_MRKT_DIV_CODE=J&FID_INPUT_ISCD=${code}`,
    method: 'GET',
    headers: {
      'authorization': `Bearer ${token}`,
      'appkey': appKey,
      'appsecret': appSecret,
      'tr_id': 'FHKST01010100',
      'custtype': 'P',
      'Content-Type': 'application/json'
    }
  });

  if (result.rt_cd !== '0') throw new Error(result.msg1 || '주가 조회 실패');
  return {
    price: parseInt(result.output.stck_prpr),
    name: result.output.hts_kor_isnm
  };
}

exports.handler = async (event) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: cors, body: '' };

  const code = (event.queryStringParameters || {}).code;
  if (!code || !/^\d{6}$/.test(code)) {
    return { statusCode: 400, headers: cors, body: JSON.stringify({ error: '6자리 종목코드를 입력하세요' }) };
  }

  const appKey = process.env.KIS_APP_KEY;
  const appSecret = process.env.KIS_APP_SECRET;
  const isMock = process.env.KIS_MOCK === 'true';

  if (!appKey || !appSecret) {
    return { statusCode: 500, headers: cors, body: JSON.stringify({ error: 'Netlify 환경변수 KIS_APP_KEY / KIS_APP_SECRET 미설정' }) };
  }

  try {
    const token = await getToken(appKey, appSecret, isMock);
    const data = await getPrice(code, appKey, appSecret, token, isMock);
    return { statusCode: 200, headers: cors, body: JSON.stringify(data) };
  } catch (err) {
    return { statusCode: 500, headers: cors, body: JSON.stringify({ error: err.message }) };
  }
};
