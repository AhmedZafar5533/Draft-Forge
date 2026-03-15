import React, { useState, useCallback, useEffect } from 'react'
import { X } from 'lucide-react'
import { useStore } from '../../store/store'
import MapForm from './MapForm'
import MapVisualizer from './MapVisualizer'
import './WorldMap.css'

/**
 * Initial empty world data template.
 */
const createEmptyWorld = () => ({
    worldName: '',
    globalFeatures: [],
    empires: []
})

/**
 * WorldMapModal — Full-screen modal with two-pane layout.
 * Left: Builder form, Right: Live SVG map.
 */
const WorldMapModal = () => {
    const isOpen = useStore((s) => s.isWorldMapOpen)
    const closeWorldMap = useStore((s) => s.closeWorldMap)

    const [worldData, setWorldData] = useState(createEmptyWorld)

    // Close on Escape
    useEffect(() => {
        if (!isOpen) return
        const handleKey = (e) => {
            if (e.key === 'Escape') closeWorldMap()
        }
        window.addEventListener('keydown', handleKey)
        return () => window.removeEventListener('keydown', handleKey)
    }, [isOpen, closeWorldMap])

    // Reset world data when modal opens fresh
    const handleClose = useCallback(() => {
        closeWorldMap()
    }, [closeWorldMap])

    if (!isOpen) return null

    return (
        <div className="worldmap-overlay" onClick={handleClose}>
            <div className="worldmap-modal" onClick={(e) => e.stopPropagation()}>
                {/* Builder Form (Left) */}
                <MapForm worldData={worldData} setWorldData={setWorldData} />

                {/* Map Visualizer (Right) */}
                <div style={{ flex: 1, position: 'relative' }}>
                    <button className="worldmap-close" onClick={handleClose} title="Close">
                        <X size={18} />
                    </button>
                    <MapVisualizer worldData={worldData} />
                </div>
            </div>
        </div>
    )
}

export default WorldMapModal
