import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export type OfficeRoom = { id: string; name: string; capacity: number };

type OfficeWorldProps = {
  rooms: OfficeRoom[];
  userId: string;
  selectedRoomId: string | null;
  onRoomSelect: (roomId: string | null) => void;
};

function addBox(
  parent: THREE.Object3D,
  size: [number, number, number],
  position: [number, number, number],
  material: THREE.Material,
) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeRoomSign(text: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) return null;

  context.fillStyle = "#fcfbf5";
  context.beginPath();
  context.roundRect(8, 8, 496, 112, 22);
  context.fill();
  context.strokeStyle = "#d9e3d4";
  context.lineWidth = 5;
  context.stroke();
  context.fillStyle = "#344f3c";
  context.font = "600 43px ui-sans-serif, system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text.length > 10 ? `${text.slice(0, 9)}…` : text, 256, 64, 450);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 0.66),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide }),
  );
  return sign;
}

function makeChair(
  parent: THREE.Object3D,
  x: number,
  z: number,
  wood: THREE.Material,
  seat: THREE.Material,
) {
  const chair = new THREE.Group();
  chair.position.set(x, 0, z);
  addBox(chair, [0.62, 0.14, 0.58], [0, 0.54, 0], seat);
  addBox(chair, [0.62, 0.58, 0.12], [0, 0.88, 0.24], seat);
  for (const legX of [-0.23, 0.23]) {
    for (const legZ of [-0.2, 0.2]) {
      addBox(chair, [0.07, 0.53, 0.07], [legX, 0.27, legZ], wood);
    }
  }
  parent.add(chair);
}

function makeDesk(parent: THREE.Object3D, x: number, z: number, materials: Record<string, THREE.Material>) {
  const desk = new THREE.Group();
  desk.position.set(x, 0, z);
  addBox(desk, [3, 0.16, 1.3], [0, 0.9, 0], materials.wood);
  for (const legX of [-1.25, 1.25]) {
    for (const legZ of [-0.48, 0.48]) {
      addBox(desk, [0.1, 0.88, 0.1], [legX, 0.44, legZ], materials.woodDark);
    }
  }
  addBox(desk, [0.12, 0.9, 0.1], [0, 1.42, -0.43], materials.charcoal);
  addBox(desk, [1.1, 0.64, 0.08], [0, 1.82, -0.43], materials.screen);
  addBox(desk, [0.8, 0.045, 0.32], [0, 1.02, 0.16], materials.keyboard);
  makeChair(desk, 0, 0.94, materials.woodDark, materials.seat);
  parent.add(desk);
}

function addPlant(parent: THREE.Object3D, x: number, z: number, materials: Record<string, THREE.Material>) {
  const plant = new THREE.Group();
  plant.position.set(x, 0, z);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.25, 0.48, 8), materials.pot);
  pot.position.y = 0.24;
  pot.castShadow = true;
  plant.add(pot);
  const stem = addBox(plant, [0.08, 0.75, 0.08], [0, 0.8, 0], materials.leafDark);
  stem.castShadow = false;
  for (const [leafX, leafY, leafZ, rotation] of [
    [-0.32, 0.92, 0, -0.6],
    [0.3, 1.04, 0.04, 0.6],
    [-0.22, 1.32, -0.08, -0.45],
    [0.22, 1.42, 0.08, 0.45],
  ]) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.3, 7, 5), materials.leaf);
    leaf.position.set(leafX, leafY, leafZ);
    leaf.scale.set(0.75, 1.4, 0.55);
    leaf.rotation.z = rotation;
    leaf.castShadow = true;
    plant.add(leaf);
  }
  parent.add(plant);
}

