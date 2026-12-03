import React, { useRef } from 'react';

export default function BackupInput({ onImport }) {
  const inputRef = useRef(null);
  return <><input className="file-input-hidden" ref={inputRef} type="file" accept="application/json,.json" onChange={e => { onImport(e.target.files?.[0]); e.target.value = ''; }} /><button className="text-button import-backup-button" onClick={() => inputRef.current?.click()}>Scegli file di backup</button></>;
}
