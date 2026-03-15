import React, { useState, useCallback } from 'react'
import { ChevronRight, Plus, Trash2, Crown, Castle, Mountain } from 'lucide-react'

const BIOMES = [
    { id: 'plains', label: 'Plains' },
    { id: 'forest', label: 'Forest' },
    { id: 'desert', label: 'Desert' },
    { id: 'wasteland', label: 'Wasteland' },
    { id: 'mountains', label: 'Mountains' },
    { id: 'snow-mountains', label: 'Snowy Mts' },
    { id: 'sea', label: 'Sea / Ocean' },
]

const Biome = ({ value, onChange, onClick }) => (
    <select className="wm-sel" value={value || 'plains'} onChange={e => onChange(e.target.value)} onClick={onClick}>
        {BIOMES.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
    </select>
)

const MapForm = ({ worldData, setWorldData }) => {
    const [nf, setNf] = useState('')
    const [nfBiome, setNfBiome] = useState('sea')
    const [nlm, setNlm] = useState({})
    const [open, setOpen] = useState({})

    const upd = useCallback(fn => setWorldData(p => fn(p)), [setWorldData])

    return (
        <div className="wm-form">
            <div className="wm-form-hd"><h2>⚔ World Builder</h2></div>
            <div className="wm-form-body">

                {/* World Name */}
                <section className="wm-s">
                    <label className="wm-lbl">World Name</label>
                    <input className="wm-in wm-in-title" placeholder="Name your world…"
                        value={worldData.worldName || ''}
                        onChange={e => upd(p => ({ ...p, worldName: e.target.value }))} />
                </section>

                {/* Global Features */}
                <section className="wm-s">
                    <label className="wm-lbl">Regions &amp; Features</label>
                    <div className="wm-chips">
                        {(worldData.globalFeatures || []).map((f, i) => (
                            <span className="wm-tag" key={i}>
                                {typeof f === 'string' ? f : f.name}
                                <button className="wm-tag-x" onClick={() => upd(p => ({
                                    ...p, globalFeatures: p.globalFeatures.filter((_, j) => j !== i)
                                }))}>×</button>
                            </span>
                        ))}
                    </div>
                    <div className="wm-row mt-1">
                        <input className="wm-in wm-in-s" placeholder="e.g. The Shattered Sea"
                            value={nf} onChange={e => setNf(e.target.value)}
                            onKeyDown={e => {
                                if (e.key === 'Enter' && nf.trim()) {
                                    upd(p => ({ ...p, globalFeatures: [...(p.globalFeatures || []), { name: nf.trim(), biome: nfBiome }] }))
                                    setNf('')
                                }
                            }} />
                        <Biome value={nfBiome} onChange={setNfBiome} onClick={e => e.stopPropagation()} />
                        <button className="wm-ibtn" onClick={() => {
                            if (!nf.trim()) return
                            upd(p => ({ ...p, globalFeatures: [...(p.globalFeatures || []), { name: nf.trim(), biome: nfBiome }] }))
                            setNf('')
                        }}><Plus size={14} /></button>
                    </div>
                </section>

                {/* Empires */}
                <section className="wm-s">
                    <label className="wm-lbl">Empires</label>

                    {(worldData.empires || []).map((emp, eI) => (
                        <div className="wm-cd" key={eI}>
                            <div className="wm-cd-hd" onClick={() => setOpen(p => ({ ...p, [eI]: !p[eI] }))}>
                                <ChevronRight size={12} className={`wm-cv ${open[eI] ? 'on' : ''}`} />
                                <Crown size={12} style={{ color: '#c9a96e' }} />
                                <input className="wm-cd-in" placeholder="Empire name…"
                                    value={emp.empireName}
                                    onChange={e => upd(p => ({
                                        ...p, empires: p.empires.map((x, j) => j === eI ? { ...x, empireName: e.target.value } : x)
                                    }))}
                                    onClick={e => e.stopPropagation()} />
                                <Biome value={emp.biome}
                                    onChange={v => upd(p => ({
                                        ...p, empires: p.empires.map((x, j) => j === eI ? { ...x, biome: v } : x)
                                    }))}
                                    onClick={e => e.stopPropagation()} />
                                <button className="wm-gbtn wm-red" onClick={e => {
                                    e.stopPropagation()
                                    upd(p => ({ ...p, empires: p.empires.filter((_, j) => j !== eI) }))
                                }}><Trash2 size={11} /></button>
                            </div>

                            <div className="wm-cd-bd" style={{ maxHeight: open[eI] ? 1200 : 0 }}>
                                <div className="wm-cd-inn">
                                    {emp.cities.map((city, cI) => (
                                        <div className="wm-sc" key={cI}>
                                            <div className="wm-row">
                                                <Castle size={11} style={{ color: '#6a6558', flexShrink: 0 }} />
                                                <input className="wm-sc-in" placeholder="City name…"
                                                    value={city.cityName}
                                                    onChange={e => upd(p => ({
                                                        ...p, empires: p.empires.map((x, j) => j === eI
                                                            ? { ...x, cities: x.cities.map((c, k) => k === cI ? { ...c, cityName: e.target.value } : c) }
                                                            : x)
                                                    }))} />
                                                <Biome value={city.biome || emp.biome}
                                                    onChange={v => upd(p => ({
                                                        ...p, empires: p.empires.map((x, j) => j === eI
                                                            ? { ...x, cities: x.cities.map((c, k) => k === cI ? { ...c, biome: v } : c) }
                                                            : x)
                                                    }))}
                                                    onClick={e => e.stopPropagation()} />
                                                <button className="wm-gbtn wm-red" onClick={() => upd(p => ({
                                                    ...p, empires: p.empires.map((x, j) => j === eI
                                                        ? { ...x, cities: x.cities.filter((_, k) => k !== cI) }
                                                        : x)
                                                }))}><Trash2 size={10} /></button>
                                            </div>

                                            {city.cityName && (
                                                <div className="wm-lm">
                                                    <div className="wm-chips">
                                                        {(city.landmarks || []).map((lm, lI) => (
                                                            <span className="wm-tag wm-tag-s" key={lI}>
                                                                <Mountain size={8} style={{ opacity: 0.5 }} /> {lm}
                                                                <button className="wm-tag-x" onClick={() => upd(p => ({
                                                                    ...p, empires: p.empires.map((x, j) => j === eI
                                                                        ? {
                                                                            ...x, cities: x.cities.map((c, k) => k === cI
                                                                                ? { ...c, landmarks: c.landmarks.filter((_, m) => m !== lI) } : c)
                                                                        }
                                                                        : x)
                                                                }))}>×</button>
                                                            </span>
                                                        ))}
                                                    </div>
                                                    <div className="wm-row mt-1">
                                                        <input className="wm-in wm-in-xs" placeholder="Add landmark…"
                                                            value={nlm[`${eI}-${cI}`] || ''}
                                                            onChange={e => setNlm(p => ({ ...p, [`${eI}-${cI}`]: e.target.value }))}
                                                            onKeyDown={e => {
                                                                if (e.key !== 'Enter') return
                                                                const k = `${eI}-${cI}`, v = (nlm[k] || '').trim()
                                                                if (!v) return
                                                                upd(p => ({
                                                                    ...p, empires: p.empires.map((x, j) => j === eI
                                                                        ? { ...x, cities: x.cities.map((c, m) => m === cI ? { ...c, landmarks: [...c.landmarks, v] } : c) }
                                                                        : x)
                                                                }))
                                                                setNlm(p => ({ ...p, [k]: '' }))
                                                            }} />
                                                        <button className="wm-gbtn" onClick={() => {
                                                            const k = `${eI}-${cI}`, v = (nlm[k] || '').trim()
                                                            if (!v) return
                                                            upd(p => ({
                                                                ...p, empires: p.empires.map((x, j) => j === eI
                                                                    ? { ...x, cities: x.cities.map((c, m) => m === cI ? { ...c, landmarks: [...c.landmarks, v] } : c) }
                                                                    : x)
                                                            }))
                                                            setNlm(p => ({ ...p, [k]: '' }))
                                                        }}><Plus size={11} /></button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    ))}

                                    <button className="wm-btn wm-btn-w mt-1" onClick={() => upd(p => ({
                                        ...p, empires: p.empires.map((x, j) => j === eI
                                            ? { ...x, cities: [...x.cities, { cityName: '', biome: emp.biome || 'plains', landmarks: [] }] }
                                            : x)
                                    }))}>
                                        <Castle size={11} /> Add City
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}

                    <button className="wm-btn wm-btn-ac wm-btn-w" onClick={() => upd(p => ({
                        ...p, empires: [...(p.empires || []), { empireName: '', biome: 'plains', cities: [] }]
                    }))}>
                        <Crown size={13} /> Add Empire
                    </button>
                </section>
            </div>
        </div>
    )
}

export default MapForm
