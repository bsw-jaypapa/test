// 비밀번호를 한 번 맞히면 그 기기에서 계속 열리는 가족용 도감 서버
import html from './build/index.html';
import icon from './build/icon.png';
import { pics } from './build/pics.js';

const enc = new TextEncoder(), COOKIE = '__Host-dogam', YEAR = 31536000;
const manifest = JSON.stringify({ name: '톡톡 이름 도감', short_name: '이름 도감', start_url: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#ffd84a', icons: [{ src: '/icon.png', sizes: '512x512', type: 'image/png' }] });

const hmac = async (pw, text) => {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
};
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const reply = (body, type, extra = {}, status = 200) => new Response(body, { status, headers: { 'content-type': type, 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', ...extra } });

const login = wrong => `<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>톡톡 이름 도감</title>
<link rel="icon" href="/icon.png"><link rel="apple-touch-icon" href="/icon.png"><link rel="manifest" href="/manifest.json"><meta name="apple-mobile-web-app-title" content="이름 도감">
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#ffd84a;color:#2b1d14;font:18px/1.5 "Apple SD Gothic Neo","Noto Sans KR",sans-serif}form{width:min(88vw,340px);text-align:center}img{width:120px;border-radius:28px}h1{font-size:28px;margin:12px 0}input,button{width:100%;font:inherit;min-height:54px;border-radius:16px;border:3px solid #2b1d14;padding:0 16px;margin-top:12px}button{background:#e8332f;color:#fff;font-weight:700}p{color:#a3140f;font-weight:700;margin:12px 0 0}</style>
<form method="post" action="/login"><img src="/icon.png" alt=""><h1>톡톡 이름 도감</h1><label for="pw">비밀번호를 넣어 주세요</label><input id="pw" name="pw" type="password" autocomplete="current-password" autocapitalize="off" required autofocus><button>열기</button>${wrong ? '<p role="alert">비밀번호가 달라요. 다시 넣어 주세요.</p>' : ''}</form></html>`;

export default {
  async fetch(req, env) {
    const { pathname: p } = new URL(req.url);
    // 아이콘은 직접 그린 그림이라 잠그지 않음(홈 화면에 추가할 때 쿠키 없이 읽힘)
    if (p === '/icon.png' || p === '/apple-touch-icon.png' || p === '/favicon.ico') return reply(icon, 'image/png', { 'cache-control': 'public, max-age=86400' });
    if (p === '/manifest.json') return reply(manifest, 'application/manifest+json');
    if (!env.PASSWORD) return reply('설정이 끝나지 않았어요.', 'text/plain; charset=utf-8', {}, 503);

    const token = hex(await hmac(env.PASSWORD, 'dogam-v1'));
    if (p === '/login' && req.method === 'POST') {
      const pw = String((await req.formData()).get('pw') || '').trim();
      if (!same(hex(await hmac(env.PASSWORD, pw)), hex(await hmac(env.PASSWORD, env.PASSWORD)))) return reply(login(true), 'text/html; charset=utf-8', { 'cache-control': 'no-store' }, 401);
      return new Response(null, { status: 303, headers: { location: '/', 'set-cookie': `${COOKIE}=${token}; Path=/; Max-Age=${YEAR}; HttpOnly; Secure; SameSite=Lax` } });
    }
    const got = (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';
    if (!same(got, token)) return p === '/' ? reply(login(false), 'text/html; charset=utf-8', { 'cache-control': 'no-store' }) : reply('잠겨 있어요.', 'text/plain; charset=utf-8', { 'cache-control': 'no-store' }, 401);

    if (p === '/' || p === '/index.html') return reply(html, 'text/html; charset=utf-8', { 'cache-control': 'private, no-cache' });
    const n = p.match(/^\/img\/(\d+)\.webp$/)?.[1];
    if (n && pics[n]) return reply(pics[n], 'image/webp', { 'cache-control': 'private, max-age=604800' });
    return reply('없는 페이지예요.', 'text/plain; charset=utf-8', {}, 404);
  },
};
