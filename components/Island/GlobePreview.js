import * as T from "three";
import { makePlanet, planetNoise } from "./Orbit";

export async function createPreview(canvas) {
  const map = await new T.TextureLoader().loadAsync("/gate/planet.webp");
  if (!canvas.isConnected) {
    map.dispose();
    return;
  }
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(45, 1, 10, 50000);
  const planet = makePlanet(map, planetNoise(), 224);
  planet.position.setScalar(0);
  camera.position.set(0, Math.sin(0.54), Math.cos(0.54)).multiplyScalar(19900);
  camera.lookAt(planet.position);
  const sun = new T.DirectionalLight(0xffedcf, 3.3);
  sun.position.set(-4, 5, 1);
  const rim = new T.DirectionalLight(0x49ffdb, 2);
  rim.position.set(1, 1, -3);
  scene.add(planet, sun, rim, new T.HemisphereLight(0xbbe7ff, 0x254157, 1.2));
  let size = 0;
  return {
    draw(x, y, scroll) {
      const pixels = Math.min(
        1100,
        Math.round(canvas.clientWidth * devicePixelRatio),
      );
      if (!pixels) return;
      if (pixels !== size) {
        size = pixels;
        renderer.setSize(size, size, false);
      }
      planet.rotation.set(
        y * 0.15 - scroll * 0.2,
        x * 0.31 + scroll * 0.6,
        scroll * 0.12,
      );
      sun.position.x = -4 + x * 2;
      renderer.render(scene, camera);
      canvas.parentElement.dataset.live = "true";
    },
    dispose() {
      map.dispose();
      planet.material.dispose();
      planet.geometry.dispose();
      renderer.dispose();
    },
  };
}
