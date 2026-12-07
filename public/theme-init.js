(function () {
  try {
    var t = localStorage.getItem('vespera_theme_v1');
    if (!t && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      t = 'dark';
    }
    if (t === 'dark') {
      document.documentElement.dataset.theme = 'dark';
      document.documentElement.style.colorScheme = 'dark';
    }
  } catch {
    // Ignore storage access failures in restricted contexts
  }
})();
