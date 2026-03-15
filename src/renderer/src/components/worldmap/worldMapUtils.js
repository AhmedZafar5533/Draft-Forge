/**
 * World Map Utilities — pure JS, no dependencies.
 * Organic blob regions, linked borders, city sub-regions,
 * biome icon positions, and sea feature areas.
 */

const TWO_PI = Math.PI * 2

function hash(str) {
    let h = 5381
    for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0
    return Math.abs(h) || 1
}

function rng(seed) {
    let s = seed
    return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}

// Biome visual config
export const BIOME = {
    plains: { bg: '#c2d4a0', stroke: '#98b070', label: 'Plains', icon: 'grass' },
    forest: { bg: '#78a85c', stroke: '#5a8a3c', label: 'Forest', icon: 'tree' },
    desert: { bg: '#e0cc88', stroke: '#c8aa60', label: 'Desert', icon: 'dune' },
    wasteland: { bg: '#a89080', stroke: '#887060', label: 'Wasteland', icon: 'skull' },
    mountains: { bg: '#a09890', stroke: '#807870', label: 'Mountains', icon: 'mountain' },
    'snow-mountains': { bg: '#c8ccda', stroke: '#a0a8b8', label: 'Snowy Mts', icon: 'snowmtn' },
    sea: { bg: '#82b4d4', stroke: '#5a90b0', label: 'Sea/Ocean', icon: 'wave' },
}

const EMPIRE_TINTS = [
    'rgba(190,55,55,0.14)', 'rgba(45,85,190,0.14)',
    'rgba(190,145,40,0.14)', 'rgba(50,165,70,0.14)',
    'rgba(145,50,190,0.14)', 'rgba(40,175,175,0.14)',
    'rgba(190,120,30,0.14)', 'rgba(95,55,190,0.14)',
]

/** Smooth closed blob from control points (Catmull-Rom → Bezier). */
function blobPath(pts) {
    const n = pts.length
    if (n < 3) return ''
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
    for (let i = 0; i < n; i++) {
        const p0 = pts[(i - 1 + n) % n], p1 = pts[i]
        const p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n]
        d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)},${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)},${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
    }
    return d + 'Z'
}

/** Generate blob points around center. */
function makeBlob(cx, cy, rx, ry, rand, count = 12) {
    const pts = []
    for (let i = 0; i < count; i++) {
        const a = (i / count) * TWO_PI
        const j = 0.82 + rand() * 0.36
        pts.push([cx + Math.cos(a) * rx * j, cy + Math.sin(a) * ry * j])
    }
    return pts
}

/** Scatter biome icons inside a polygon-ish area. */
function scatterIcons(cx, cy, rx, ry, biomeId, rand, count = 5) {
    const icons = []
    for (let i = 0; i < count; i++) {
        const a = rand() * TWO_PI
        const dr = 0.2 + rand() * 0.55
        icons.push({
            x: cx + Math.cos(a) * rx * dr,
            y: cy + Math.sin(a) * ry * dr,
            type: BIOME[biomeId]?.icon || 'grass',
        })
    }
    return icons
}

/**
 * Build the full map model from worldData.
 */
