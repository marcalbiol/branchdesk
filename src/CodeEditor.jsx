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
export default function CodeEditor({value, onChange, onSave, onHistoryChange, editorRef, theme, readOnly=false, language="typescript", revealLine=0, revealLocation, onPosition, viewKey="",runScripts,onRunScript}) {
  const el=useRef(null), editor=useRef(null), callback=useRef(onChange), setting=useRef(false);
  const save=useRef(onSave);save.current=onSave;
  const scripts=useRef(runScripts),run=useRef(onRunScript);scripts.current=runScripts;run.current=onRunScript;
  const history=useRef(onHistoryChange);history.current=onHistoryChange;
  const report=useRef(onPosition);report.current=onPosition;
  callback.current=onChange;
  useImperativeHandle(editorRef,()=>({
    position:()=>editor.current?.getPosition(),
    undo:()=>{const e=editor.current;if(e){e.focus();e.pushUndoStop();e.getModel().undo();}},
    redo:()=>{const e=editor.current;if(e){e.focus();e.getModel().redo();}},
    find:()=>editor.current?.getAction("actions.find")?.run(),
    replace:()=>editor.current?.getAction("editor.action.startFindReplaceAction")?.run(),
    selectionText:()=>{
      const instance=editor.current,selection=instance?.getSelection();
      return selection?instance.getModel().getValueInRange(selection):"";
    },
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
    const clicks=instance.onMouseDown(e=>{
      if(e.target.type!==monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN)return;
      const item=scripts.current?.find(s=>s.line===e.target.position?.lineNumber);
      if(item){e.event.preventDefault();run.current?.(item.name);}
    });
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
    let positionTimer;
    function reportPosition(){
      if(!report.current)return;
      clearTimeout(positionTimer);
      positionTimer=setTimeout(()=>{
        const position=instance.getPosition();
        report.current?.({line:position.lineNumber,column:position.column,top:instance.getScrollTop(),left:instance.getScrollLeft()});
      },150);
    }
    const cursors=instance.onDidChangeCursorPosition(reportPosition);
    const scrolling=instance.onDidScrollChange(reportPosition);
    return ()=>{clearTimeout(positionTimer);cursors.dispose();scrolling.dispose();
      if(storageKey)writeStored(storageKey,{position:instance.getPosition(),top:instance.getScrollTop(),left:instance.getScrollLeft()});
      clicks.dispose();sub.dispose();const model=instance.getModel();instance.dispose();model?.dispose();editor.current=null;};
  },[]);
  useEffect(()=>{
    const instance=editor.current;if(!instance)return;
    instance.updateOptions({glyphMargin:!!runScripts});
    const decorations=instance.createDecorationsCollection((runScripts||[]).map(s=>({
      range:new monaco.Range(s.line,1,s.line,1),
      options:{glyphMarginClassName:"run-script-glyph"+(s.running?" run-script-stop-glyph":""),
        glyphMarginHoverMessage:{value:(s.running?"Stop ":"Run ")+s.name}}
    })));
    return()=>decorations.clear();
  },[runScripts]);
  useEffect(()=>{editor.current?.updateOptions({readOnly});},[readOnly]);
  useEffect(()=>{if(theme)monaco.editor.setTheme(theme==="light"?"vs":"vs-dark");},[theme]);
  useEffect(()=>{if(editor.current && editor.current.getModel().getValue(undefined,true)!==value) {setting.current=true;editor.current.setValue(value);setting.current=false;}},[value]);
  useEffect(()=>{if(revealLine && editor.current) editor.current.revealLineInCenter(revealLine);},[revealLine]);
  useEffect(()=>{
    const instance=editor.current;
    if(!instance||!revealLocation)return;
    const position=instance.getModel().validatePosition({
      lineNumber:revealLocation.line||1,column:revealLocation.column||1
    });
    instance.setPosition(position);
    if(revealLocation.top==null)instance.revealPositionInCenter(position);
    else instance.setScrollPosition({scrollTop:revealLocation.top,scrollLeft:revealLocation.left||0});
    instance.focus();
  },[revealLocation]);
  return <div className="code-editor" ref={el}/>;
}