function makeAvatar() {
  const avatar = new THREE.Group();
  const clothes = new THREE.MeshStandardMaterial({ color: "#5b8d72", roughness: 0.88 });
  const trousers = new THREE.MeshStandardMaterial({ color: "#465b62", roughness: 0.92 });
  const skin = new THREE.MeshStandardMaterial({ color: "#e7b993", roughness: 0.9 });
  const hair = new THREE.MeshStandardMaterial({ color: "#4b3b32", roughness: 0.95 });
  const shoes = new THREE.MeshStandardMaterial({ color: "#f1ece0", roughness: 0.9 });
  const limbs: THREE.Mesh[] = [];
  const legs: THREE.Mesh[] = [];
  const arms: THREE.Mesh[] = [];
  const feet: THREE.Mesh[] = [];
  const hands: THREE.Mesh[] = [];

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 20),
    new THREE.MeshBasicMaterial({ color: "#425348", transparent: true, opacity: 0.18 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  avatar.add(shadow);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.82, 7), clothes);
  torso.position.y = 1.05;
  torso.castShadow = true;
  avatar.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 9), skin);
  head.scale.set(0.94, 1.08, 0.92);
  head.position.y = 1.72;
  head.castShadow = true;
  avatar.add(head);

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.31, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.48), hair);
  hairCap.position.set(0, 1.82, -0.015);
  hairCap.castShadow = true;
  avatar.add(hairCap);

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.52, 6), trousers);
    leg.position.set(side * 0.15, 0.39, 0);
    leg.castShadow = true;
    avatar.add(leg);
    limbs.push(leg);
    legs.push(leg);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.13, 0.33), shoes);
    shoe.position.set(side * 0.15, 0.11, 0.07);
    shoe.castShadow = true;
    avatar.add(shoe);
    feet.push(shoe);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.58, 6), clothes);
    arm.position.set(side * 0.39, 1.04, 0);
    arm.rotation.z = side * -0.12;
    arm.castShadow = true;
    avatar.add(arm);
    limbs.push(arm);
    arms.push(arm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.105, 7, 6), skin);
    hand.position.set(side * 0.4, 0.73, 0);
    avatar.add(hand);
    hands.push(hand);
  }
  const setSitting = (sitting: boolean) => {
    torso.position.set(0, sitting ? 0.86 : 1.05, sitting ? 0.08 : 0);
    torso.rotation.x = sitting ? 0.1 : 0;
    head.position.set(0, sitting ? 1.44 : 1.72, sitting ? 0.12 : 0);
    hairCap.position.set(0, sitting ? 1.54 : 1.82, sitting ? 0.12 : -0.015);
    legs.forEach((leg, index) => {
      leg.position.set(index === 0 ? -0.15 : 0.15, sitting ? 0.45 : 0.39, sitting ? 0.13 : 0);
      leg.rotation.x = sitting ? Math.PI / 2 : 0;
    });
    feet.forEach((foot, index) => {
      foot.position.set(index === 0 ? -0.15 : 0.15, sitting ? 0.12 : 0.11, sitting ? 0.43 : 0.07);
    });
    arms.forEach((arm, index) => {
      const side = index === 0 ? -1 : 1;
      arm.position.set(side * 0.39, sitting ? 0.86 : 1.04, sitting ? 0.12 : 0);
      arm.rotation.set(sitting ? 0.58 : 0, 0, side * -0.12);
    });
    hands.forEach((hand, index) => {
      hand.position.set(index === 0 ? -0.4 : 0.4, sitting ? 0.66 : 0.73, sitting ? 0.34 : 0);
    });
  };
  return { avatar, limbs, setSitting };
}

