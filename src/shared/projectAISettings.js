export function projectAISettings(value = {}) {
  return {
    paused: value.paused === true,
    automaticRefresh: value.automaticRefresh !== false,
    maxAutomaticChapters:
      Number.isSafeInteger(value.maxAutomaticChapters) &&
      value.maxAutomaticChapters >= 1 &&
      value.maxAutomaticChapters <= 100
        ? value.maxAutomaticChapters
        : 3
  }
}

export function validateProjectAISettings(value) {
  if (
    !value ||
    typeof value.paused !== 'boolean' ||
    typeof value.automaticRefresh !== 'boolean' ||
    !Number.isSafeInteger(value.maxAutomaticChapters) ||
    value.maxAutomaticChapters < 1 ||
    value.maxAutomaticChapters > 100 ||
    Object.keys(value).some(
      (key) => !['paused', 'automaticRefresh', 'maxAutomaticChapters'].includes(key)
    )
  )
    throw new Error('Invalid project AI settings')
  return projectAISettings(value)
}
