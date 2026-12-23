import React, { createContext, useCallback, useContext, useRef, useState } from 'react';

const QuoteTextEditorContext = createContext(null);

export function QuoteTextEditorProvider({ children }) {
  const [active, setActive] = useState(null);
  const activeRef = useRef(null);
  const selectionRef = useRef(null);
  const registerEditor = useCallback(editor => {
    activeRef.current = editor;
    setActive(editor);
  }, []);
  const updateEditorFormat = useCallback(patch => {
    const current = activeRef.current;
    if (!current) return;
    const next = { ...current, format: { ...current.format, ...patch } };
    activeRef.current = next;
    setActive(next);
    current.onFormatChange?.(next.format);
  }, []);
  const rememberSelection = useCallback(() => {
    const editor = activeRef.current;
    const selection = document.getSelection?.();
    if (!editor?.element || !selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (editor.element.contains(range.commonAncestorContainer)) selectionRef.current = range.cloneRange();
  }, []);
  const restoreSelection = useCallback(() => {
    const editor = activeRef.current;
    const range = selectionRef.current;
    if (!editor?.element || !editor.element.isConnected || !range) return false;
    try {
      editor.element.focus({ preventScroll: true });
      const selection = document.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    } catch { return false; }
  }, []);
  return <QuoteTextEditorContext.Provider value={{ active, activeRef, registerEditor, updateEditorFormat, rememberSelection, restoreSelection }}>{children}</QuoteTextEditorContext.Provider>;
}

export function useQuoteTextEditor() {
  return useContext(QuoteTextEditorContext);
}
