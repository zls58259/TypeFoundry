import React, { useEffect, useMemo, useState } from "react";
import type { ProjectLibraryEntry } from "../../shared/ipc.ts";
import type { Project } from "../../shared/types.ts";
import { deserializeProject } from "../../core/project.ts";
import { store } from "../store.ts";
import { projectLibraryRequest } from "../projectLibrary.ts";
import { Icon, Modal } from "./Controls.tsx";

function formatDate(ts: number): string {
  if (!ts) return "—";
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function entryPreview(entry: ProjectLibraryEntry): string {
  const sample = entry.sampleText.trim();
  if (sample) return [...sample].slice(0, 2).join("");
  const family = entry.familyName.trim();
  if (family) return [...family].slice(0, 2).join("");
  return "Aa";
}

export function ProjectLibraryDialog({
  open,
  project,
  projectPath,
  isSample,
  dirty,
  onClose,
  onOpen,
}: {
  open: boolean;
  project: Project;
  projectPath: string | null;
  isSample: boolean;
  dirty: boolean;
  onClose: () => void;
  onOpen: (path: string) => void;
}) {
  const [list,setList]=useState(false);
  const [entries, setEntries] = useState<ProjectLibraryEntry[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canAddCurrent = Boolean(projectPath) && !isSample && !dirty;

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      setEntries(await window.typefoundry.projectLibraryList());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setError(null);
    void refresh();
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((entry) =>
      [entry.name, entry.familyName, entry.path].some((value) => value.toLowerCase().includes(q)),
    );
  }, [entries, query]);

  const addCurrent = async () => {
    if (!canAddCurrent || !projectPath) {
      store.toast(dirty ? "当前项目有未保存更改，请先保存" : "请先保存当前项目，再添加到项目库", "info");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setEntries(await window.typefoundry.projectLibraryAdd(projectLibraryRequest(project, projectPath)));
      store.toast("已添加当前项目到项目库", "success");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const addFiles = async () => {
    setBusy(true);
    setError(null);
    try {
      const picked = await window.typefoundry.projectLibraryPick();
      if (!picked.length) return;
      let next = entries;
      let added = 0;
      const failures: string[] = [];
      for (const file of picked) {
        try {
          const parsed = deserializeProject(file.json);
          next = await window.typefoundry.projectLibraryAdd(projectLibraryRequest(parsed, file.path));
          added++;
        } catch (err) {
          failures.push(`${file.path.split(/[\\/]/).pop()}: ${(err as Error).message}`);
        }
      }
      setEntries(next);
      if (added) store.toast(`已添加 ${added} 个项目到项目库`, "success");
      if (failures.length) setError(failures.join("；"));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const removeEntry = async (entry: ProjectLibraryEntry, trashFile: boolean) => {
    const message = trashFile
      ? `将「${entry.name}」从项目库移除，并把项目文件移到废纸篓？\n\n${entry.path}`
      : `从项目库移除「${entry.name}」？\n\n项目文件会保留在磁盘。`;
    if (!window.confirm(message)) return;
    setBusy(true);
    setError(null);
    try {
      setEntries(await window.typefoundry.projectLibraryRemove(entry.path, trashFile));
      store.toast(trashFile ? "项目文件已移到废纸篓" : "已从项目库移除", "success");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const openEntry = (entry: ProjectLibraryEntry) => {
    if (!entry.exists) {
      store.toast("项目文件已丢失，请从项目库移除或重新添加", "error");
      return;
    }
    onOpen(entry.path);
  };

  if (!open) return null;

  return (
    <Modal
      title="项目库"
      subtitle="保存、整理和快速打开你的字体项目。添加项目不会改变当前工作区。"
      wide
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <span className="project-library-footnote">
            {entries.length} 个项目 · 「移除」保留文件 · 垃圾桶移到废纸篓
          </span>
          <button className="ghost-btn small" onClick={onClose} disabled={busy}>
            关闭
          </button>
        </>
      }
    >
      <div className="project-library">
        <div className="project-library-toolbar">
          <div className="project-library-toolbar-actions">
            <button
              className="primary-btn small"
              onClick={() => void addCurrent()}
              disabled={!canAddCurrent || busy}
              title={canAddCurrent ? "把当前项目加入项目库" : dirty ? "请先保存当前更改" : "请先保存当前项目"}
            >
              <Icon name="plus" size={13} /> 添加当前项目
            </button>
            <button className="ghost-btn small" onClick={() => void addFiles()} disabled={busy}>
              <Icon name="folder" size={13} /> 添加项目文件…
            </button>
            <button className="icon-btn" title="刷新项目库" onClick={() => void refresh()} disabled={loading || busy}>
              <Icon name="spark" size={14} />
            </button>
          </div>
          <button className="icon-btn" aria-label={list?"切换到网格":"切换到列表"} title={list?"网格":"列表"} onClick={()=>setList(!list)}>
            <Icon name={list?"grid":"list"}/></button>
          <div className="searchbox compact">
            <Icon name="search" size={13} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索项目…" spellCheck={false} />
          </div>
        </div>
        {!canAddCurrent ? (
          <div className="project-library-hint">
            {isSample || !projectPath
              ? "当前项目尚未保存（或仍是示例），保存后才能添加到项目库。"
              : "当前项目有未保存更改，保存后才能添加到项目库。"}
          </div>
        ) : (
          <div className="project-library-hint">当前项目已保存且没有未保存更改，可以添加到项目库；也可以从磁盘添加多个 `.typefoundry`，并兼容旧版项目文件。</div>
        )}
        {error ? <div className="dialog-error">{error}</div> : null}
        {loading ? (
          <div className="project-library-loading">
            <span className="spinner" /> 正在读取项目库…
          </div>
        ) : filtered.length === 0 ? (
          <div className="project-library-empty">
            <div className="project-library-empty-icon">
              <Icon name="folder" size={34} />
            </div>
            <strong>{entries.length ? "没有匹配的项目" : "项目库还是空的"}</strong>
            <span>{entries.length ? "换个关键词试试。" : "保存项目后添加当前项目，或从磁盘添加已有项目。"}</span>
          </div>
        ) : (
          <div className={list?"project-library-grid as-list":"project-library-grid"}>
            {filtered.map((entry) => (
              <article key={entry.path} className={`project-library-card ${entry.exists ? "" : "missing"}`}>
                <button
                  className="project-library-main"
                  onClick={() => openEntry(entry)}
                  disabled={!entry.exists}
                  title={entry.exists ? "打开项目" : "文件缺失"}
                >
                  <div className="project-library-preview">
                    {entry.specimen ? <svg width="44" height="44" viewBox="0 0 100 100" aria-label="首个主控的字形样张">
                      <path d={entry.specimen} fill="currentColor" fillRule="evenodd"/>
                    </svg> : <span>{entryPreview(entry)}</span>}
                  </div>
                  <div className="project-library-info">
                    <strong>{entry.name}</strong>
                    <span className="project-library-family">
                      {entry.familyName || "未命名字族"} · {entry.glyphCount} 字形 · {entry.masterCount} 主控
                    </span>
                    <span className="project-library-path" title={entry.path}>
                      {entry.path}
                    </span>
                    <span className="project-library-date">
                      修改 {formatDate(entry.modifiedAt)}
                      {entry.lastOpenedAt ? ` · 打开 ${formatDate(entry.lastOpenedAt)}` : ""}
                    </span>
                  </div>
                  {!entry.exists ? <span className="project-library-missing">文件缺失</span> : null}
                </button>
                <div className="project-library-actions">
                  <button className="primary-mini" onClick={() => openEntry(entry)} disabled={!entry.exists}>
                    打开
                  </button>
                  <button className="icon-btn" title="在 Finder 中显示" onClick={() => void window.typefoundry.reveal(entry.path)} disabled={!entry.exists}>
                    <Icon name="folder" size={13} />
                  </button>
                  <button
                    className="mini-link"
                    title="只从项目库移除，保留磁盘文件"
                    onClick={() => void removeEntry(entry, false)}
                    disabled={busy}
                  >
                    移除
                  </button>
                  <button
                    className="icon-btn danger"
                    title="从项目库移除，并把项目文件移到废纸篓"
                    onClick={() => void removeEntry(entry, true)}
                    disabled={busy}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
