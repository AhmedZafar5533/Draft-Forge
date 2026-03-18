import React, { useState, useEffect } from 'react'
import { Minus, Square, X, Copy } from 'lucide-react'
import Logo from '../assets/logo.svg'

const TitleBar = () => {
    const [isMaximized, setIsMaximized] = useState(false)

    useEffect(() => {
        // Listen for maximize events from main process
        if (window.api && window.api.window) {
            const cleanup = window.api.window.onMaximize((maximized) => {
                setIsMaximized(maximized)
            })
            return cleanup
        }
    }, [])

    const handleMinimize = () => {
        window.api?.window?.minimize()
    }

    const handleMaximize = () => {
        window.api?.window?.maximize()
    }

    const handleClose = () => {
        window.api?.window?.close()
    }

    return (
        <div className="h-8 flex items-center justify-between select-none flex-none z-[200] relative transition-colors duration-300"
            style={{ WebkitAppRegion: 'drag', background: 'var(--titlebar-bg)', borderBottom: '1px solid var(--titlebar-border)' }}>

            {/* Left: Icon + Title */}
            <div className="flex items-center gap-2 px-3 h-full">
                <img src={Logo} alt="Zen Writer" className="w-4 h-4" />
                <span className="text-xs font-medium transition-colors"
                    style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif", color: 'var(--titlebar-text)' }}>
                    Zen Writer
                </span>

                {/* Menu Bar (Optional - if we want to add custom menu later) */}
                {/* <div className="ml-4 flex items-center gap-1">
             <button className="px-2 py-1 hover:bg-[#21262d] rounded text-xs text-gray-300 no-drag">File</button>
             ...
           </div> 
        */}
            </div>

            {/* Right: Window Controls */}
            <div className="flex h-full items-stretch" style={{ WebkitAppRegion: 'no-drag' }}>
                <button
                    onClick={handleMinimize}
                    className="w-[46px] flex items-center justify-center hover:bg-gray-100 dark:hover:bg-[#21262d] text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-white transition-colors focus:outline-none"
                    title="Minimize"
                >
                    <Minus size={16} strokeWidth={1.5} />
                </button>

                <button
                    onClick={handleMaximize}
                    className="w-[46px] flex items-center justify-center hover:bg-gray-100 dark:hover:bg-[#21262d] text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-white transition-colors focus:outline-none"
                    title={isMaximized ? "Restore" : "Maximize"}
                >
                    {isMaximized ? (
                        <div className="relative w-3.5 h-3.5 flex items-center justify-center">
                            <Copy size={12} strokeWidth={1.5} className="rotate-180" />
                        </div>
                    ) : (
                        <Square size={12} strokeWidth={1.5} />
                    )}
                </button>

                <button
                    onClick={handleClose}
                    className="w-[46px] flex items-center justify-center hover:bg-[#c42b1c] hover:text-white text-gray-500 dark:text-gray-400 transition-colors focus:outline-none group"
                    title="Close"
                >
                    <X size={16} strokeWidth={1.5} className="group-hover:text-white" />
                </button>
            </div>
        </div>
    )
}

export default TitleBar
