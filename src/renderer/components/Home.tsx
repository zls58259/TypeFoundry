import React, {useEffect, useMemo, useState} from "react";
import type {ProjectLibraryEntry, RecentEntry} from "../../shared/ipc.ts";
import type {Project} from "../../shared/types.ts";
import {APP_VERSION} from "../../shared/brand.ts";
import {store} from "../store.ts";
import {useStore} from "../hooks.ts";
import {projectLibraryRequest, projectSpecimen} from "../projectLibrary.ts";
import {Icon} from "./Controls.tsx";
import {BrandMark} from "./BrandMark.tsx";

type Item = RecentEntry & {kind?: "sample"|"current"; exists?:boolean};
type Props = {
  current: Project|null; dirty:boolean; recent:RecentEntry[]; sample:Project|null;
  onNew:()=>void; onLibrary:()=>void; onImport:()=>void; onOpen:()=>void;
  onResume:()=>void; onSample:()=>void; onOpenPath:(path:string)=>void;
  onManage:()=>void; managing:boolean;
};

function Glyph({item}: {item:Item}) {
  return <svg viewBox="0 0 100 100" aria-hidden="true" fill="currentColor">
    {item.specimen ? <path d={item.specimen} fillRule="nonzero" /> :
      <text x="50" y="79" textAnchor="middle" fontWeight="bold" fontSize="85">{Array.from(item.name.trim())[0] || "T"}</text>}
  </svg>;
}

function Specimen({item,open,dirty}: {item:Item;open:()=>void;dirty:boolean}) {
  return <section className="poster" aria-label="项目样张">
    <div className="poster-art" onDoubleClick={open}>
      <div className="poster-label"><b>让字有节奏</b><span>TYPE IN RHYTHM</span></div>
      <div className="poster-glyph" key={item.path}>
        <div className="poster-orbit" />
        <div className="poster-rule" />
        <Glyph item={item}/>
        <svg className="poster-star" viewBox="-50 -50 100 100" aria-hidden="true">
          {Array.from({length:9},(_,i)=><rect key={i} x="-4" y="-50" width="8" height="100" transform={"rotate("+i*20+")"}/>)}
        </svg>
      </div>
      <div className="poster-index"><span>TF</span><i/> <span>15</span></div>
    </div>
    <div className="poster-bottom">
      <div>
        <h2 title={item.name}>{item.name}</h2>
        <p>{item.glyphCount != null ? item.glyphCount+" 字形 · "+item.masterCount+" 主控" : "本地项目"}
          {item.kind==="current" && dirty && " · 未保存"}</p>
      </div>
      <button className="poster-open" onClick={open} disabled={item.exists===false}>
        {item.exists===false?"文件缺失":item.kind==="current"?"继续编辑":item.kind==="sample"?"体验示例":"打开项目"}
        <Icon name="northEast" size={19}/>
      </button>
    </div>
  </section>;
}

