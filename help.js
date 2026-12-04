/* 帮助页:仅渲染顶部导航(无需会话/上传)。
   文案与小程序 pages/about 保持一致(双端同步更新)。 */
document.addEventListener('DOMContentLoaded', () => {
  renderNav('help.html');
  renderFooter();
  /* 「各界面功能」列表的图标改成和顶部导航同一套线性 SVG，风格统一 */
  document.querySelectorAll('.h-ic[data-ic]').forEach(el => {
    const key = el.getAttribute('data-ic');
    if (NAV_ICONS[key]) el.innerHTML = navIcon(key);
  });
});
