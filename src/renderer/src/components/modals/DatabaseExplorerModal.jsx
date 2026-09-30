import PropTypes from 'prop-types'
import { useState, useEffect, useCallback } from 'react'
import {
  Database,
  Play,
  Terminal,
  Copy,
  X,
  ChevronRight,
  Code,
  AlertTriangle,
  RefreshCw,
  Search,
  Check
} from 'lucide-react'

export const DatabaseExplorerModal = ({ isOpen, onClose }) => {
  const [query, setQuery] = useState("SELECT name FROM sqlite_master WHERE type='table';")
  const [tables, setTables] = useState([])
  const [activeTable, setActiveTable] = useState(null)
  const [results, setResults] = useState(null)
  const [error, setError] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const [execTime, setExecTime] = useState(0)
  const [copiedIndex, setCopiedIndex] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')

  // Load list of tables from database
  const refreshTables = useCallback(async () => {
    try {
      const res = await window.api.debug.dbQuery(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';"
      )
      if (res.success && res.rows) {
        setTables(res.rows.map((row) => row.name))
      }
    } catch (err) {
      console.error('Failed to load tables:', err)
    }
  }, [])

  // Execute SQL Query
  const handleExecute = useCallback(
    async (sqlToRun = query) => {
      if (!sqlToRun.trim()) return
      setIsLoading(true)
      setError(null)
      const startTime = performance.now()
      try {
        const res = await window.api.debug.dbQuery(sqlToRun)
        const endTime = performance.now()
        setExecTime((endTime - startTime).toFixed(1))

        if (res.success) {
          setResults({
            columns: res.columns || [],
            rows: res.rows || []
          })
        } else {
          setError(res.error || 'Unknown database execution error')
          setResults(null)
        }
      } catch (err) {
        setError(err.message || 'Fatal execution error')
        setResults(null)
      } finally {
        setIsLoading(false)
      }
    },
    [query]
  )

  // Initial load
  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    refreshTables()
    window.api.debug
      .dbQuery("SELECT name FROM sqlite_master WHERE type='table';")
      .then((res) => {
        if (cancelled) return
        if (res.success) setResults({ columns: res.columns || [], rows: res.rows || [] })
        else setError(res.error || 'Unable to read database tables')
      })
      .catch((err) => {
        if (!cancelled) setError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, refreshTables])

  // Select a table and browse its data
  const handleSelectTable = (tableName) => {
    setActiveTable(tableName)
    const sql = `SELECT * FROM "${tableName.replace(/"/g, '""')}" LIMIT 100;`
    setQuery(sql)
    handleExecute(sql)
  }

  // Common quick templates
  const templates = [
    {
      label: 'List Tables',
      sql: "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';"
    },
    {
      label: 'Recent Projects',
      sql: 'SELECT * FROM recent_projects ORDER BY datetime(last_opened) DESC;'
    },
    { label: 'Characters', sql: 'SELECT * FROM characters;' },
    { label: 'Mentions', sql: 'SELECT * FROM character_mentions;' },
    { label: 'Chat Sessions', sql: 'SELECT * FROM chat_sessions ORDER BY updated_at DESC;' },
    { label: 'Chat Messages', sql: 'SELECT * FROM chat_messages;' }
  ]

  // Copy data cell text helper
  const copyCellText = (text, index) => {
    navigator.clipboard.writeText(String(text))
    setCopiedIndex(index)
    setTimeout(() => setCopiedIndex(null), 1500)
  }

  // Copy rows as JSON helper
  const copyAsJson = () => {
    if (!results || !results.rows.length) return
    navigator.clipboard.writeText(JSON.stringify(results.rows, null, 2))
    alert('JSON data copied to clipboard!')
  }

  // Handle Ctrl+Enter inside query input to execute
  const handleKeyDown = (e) => {
    if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault()
      handleExecute()
    }
  }

  // Filtered rows based on table-wide search term
  const filteredRows = results?.rows.filter((row) => {
    if (!searchTerm) return true
    return Object.values(row).some((val) =>
      String(val).toLowerCase().includes(searchTerm.toLowerCase())
    )
  })

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center p-6 bg-black/50 backdrop-blur-md chat-root"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[85vh] bg-[var(--surface-1)] rounded-2xl border border-[var(--border-strong)] shadow-2xl flex flex-col overflow-hidden text-[var(--text)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)] bg-[var(--surface-2)]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center">
              <Database size={16} className="stroke-[2.5]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-wide">Developer Database Explorer</h2>
              <p className="text-[10.5px] text-[var(--muted)] mt-0.5">
                SQLite Live Project Database Console & Schema Inspector
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--surface-3)] text-[var(--muted)] hover:text-[var(--text)] transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Workspace Body */}
        <div className="flex-1 flex min-h-0">
          {/* Left Sidebar: Tables & Presets */}
          <div className="w-56 border-r border-[var(--border)] bg-[var(--surface-2)] flex flex-col min-h-0">
            {/* Tables Section */}
            <div className="p-3 border-b border-[var(--border)] flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between px-2 mb-2 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                <span>Tables ({tables.length})</span>
                <button
                  onClick={refreshTables}
                  title="Refresh tables"
                  className="hover:text-[var(--text)] transition-colors"
                >
                  <RefreshCw size={10} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto space-y-0.5 chat-scrollbar pr-1">
                {tables.map((tbl) => (
                  <button
                    key={tbl}
                    onClick={() => handleSelectTable(tbl)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs font-medium transition-all group ${
                      activeTable === tbl
                        ? 'bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20'
                        : 'hover:bg-[var(--surface-3)] text-[var(--text)] border border-transparent'
                    }`}
                  >
                    <span className="truncate">{tbl}</span>
                    <ChevronRight
                      size={11}
                      className={`text-[var(--muted)] group-hover:translate-x-0.5 transition-all ${activeTable === tbl ? 'text-[var(--accent)]' : ''}`}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Query Templates */}
            <div className="p-3 bg-[var(--surface-1)] border-t border-[var(--border)] max-h-56 overflow-y-auto chat-scrollbar">
              <span className="block px-2 mb-2 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Quick Presets
              </span>
              <div className="space-y-1">
                {templates.map((tpl, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      setActiveTable(null)
                      setQuery(tpl.sql)
                      handleExecute(tpl.sql)
                    }}
                    className="w-full text-left px-2 py-1.5 rounded text-[11px] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] transition-colors truncate block"
                    title={tpl.sql}
                  >
                    ⚡ {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Console Pane */}
          <div className="flex-1 flex flex-col min-h-0 bg-[var(--surface-1)]">
            {/* SQL Terminal Area */}
            <div className="p-4 border-b border-[var(--border)] bg-[var(--surface-2)] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                  <Terminal size={13} className="text-[var(--accent)]" />
                  <span>SQL Query Console</span>
                </div>
                <span className="text-[10px] text-[var(--muted)]">
                  Press{' '}
                  <kbd className="px-1.5 py-0.5 bg-[var(--surface-3)] rounded border border-[var(--border)] text-[9px] font-mono">
                    Ctrl+Enter
                  </kbd>{' '}
                  to run
                </span>
              </div>
              <div className="relative">
                <textarea
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleKeyDown}
                  rows={3}
                  className="w-full p-3 font-mono text-[11.5px] bg-[var(--surface-1)] border border-[var(--border-strong)] rounded-xl outline-none focus:border-[var(--accent)] text-[var(--text)] placeholder:text-[var(--muted)] resize-none shadow-inner"
                  placeholder="Enter custom SQLite query e.g. SELECT * FROM characters WHERE project_id = '1';"
                />
                <button
                  onClick={() => handleExecute()}
                  disabled={isLoading || !query.trim()}
                  className="absolute right-3.5 bottom-3.5 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:opacity-95 disabled:opacity-50 text-white text-xs font-semibold shadow-md active:scale-95 transition-all"
                >
                  <Play size={11} className="fill-current stroke-none" />
                  <span>Run Query</span>
                </button>
              </div>
            </div>

            {/* SQL Query Results Container */}
            <div className="flex-1 flex flex-col min-h-0 p-4">
              {/* Output Stats bar */}
              <div className="flex items-center justify-between mb-3 text-xs text-[var(--muted)]">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[var(--text)]">Query Output</span>
                  {results && (
                    <span className="text-[10.5px]">
                      ({filteredRows?.length || 0} of {results.rows.length} rows • {execTime}ms)
                    </span>
                  )}
                </div>
                {results && results.rows.length > 0 && (
                  <div className="flex items-center gap-3">
                    {/* Search bar inside Table */}
                    <div className="relative flex items-center">
                      <Search
                        size={11}
                        className="absolute left-2.5 text-[var(--muted)] pointer-events-none"
                      />
                      <input
                        type="text"
                        placeholder="Search output table..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-7 pr-3 py-1 bg-[var(--surface-2)] border border-[var(--border)] rounded-md text-[10.5px] text-[var(--text)] outline-none focus:border-[var(--accent)] w-40 transition-all"
                      />
                      {searchTerm && (
                        <button
                          onClick={() => setSearchTerm('')}
                          className="absolute right-2 text-[var(--muted)] hover:text-[var(--text)] text-[10px]"
                        >
                          ×
                        </button>
                      )}
                    </div>
                    {/* Action buttons */}
                    <button
                      onClick={copyAsJson}
                      className="flex items-center gap-1 px-2 py-1 rounded bg-[var(--surface-2)] hover:bg-[var(--surface-3)] border border-[var(--border)] text-[10.5px] transition-colors"
                    >
                      <Copy size={10} />
                      <span>Copy JSON</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Data Result Area */}
              <div className="flex-1 border border-[var(--border)] rounded-xl overflow-hidden bg-[var(--surface-2)] flex flex-col min-h-0">
                {isLoading ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-2.5 text-[var(--muted)] py-12">
                    <RefreshCw size={24} className="animate-spin text-[var(--accent)]" />
                    <span className="text-xs">Fetching database data...</span>
                  </div>
                ) : error ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto">
                    <div className="w-10 h-10 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center mb-3">
                      <AlertTriangle size={18} />
                    </div>
                    <h3 className="text-xs font-semibold text-red-500 mb-1">
                      SQL Execution Failure
                    </h3>
                    <p className="font-mono text-[10.5px] text-[var(--muted)] bg-[var(--surface-1)] p-3 rounded-lg border border-[var(--border)] max-h-36 overflow-y-auto w-full break-all whitespace-pre-wrap select-all">
                      {error}
                    </p>
                  </div>
                ) : !results || results.rows.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-6">
                    <div className="w-10 h-10 rounded-full bg-[var(--surface-1)] flex items-center justify-center mb-3 text-[var(--muted)] border border-[var(--border)]">
                      <Code size={16} />
                    </div>
                    <h3 className="text-xs font-medium text-[var(--text)] mb-0.5">
                      Empty result set
                    </h3>
                    <p className="text-[10.5px] text-[var(--muted)]">
                      Statement ran successfully but returned no row matches.
                    </p>
                  </div>
                ) : (
                  // Tables result render
                  <div className="flex-1 overflow-auto chat-scrollbar relative">
                    <table className="w-full text-[11px] border-collapse relative min-w-max">
                      <thead>
                        <tr className="bg-[var(--surface-1)] border-b border-[var(--border-strong)] sticky top-0 z-10">
                          <th className="px-3.5 py-2.5 text-left font-bold text-[var(--text)] bg-[var(--surface-1)] select-none w-10">
                            #
                          </th>
                          {results.columns.map((col) => (
                            <th
                              key={col}
                              className="px-3.5 py-2.5 text-left font-bold text-[var(--text)] bg-[var(--surface-1)] border-l border-[var(--border)] select-none"
                            >
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRows.map((row, idx) => (
                          <tr
                            key={idx}
                            className="border-b border-[var(--border)] hover:bg-[var(--surface-1)]/50 transition-colors group/row"
                          >
                            <td className="px-3.5 py-2 text-[var(--muted)] font-mono select-none">
                              {idx + 1}
                            </td>
                            {results.columns.map((col, cIdx) => {
                              const val = row[col]
                              const displayVal =
                                val === null
                                  ? 'NULL'
                                  : typeof val === 'object'
                                    ? JSON.stringify(val)
                                    : String(val)
                              const isNull = val === null
                              const cellKey = `${idx}-${cIdx}`
                              const isCopied = copiedIndex === cellKey

                              return (
                                <td
                                  key={col}
                                  onClick={() => copyCellText(displayVal, cellKey)}
                                  className={`px-3.5 py-2 border-l border-[var(--border)] font-mono max-w-xs truncate cursor-pointer transition-colors relative group/cell ${
                                    isNull
                                      ? 'text-red-500/80 italic font-semibold'
                                      : 'text-[var(--text)]'
                                  }`}
                                  title="Click to copy cell text"
                                >
                                  <span>{displayVal}</span>
                                  {/* Copy overlay marker */}
                                  <div className="absolute right-1 top-1/2 -translate-y-1/2 opacity-0 group-hover/cell:opacity-100 p-0.5 rounded bg-[var(--surface-3)] border border-[var(--border)] shadow-sm transition-opacity">
                                    {isCopied ? (
                                      <Check size={8} className="text-emerald-500" />
                                    ) : (
                                      <Copy size={8} className="text-[var(--muted)]" />
                                    )}
                                  </div>
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
DatabaseExplorerModal.propTypes = {
  isOpen: PropTypes.bool,
  onClose: PropTypes.func
}

export default DatabaseExplorerModal
