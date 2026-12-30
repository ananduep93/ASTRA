import programs from "@/data/programs";
// ASTRA FEST (X, elevation, Z), focal height and camera offset.
// The ID is shared by the Blender object and Design A registration.
const venues = [
  ["scavenger-hunt", 0, 46, 391, 14, 18, 22, 74],
  ["logo-design", -145, 56, 350, 14, 26, 23, 69],
  ["face-painting", -150, 59, 250, 15, -22, 19, 70],
  ["photography", -330, 61, 260, 16, -20, 22, 75],
  ["mini-militia", -355, 106, 55, 11, -37, 33, 68],
  ["e-sports", -310, 111, -50, 14, 30, 24, 75],
  ["coding-competition", -220, 140, -190, 16, 30, 23, 78],
  ["corporate-walk", -124, 137, -247, 16, -15, 23, 82],
  ["best-manager", 0, 222, -360, 48, 0, 36, 185],
  ["shark-tank", 112, 122, -130, 14, 25, 29, 74],
  ["rj-hunt", 200, 127, -160, 20, 22, 23, 81],
  ["reel-making", 330, 106, -90, 13, -21, 22, 79],
  ["business-quiz", 310, 57, 220, 14, 30, 24, 79],
  ["marketing-game", 252, 57, 315, 16, -23, 24, 75],
  ["theme-dance", 150, 57, 250, 16, 31, 25, 79],
  ["reverse-marketing", 136, 83, 125, 15, -34, 26, 72],
  ["best-social-worker", 118, 107, -12, 14, 32, 29, 70],
  ["fashion-show-group", 0, 73, 60, 13, 12, 22, 80],
  ["fashion-show-single", -120, 92, 125, 16, -19, 20, 76],
];
export const stops = [
  {
    id: null,
    name: "ASTRA",
    focus: [0, 108, 0],
    eye: [0, 437, 1090],
  },
  {
    id: null,
    name: "Entrance",
    base: [0, 29, 515],
    focus: [0, 48, 515],
    eye: [0, 66, 600],
  },
  ...venues.map(([id, x, y, z, h, dx, dy, dz]) => ({
    id,
    ...programs.find((p) => p.id === id),
    base: [x, y, z],
    focus: [x, y + h, z],
    eye: [x + dx, y + h + dy, z + dz],
  })),
];
