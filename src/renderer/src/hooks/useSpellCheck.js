import { useState, useRef, useCallback, useEffect } from 'react'

const useSpellCheck = (editor, isActive) => {
    const [errors, setErrors] = useState([])
    const [isScanning, setIsScanning] = useState(false)
    const [suggestions, setSuggestions] = useState({}) // Cache: { word: [suggestions] }

    const requestVersion = useRef(0)
    const scanTimeoutRef = useRef(null)

    // Clear state when inactive
    useEffect(() => {
        if (!isActive) {
            setErrors([])
            setIsScanning(false)
        }
    }, [isActive])

    // Scan function (Debounced)
    const scan = useCallback((text) => {
        if (!text) return

        if (scanTimeoutRef.current) clearTimeout(scanTimeoutRef.current)

        // Increment version to track latest request
        requestVersion.current += 1
        const currentVersion = requestVersion.current

        setIsScanning(true)

        // Debounce 500ms
        scanTimeoutRef.current = setTimeout(async () => {
            try {
                const results = await window.api.spellcheck.checkSpelling(text)

                // If a newer request was made, discard this one
                if (requestVersion.current !== currentVersion) return

                setErrors(results)
            } catch (e) {
                console.error('[useSpellCheck] Scan failed:', e)
                if (requestVersion.current === currentVersion) setErrors([])
            } finally {
                if (requestVersion.current === currentVersion) setIsScanning(false)
            }
        }, 500)
    }, [])

    // Immediate scan (for initial load)
    const scanImmediate = useCallback(async (text) => {
        if (!text) return
        if (scanTimeoutRef.current) clearTimeout(scanTimeoutRef.current)

        requestVersion.current += 1
        const currentVersion = requestVersion.current

        setIsScanning(true)
        try {
            const results = await window.api.spellcheck.checkSpelling(text)
            if (requestVersion.current === currentVersion) setErrors(results)
        } catch (e) {
            console.error('[useSpellCheck] Scan failed:', e)
        } finally {
            if (requestVersion.current === currentVersion) setIsScanning(false)
        }
    }, [])

    const getSuggestions = useCallback(async (word) => {
        if (suggestions[word]) return
        try {
            const result = await window.api.spellcheck.getSuggestions(word)
            setSuggestions(prev => ({ ...prev, [word]: result }))
        } catch (e) {
            console.error('[useSpellCheck] Suggest failed:', e)
        }
    }, [suggestions])

    const addWord = useCallback(async (word) => {
        await window.api.spellcheck.add(word)
    }, [])

    return {
        errors,
        isScanning,
        suggestions,
        scan,
        scanImmediate,
        getSuggestions,
        addWord
    }
}

export default useSpellCheck
