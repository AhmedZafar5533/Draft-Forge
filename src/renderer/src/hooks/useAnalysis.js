// Reserved for a future semantic index. No unavailable IPC methods are exposed.
export function useAnalysis() {
  return {
    ready: false,
    loading: false,
    error: 'Semantic indexing is not enabled in this release.'
  }
}
export default useAnalysis
