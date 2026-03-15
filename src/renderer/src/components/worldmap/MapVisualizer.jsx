import React, { useMemo, useRef, useEffect, useState } from 'react'
import { buildMapModel, BIOME } from './worldMapUtils'

/**
 * SVG biome icon components — small decorative shapes.
 */
const BiomeIcon = ({ x, y, type }) => {
    switch (type) {
        case 'tree':
            return (
                <g transform={`translate(${x},${y})`} opacity="0.4">
                    <polygon points="0,-8 -5,0 5,0" fill="#3a7030" />
                    <polygon points="0,-5 -4,1 4,1" fill="#4a8a3a" />
                    <rect x="-1" y="0" width="2" height="4" fill="#6a5040" />
                </g>
            )
        case 'mountain':
            return (
                <g transform={`translate(${x},${y})`} opacity="0.35">
                    <polygon points="0,-10 -8,4 8,4" fill="#807068" stroke="#6a5a50" strokeWidth="0.5" />
                    <polygon points="0,-10 -3,-4 3,-4" fill="#a09890" opacity="0.6" />
                </g>
            )
        case 'snowmtn':
            return (
                <g transform={`translate(${x},${y})`} opacity="0.4">
                    <polygon points="0,-10 -8,4 8,4" fill="#a0a8b8" stroke="#8890a0" strokeWidth="0.5" />
                    <polygon points="0,-10 -3,-4 3,-4" fill="#e8ecf4" />
                </g>
            )
        case 'dune':
            return (
                <g transform={`translate(${x},${y})`} opacity="0.3">
                    <path d="M-8 2 Q-4 -4 0 2 Q4 -3 8 2" fill="none" stroke="#c0a050" strokeWidth="1.2" />
                    <path d="M-6 5 Q-2 0 2 5 Q5 1 8 5" fill="none" stroke="#c0a050" strokeWidth="0.8" />
                </g>
            )
        case 'wave':
            return (
                <g transform={`translate(${x},${y})`} opacity="0.25">
                    <path d="M-8 0 Q-4 -4 0 0 Q4 4 8 0" fill="none" stroke="#4a80a8" strokeWidth="1" />
                    <path d="M-6 4 Q-2 0 2 4 Q5 8 8 4" fill="none" stroke="#4a80a8" strokeWidth="0.7" />
                </g>
            )
        case 'skull':
            return (
                <g transform={`translate(${x},${y})`} opacity="0.25">
                    <circle r="4" fill="none" stroke="#705848" strokeWidth="0.8" />
                    <circle cx="-1.5" cy="-1" r="1" fill="#705848" />
                    <circle cx="1.5" cy="-1" r="1" fill="#705848" />
                    <path d="M-1.5 2 L0 1.5 L1.5 2" fill="none" stroke="#705848" strokeWidth="0.5" />
                </g>
            )
        default: // grass
            return (
                <g transform={`translate(${x},${y})`} opacity="0.25">
                    <path d="M0 3 L-1 -3 M0 3 L1 -4 M0 3 L2 -2" fill="none" stroke="#7a9a50" strokeWidth="0.7" />
                </g>
            )
    }
}

