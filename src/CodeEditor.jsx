import React, { useEffect, useRef } from "react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import "monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
export default function CodeEditor({value, onChange, readOnly=false, language="typescript", revealLine=0}) {
  const el=useRef(null), editor=useRef(null), callback=useRef(onChange), setting=useRef(false);
  callback.current=onChange;
  useEffect(()=>{
    const instance=monaco.editor.create(el.current,{
      value, language, readOnly, theme:"vs-dark", automaticLayout:true,
      minimap:{enabled:false}, fontSize:13, lineHeight:22, scrollBeyondLastLine:false,
      wordWrap:"off", padding:{top:12}, renderLineHighlight:"none", folding:false,
      overviewRulerLanes:0, hideCursorInOverviewRuler:true, scrollbar:{verticalScrollbarSize:8}
    });
    editor.current=instance;
    const sub=instance.onDidChangeModelContent(()=>{if(!setting.current)callback.current?.(instance.getValue());});
    return ()=>{sub.dispose(); instance.dispose();};
  },[]);
  useEffect(()=>{if(editor.current && editor.current.getValue()!==value) {setting.current=true;editor.current.setValue(value);setting.current=false;}},[value]);
  useEffect(()=>{if(revealLine && editor.current) editor.current.revealLineInCenter(revealLine);},[revealLine]);
  return <div className="code-editor" ref={el}/>;
}
