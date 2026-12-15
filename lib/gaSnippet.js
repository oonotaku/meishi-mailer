// _document.js に埋め込む GA の初期化スクリプト。
// next.config.js がこの文字列のハッシュを CSP で許可するため、必ずここを唯一の定義にする（next.config.js から require するので CommonJS）
module.exports = {
  GA_SNIPPET: `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'G-9W53T4FRK9', { page_path: window.location.pathname });
`,
}
