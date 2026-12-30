import React, { useEffect, useImperativeHandle, useRef } from "react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import "monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon.css";
import "monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon-modifiers.css";
import "monaco-editor/esm/vs/editor/contrib/find/browser/findController";
import "monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution";
import "monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution";
import "monaco-editor/esm/vs/basic-languages/css/css.contribution";
import "monaco-editor/esm/vs/basic-languages/html/html.contribution";
import "monaco-editor/esm/vs/basic-languages/python/python.contribution";
import "monaco-editor/esm/vs/basic-languages/rust/rust.contribution";
import "monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution";
import "monaco-editor/esm/vs/basic-languages/yaml/yaml.contribution";
import "monaco-editor/esm/vs/basic-languages/sql/sql.contribution";
import "monaco-editor/esm/vs/basic-languages/shell/shell.contribution";
import "monaco-editor/esm/vs/basic-languages/java/java.contribution";
import "monaco-editor/esm/vs/basic-languages/xml/xml.contribution";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import {readStored,writeStored} from "./workspace";
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
export default function CodeEditor({value, onChange, onSave, onHistoryChange, editorRef, theme, readOnly=false, language="typescript", revealLine=0, viewKey=""}) {
  const el=useRef(null), editor=useRef(null), callback=useRef(onChange), setting=useRef(false);
  const save=useRef(onSave);save.current=onSave;
  const history=useRef(onHistoryChange);history.current=onHistoryChange;
  callback.current=onChange;
  useImperativeHandle(editorRef,()=>({
    undo:()=>{const e=editor.current;if(e){e.focus();e.pushUndoStop();e.getModel().undo();}},
    redo:()=>{const e=editor.current;if(e){e.focus();e.getModel().redo();}},
    find:()=>editor.current?.getAction("actions.find")?.run(),
    replace:()=>editor.current?.getAction("editor.action.startFindReplaceAction")?.run(),
    focus:()=>editor.current?.focus()
  }),[]);
  useEffect(()=>{
    const instance=monaco.editor.create(el.current,{
      value, language, readOnly, theme:theme==="light"?"vs":"vs-dark", automaticLayout:true,
      minimap:{enabled:false}, lineNumbers:"on", fontSize:13, lineHeight:22, scrollBeyondLastLine:false,
      wordWrap:"off", padding:{top:12}, renderLineHighlight:"none", folding:false,
      overviewRulerLanes:0, hideCursorInOverviewRuler:true, scrollbar:{verticalScrollbarSize:8}
    });
    editor.current=instance;
    const storageKey=viewKey?"branchdesk.editorPosition:"+viewKey:"";
    const saved=storageKey?readStored(storageKey,null):null;
    if(saved){
      if(saved.position)instance.setPosition(saved.position);
      instance.setScrollPosition({scrollTop:saved.top||0,scrollLeft:saved.left||0});
    }
    if(save.current)instance.addCommand(monaco.KeyMod.CtrlCmd|monaco.KeyCode.KeyS,()=>save.current?.());
    const sub=instance.onDidChangeModelContent(()=>{
      if(!setting.current)callback.current?.(instance.getModel().getValue(undefined,true));
      queueMicrotask(()=>{const model=editor.current?.getModel();if(model)history.current?.({undo:model.canUndo(),redo:model.canRedo()});});
    });
    return ()=>{if(storageKey)writeStored(storageKey,{position:instance.getPosition(),top:instance.getScrollTop(),left:instance.getScrollLeft()});
      sub.dispose();const model=instance.getModel();instance.dispose();model?.dispose();editor.current=null;};
  },[]);
  useEffect(()=>{editor.current?.updateOptions({readOnly});},[readOnly]);
  useEffect(()=>{if(theme)monaco.editor.setTheme(theme==="light"?"vs":"vs-dark");},[theme]);
  useEffect(()=>{if(editor.current && editor.current.getModel().getValue(undefined,true)!==value) {setting.current=true;editor.current.setValue(value);setting.current=false;}},[value]);
  useEffect(()=>{if(revealLine && editor.current) editor.current.revealLineInCenter(revealLine);},[revealLine]);
  return <div className="code-editor" ref={el}/>;
}