export default function OfficeWorld({ rooms, userId, selectedRoomId, onRoomSelect }: OfficeWorldProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const destinationRef = useRef<THREE.Vector3 | null>(null);
  const roomPositionsRef = useRef(new Map<string, THREE.Vector3>());
  const highlightRoomRef = useRef<(id: string | null) => void>(() => {});
  const selectRoomRef = useRef(onRoomSelect);
  const selectedRoomIdRef = useRef(selectedRoomId);
  const standUpRef = useRef<() => void>(() => {});
  const sitDownRef = useRef<() => void>(() => {});
  const [walking, setWalking] = useState(false);
  const [seated, setSeated] = useState(false);
  const [sceneError, setSceneError] = useState("");
  const [pressedKeys, setPressedKeys] = useState<string[]>([]);

  useEffect(() => { selectRoomRef.current = onRoomSelect; }, [onRoomSelect]);
  useEffect(() => { selectedRoomIdRef.current = selectedRoomId; }, [selectedRoomId]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setSeated(false);
    setWalking(false);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setSceneError("当前浏览器无法启动 3D 画面，请启用 WebGL 后重试。");
      return;
    }
    setSceneError("");
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.className = "office-canvas";
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute("aria-label", "3D 团队办公室，可用 WASD 移动");
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#d9e8e4");
    scene.fog = new THREE.Fog("#d9e8e4", 25, 62);

    const roomCount = Math.max(rooms.length, 1);
    const rowCount = Math.ceil(roomCount / 3);
    const width = 22;
    const depth = Math.max(15, rowCount * 3.2 + 7);
    const backWallZ = -depth / 2;

    scene.add(new THREE.HemisphereLight("#fff5e7", "#74827b", 2.25));
    const sun = new THREE.DirectionalLight("#fff1d2", 3.2);
    sun.position.set(-7, 15, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 20;
    sun.shadow.camera.bottom = -20;
    sun.shadow.bias = -0.0002;
    scene.add(sun);
    const fill = new THREE.DirectionalLight("#c6e4ed", 0.65);
    fill.position.set(8, 7, -9);
    scene.add(fill);

    const materials: Record<string, THREE.Material> = {
      floor: new THREE.MeshStandardMaterial({ color: "#d9cdb5", roughness: 0.94 }),
      wall: new THREE.MeshStandardMaterial({ color: "#f1eee1", roughness: 0.91 }),
      wood: new THREE.MeshStandardMaterial({ color: "#ae8057", roughness: 0.78 }),
      woodDark: new THREE.MeshStandardMaterial({ color: "#866342", roughness: 0.84 }),
      glass: new THREE.MeshStandardMaterial({ color: "#9fc9cb", roughness: 0.27, transparent: true, opacity: 0.34 }),
      glassFrame: new THREE.MeshStandardMaterial({ color: "#668783", roughness: 0.7 }),
      charcoal: new THREE.MeshStandardMaterial({ color: "#46575a", roughness: 0.5 }),
      screen: new THREE.MeshStandardMaterial({ color: "#9eb9ae", roughness: 0.42, emissive: "#55766c", emissiveIntensity: 0.12 }),
      keyboard: new THREE.MeshStandardMaterial({ color: "#d8d8ca", roughness: 0.72 }),
      seat: new THREE.MeshStandardMaterial({ color: "#73927b", roughness: 0.87 }),
      pot: new THREE.MeshStandardMaterial({ color: "#bd8768", roughness: 0.92 }),
      leaf: new THREE.MeshStandardMaterial({ color: "#729574", roughness: 0.9 }),
      leafDark: new THREE.MeshStandardMaterial({ color: "#54755a", roughness: 0.9 }),
    };

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), materials.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const gridMaterial = new THREE.LineBasicMaterial({ color: "#718675", transparent: true, opacity: 0.12 });
    const grid = new THREE.Group();
    for (let x = -width / 2; x <= width / 2; x += 1) {
      const line = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x, 0.012, -depth / 2),
        new THREE.Vector3(x, 0.012, depth / 2),
      ]);
      grid.add(new THREE.Line(line, gridMaterial));
    }
    for (let z = -depth / 2; z <= depth / 2; z += 1) {
      const line = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-width / 2, 0.012, z),
        new THREE.Vector3(width / 2, 0.012, z),
      ]);
      grid.add(new THREE.Line(line, gridMaterial));
    }
    scene.add(grid);
    addBox(scene, [width + 0.7, 0.28, depth + 0.7], [0, -0.22, 0], materials.woodDark);
    addBox(scene, [width + 0.35, 0.22, depth + 0.35], [0, -0.08, 0], materials.wood);

    addBox(scene, [width + 0.3, 3.5, 0.28], [0, 1.72, backWallZ], materials.wall);
    addBox(scene, [0.28, 3.4, depth], [-width / 2, 1.68, 0], materials.wall);
    addBox(scene, [0.28, 3.4, depth], [width / 2, 1.68, 0], materials.wall);
    addBox(scene, [width + 0.5, 0.35, 0.5], [0, 3.48, backWallZ], materials.woodDark);

    for (const windowX of [-6.7, 0, 6.7]) {
      addBox(scene, [4.1, 1.62, 0.08], [windowX, 2.13, backWallZ + 0.17], materials.glass);
      addBox(scene, [0.11, 1.76, 0.1], [windowX, 2.13, backWallZ + 0.12], materials.glassFrame);
      for (const frameX of [windowX - 2.05, windowX + 2.05]) {
        addBox(scene, [0.1, 1.78, 0.1], [frameX, 2.13, backWallZ + 0.12], materials.glassFrame);
      }
      addBox(scene, [4.2, 0.11, 0.12], [windowX, 2.13, backWallZ + 0.12], materials.glassFrame);
      addBox(scene, [4.2, 0.12, 0.12], [windowX, 1.32, backWallZ + 0.12], materials.glassFrame);
    }

    const roomRoots = new Map<string, THREE.Group>();
    const roomPositions = new Map<string, THREE.Vector3>();
    const roomHalos = new Map<string, THREE.Mesh>();
    const roomXs = [-6.6, 0, 6.6];
    rooms.forEach((room, index) => {
      const row = Math.floor(index / 3);
      const column = index % 3;
      const x = roomXs[column]!;
      const z = backWallZ + 2.55 + row * 3.2;
      const pod = new THREE.Group();
      pod.position.set(x, 0, z);
      pod.userData.roomId = room.id;

      const tile = new THREE.Mesh(
        new THREE.PlaneGeometry(5.8, 3.02),
        new THREE.MeshStandardMaterial({ color: index % 2 ? "#e1e7d8" : "#e4e6d9", roughness: 0.9 }),
      );
      tile.rotation.x = -Math.PI / 2;
      tile.position.y = 0.025;
      tile.receiveShadow = true;
      pod.add(tile);
      addBox(pod, [0.08, 1.62, 2.95], [-2.84, 0.82, 0], materials.glassFrame);
      addBox(pod, [0.05, 1.42, 2.76], [-2.78, 0.82, 0], materials.glass);
      addBox(pod, [0.08, 1.62, 2.95], [2.84, 0.82, 0], materials.glassFrame);
      addBox(pod, [0.05, 1.42, 2.76], [2.78, 0.82, 0], materials.glass);
      addBox(pod, [5.65, 1.62, 0.08], [0, 0.82, -1.48], materials.glassFrame);
      addBox(pod, [5.5, 1.42, 0.04], [0, 0.82, -1.45], materials.glass);
      addBox(pod, [2.25, 0.14, 1.04], [0, 0.77, -0.12], materials.wood);
      addBox(pod, [0.1, 0.72, 0.1], [-0.84, 0.36, -0.12], materials.woodDark);
      addBox(pod, [0.1, 0.72, 0.1], [0.84, 0.36, -0.12], materials.woodDark);
      makeChair(pod, -1.56, -0.12, materials.woodDark, materials.seat);
      makeChair(pod, 1.56, -0.12, materials.woodDark, materials.seat);
      makeChair(pod, 0, 0.78, materials.woodDark, materials.seat);
      const sign = makeRoomSign(room.name);
      if (sign) {
        sign.position.set(0, 1.98, 1.48);
        pod.add(sign);
      }

      const halo = new THREE.Mesh(
        new THREE.RingGeometry(1.25, 1.42, 32),
        new THREE.MeshBasicMaterial({ color: "#e7bc6d", transparent: true, opacity: 0 }),
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(0, 0.045, 0.72);
      pod.add(halo);
      scene.add(pod);
      roomRoots.set(room.id, pod);
      roomPositions.set(room.id, new THREE.Vector3(x, 0, z + 2.05));
      roomHalos.set(room.id, halo);
    });

    const commonZ = depth / 2 - 4.2;
    makeDesk(scene, -6.5, commonZ, materials);
    makeDesk(scene, 6.5, commonZ, materials);
    const userDeskX = Array.from(userId).reduce((total, character) => total + character.charCodeAt(0), 0) % 2 ? -6.5 : 6.5;
    const deskSign = makeRoomSign("我的工位");
    if (deskSign) {
      deskSign.position.set(userDeskX, 2.45, commonZ - 0.9);
      scene.add(deskSign);
    }
    addPlant(scene, -9.1, depth / 2 - 1.6, materials);
    addPlant(scene, 9.1, depth / 2 - 1.6, materials);

    const { avatar, limbs, setSitting } = makeAvatar();
    avatar.position.set(0, 0, depth / 2 - 2);
    scene.add(avatar);
    const playerTarget = new THREE.Vector3();
    destinationRef.current = null;

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    const yaw = { value: 0 };
    const cameraDistance = { value: 11 };
    const cameraHeight = 11.8;
    const controls = new Set<string>();
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDown = false;
    let dragged = false;
    let pointerX = 0;
    let pointerY = 0;
    let lastPointerX = 0;
    let moving = false;
    let isSeated = false;
    let sitRequested = false;
    let animationId = 0;
    let lastFrameTime = 0;
    let elapsedTime = 0;

    const updateHighlights = (selectedId: string | null) => {
      for (const [id, halo] of roomHalos) {
        const material = halo.material as THREE.MeshBasicMaterial;
        material.opacity = id === selectedId ? 0.9 : 0;
      }
    };
    highlightRoomRef.current = updateHighlights;
    updateHighlights(selectedRoomIdRef.current);
    roomPositionsRef.current = roomPositions;

    const moveToRoom = (id: string) => {
      const position = roomPositions.get(id);
      if (!position) return;
      standUpRef.current();
      playerTarget.set(position.x, 0, position.z);
      destinationRef.current = playerTarget.clone();
    };
    if (selectedRoomIdRef.current) moveToRoom(selectedRoomIdRef.current);

    const resize = () => {
      const { clientWidth, clientHeight } = host;
      if (!clientWidth || !clientHeight) return;
      camera.aspect = clientWidth / clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(clientWidth, clientHeight, false);
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      renderer.domElement.focus();
      renderer.domElement.setPointerCapture(event.pointerId);
      pointerDown = true;
      dragged = false;
      pointerX = event.clientX;
      pointerY = event.clientY;
      lastPointerX = event.clientX;
      renderer.domElement.style.cursor = "grabbing";
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!pointerDown) return;
      const deltaX = event.clientX - lastPointerX;
      lastPointerX = event.clientX;
      if (Math.abs(event.clientX - pointerX) + Math.abs(event.clientY - pointerY) > 5) dragged = true;
      if (dragged) yaw.value += deltaX * 0.008;
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!pointerDown) return;
      pointerDown = false;
      renderer.domElement.style.cursor = "grab";
      if (dragged) return;

      const bounds = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
      pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const roomHit = raycaster.intersectObjects(Array.from(roomRoots.values()), true)[0];
      if (roomHit) {
        let hitObject: THREE.Object3D | null = roomHit.object;
        while (hitObject && typeof hitObject.userData.roomId !== "string") hitObject = hitObject.parent;
        const roomId = hitObject?.userData.roomId as string | undefined;
        if (roomId) {
          selectRoomRef.current(roomId);
          moveToRoom(roomId);
          return;
        }
      }
      const floorHit = raycaster.intersectObject(floor, false)[0];
      if (floorHit) {
        standUpRef.current();
        selectRoomRef.current(null);
        destinationRef.current = floorHit.point.clone();
        destinationRef.current.x = THREE.MathUtils.clamp(destinationRef.current.x, -width / 2 + 0.75, width / 2 - 0.75);
        destinationRef.current.z = THREE.MathUtils.clamp(destinationRef.current.z, -depth / 2 + 0.75, depth / 2 - 0.75);
      }
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      cameraDistance.value = THREE.MathUtils.clamp(cameraDistance.value + event.deltaY * 0.008, 7, 17);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.activeElement !== renderer.domElement) return;
      const key = event.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright"].includes(key)) {
        standUpRef.current();
        event.preventDefault();
        controls.add(key);
        setPressedKeys(Array.from(controls));
      }
      if (key === "e" && selectedRoomIdRef.current) moveToRoom(selectedRoomIdRef.current);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      controls.delete(event.key.toLowerCase());
      setPressedKeys(Array.from(controls));
    };
    const clearKeys = () => {
      controls.clear();
      setPressedKeys([]);
    };
    const standUp = () => {
      sitRequested = false;
      if (!isSeated) return;
      isSeated = false;
      setSeated(false);
      setSitting(false);
    };
    standUpRef.current = standUp;
    const sitAtWorkstation = () => {
      if (isSeated) {
        standUp();
        return;
      }
      selectRoomRef.current(null);
      sitRequested = true;
      playerTarget.set(userDeskX, 0, commonZ + 0.98);
      destinationRef.current = playerTarget.clone();
    };
    sitDownRef.current = sitAtWorkstation;

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", onPointerUp);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearKeys);

    const animate = (time: number) => {
      animationId = window.requestAnimationFrame(animate);
      const delta = lastFrameTime ? Math.min((time - lastFrameTime) / 1000, 0.05) : 0;
      lastFrameTime = time;
      elapsedTime += delta;
      const forwardX = Math.sin(yaw.value);
      const forwardZ = -Math.cos(yaw.value);
      const rightX = Math.cos(yaw.value);
      const rightZ = Math.sin(yaw.value);
      const direction = new THREE.Vector3();
      if (controls.has("w") || controls.has("arrowup")) direction.add(new THREE.Vector3(forwardX, 0, forwardZ));
      if (controls.has("s") || controls.has("arrowdown")) direction.add(new THREE.Vector3(-forwardX, 0, -forwardZ));
      if (controls.has("d") || controls.has("arrowright")) direction.add(new THREE.Vector3(rightX, 0, rightZ));
      if (controls.has("a") || controls.has("arrowleft")) direction.add(new THREE.Vector3(-rightX, 0, -rightZ));
      if (direction.lengthSq() > 0) {
        direction.normalize();
        destinationRef.current = null;
        avatar.position.addScaledVector(direction, 4.2 * delta);
        avatar.position.x = THREE.MathUtils.clamp(avatar.position.x, -width / 2 + 0.75, width / 2 - 0.75);
        avatar.position.z = THREE.MathUtils.clamp(avatar.position.z, -depth / 2 + 0.75, depth / 2 - 0.75);
        avatar.rotation.y = Math.atan2(direction.x, direction.z);
      } else if (destinationRef.current) {
        const offset = destinationRef.current.clone().sub(avatar.position);
        offset.y = 0;
        const distance = offset.length();
        if (distance < 0.14) {
          destinationRef.current = null;
          if (sitRequested) {
            sitRequested = false;
            isSeated = true;
            setSeated(true);
            avatar.rotation.y = Math.PI;
            setSitting(true);
          }
        } else {
          offset.normalize();
          const step = Math.min(distance, 4.2 * delta);
          avatar.position.addScaledVector(offset, step);
          avatar.rotation.y = Math.atan2(offset.x, offset.z);
        }
      }

      const isMoving = direction.lengthSq() > 0 || destinationRef.current !== null;
      if (isMoving !== moving) {
        moving = isMoving;
        setWalking(moving);
      }
      const walkPhase = elapsedTime * 9;
      limbs.forEach((limb, index) => {
        if (!isSeated) limb.rotation.x = moving ? Math.sin(walkPhase + (index % 2) * Math.PI) * 0.36 : 0;
      });

      camera.position.set(
        avatar.position.x + Math.sin(yaw.value) * cameraDistance.value,
        avatar.position.y + cameraHeight,
        avatar.position.z + Math.cos(yaw.value) * cameraDistance.value,
      );
      camera.lookAt(avatar.position.x, avatar.position.y + 0.7, avatar.position.z - 2.4);
      renderer.render(scene, camera);
    };
    animationId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(animationId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerUp);
      renderer.domElement.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearKeys);
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
        objectMaterials.forEach((material) => {
          if (material instanceof THREE.MeshBasicMaterial || material instanceof THREE.MeshStandardMaterial) {
            material.map?.dispose();
          }
          material.dispose();
        });
      });
      gridMaterial.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      roomPositionsRef.current.clear();
      highlightRoomRef.current = () => {};
      standUpRef.current = () => {};
      sitDownRef.current = () => {};
      destinationRef.current = null;
    };
  }, [rooms]);

  useEffect(() => {
    selectedRoomIdRef.current = selectedRoomId;
    highlightRoomRef.current(selectedRoomId);
    const position = selectedRoomId ? roomPositionsRef.current.get(selectedRoomId) : undefined;
    if (position) {
      standUpRef.current();
      destinationRef.current = new THREE.Vector3(position.x, 0, position.z);
    }
  }, [selectedRoomId]);

  return (
    <section className="office-world" aria-label="3D 团队办公室" data-walking={walking}>
      <div className="world-canvas-host" ref={hostRef} />
      {sceneError && <div className="world-error" role="alert">{sceneError}</div>}
      <div className="world-top-card">
        <span className="world-live"><i /> 线上办公室</span>
        <strong>{selectedRoomId ? rooms.find((room) => room.id === selectedRoomId)?.name ?? "团队办公室" : "公共办公区"}</strong>
        <small>{walking ? "正在移动…" : "点击房间即可前往"}</small>
      </div>
      <button className={`world-seat-button${seated ? " seated" : ""}`} onClick={() => {
        const canvas = hostRef.current?.querySelector("canvas");
        canvas?.focus();
        if (seated) {
          standUpRef.current();
          return;
        }
        sitDownRef.current();
      }} aria-pressed={seated}>
        {seated ? "起身" : "坐到我的工位"}
      </button>
      <div className="world-crosshair" aria-hidden="true">⌖</div>
      <div className="world-controls">
        <div className="world-key-cluster" aria-label="移动按键">
          <kbd className={pressedKeys.includes("w") || pressedKeys.includes("arrowup") ? "pressed" : ""}>W</kbd>
          <span>
            <kbd className={pressedKeys.includes("a") || pressedKeys.includes("arrowleft") ? "pressed" : ""}>A</kbd>
            <kbd className={pressedKeys.includes("s") || pressedKeys.includes("arrowdown") ? "pressed" : ""}>S</kbd>
            <kbd className={pressedKeys.includes("d") || pressedKeys.includes("arrowright") ? "pressed" : ""}>D</kbd>
          </span>
        </div>
        <div className="world-control-copy"><strong>探索办公室</strong><span>WASD 移动 · 拖动鼠标旋转视角 · 滚轮缩放</span><span>点击地面行走 · 点击会议室前往</span></div>
        <span className="world-mouse-hint">点击场景后即可使用键盘</span>
      </div>
    </section>
  );
}