const MapVisualizer = ({ worldData }) => {
    const ref = useRef(null)
    const [dims, setDims] = useState({ w: 900, h: 650 })

    useEffect(() => {
        const el = ref.current
        if (!el) return
        const obs = new ResizeObserver(([e]) => {
            const { width, height } = e.contentRect
            if (width > 0 && height > 0) setDims({ w: Math.round(width), h: Math.round(height) })
        })
        obs.observe(el)
        return () => obs.disconnect()
    }, [])

    const { w: W, h: H } = dims
    const model = useMemo(() => buildMapModel(worldData, W, H), [worldData, W, H])

    const hasContent = (worldData.empires || []).length > 0 || (worldData.globalFeatures || []).length > 0

    return (
        <div className="wm-vis" ref={ref}>
            <svg viewBox={`0 0 ${W} ${H}`} className="wm-svg">
                {/* Parchment background */}
                <rect width={W} height={H} fill="#f4eacc" />

                {/* Subtle crosshatch texture */}
                <defs>
                    <pattern id="wm-tex" width="40" height="40" patternUnits="userSpaceOnUse">
                        <path d="M40 0 L0 0 0 40" fill="none" stroke="#d4c9a8" strokeWidth="0.25" />
                    </pattern>
                </defs>
                <rect width={W} height={H} fill="url(#wm-tex)" opacity="0.25" />

                {model && (
                    <>
                        {/* ── Sea / Global Feature blobs ── */}
                        {model.seaAreas.map((sa, i) => (
                            <g key={`sa${i}`}>
                                <path d={sa.path} fill={sa.biome.bg} stroke={sa.biome.stroke}
                                    strokeWidth="1.5" opacity="0.5" />
                                {/* Biome icons in sea area */}
                                {sa.icons.map((ic, j) => (
                                    <BiomeIcon key={`sai${i}-${j}`} x={ic.x} y={ic.y} type={ic.type} />
                                ))}
                                {/* Label */}
                                <text x={sa.cx} y={sa.cy} textAnchor="middle" dominantBaseline="central"
                                    style={{
                                        fontFamily: 'MedievalSharp, cursive', fontSize: 11, fill: '#3a6080',
                                        opacity: 0.55, letterSpacing: 2, textTransform: 'uppercase', pointerEvents: 'none'
                                    }}>
                                    {sa.name}
                                </text>
                            </g>
                        ))}

                        {/* ── Empire region blobs ── */}
                        {model.regions.map((r, i) => (
                            <g key={`r${i}`}>
                                {/* Drop shadow */}
                                <path d={r.path} fill="rgba(0,0,0,0.05)" transform="translate(3,3)" />
                                {/* Region fill */}
                                <path d={r.path} fill={r.biome.bg} stroke={r.biome.stroke}
                                    strokeWidth="2.5" opacity="0.65" strokeLinejoin="round" />
                                {/* Empire tint */}
                                <path d={r.path} fill={r.tint} />
                                {/* Biome decoration icons */}
                                {r.icons.map((ic, j) => (
                                    <BiomeIcon key={`ri${i}-${j}`} x={ic.x} y={ic.y} type={ic.type} />
                                ))}
                                {/* Empire name */}
                                {r.empireName && (
                                    <text x={r.cx} y={r.cy - r.ry * 0.6} textAnchor="middle"
                                        style={{
                                            fontFamily: 'MedievalSharp, cursive', fontSize: 14, fill: '#3e2723',
                                            opacity: 0.5, pointerEvents: 'none', letterSpacing: 1
                                        }}>
                                        {r.empireName}
                                    </text>
                                )}
                            </g>
                        ))}

                        {/* ── Linked borders between adjacent empires ── */}
                        {model.linkedBorders.map((lb, i) => (
                            <g key={`lb${i}`}>
                                <line x1={lb.x1} y1={lb.y1} x2={lb.x2} y2={lb.y2}
                                    stroke="#5a2a1a" strokeWidth="2.5" strokeDasharray="6 3"
                                    opacity="0.35" strokeLinecap="round" />
                                {/* Small diamond at midpoint */}
                                <polygon
                                    points={`${(lb.x1 + lb.x2) / 2} ${(lb.y1 + lb.y2) / 2 - 4}, ${(lb.x1 + lb.x2) / 2 + 3} ${(lb.y1 + lb.y2) / 2}, ${(lb.x1 + lb.x2) / 2} ${(lb.y1 + lb.y2) / 2 + 4}, ${(lb.x1 + lb.x2) / 2 - 3} ${(lb.y1 + lb.y2) / 2}`}
                                    fill="#5a2a1a" opacity="0.3" />
                            </g>
                        ))}

                        {/* ── Roads ── */}
                        {model.roads.map((d, i) => (
                            <path key={`rd${i}`} d={d} fill="none" stroke="#8d6e63"
                                strokeWidth="1" strokeDasharray="4 3" opacity="0.35" />
                        ))}

                        {/* ── City boundary blobs ── */}
                        {model.cities.map((c, i) => (
                            <g key={`cb${i}`}>
                                {/* City area blob */}
                                <path d={c.cityPath} fill={c.biome.bg} stroke={c.biome.stroke}
                                    strokeWidth="1" opacity="0.3" strokeDasharray="3 2" />
                                {/* City biome icons */}
                                {c.icons.map((ic, j) => (
                                    <BiomeIcon key={`ci${i}-${j}`} x={ic.x} y={ic.y} type={ic.type} />
                                ))}
                            </g>
                        ))}

                        {/* ── Landmarks ── */}
                        {model.landmarks.map((lm, i) => (
                            <g key={`lm${i}`}>
                                <line x1={lm.cx} y1={lm.cy} x2={lm.x} y2={lm.y}
                                    stroke="#8d6e63" strokeWidth="0.5" strokeDasharray="2 2" opacity="0.3" />
                                <circle cx={lm.x} cy={lm.y} r="2.5" fill="#8d6e63" stroke="#f4eacc" strokeWidth="0.8" />
                                <text x={lm.x} y={lm.y - 5} textAnchor="middle"
                                    style={{
                                        fontFamily: 'Crimson Text, serif', fontSize: 8, fontStyle: 'italic',
                                        fill: '#5d4037', opacity: 0.7, pointerEvents: 'none'
                                    }}>
                                    {lm.name}
                                </text>
                            </g>
                        ))}

                        {/* ── City dots (on top of everything) ── */}
                        {model.cities.map((c, i) => (
                            <g key={`c${i}`}>
                                {/* Glow halo */}
                                <circle cx={c.x} cy={c.y} r="7" fill={c.biome.bg}
                                    stroke={c.biome.stroke} strokeWidth="1" opacity="0.4" />
                                {/* Dot */}
                                <circle cx={c.x} cy={c.y} r="4" fill="#3e2723" stroke="#f4eacc" strokeWidth="1.5" />
                                {c.name && (
                                    <text x={c.x} y={c.y - 12} textAnchor="middle"
                                        style={{
                                            fontFamily: 'Crimson Text, serif', fontSize: 11, fontWeight: 600,
                                            fill: '#3e2723', pointerEvents: 'none'
                                        }}>
                                        {c.name}
                                    </text>
                                )}
                            </g>
                        ))}
                    </>
                )}

                {/* Decorative border */}
                <rect x="8" y="8" width={W - 16} height={H - 16} rx="3"
                    fill="none" stroke="#8d6e63" strokeWidth="1.5" opacity="0.22" />

                {/* Compass */}
                <g transform={`translate(${W - 42},${H - 42})`} opacity="0.28">
                    <circle r="14" fill="none" stroke="#3e2723" strokeWidth="0.6" />
                    <line y1="-11" y2="11" stroke="#3e2723" strokeWidth="0.5" />
                    <line x1="-11" x2="11" stroke="#3e2723" strokeWidth="0.5" />
                    <polygon points="0,-12 -2.5,-7 2.5,-7" fill="#3e2723" />
                    <text y="-16" textAnchor="middle" style={{ fontFamily: 'MedievalSharp', fontSize: 8, fill: '#3e2723' }}>N</text>
                </g>

                {/* World Title */}
                {worldData.worldName && (
                    <g>
                        <text x={W / 2} y={30} textAnchor="middle" dominantBaseline="hanging"
                            style={{ fontFamily: 'MedievalSharp, cursive', fontSize: 24, fill: '#3e2723' }}>
                            {worldData.worldName}
                        </text>
                        <line x1={W / 2 - 60} y1={52} x2={W / 2 + 60} y2={52}
                            stroke="#8d6e63" strokeWidth="0.8" opacity="0.3" />
                    </g>
                )}

                {/* Empty states */}
                {!hasContent && !worldData.worldName && (
                    <g>
                        <text x={W / 2} y={H / 2 - 6} textAnchor="middle"
                            style={{ fontFamily: 'MedievalSharp, cursive', fontSize: 20, fill: '#3e2723', opacity: 0.2 }}>
                            Your World Awaits
                        </text>
                        <text x={W / 2} y={H / 2 + 18} textAnchor="middle"
                            style={{ fontFamily: 'Crimson Text, serif', fontSize: 13, fontStyle: 'italic', fill: '#8d6e63', opacity: 0.35 }}>
                            Name your world and add empires to begin
                        </text>
                    </g>
                )}
                {!hasContent && worldData.worldName && (
                    <text x={W / 2} y={H / 2 + 10} textAnchor="middle"
                        style={{ fontFamily: 'Crimson Text, serif', fontSize: 13, fontStyle: 'italic', fill: '#8d6e63', opacity: 0.35 }}>
                        Add empires or regions to see them on the map
                    </text>
                )}
            </svg>
        </div>
    )
}

export default MapVisualizer
