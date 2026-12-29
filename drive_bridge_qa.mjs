export default async function run(page, ui) {
  await page.locator('#geojson-toggle-btn').click();
  await page.waitForTimeout(500);

  await page.locator('#geojson-file').setInputFiles('src/geojson/pont_sota_via.geojson');
  await page.locator('#geojson-load').click();
  await page.waitForTimeout(2000);

  const threedBtn = page.locator('.ol-3d-toggle button');
  await threedBtn.click();

  await page.waitForFunction(() => {
    return window.ol3d && typeof window.ol3d.getEnabled === 'function' && window.ol3d.getEnabled();
  }, { timeout: 30000 });

  await page.waitForTimeout(5000);

  await page.evaluate(() => {
    const scene = window.ol3d && window.ol3d.getCesiumScene ? window.ol3d.getCesiumScene() : null;
    if (!scene) return;
    scene.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(1.7222, 41.2177, 60),
      orientation: {
        heading: Cesium.Math.toRadians(0),
        pitch: -Cesium.Math.toRadians(45),
        roll: 0
      }
    });
    if (scene.requestRender) scene.requestRender();
  });

  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'verify-bridge-closeup.png' });

  return { success: true };
}
