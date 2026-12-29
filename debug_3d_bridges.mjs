
export default async function run(page, ui) {
  // Wait for initial load
  await page.waitForLoadState('networkidle');

  // Take a snapshot to understand the page structure
  const before = await ui.snapshot();
  console.log('=== PAGE SNAPSHOT ===');
  console.log(before);

  // Look for interactive elements related to 3D mode
  const evalResult = await page.evaluate(() => {
    // Check for 3D toggle button
    const toggleBtn = document.querySelector('.ol-3d-toggle button');
    if (toggleBtn) {
      return { has3DToggle: true, buttonText: toggleBtn.innerText, buttonTitle: toggleBtn.title };
    }
    return { has3DToggle: false };
  });

  console.log('=== 3D TOGGLE ===');
  console.log(evalResult);

  // Look for any bridge-related test cases or data
  const bridgeInfo = await page.evaluate(() => {
    // Search for bridge-related content
    const results = [];

    // Look for geojson references
    const scripts = document.querySelectorAll('script');
    scripts.forEach((s, i) => {
      if (s.src && s.src.includes('geojson')) {
        results.push({ type: 'script_src', src: s.src.substring(0, 100) });
      }
      if (s.textContent && (s.textContent.includes('bridge') || s.textContent.includes('Bridge') || s.textContent.includes('pont'))) {
        results.push({ type: 'script_text', text: s.textContent.substring(0, 200) });
      }
    });

    // Look for config references
    if (window.config) {
      if (window.config.geojson) {
        results.push({ type: 'config_geojson', count: Object.keys(window.config.geojson).length });
      }
      // Look for overlay entries with bridge-related titles
      if (window.config.overlays) {
        const bridgeOverlays = window.config.overlays.filter(o =>
          o.title && (o.title.includes('bridge') || o.title.includes('Bridge') || o.title.includes('Pont') || o.title.includes('Berlin') || o.title.includes('Barcelona') || o.title.includes('Llefià'))
        );
        results.push({ type: 'config_overlays', count: window.config.overlays.length, bridgeOverlays: bridgeOverlays.length });
      }
    }

    // Look for model-related things
    if (window.models) {
      results.push({ type: 'has_models', count: Object.keys(window.models).length });
    }

    return results;
  });

  console.log('=== BRIDGE INFO ===');
  console.log(bridgeInfo);

  // Try to find and click on a bridge test case from the overlays
  await page.waitForTimeout(1000);

  // Check for any overlay/test case selectors
  const overlaySelect = await page.$eval('select.osmcat-select', el => el.innerHTML);
  if (overlaySelect.includes('bridge') || overlaySelect.includes('Bridge') || overlaySelect.includes('Pont') || overlaySelect.includes('Berlin') || overlaySelect.includes('Barcelona') || overlaySelect.includes('Llefià')) {
    console.log('Found bridge-related overlay selector options');
  }

  // Check for tag query related things
  const tagLegend = await page.evaluate(() => {
    if (window.tagQueryLegend) {
      return { hasLegend: true, queries: window.tagQueryLegend.queries ? window.tagQueryLegend.queries.size : 0 };
    }
    return { hasLegend: false };
  });

  console.log('=== TAG LEGEND ===');
  console.log(tagLegend);

  // Try to find test cases
  const testCaseLinks = await page.$$eval('a', links =>
    links.map(l => ({ text: l.innerText, href: l.href })).filter(l =>
      l.text.includes('bridge') || l.text.includes('Bridge') || l.text.includes('Pont') ||
      l.text.includes('Berlin') || l.text.includes('Barcelona') || l.text.includes('Llefià') ||
      l.href.includes('bridge') || l.href.includes('berlin') || l.href.includes('pont') || l.href.includes('llefià'))
  );

  console.log('=== TEST CASE LINKS ===');
  console.log(testCaseLinks.slice(0, 20));

  // Try to find any button that loads test cases
  const buttons = await page.$$eval('button', buttons =>
    buttons.map(b => ({ text: b.innerText, title: b.title })).filter(b =>
      b.text.includes('bridge') || b.text.includes('Bridge') || b.text.includes('Pont') ||
      b.text.includes('Berlin') || b.text.includes('Barcelona') || b.text.includes('Llefià') ||
      b.title.includes('bridge') || b.title.includes('Bridge') || b.title.includes('Pont') ||
      b.title.includes('Berlin') || b.title.includes('Barcelona') || b.title.includes('Llefià'))
  );

  console.log('=== TEST CASE BUTTONS ===');
  console.log(buttons.slice(0, 20));

  return { before, evalResult, bridgeInfo, tagLegend, testCaseLinks, buttons };
}
