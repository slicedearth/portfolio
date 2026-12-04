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
const normalX = -0.33
const normalZ = 0.285
const normalY = Math.sqrt(1 - normalX ** 2 - normalZ ** 2)
const plane = 0.19
const capRadius = Math.sqrt(1 - plane ** 2)
const offset = 0.316
const pixels = Buffer.alloc(width * height * 4)
const clamp = (value: number) => Math.max(0, Math.min(1, value))
const mix = (a: number, b: number, t: number) => a + (b - a) * t

function grain(x: number, y: number) {
  const seed = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  const hash = Math.imul(seed ^ (seed >>> 13), 1274126177)
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967295
}

const ocean: RGB = [36, 76, 110]
const continent: RGB = [143, 169, 156]
const coast: RGB = [171, 200, 188]

function surfaceColour(x: number, y: number, z: number, speckle: number): RGB {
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
  const edge = clamp(1 - Math.abs(landCover - 0.52) * 7)
  const daylight = clamp(0.42 * y - 0.33 * x + 0.78 * z)
  const shade = 0.48 + 0.48 * daylight
  const line = (angle: number, scale: number) =>
    clamp((0.018 - Math.abs(Math.sin(angle * 12))) * scale)
  const grid = Math.max(line(lat, 65), line(lon, 55 * Math.cos(lat)))
  const texture =
    Math.sin(39 * north + 32 * east + 5 * Math.sin(9 * north)) +
    0.55 * Math.sin(57 * east - 31 * north)
  const hatch = Math.sin((x + 0.54 * y) * 530 + z * 17 + texture) > 0.62 ? 1 : 0
  const shading = speckle * 7 + texture * 2.4 - hatch * (3 + 7 * (1 - daylight))
  const rim = clamp(1 - z / 0.077)
  return ocean.map((channel, i) =>
    mix(
      mix(mix(channel, continent[i], landCover), coast[i], edge * 0.7) * shade +
        grid * (1 - landCover * 0.6) * 16 +
        shading,
      coast[i] * 0.69,
      rim * 0.65,
    ),
  ) as RGB
}

const core: RGB[] = [
  [173, 138, 102],
  [123, 91, 73],
  [109, 109, 112],
  [77, 94, 102],
  [111, 135, 137],
]

function interiorColour(x: number, y: number, z: number, speckle: number): RGB {
  const radial =
    Math.hypot(x - plane * normalX, y - plane * normalY, z - plane * normalZ) /
    capRadius
  const angle = Math.atan2(y - plane * normalY, x - plane * normalX)
  const bedding =
    radial +
    0.008 * Math.sin(angle * 9 + radial * 6) +
    0.006 * Math.sin(angle * 17 - radial * 20)
  const layer =
    bedding < 0.23
      ? 0
      : bedding < 0.43
        ? 1
        : bedding < 0.68
          ? 2
          : bedding < 0.93
            ? 3
            : 4
  const strata =
    5 * Math.sin(bedding * 185) +
    4 * Math.sin(bedding * 407 + Math.cos(angle * 9)) -
    (Math.sin(bedding * 560) > 0.65 ? 9 : 0)
  const hatch = Math.sin(x * 695 + y * 210) > 0.65 ? 5 : 0
  const light = 0.91 - x * 0.1 + y * 0.09
  const lip = clamp((radial - 0.979) / 0.021)
  return core[layer].map((channel, i) =>
    mix(
      channel * light + strata + speckle * 11 - hatch,
      coast[i] * 0.83,
      lip * 0.64,
    ),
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
        colour = surfaceColour(x, y, z, speckle)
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
