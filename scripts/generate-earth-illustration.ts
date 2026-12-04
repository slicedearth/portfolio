import { readFile } from "node:fs/promises"
import sharp from "sharp"

type Position = [number, number]
type Ring = Position[]
type Geometry =
  | { type: "Polygon"; coordinates: Ring[] }
  | { type: "MultiPolygon"; coordinates: Ring[][] }
type RGB = [number, number, number]

const geography = JSON.parse(
  await readFile("src/assets/data/natural-earth-land-110m.json", "utf8"),
) as { features: { geometry: Geometry }[] }
const mapWidth = 4096
const mapHeight = mapWidth / 2
const landPaths = geography.features.map(({ geometry }) => {
  const rings =
    geometry.type === "Polygon"
      ? geometry.coordinates
      : geometry.coordinates.flat()
  const path = rings
    .map(
      ring =>
        ring
          .map(([lon, lat], index) => {
            const x = ((lon + 180) / 360) * mapWidth
            const y = ((90 - lat) / 180) * mapHeight
            return `${index ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`
          })
          .join(" ") + "Z",
    )
    .join(" ")
  return `<path d="${path}"/>`
})
const land = await sharp(
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${mapWidth}" height="${mapHeight}">
    <rect width="100%" height="100%" fill="black"/>
    <g fill="white" stroke="#798080" stroke-width="1.7" fill-rule="evenodd">${landPaths.join("")}</g>
  </svg>`),
)
  .greyscale()
  .raw()
  .toBuffer()

const radians = Math.PI / 180
const latitude = 20 * radians
const longitude = 13 * radians
const cosLat = Math.cos(latitude)
const sinLat = Math.sin(latitude)
const cosLon = Math.cos(longitude)
const sinLon = Math.sin(longitude)
const longitudeTilt = -9 * radians
const cosTilt = Math.cos(longitudeTilt)
const sinTilt = Math.sin(longitudeTilt)

const width = 1440
const height = 1390
const radius = 517
const normalX = -0.3
const normalZ = 0.28
const normalY = Math.sqrt(1 - normalX ** 2 - normalZ ** 2)
const plane = 0.19
const capRadius = Math.sqrt(1 - plane ** 2)
const offset = 0.289
const pixels = Buffer.alloc(width * height * 4)
const clamp = (value: number) => Math.max(0, Math.min(1, value))
const mix = (a: number, b: number, t: number) => a + (b - a) * t

function grain(x: number, y: number) {
  const seed = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  const hash = Math.imul(seed ^ (seed >>> 13), 1274126177)
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967295
}

const ocean: RGB = [36, 86, 119]
const continent: RGB = [153, 181, 162]
const coast: RGB = [188, 204, 180]

function surfaceColour(x: number, y: number, z: number): RGB {
  const east = x * cosTilt + y * sinTilt
  const north = y * cosTilt - x * sinTilt
  const forward = z * cosLat - north * sinLat
  const lat = Math.asin(north * cosLat + z * sinLat)
  const lon = Math.atan2(
    east * cosLon + forward * sinLon,
    forward * cosLon - east * sinLon,
  )
  const u = Math.min(
    mapWidth - 1,
    Math.floor(((lon / Math.PI + 1) * mapWidth) / 2),
  )
  const v = Math.min(
    mapHeight - 1,
    Math.floor((0.5 - lat / Math.PI) * mapHeight),
  )
  const landCover = land[v * mapWidth + u] / 255
  const edge = clamp(1 - Math.abs(landCover - 0.52) * 6)
  const daylight = clamp(0.48 * y - 0.36 * x + 0.77 * z)
  const shade = 0.43 + 0.57 * daylight
  const line = (angle: number, scale: number) =>
    clamp((0.018 - Math.abs(Math.sin(angle * 12))) * scale)
  const grid = Math.max(line(lat, 65), line(lon, 50 * Math.cos(lat)))
  const shelf = 0.92 + 0.08 * Math.cos(lat * 2)
  return ocean.map(
    (channel, i) =>
      mix(
        mix(channel * shelf, continent[i], landCover),
        coast[i],
        edge * 0.84,
      ) *
        shade +
      grid * (1 - landCover * 0.7) * 18,
  ) as RGB
}

const core: RGB[] = [
  [160, 133, 102],
  [138, 107, 89],
  [111, 106, 101],
  [102, 116, 113],
  [72, 94, 106],
  [115, 139, 140],
]

function interiorColour(x: number, y: number, z: number, speckle: number): RGB {
  const across = (normalY * x - normalX * y) / Math.hypot(normalX, normalY)
  const slope = (z - plane * normalZ) / Math.hypot(normalX, normalY)
  const radial =
    Math.hypot(x - plane * normalX, y - plane * normalY, z - plane * normalZ) /
    capRadius
  const angle = Math.atan2(slope, across)
  const bedding =
    radial +
    0.014 * Math.sin(angle * 5 + radial * 8) +
    0.005 * Math.sin(angle * 17 - radial * 20)
  const layer =
    bedding < 0.19
      ? 0
      : bedding < 0.36
        ? 1
        : bedding < 0.55
          ? 2
          : bedding < 0.7
            ? 3
            : bedding < 0.95
              ? 4
              : 5
  const strata =
    5 * Math.sin(bedding * 146) +
    4 * Math.sin(bedding * 315 + Math.cos(angle * 9)) -
    (Math.sin(bedding * 440) > 0.62 ? 9 : 0)
  const light = 0.96 - across * 0.14 - slope * 0.07
  const lip = clamp((radial - 0.979) / 0.021)
  return core[layer].map((channel, i) =>
    mix(channel * light + strata + speckle * 13, coast[i] * 0.8, lip * 0.45),
  ) as RGB
}

for (let row = 0; row < height; row += 1) {
  for (let column = 0; column < width; column += 1) {
    const u = (column + 0.5 - width / 2) / radius
    const v = (height / 2 - row - 0.5) / radius
    let depth = -Infinity
    const speckle = grain(column, row) - 0.5
    let colour: RGB | undefined

    // Intersect one sphere per half, retaining opposite sides of the same cut.
    for (const side of [-1, 1]) {
      const shift = side * offset
      const x = u - normalX * shift
      const y = v - normalY * shift
      const squared = x * x + y * y
      if (squared > 1) continue
      const z = Math.sqrt(1 - squared)
      const heightOnAxis = normalX * x + normalY * y + normalZ * z
      const cameraDepth = z + normalZ * shift
      if (side * (heightOnAxis - plane) >= 0 && cameraDepth > depth) {
        colour = surfaceColour(x, y, z)
        depth = cameraDepth
      }
      if (side === 1) continue
      // The exposed disc closes the lower half wherever the sphere was cut away.
      const cap = (plane - normalX * x - normalY * y) / normalZ
      if (cap + normalZ * shift > depth && squared + cap * cap <= 1) {
        colour = interiorColour(x, y, cap, speckle)
        depth = cap + normalZ * shift
      }
    }

    if (!colour) continue
    const pixel = (row * width + column) * 4
    for (let i = 0; i < 3; i += 1)
      pixels[pixel + i] = Math.round(Math.max(0, Math.min(255, colour[i])))
    pixels[pixel + 3] = 255
  }
}

await sharp(pixels, { raw: { width, height, channels: 4 } })
  .webp({ quality: 90, effort: 6 })
  .toFile("src/assets/brand/hero-slicedearth.webp")
