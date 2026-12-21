import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  TorusGeometry,
  WebGLRenderer,
} from "three";

// Rasterize the lettering once at print resolution. Its alpha also drives the
// relief map, so the edges catch the same moving lights as the milled rim.
function enamel(mark) {
  const sheet = document.createElement("canvas");
  sheet.width = sheet.height = 1024;
  const ink = sheet.getContext("2d");
  ink.translate(512, 512);
  ink.drawImage(mark, -290, -239, 580, 478);
  const label = "ASTRA 2027  ✳  DON BOSCO COLLEGE  ✳  MAMPETTA  ✳  ";
  ink.font = "bold 65px Arial";
  ink.textAlign = "center";
  ink.fillStyle = "#d5ff27";
  for (const letter of label) {
    ink.fillText(letter, 0, -379);
    ink.rotate((Math.PI * 2) / label.length);
  }
  const relief = document.createElement("canvas");
  relief.width = relief.height = 1024;
  const stamp = relief.getContext("2d");
  stamp.fillRect(0, 0, 1024, 1024);
  stamp.drawImage(sheet, 0, 0);
  ink.globalCompositeOperation = "destination-over";
  ink.fillStyle = "#183bfc";
  ink.fillRect(-512, -512, 1024, 1024);
  const map = new CanvasTexture(sheet);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const bumpMap = new CanvasTexture(relief);
  return new MeshStandardMaterial({ map, bumpMap, bumpScale: 0.008, roughness: 0.31, metalness: 0.18 });
}

export function createMedal(canvas, mark) {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "low-power" });
  if (!context) return;
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 0.1, 12);
  camera.position.z = 4.32;
  const coin = new Group();
  scene.add(coin);
  const steel = new MeshStandardMaterial({ color: 0xc4ceeb, roughness: 0.26, metalness: 0.61 });
  const edge = new MeshStandardMaterial({ color: 0x323b7a, roughness: 0.43, metalness: 0.45 });
  const face = enamel(mark);
  const disc = new Mesh(new CylinderGeometry(0.982, 0.982, 0.134, 128), edge);
  disc.rotation.x = Math.PI / 2;
  coin.add(disc);

  const teeth = new InstancedMesh(new BoxGeometry(0.017, 0.113, 0.02), steel, 180);
  const tick = new Object3D();
  for (let i = 0; i < teeth.count; i++) {
    const a = (i * Math.PI * 2) / teeth.count;
    tick.position.set(0.986 * Math.cos(a), 0.986 * Math.sin(a), 0);
    tick.rotation.set(Math.PI / 2, 0, a);
    tick.updateMatrix();
    teeth.setMatrixAt(i, tick.matrix);
  }
  coin.add(teeth);

  for (const side of [-1, 1]) {
    const plate = new Mesh(new CircleGeometry(0.968, 128), face);
    plate.position.z = 0.068 * side;
    if (side < 0) plate.rotation.y = Math.PI;
    coin.add(plate);
    for (const [radius, tube, z] of [
      [0.969, 0.032, 0.063],
      [0.933, 0.006, 0.071],
      [0.676, 0.007, 0.069],
    ]) {
      const ring = new Mesh(new TorusGeometry(radius, tube, 10, 144), steel);
      ring.position.z = z * side;
      coin.add(ring);
    }
  }
  scene.add(new HemisphereLight(0xffffff, 0x8a9ce9, 1.25));
  for (const [color, power, x, y, z] of [
    [0xfff9ed, 2.6, -3, 5, 4],
    [0xbdceff, 2, 4, -2, 3],
    [0xeef5ff, 3, 1, 1, -4],
  ]) {
    const light = new DirectionalLight(color, power);
    light.position.set(x, y, z);
    scene.add(light);
  }
  return {
    render({ size, pitch, yaw, roll }) {
      const resolution = Math.min(896, Math.ceil(size * 1.34 * Math.min(2.3, devicePixelRatio * 1.5)));
      if (canvas.width !== resolution) renderer.setSize(resolution, resolution, false);
      coin.rotation.set(pitch, yaw, roll, "YXZ");
      renderer.render(scene, camera);
    },
    dispose() {
      coin.children.forEach((mesh) => mesh.geometry.dispose());
      teeth.dispose();
      edge.dispose();
      steel.dispose();
      face.map.dispose();
      face.bumpMap.dispose();
      face.dispose();
      renderer.dispose();
    },
  };
}