export function buildMapModel(data, W, H) {
    if (W < 50 || H < 50) return null
    const { worldName = '', empires = [], globalFeatures = [] } = data
    const rand = rng(hash(worldName || 'w'))
    const pad = 55
    const topPad = worldName ? 65 : pad
    const usableW = W - pad * 2
    const usableH = H - topPad - pad

    // ──── Sea / Global Feature areas ────
    const seaAreas = []
    const featureLabels = []
    const edgeSlots = [
        // bottom-center, top-center, left, right, bottom-left, etc
        { ax: 0.5, ay: 1.05, sx: 0.35, sy: 0.18 },
        { ax: 0.5, ay: -0.08, sx: 0.35, sy: 0.15 },
        { ax: -0.08, ay: 0.5, sx: 0.18, sy: 0.35 },
        { ax: 1.08, ay: 0.5, sx: 0.18, sy: 0.35 },
        { ax: 0.15, ay: 1.0, sx: 0.2, sy: 0.15 },
        { ax: 0.85, ay: 1.0, sx: 0.2, sy: 0.15 },
        { ax: 0.15, ay: -0.02, sx: 0.2, sy: 0.12 },
        { ax: 0.85, ay: -0.02, sx: 0.2, sy: 0.12 },
    ]
        ; (globalFeatures || []).forEach((gf, i) => {
            const name = typeof gf === 'string' ? gf : gf.name
            const bio = typeof gf === 'string' ? 'sea' : (gf.biome || 'sea')
            const slot = edgeSlots[i % edgeSlots.length]
            const cx = pad + usableW * slot.ax
            const cy = topPad + usableH * slot.ay
            const rx = usableW * slot.sx
            const ry = usableH * slot.sy
            const pts = makeBlob(cx, cy, rx, ry, rand, 10)
            const path = blobPath(pts)
            const biome = BIOME[bio] || BIOME.sea
            const icons = scatterIcons(cx, cy, rx * 0.7, ry * 0.7, bio, rand, 4)
            seaAreas.push({ cx, cy, rx, ry, path, biome, name, icons })
            featureLabels.push({ x: cx, y: cy, name, rot: 0 })
        })

    // ──── Empire regions ────
    const regions = []
    if (empires.length > 0) {
        const n = empires.length
        const cols = Math.ceil(Math.sqrt(n * (usableW / usableH)))
        const rows = Math.ceil(n / cols)
        const cellW = usableW / cols
        const cellH = usableH / rows

        empires.forEach((emp, i) => {
            const col = i % cols
            const row = Math.floor(i / cols)
            const cx = pad + cellW * col + cellW / 2 + (rand() - 0.5) * cellW * 0.15
            const cy = topPad + cellH * row + cellH / 2 + (rand() - 0.5) * cellH * 0.15
            const rx = cellW * 0.44
            const ry = cellH * 0.44
            const pts = makeBlob(cx, cy, rx, ry, rand)
            const path = blobPath(pts)
            const biome = BIOME[emp.biome] || BIOME.plains
            const tint = EMPIRE_TINTS[i % EMPIRE_TINTS.length]
            const icons = scatterIcons(cx, cy, rx * 0.6, ry * 0.6, emp.biome || 'plains', rand, 6)
            regions.push({ ...emp, cx, cy, rx, ry, pts, path, biome, tint, idx: i, icons })
        })
    }

    // ──── Linked borders between adjacent empires ────
    const linkedBorders = []
    for (let i = 0; i < regions.length; i++) {
        for (let j = i + 1; j < regions.length; j++) {
            const a = regions[i], b = regions[j]
            const dx = b.cx - a.cx, dy = b.cy - a.cy
            const dist = Math.sqrt(dx * dx + dy * dy)
            const overlap = (a.rx + b.rx) * 0.8
            if (dist < overlap + 80) {
                // Shared border = line segment perpendicular to axis between centers, at midpoint
                const mx = (a.cx + b.cx) / 2, my = (a.cy + b.cy) / 2
                const nx = -dy / dist, ny = dx / dist
                const len = Math.min(a.ry, b.ry) * 0.7
                linkedBorders.push({
                    x1: mx + nx * len, y1: my + ny * len,
                    x2: mx - nx * len, y2: my - ny * len,
                    empA: i, empB: j,
                })
            }
        }
    }

    // ──── Cities with boundary blobs ────
    const cities = []
    const landmarks = []
    const roads = []

    regions.forEach((reg) => {
        const cityCenters = []
            ; (reg.cities || []).forEach((city, cI) => {
                const angle = (cI / Math.max(1, reg.cities.length)) * TWO_PI + rand() * 0.4
                const dist = 0.25 + rand() * 0.4
                const x = reg.cx + Math.cos(angle) * reg.rx * dist
                const y = reg.cy + Math.sin(angle) * reg.ry * dist
                const biomeId = city.biome || reg.biome || 'plains'
                const biome = BIOME[biomeId] || BIOME.plains

                // City boundary blob (small ellipse for the city zone)
                const cityR = 28 + (city.landmarks || []).length * 6
                const cityPts = makeBlob(x, y, cityR, cityR * 0.85, rand, 8)
                const cityPath = blobPath(cityPts)
                const cityIcons = scatterIcons(x, y, cityR * 0.4, cityR * 0.35, biomeId, rand, 2)

                cities.push({ x, y, name: city.cityName, biome, biomeId, empIdx: reg.idx, cityPath, cityR, icons: cityIcons })
                cityCenters.push({ x, y })

                    // Landmarks within city boundary
                    ; (city.landmarks || []).forEach((lm, lI) => {
                        const la = (lI / city.landmarks.length) * TWO_PI - Math.PI / 2
                        const lr = cityR * 0.55 + rand() * 6
                        landmarks.push({
                            x: x + Math.cos(la) * lr,
                            y: y + Math.sin(la) * lr,
                            name: lm, cx: x, cy: y,
                        })
                    })
            })

        // Roads
        for (let i = 0; i < cityCenters.length; i++) {
            for (let j = i + 1; j < cityCenters.length; j++) {
                const a = cityCenters[i], b = cityCenters[j]
                const ox = (rand() - 0.5) * 25, oy = (rand() - 0.5) * 25
                roads.push(`M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${((a.x + b.x) / 2 + ox).toFixed(1)} ${((a.y + b.y) / 2 + oy).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`)
            }
        }
    })

    return { regions, seaAreas, linkedBorders, cities, landmarks, roads, featureLabels }
}
