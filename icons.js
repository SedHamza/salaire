// Line icons, 24x24.
(function () {
  const P = {
    today: 'M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5h4v5', expenses: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', bills: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', savings: 'M4 8h15v12H4zM4 8l11-4v4M19 12h2v4h-4a2 2 0 0 1 0-4z', stats: 'M5 20v-8M12 20V4M19 20v-5',
    settings: 'M4 8h8M18 8h2M4 16h2M12 16h8M12 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0M6 16a3 3 0 1 0 6 0 3 3 0 1 0-6 0', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', moon: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19',
    groceries: 'M3 4h2.5L8 15h10l2.5-8H6.3M9 19.5h.01M17 19.5h.01', food: 'M5 8h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M9 2.5V5M13 2.5V5', transport: 'M6 4h12v12H6zM6 11h12M9 13.5h.01M15 13.5h.01M8.5 16 7 20M15.5 16l1.5 4', home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', health: 'M12 20S4 15.5 4 9.5a4 4 0 0 1 8-1.2 4 4 0 0 1 8 1.2C20 15.5 12 20 12 20z', clothes: 'M8.5 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5.5-3a3.5 3.5 0 0 1-7 0z', family: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C8 7 7 3 9.5 3S12 7 12 7s0-4 2.5-4S16 7 12 7', leisure: 'M4 5h16v14H4zM10 9l5 3-5 3z', other: 'M6 12h.01M12 12h.01M18 12h.01',
    edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5',
    camera: 'M4 8h3.5L9 5h6l1.5 3H20v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
    income: 'M12 4v14M6 12l6 6 6-6', custom: 'M4 4h8l8 8-8 8-8-8zM8 8h.01', bank: 'M3 9l9-5 9 5zM5 9v8M10 9v8M14 9v8M19 9v8M3 20h18'
  };
  window.icon = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k] || P.custom}"/></svg>`;
})();
