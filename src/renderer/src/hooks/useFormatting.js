export const useFormatting = (editorRef) => {
  const execCommand = (command, value = null) => {
    document.execCommand(command, false, value);
    editorRef.current?.focus();
  };

  const applyHighlight = () => {
    const selection = window.getSelection();
    if (selection.rangeCount > 0 && !selection.isCollapsed) {
      document.execCommand('hiliteColor', false, '#fef08a');
    }
  };

  return { execCommand, applyHighlight };
};