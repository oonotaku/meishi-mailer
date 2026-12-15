const crypto = require('crypto')
const { i18n } = require('./next-i18next.config')
const { GA_SNIPPET } = require('./lib/gaSnippet')
const withPWA = require('next-pwa')({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development',
  register: true,
  skipWaiting: true,
})

const isDev = process.env.NODE_ENV === 'development'
const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL.trim()).origin
  : 'https://*.supabase.co'
const gaHash = `'sha256-${crypto.createHash('sha256').update(GA_SNIPPET).digest('base64')}'`
// GA4 の計測。doubleclick / google.* は Google シグナル（広告機能）が送信先に使う。google.* は閲覧者の国のドメインになるため主要なものだけ
const GA_HOSTS = 'https://www.googletagmanager.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://stats.g.doubleclick.net https://www.google.com https://www.google.co.jp'
const IMAGE_HOSTS = `${supabaseOrigin} https://cdn.simpleicons.org https://api.qrserver.com`

const csp = Object.entries({
  'default-src': "'self'",
  // インラインスクリプトは GA の初期化だけなので、'unsafe-inline' ではなくハッシュで許可する（eval は開発サーバーの HMR 用）
  'script-src': `'self' ${gaHash} https://www.googletagmanager.com${isDev ? " 'unsafe-eval'" : ''}`,
  // styled-jsx の <style> と React の style 属性に 'unsafe-inline' が必要
  'style-src': "'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src': "'self' https://fonts.gstatic.com",
  'img-src': `'self' data: blob: ${IMAGE_HOSTS} ${GA_HOSTS}`,
  'media-src': "'self' blob:",
  // Service Worker（next-pwa）は外部の画像・フォントも fetch で取得するため、それらも connect-src に必要
  'connect-src': `'self' ${supabaseOrigin.replace(/^http/, 'ws')} ${IMAGE_HOSTS} ${GA_HOSTS} https://fonts.googleapis.com https://fonts.gstatic.com${isDev ? ' ws:' : ''}`,
  'worker-src': "'self'",
  'manifest-src': "'self'",
  'frame-src': "'self'",
  'frame-ancestors': "'self'",
  'object-src': "'none'",
  'base-uri': "'self'",
  'form-action': "'self'",
}).map(([name, value]) => `${name} ${value}`).join('; ')

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // camera: QRスキャン / microphone: メモの音声入力
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()' },
  // まず Report-Only で違反を洗い出す。問題がなければ Content-Security-Policy に変更する
  { key: 'Content-Security-Policy-Report-Only', value: csp },
]

/** @type {import('next').NextConfig} */
module.exports = withPWA({
  i18n,
  async headers() {
    return [
      { source: '/(.*)', locale: false, headers: securityHeaders },
      // 公開プロフィールは設定画面のプレビュー（同一オリジンの iframe）で表示するため SAMEORIGIN（後に書いた方が優先される）
      { source: '/p/:path*', headers: [{ key: 'X-Frame-Options', value: 'SAMEORIGIN' }] },
    ]
  },
})