export function Home(p:Props) {
  const [library,setLibrary] = useState(false);
  const [entries,setEntries] = useState<ProjectLibraryEntry[]>([]);
  const [query,setQuery] = useState("");
  const [selected,select] = useState<string|null>(null);
  const appearance = useStore(s=>s.ui.appearance);
  const activePath = useStore(s=>s.ui.projectPath);
  const sample = useMemo<Item>(()=>({
    kind:"sample", path:"sample", modifiedAt:0, name:p.sample?.meta.name || "Type Foundry Sample",
    glyphCount:p.sample?.glyphOrder.length, masterCount:p.sample?.masters.length,
    specimen:p.sample ? projectSpecimen(p.sample,"R") : undefined,
  }),[p.sample]);
  const current = useMemo<Item|null>(()=>p.current ? {
    ...projectLibraryRequest(p.current,"current"), kind:"current", modifiedAt:0
  } : null,[p.current]);
  useEffect(()=>{
    if (!library || p.managing) return;
    let live=true;
    window.typefoundry.projectLibraryList().then(rows=>{if(live)setEntries(rows)})
      .catch(()=>store.toast("项目库读取失败","error"));
    return ()=>{live=false};
  },[library,p.managing]);
  const rows:Item[] = library ? entries : [
    ...(current ? [current]:[]), ...p.recent.filter(r=>!current || r.path!==activePath),
    ...(!current || p.current!==p.sample ? [sample]:[]),
  ];
  const visible=rows.filter(r=>[r.name,r.familyName,r.path].some(x=>x?.toLowerCase().includes(query.trim().toLowerCase())));
  const featured=visible.find(r=>r.path===selected) || visible[0] || current || sample;
  const open=(item:Item)=>{
    if(item.exists===false) return;
    if(item.kind==="current" || (current && item.path===activePath)) p.onResume();
    else if(item.kind==="sample") p.onSample();
    else p.onOpenPath(item.path);
  };
  const switchTab=(next:boolean)=>{setLibrary(next);select(null);setQuery("")};
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(document.querySelector(".modal-backdrop,:popover-open"))return;
      if(e.metaKey && e.key.toLowerCase()==="f"){e.preventDefault();document.querySelector<HTMLInputElement>(".home-search input")?.focus()}
      if(e.key==="Enter" && e.target===document.body && visible.length && !e.isComposing)open(featured);
    };
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  });
  return <main className="home">
    <header className="home-top">
      <BrandMark size={38}/><b>Type Foundry</b><span>铸字工场</span>
      <button popoverTarget="home-settings"><Icon name="settings"/>设置</button>
      <button onClick={()=>store.setUI({shortcutsOpen:true})}><Icon name="help"/>帮助</button>
      <div popover="auto" className="studio-menu" id="home-settings" onClick={e=>{
        if((e.target as Element).closest("button"))e.currentTarget.hidePopover()
      }}>
        <div className="menu-label">外观</div>
        {([["system","跟随系统"],["light","浅色"],["dark","深色"]] as const).map(([id,label])=>
          <button key={id} aria-pressed={appearance===id} onClick={()=>store.setTheme(id)}>{label}<span>{appearance===id?"✓":""}</span></button>)}
        <hr/><button onClick={()=>store.resetLayout()}>恢复默认布局</button>
        <button onClick={()=>store.setUI({aboutOpen:true})}>关于铸字工场</button>
      </div>
    </header>
    <section className="home-browser">
      <h1>开始创作</h1>
      <div className="home-actions">
        <button onClick={p.onNew}><Icon name="plus" size={19}/>新建项目</button>
        <button onClick={p.onOpen}><Icon name="folder" size={18}/>打开项目</button>
        <button onClick={p.onLibrary}><Icon name="grid"/>新建字库</button>
        <button onClick={p.onImport}><Icon name="import"/>导入字体</button>
      </div>
      <nav className="home-tabs">
        <button aria-pressed={!library} onClick={()=>switchTab(false)}>最近项目</button>
        <button aria-pressed={library} onClick={()=>switchTab(true)}>项目库</button>
        <button onClick={p.onManage}>管理项目库<Icon name="northEast" size={13}/></button>
      </nav>
      <label className="home-search"><Icon name="search" />
        <input type="search" placeholder="搜索项目或字族" aria-label="搜索项目或字族" value={query}
          onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
            if(e.key==="Enter" && !e.nativeEvent.isComposing && visible.length)open(featured);
          }}/>
        <kbd>⌘F</kbd>
      </label>
      <div className="home-list">
        {visible.map(item=><button key={item.path} aria-pressed={item===featured}
          title={item.kind?item.name:item.path} onClick={()=>select(item.path)}
          onDoubleClick={()=>open(item)} onKeyDown={e=>{
            if(e.key==="Enter"){e.preventDefault();open(item)}
            if(["ArrowUp","ArrowDown"].includes(e.key)){
              e.preventDefault();
              const next=e.key==="ArrowUp"?e.currentTarget.previousElementSibling:e.currentTarget.nextElementSibling;
              if(next instanceof HTMLButtonElement){next.focus();next.click()}
            }
          }}>
          <Glyph item={item}/>
          <strong>{item.name}</strong>
          <small>{item.kind==="sample"?"内置示例":item.kind==="current"?(p.dirty?"未保存":"编辑中"):item.exists===false?"文件缺失":new Date(item.modifiedAt).toLocaleDateString("zh-CN")}</small>
        </button>)}
        {!visible.length && <div className="home-empty">{query?"没有匹配的项目": "项目库还是空的"}
          <button onClick={query?()=>setQuery(""):p.onManage}>{query?"清除搜索":"添加本地项目"}</button></div>}
      </div>
      <footer>{current ? <button onClick={p.onResume}>继续编辑 <Icon name="northEast" size={14}/></button> :
        <span>双击项目或按回车打开</span>}<span>v{APP_VERSION}</span></footer>
    </section>
    <Specimen item={featured} open={()=>open(featured)} dirty={p.dirty}/>
  </main>;
}
